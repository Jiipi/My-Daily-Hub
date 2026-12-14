import type {
  GenshinCharacterItem,
  GenshinDailyNoteSnapshot,
  GenshinElement,
  GenshinExpeditionItem,
  GenshinOverviewStats,
  GenshinSyncStatus
} from '../../shared/types';
import { sanitizeHttpUrl } from '../../shared/url-safety';

const OS_DS_SALT = '6s25p5ox5y14umn1p61aqyyvbvvl3lrt';
const HOYOLAB_ACCOUNT_BASE = 'https://api-account-os.hoyolab.com';
const HOYOLAB_RECORD_BASE = 'https://bbs-api-os.hoyolab.com';
const FETCH_TIMEOUT_MS = 7000;

/**
 * Thuật toán MD5 thuần TypeScript (RFC 1321) dùng cho chữ ký `DS` của HoYoLAB
 * (tương thích 100% cả Web Workers lẫn Node.js 22 mà không phụ thuộc module native).
 */
export function md5Hex(input: string): string {
  const utf8 = new TextEncoder().encode(input);
  const bitLen = utf8.length * 8;
  const padLen = (((utf8.length + 8) >>> 6) + 1) << 6;
  const buf = new Uint8Array(padLen);
  buf.set(utf8);
  buf[utf8.length] = 0x80;

  const view = new DataView(buf.buffer);
  view.setUint32(padLen - 8, bitLen >>> 0, true);
  view.setUint32(padLen - 4, Math.floor(bitLen / 0x100000000) >>> 0, true);

  let a0 = 0x67452301;
  let b0 = 0xefcdab89;
  let c0 = 0x98badcfe;
  let d0 = 0x10325476;

  const S = [
    7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
    5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
    4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
    6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21
  ];

  const K = new Uint32Array(64);
  for (let i = 0; i < 64; i++) {
    K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000) >>> 0;
  }

  const M = new Uint32Array(16);
  for (let offset = 0; offset < padLen; offset += 64) {
    for (let j = 0; j < 16; j++) {
      M[j] = view.getUint32(offset + j * 4, true);
    }

    let A = a0;
    let B = b0;
    let C = c0;
    let D = d0;

    for (let i = 0; i < 64; i++) {
      let F = 0;
      let g = 0;
      if (i < 16) {
        F = (B & C) | (~B & D);
        g = i;
      } else if (i < 32) {
        F = (D & B) | (~D & C);
        g = (5 * i + 1) % 16;
      } else if (i < 48) {
        F = B ^ C ^ D;
        g = (3 * i + 5) % 16;
      } else {
        F = C ^ (B | ~D);
        g = (7 * i) % 16;
      }

      const temp = D;
      D = C;
      C = B;
      const sum = (A + F + K[i] + M[g]) >>> 0;
      const rot = ((sum << S[i]) | (sum >>> (32 - S[i]))) >>> 0;
      B = (B + rot) >>> 0;
      A = temp;
    }

    a0 = (a0 + A) >>> 0;
    b0 = (b0 + B) >>> 0;
    c0 = (c0 + C) >>> 0;
    d0 = (d0 + D) >>> 0;
  }

  const out = new Uint8Array(16);
  const outView = new DataView(out.buffer);
  outView.setUint32(0, a0, true);
  outView.setUint32(4, b0, true);
  outView.setUint32(8, c0, true);
  outView.setUint32(12, d0, true);

  return Array.from(out)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function generateHoyolabDs(nowSec?: number): string {
  const t = nowSec ?? Math.floor(Date.now() / 1000);
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
  const randBytes = new Uint8Array(6);
  crypto.getRandomValues(randBytes);
  let r = '';
  for (let i = 0; i < 6; i++) {
    r += chars[randBytes[i] % chars.length];
  }
  const hash = md5Hex(`salt=${OS_DS_SALT}&t=${t}&r=${r}`);
  return `${t},${r},${hash}`;
}

export interface ParsedHoyolabCookie {
  cookieHeader: string;
  cookieHint: string;
}

const ALLOWED_COOKIE_KEYS = [
  'ltoken_v2',
  'ltuid_v2',
  'ltmid_v2',
  'cookie_token_v2',
  'account_id_v2',
  'account_mid_v2',
  'ltoken',
  'ltuid',
  'cookie_token',
  'account_id',
  'mi18nLang'
] as const;

function sanitizeCookieValue(val: string): string {
  return val.replace(/[\r\n\0;]/g, '').trim();
}

function maskId(val: string): string {
  if (val.length <= 4) return `${val[0] ?? '*'}***`;
  return `${val.slice(0, 3)}***${val.slice(-2)}`;
}

/**
 * Hỗ trợ người dùng dán Cookie theo mọi định dạng phổ biến:
 * 1) Các ô rời: ltuid_v2 + ltoken_v2 (+ ltmid_v2)
 * 2) Chuỗi Cookie header thô từ DevTools Network: "ltoken_v2=v2_...; ltuid_v2=123..."
 * 3) Mảng JSON xuất từ tiện ích Cookie-Editor / EditThisCookie
 */
export function parseHoyolabCookieInput(input: {
  cookieRaw?: string;
  ltuidV2?: string;
  ltokenV2?: string;
  ltmidV2?: string;
  cookieTokenV2?: string;
}): ParsedHoyolabCookie | { error: string } {
  const kv = new Map<string, string>();

  const raw = input.cookieRaw?.trim();
  if (raw) {
    if (raw.startsWith('[') || raw.startsWith('{')) {
      try {
        const parsed = JSON.parse(raw) as unknown;
        const arr = Array.isArray(parsed) ? parsed : [parsed];
        for (const item of arr) {
          if (
            item &&
            typeof item === 'object' &&
            typeof (item as { name?: unknown }).name === 'string' &&
            typeof (item as { value?: unknown }).value === 'string'
          ) {
            const k = (item as { name: string }).name.trim();
            const v = sanitizeCookieValue((item as { value: string }).value);
            if (k && v) kv.set(k, v);
          }
        }
      } catch {
        return { error: 'Định dạng JSON cookie chưa hợp lệ. Hãy kiểm tra lại chuỗi vừa dán.' };
      }
    } else {
      const stripped = raw.replace(/^cookie:\s*/i, '');
      for (const part of stripped.split(/[;\r\n]+/)) {
        const eqIdx = part.indexOf('=');
        if (eqIdx <= 0) continue;
        const k = part.slice(0, eqIdx).trim();
        const v = sanitizeCookieValue(part.slice(eqIdx + 1));
        if (k && v) kv.set(k, v);
      }
    }
  }

  if (input.ltuidV2?.trim()) kv.set('ltuid_v2', sanitizeCookieValue(input.ltuidV2));
  if (input.ltokenV2?.trim()) kv.set('ltoken_v2', sanitizeCookieValue(input.ltokenV2));
  if (input.ltmidV2?.trim()) kv.set('ltmid_v2', sanitizeCookieValue(input.ltmidV2));
  if (input.cookieTokenV2?.trim()) kv.set('cookie_token_v2', sanitizeCookieValue(input.cookieTokenV2));

  // Đồng bộ các khoá tương đương của HoYoLAB v2
  if (!kv.has('ltuid_v2') && kv.has('account_id_v2')) {
    kv.set('ltuid_v2', kv.get('account_id_v2')!);
  }
  if (!kv.has('account_id_v2') && kv.has('ltuid_v2')) {
    kv.set('account_id_v2', kv.get('ltuid_v2')!);
  }
  if (!kv.has('ltmid_v2') && kv.has('account_mid_v2')) {
    kv.set('ltmid_v2', kv.get('account_mid_v2')!);
  }
  if (!kv.has('account_mid_v2') && kv.has('ltmid_v2')) {
    kv.set('account_mid_v2', kv.get('ltmid_v2')!);
  }

  const hasToken = kv.has('ltoken_v2') || kv.has('ltoken') || kv.has('cookie_token_v2');
  const hasUid = kv.has('ltuid_v2') || kv.has('ltmid_v2') || kv.has('ltuid');

  if (!hasToken || !hasUid) {
    return {
      error:
        'Thiếu khoá xác thực HoYoLAB. Cần có đủ ltoken_v2 và ltuid_v2 (hoặc ltmid_v2) từ trang hoyolab.com.'
    };
  }

  const pairs: string[] = [];
  for (const key of ALLOWED_COOKIE_KEYS) {
    const val = kv.get(key);
    if (val) pairs.push(`${key}=${val}`);
  }
  if (!kv.has('mi18nLang')) {
    pairs.push('mi18nLang=vi-vn');
  }

  const hintSource = kv.get('ltuid_v2') || kv.get('ltuid') || kv.get('ltmid_v2') || '';
  const cookieHint = kv.get('ltuid_v2')
    ? `ltuid_v2=${maskId(hintSource)}`
    : `ltmid_v2=${maskId(hintSource)}`;

  return {
    cookieHeader: pairs.join('; '),
    cookieHint
  };
}

interface HoyolabEnvelope<T> {
  retcode: number;
  message: string;
  data: T | null;
}

async function callHoyolabApi<T>(
  url: string,
  cookieHeader: string,
  init: { method?: 'GET' | 'POST'; bodyObj?: unknown } = {}
): Promise<HoyolabEnvelope<T>> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const headers: Record<string, string> = {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      Accept: 'application/json, text/plain, */*',
      Referer: 'https://act.hoyolab.com/',
      Origin: 'https://act.hoyolab.com',
      'x-rpc-app_version': '1.5.0',
      'x-rpc-client_type': '5',
      'x-rpc-language': 'vi-vn',
      DS: generateHoyolabDs(),
      Cookie: cookieHeader
    };

    let body: string | undefined;
    if (init.method === 'POST' && init.bodyObj !== undefined) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(init.bodyObj);
    }

    const res = await fetch(url, {
      method: init.method ?? 'GET',
      headers,
      body,
      signal: controller.signal
    });

    if (!res.ok) {
      return {
        retcode: -res.status,
        message: `HoYoLAB phản hồi HTTP ${res.status}`,
        data: null
      };
    }

    const json = (await res.json()) as HoyolabEnvelope<T>;
    return {
      retcode: typeof json.retcode === 'number' ? json.retcode : -1,
      message: typeof json.message === 'string' ? json.message : 'Lỗi không xác định',
      data: json.data ?? null
    };
  } catch {
    return {
      retcode: -504,
      message: 'Không kết nối được tới máy chủ HoYoLAB (quá thời gian chờ).',
      data: null
    };
  } finally {
    clearTimeout(timer);
  }
}

export function classifyHoyolabRetcode(
  retcode: number,
  rawMessage: string
): { status: GenshinSyncStatus; messageVi: string } {
  if (retcode === 0) {
    return { status: 'ok', messageVi: 'Đồng bộ thành công.' };
  }
  if (retcode === -100 || retcode === 10001 || retcode === 10103 || retcode === 10104) {
    return {
      status: 'cookie_expired',
      messageVi:
        'Cookie HoYoLAB đã hết hạn hoặc chưa đúng tài khoản. Hãy đăng nhập lại hoyolab.com và cập nhật bộ cookie mới.'
    };
  }
  if (retcode === 10102) {
    return {
      status: 'private_chronicle',
      messageVi:
        'Chiến tích HoYoLAB đang để Riêng tư. Hãy vào Cài đặt quyền riêng tư trên HoYoLAB bật công khai Chiến tích và Ghi chú thời gian thực.'
    };
  }
  if (retcode === 1034 || retcode === 5003 || retcode === 10035) {
    return {
      status: 'verification_required',
      messageVi:
        'HoYoLAB đang tạm yêu cầu xác minh bảo mật với yêu cầu này (mã 1034). Hãy mở Chiến tích trên ứng dụng/web HoYoLAB một lần rồi bấm Làm mới lại.'
    };
  }
  return {
    status: 'error',
    messageVi: `HoYoLAB trả mã ${retcode}: ${rawMessage}`
  };
}

export interface HoyolabBoundRole {
  gameUid: string;
  region: string;
  regionName: string;
  nickname: string;
  level: number;
  isChosen: boolean;
}

export async function fetchHoyolabBoundGenshinRoles(cookieHeader: string): Promise<
  | { ok: true; roles: HoyolabBoundRole[] }
  | { ok: false; status: GenshinSyncStatus; messageVi: string }
> {
  const res = await callHoyolabApi<{
    list?: Array<{
      game_biz?: string;
      region?: string;
      game_uid?: string;
      nickname?: string;
      level?: number;
      is_chosen?: boolean;
      region_name?: string;
    }>;
  }>(`${HOYOLAB_ACCOUNT_BASE}/binding/api/getUserGameRolesByCookie?game_biz=hk4e_global`, cookieHeader);

  if (res.retcode !== 0) {
    const info = classifyHoyolabRetcode(res.retcode, res.message);
    return { ok: false, status: info.status, messageVi: info.messageVi };
  }

  const roles: HoyolabBoundRole[] = (res.data?.list ?? [])
    .filter((r) => Boolean(r.game_uid && r.region))
    .map((r) => ({
      gameUid: String(r.game_uid),
      region: String(r.region),
      regionName: String(r.region_name || r.region),
      nickname: String(r.nickname || 'Nhà Lữ Hành'),
      level: typeof r.level === 'number' ? r.level : 1,
      isChosen: Boolean(r.is_chosen)
    }))
    .sort((a, b) => Number(b.isChosen) - Number(a.isChosen) || b.level - a.level);

  if (roles.length === 0) {
    return {
      ok: false,
      status: 'error',
      messageVi: 'Tài khoản HoYoLAB này chưa liên kết nhân vật Genshin Impact nào (máy chủ Quốc tế).'
    };
  }

  return { ok: true, roles };
}

function normalizeElement(raw: string | undefined): GenshinElement {
  const clean = (raw ?? '').trim();
  if (
    clean === 'Pyro' ||
    clean === 'Hydro' ||
    clean === 'Anemo' ||
    clean === 'Electro' ||
    clean === 'Dendro' ||
    clean === 'Cryo' ||
    clean === 'Geo'
  ) {
    return clean;
  }
  return 'Other';
}

interface RawCharacterAvatar {
  id?: number;
  name?: string;
  element?: string;
  icon?: string;
  image?: string;
  rarity?: number;
  level?: number;
  fetter?: number;
  actived_constellation_num?: number;
  weapon?: {
    name?: string;
    rarity?: number;
    level?: number;
    affix_level?: number;
    icon?: string;
  } | null;
}

function mapRawCharacters(list: RawCharacterAvatar[]): GenshinCharacterItem[] {
  return list
    .filter((c) => typeof c.id === 'number' && Boolean(c.name))
    .map((c) => ({
      id: c.id!,
      name: String(c.name).slice(0, 80),
      element: normalizeElement(c.element),
      rarity: typeof c.rarity === 'number' && c.rarity >= 4 ? (c.rarity > 5 ? 5 : c.rarity) : 4,
      level: typeof c.level === 'number' ? c.level : 1,
      fetter: typeof c.fetter === 'number' ? c.fetter : 0,
      constellation:
        typeof c.actived_constellation_num === 'number' ? c.actived_constellation_num : 0,
      icon: sanitizeHttpUrl(c.icon || c.image || null),
      weapon: c.weapon?.name
        ? {
            name: String(c.weapon.name).slice(0, 80),
            rarity: typeof c.weapon.rarity === 'number' ? c.weapon.rarity : 4,
            level: typeof c.weapon.level === 'number' ? c.weapon.level : 1,
            refinement: typeof c.weapon.affix_level === 'number' ? c.weapon.affix_level : 1,
            icon: sanitizeHttpUrl(c.weapon.icon ?? null)
          }
        : null
    }))
    .sort(
      (a, b) =>
        b.level - a.level ||
        b.rarity - a.rarity ||
        b.constellation - a.constellation ||
        a.name.localeCompare(b.name, 'vi')
    );
}

export interface GenshinSyncResult {
  syncStatus: GenshinSyncStatus;
  syncMessage: string | null;
  dailyNote: GenshinDailyNoteSnapshot | null;
  stats: GenshinOverviewStats | null;
  characters: GenshinCharacterItem[] | null;
  roleLevel?: number;
  roleNickname?: string;
}

export async function syncGenshinAccountData(
  cookieHeader: string,
  region: string,
  gameUid: string
): Promise<GenshinSyncResult> {
  const nowMs = Date.now();
  const fetchedAt = new Date(nowMs).toISOString();
  const q = `server=${encodeURIComponent(region)}&role_id=${encodeURIComponent(gameUid)}`;

  const [noteRes, indexRes, charRes] = await Promise.all([
    callHoyolabApi<{
      current_resin?: number;
      max_resin?: number;
      resin_recovery_time?: string | number;
      finished_task_num?: number;
      total_task_num?: number;
      is_extra_task_reward_received?: boolean;
      current_home_coin?: number;
      max_home_coin?: number;
      home_coin_recovery_time?: string | number;
      remain_resin_discount_num?: number;
      resin_discount_num_limit?: number;
      current_expedition_num?: number;
      max_expedition_num?: number;
      expeditions?: Array<{
        avatar_side_icon?: string;
        status?: string;
        remained_time?: string | number;
      }>;
      transformer?: {
        obtained?: boolean;
        recovery_time?: {
          Day?: number;
          Hour?: number;
          Minute?: number;
          reached?: boolean;
        };
      };
    }>(`${HOYOLAB_RECORD_BASE}/game_record/genshin/api/dailyNote?${q}`, cookieHeader),
    callHoyolabApi<{
      role?: { nickname?: string; level?: number };
      stats?: {
        active_day_number?: number;
        achievement_number?: number;
        avatar_number?: number;
        spiral_abyss?: string;
        luxurious_chest_number?: number;
        precious_chest_number?: number;
        role_combat?: {
          has_data?: boolean;
          max_round_id?: number;
        };
      };
      avatars?: RawCharacterAvatar[];
    }>(`${HOYOLAB_RECORD_BASE}/game_record/genshin/api/index?${q}`, cookieHeader),
    callHoyolabApi<{
      list?: RawCharacterAvatar[];
      avatars?: RawCharacterAvatar[];
    }>(`${HOYOLAB_RECORD_BASE}/game_record/genshin/api/character/list`, cookieHeader, {
      method: 'POST',
      bodyObj: { role_id: gameUid, server: region, sort_type: 1 }
    })
  ]);

  let dailyNote: GenshinDailyNoteSnapshot | null = null;
  if (noteRes.retcode === 0 && noteRes.data) {
    const d = noteRes.data;
    const resinSec = Math.max(0, Number.parseInt(String(d.resin_recovery_time ?? '0'), 10) || 0);
    const coinSec = Math.max(0, Number.parseInt(String(d.home_coin_recovery_time ?? '0'), 10) || 0);

    const expeditions: GenshinExpeditionItem[] = (d.expeditions ?? []).map((ex) => {
      const rem = Math.max(0, Number.parseInt(String(ex.remained_time ?? '0'), 10) || 0);
      return {
        avatarSideIcon: sanitizeHttpUrl(ex.avatar_side_icon ?? null),
        status: ex.status === 'Finished' || rem === 0 ? 'Finished' : 'Ongoing',
        remainedSec: rem,
        finishAt: rem > 0 ? new Date(nowMs + rem * 1000).toISOString() : null
      };
    });

    const tf = d.transformer;
    const tfObtained = Boolean(tf?.obtained);
    const tfReady = Boolean(tf?.recovery_time?.reached);
    let recoveryLabel = 'Chưa sở hữu';
    if (tfObtained) {
      if (tfReady) {
        recoveryLabel = 'Sẵn sàng dùng ngay';
      } else {
        const days = tf?.recovery_time?.Day ?? 0;
        const hours = tf?.recovery_time?.Hour ?? 0;
        const mins = tf?.recovery_time?.Minute ?? 0;
        if (days > 0) recoveryLabel = `Còn ${days} ngày ${hours > 0 ? `${hours}g` : ''}`.trim();
        else if (hours > 0) recoveryLabel = `Còn ${hours}g ${mins}p`;
        else recoveryLabel = `Còn ${Math.max(1, mins)} phút`;
      }
    }

    dailyNote = {
      currentResin: d.current_resin ?? 0,
      maxResin: d.max_resin ?? 200,
      resinRecoverySec: resinSec,
      resinFullAt: resinSec > 0 ? new Date(nowMs + resinSec * 1000).toISOString() : null,
      finishedTasks: d.finished_task_num ?? 0,
      totalTasks: d.total_task_num ?? 4,
      isExtraTaskRewardReceived: Boolean(d.is_extra_task_reward_received),
      currentHomeCoin: d.current_home_coin ?? 0,
      maxHomeCoin: d.max_home_coin ?? 2400,
      homeCoinRecoverySec: coinSec,
      homeCoinFullAt: coinSec > 0 ? new Date(nowMs + coinSec * 1000).toISOString() : null,
      remainResinDiscountNum: d.remain_resin_discount_num ?? 0,
      resinDiscountNumLimit: d.resin_discount_num_limit ?? 3,
      currentExpeditionNum: d.current_expedition_num ?? 0,
      maxExpeditionNum: d.max_expedition_num ?? 5,
      expeditions,
      transformer: {
        obtained: tfObtained,
        ready: tfReady,
        recoveryLabel
      },
      fetchedAt
    };
  }

  let stats: GenshinOverviewStats | null = null;
  if (indexRes.retcode === 0 && indexRes.data?.stats) {
    const s = indexRes.data.stats;
    const theater =
      s.role_combat?.has_data && typeof s.role_combat.max_round_id === 'number'
        ? `Màn ${s.role_combat.max_round_id}`
        : null;
    stats = {
      activeDays: s.active_day_number ?? 0,
      achievements: s.achievement_number ?? 0,
      avatarsCount: s.avatar_number ?? 0,
      spiralAbyss: s.spiral_abyss || '-',
      theaterProgress: theater,
      luxuriousChests: s.luxurious_chest_number ?? 0,
      preciousChests: s.precious_chest_number ?? 0
    };
  }

  let characters: GenshinCharacterItem[] | null = null;
  if (charRes.retcode === 0 && charRes.data) {
    const rawList = charRes.data.list ?? charRes.data.avatars ?? [];
    if (rawList.length > 0) {
      characters = mapRawCharacters(rawList);
    }
  }
  if (!characters && indexRes.retcode === 0 && (indexRes.data?.avatars?.length ?? 0) > 0) {
    characters = mapRawCharacters(indexRes.data!.avatars!);
  }

  // Xác định trạng thái tổng hợp: ưu tiên dailyNote (Nhựa) là quan trọng nhất
  if (dailyNote || stats || characters) {
    const partialWarning =
      !dailyNote && noteRes.retcode !== 0
        ? classifyHoyolabRetcode(noteRes.retcode, noteRes.message).messageVi
        : !characters && charRes.retcode !== 0 && charRes.retcode !== 10102
          ? `Đã lấy được Nhựa, nhưng danh sách nhân vật tạm bị giới hạn (${classifyHoyolabRetcode(charRes.retcode, charRes.message).messageVi})`
          : null;

    return {
      syncStatus: 'ok',
      syncMessage: partialWarning,
      dailyNote,
      stats,
      characters,
      roleLevel: indexRes.data?.role?.level,
      roleNickname: indexRes.data?.role?.nickname
    };
  }

  // Cả 3 endpoint đều lỗi -> báo lỗi chính xác nhất từ noteRes hoặc indexRes
  const primaryErr = classifyHoyolabRetcode(noteRes.retcode, noteRes.message);
  return {
    syncStatus: primaryErr.status,
    syncMessage: primaryErr.messageVi,
    dailyNote: null,
    stats: null,
    characters: null
  };
}
