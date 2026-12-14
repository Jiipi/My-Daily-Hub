import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { app } from '../src/server/index';
import type { Env } from '../src/server/env';
import { createSqliteDatabase } from '../src/server/db/sqlite-adapter';
import { resetSchemaReadyFlagForTests } from '../src/server/db/bootstrap';
import { decryptSecret, encryptSecret } from '../src/server/auth/secret-vault';
import {
  generateHoyolabDs,
  md5Hex,
  parseHoyolabCookieInput
} from '../src/server/domain/genshin-hoyolab';
import {
  computeLiveResin,
  formatDriveBytes
} from '../src/shared/genshin-drive-helpers';
import type {
  GDriveAccountView,
  GDriveFileItem,
  GDriveOAuthConfigView,
  GenshinAccountView
} from '../src/shared/types';

type FetchHandler = (url: string, init?: RequestInit) => Response | Promise<Response>;

function jsonRes(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' }
  });
}

function installFetchMock(handler: FetchHandler) {
  vi.stubGlobal('fetch', async (input: string | URL | Request, init?: RequestInit) => {
    const url =
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url;
    return handler(url, init);
  });
}

describe('Genshin Impact (HoYoLAB) & Google Drive đa tài khoản', () => {
  let closeDb: (() => void) | undefined;
  let env: Env;
  let cookie = '';

  async function call(path: string, init: RequestInit = {}) {
    const headers = new Headers(init.headers);
    headers.set('Cookie', cookie);
    if (init.body && typeof init.body === 'string') {
      headers.set('Content-Type', 'application/json');
    }
    return app.request(`http://localhost${path}`, { ...init, headers }, env);
  }

  beforeAll(async () => {
    resetSchemaReadyFlagForTests();
    const db = createSqliteDatabase(':memory:');
    closeDb = () => db.close();
    env = {
      DB: db,
      APP_ENV: 'development',
      PUBLIC_ORIGIN: 'https://hub.tranngochung.id.vn',
      APP_ACCESS_PIN: '2468',
      GAS_WEBHOOK_SECRET: 'test-vault-seed-2026'
    };
    const loginRes = await app.request(
      'http://localhost/api/auth/login',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: '2468' })
      },
      env
    );
    expect(loginRes.status).toBe(200);
    cookie = (loginRes.headers.get('set-cookie') ?? '').split(';')[0];
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  afterAll(() => {
    closeDb?.();
  });

  it('mã hoá AES-256-GCM, MD5 chuẩn RFC 1321, phân tích Cookie HoYoLAB và nội suy Nhựa thời gian thực', async () => {
    // 1. Secret Vault AES-256-GCM
    const secret = 'ltoken_v2=v2_CAISD_secret_value; ltuid_v2=987654321';
    const cipher = await encryptSecret(env, secret);
    expect(cipher.startsWith('enc:v1:')).toBe(true);
    expect(cipher).not.toContain('v2_CAISD');
    expect(await decryptSecret(env, cipher)).toBe(secret);
    expect(await decryptSecret(env, cipher.slice(0, -4) + 'AAAA')).toBeNull();

    // 2. MD5 RFC 1321 test vectors & DS format
    expect(md5Hex('')).toBe('d41d8cd98f00b204e9800998ecf8427e');
    expect(md5Hex('abc')).toBe('900150983cd24fb0d6963f7d28e17f72');
    expect(md5Hex('message digest')).toBe('f96b697d7cb7938d525a2f31aaf161d0');
    expect(generateHoyolabDs(1700000000)).toMatch(/^1700000000,[a-z0-9]{6},[a-f0-9]{32}$/);

    // 3. Phân tích Cookie đa định dạng (chuỗi thô & JSON Cookie-Editor)
    const parsedRaw = parseHoyolabCookieInput({
      cookieRaw: 'Cookie: ltoken_v2=v2_abc123; ltuid_v2=80123456; ltmid_v2=1xyz_hy'
    });
    expect('error' in parsedRaw).toBe(false);
    if (!('error' in parsedRaw)) {
      expect(parsedRaw.cookieHeader).toContain('ltoken_v2=v2_abc123');
      expect(parsedRaw.cookieHeader).toContain('ltuid_v2=80123456');
      expect(parsedRaw.cookieHint).toBe('ltuid_v2=801***56');
    }

    const parsedJson = parseHoyolabCookieInput({
      cookieRaw: JSON.stringify([
        { name: 'ltoken_v2', value: 'v2_from_json' },
        { name: 'account_id_v2', value: '99887766' }
      ])
    });
    expect('error' in parsedJson).toBe(false);

    const parsedMissing = parseHoyolabCookieInput({ cookieRaw: 'foo=bar' });
    expect('error' in parsedMissing).toBe(true);

    // 4. Nội suy Nhựa thời gian thực (8 phút = 480s hồi 1 nhựa)
    const baseMs = Date.parse('2026-12-14T08:00:00.000Z');
    // Thiếu 40 nhựa -> còn 40 * 480 = 19200 giây
    const fullAt = new Date(baseMs + 40 * 480 * 1000).toISOString();
    const snap = {
      currentResin: 160,
      maxResin: 200,
      resinRecoverySec: 40 * 480,
      resinFullAt: fullAt,
      finishedTasks: 4,
      totalTasks: 4,
      isExtraTaskRewardReceived: true,
      currentHomeCoin: 1200,
      maxHomeCoin: 2400,
      homeCoinRecoverySec: 3600,
      homeCoinFullAt: null,
      remainResinDiscountNum: 3,
      resinDiscountNumLimit: 3,
      currentExpeditionNum: 5,
      maxExpeditionNum: 5,
      expeditions: [],
      transformer: { obtained: true, ready: true, recoveryLabel: 'Sẵn sàng dùng ngay' },
      fetchedAt: new Date(baseMs).toISOString()
    };

    // Sau đúng 40 phút (5 nhựa hồi thêm) -> 165 / 200
    expect(computeLiveResin(snap, baseMs + 40 * 60 * 1000).currentResin).toBe(165);
    // Quá mốc đầy -> 200 / 200
    const afterFull = computeLiveResin(snap, baseMs + 60 * 480 * 1000);
    expect(afterFull.currentResin).toBe(200);
    expect(afterFull.isFull).toBe(true);

    // 5. Định dạng dung lượng Google Drive
    expect(formatDriveBytes(15 * 1024 ** 3)).toBe('15.0 GB');
    expect(formatDriveBytes(512 * 1024 ** 2)).toBe('512.0 MB');
    expect(formatDriveBytes(null)).toBe('Không giới hạn');
  });

  it('chặn truy cập /api/genshin/* và /api/gdrive/* khi chưa đăng nhập PIN (401)', async () => {
    const r1 = await app.request('http://localhost/api/genshin/accounts', {}, env);
    const r2 = await app.request('http://localhost/api/gdrive/overview', {}, env);
    expect(r1.status).toBe(401);
    expect(r2.status).toBe(401);
  });

  it('luồng HoYoLAB Genshin: kết nối cookie -> lấy Nhựa, Ủy thác, Nhân vật -> làm mới -> xử lý hết hạn -> xoá', async () => {
    let expireCookie = false;
    installFetchMock((url, init) => {
      if (url.startsWith('https://api-account-os.hoyolab.com/binding/api/getUserGameRolesByCookie')) {
        expect(new Headers(init?.headers).get('Cookie')).toContain('ltoken_v2=v2_valid_token');
        return jsonRes({
          retcode: 0,
          message: 'OK',
          data: {
            list: [
              {
                game_biz: 'hk4e_global',
                region: 'os_asia',
                region_name: 'Asia Server',
                game_uid: '801234567',
                nickname: 'HungTraveler',
                level: 60,
                is_chosen: true
              }
            ]
          }
        });
      }

      if (expireCookie) {
        return jsonRes({ retcode: 10001, message: 'Please login', data: null });
      }

      if (url.startsWith('https://bbs-api-os.hoyolab.com/game_record/genshin/api/dailyNote')) {
        return jsonRes({
          retcode: 0,
          message: 'OK',
          data: {
            current_resin: 152,
            max_resin: 200,
            resin_recovery_time: '23040',
            finished_task_num: 4,
            total_task_num: 4,
            is_extra_task_reward_received: true,
            current_home_coin: 1850,
            max_home_coin: 2400,
            home_coin_recovery_time: '66000',
            remain_resin_discount_num: 2,
            resin_discount_num_limit: 3,
            current_expedition_num: 5,
            max_expedition_num: 5,
            expeditions: [{ status: 'Finished', remained_time: '0' }],
            transformer: {
              obtained: true,
              recovery_time: { Day: 0, Hour: 0, Minute: 0, reached: true }
            }
          }
        });
      }

      if (url.startsWith('https://bbs-api-os.hoyolab.com/game_record/genshin/api/index')) {
        return jsonRes({
          retcode: 0,
          message: 'OK',
          data: {
            role: { nickname: 'HungTraveler', level: 60 },
            stats: {
              active_day_number: 950,
              achievement_number: 1120,
              avatar_number: 64,
              spiral_abyss: '12-3',
              luxurious_chest_number: 185,
              precious_chest_number: 410,
              role_combat: { has_data: true, max_round_id: 10 }
            },
            avatars: []
          }
        });
      }

      if (url === 'https://bbs-api-os.hoyolab.com/game_record/genshin/api/character/list') {
        return jsonRes({
          retcode: 0,
          message: 'OK',
          data: {
            list: [
              {
                id: 10000089,
                name: 'Furina',
                element: 'Hydro',
                rarity: 5,
                level: 90,
                fetter: 10,
                actived_constellation_num: 2,
                icon: 'https://act-webstatic.hoyoverse.com/furina.png',
                weapon: {
                  name: 'Sắc Nước Lộng Lẫy',
                  rarity: 5,
                  level: 90,
                  affix_level: 1
                }
              },
              {
                id: 10000032,
                name: 'Bennett',
                element: 'Pyro',
                rarity: 4,
                level: 90,
                fetter: 10,
                actived_constellation_num: 6
              }
            ]
          }
        });
      }

      return new Response('not found', { status: 404 });
    });

    // 1. Kết nối HoYoLAB bằng cookie
    const connectRes = await call('/api/genshin/accounts', {
      method: 'POST',
      body: JSON.stringify({
        label: 'Acc Chính',
        cookieRaw: 'ltoken_v2=v2_valid_token; ltuid_v2=80123456; ltmid_v2=1abc_hy'
      })
    });
    expect(connectRes.status).toBe(200);
    const connectBody = (await connectRes.json()) as {
      ok: true;
      importedCount: number;
      accounts: GenshinAccountView[];
    };
    expect(connectBody.importedCount).toBe(1);
    const acc = connectBody.accounts[0];
    expect(acc.label).toBe('Acc Chính');
    expect(acc.gameUid).toBe('801234567');
    expect(acc.dailyNote?.currentResin).toBe(152);
    expect(acc.stats?.spiralAbyss).toBe('12-3');
    expect(acc.characters).toHaveLength(2);
    expect(acc.characters[0].name).toBe('Furina');
    expect(acc.characters[0].constellation).toBe(2);
    expect(acc.characters[0].weapon?.name).toBe('Sắc Nước Lộng Lẫy');
    // Không bao giờ rò rỉ cookie gốc ra JSON client
    expect(JSON.stringify(connectBody)).not.toContain('v2_valid_token');

    // 2. Khi cookie hết hạn -> sync trả về syncStatus = cookie_expired nhưng giữ lại snapshot cũ
    expireCookie = true;
    const expiredSyncRes = await call(`/api/genshin/accounts/${acc.id}/sync?force=1`, {
      method: 'POST'
    });
    expect(expiredSyncRes.status).toBe(200);
    const expiredBody = (await expiredSyncRes.json()) as { account: GenshinAccountView };
    expect(expiredBody.account.syncStatus).toBe('cookie_expired');
    expect(expiredBody.account.dailyNote?.currentResin).toBe(152);

    // 3. Xoá tài khoản
    const delRes = await call(`/api/genshin/accounts/${acc.id}`, { method: 'DELETE' });
    expect(delRes.status).toBe(200);
    const listAfter = (await (await call('/api/genshin/accounts')).json()) as {
      accounts: GenshinAccountView[];
    };
    expect(listAfter.accounts).toHaveLength(0);
  });

  it('luồng Google Drive đa tài khoản: OAuth config -> kết nối 2 Gmail -> xem GB, duyệt thư mục & gộp Top tệp nặng', async () => {
    installFetchMock((url, init) => {
      if (url === 'https://oauth2.googleapis.com/token') {
        const bodyText = String(init?.body ?? '');
        if (bodyText.includes('code=code_acc_1')) {
          return jsonRes({
            access_token: 'access_acc_1',
            refresh_token: 'refresh_acc_1',
            expires_in: 3600
          });
        }
        if (bodyText.includes('code=code_acc_2')) {
          return jsonRes({
            access_token: 'access_acc_2',
            refresh_token: 'refresh_acc_2',
            expires_in: 3600
          });
        }
        return jsonRes({ access_token: 'refreshed_token', expires_in: 3600 });
      }

      const authHeader = new Headers(init?.headers).get('Authorization') ?? '';

      if (url.startsWith('https://www.googleapis.com/drive/v3/about')) {
        if (authHeader === 'Bearer access_acc_1') {
          return jsonRes({
            user: { displayName: 'Hùng Chính', emailAddress: 'hung.main@gmail.com' },
            storageQuota: {
              limit: String(15 * 1024 ** 3),
              usage: String(12 * 1024 ** 3),
              usageInDrive: String(10 * 1024 ** 3),
              usageInDriveTrash: String(1 * 1024 ** 3)
            }
          });
        }
        if (authHeader === 'Bearer access_acc_2') {
          return jsonRes({
            user: { displayName: 'Hùng Stream', emailAddress: 'hung.stream@gmail.com' },
            storageQuota: {
              limit: String(15 * 1024 ** 3),
              usage: String(4 * 1024 ** 3),
              usageInDrive: String(4 * 1024 ** 3),
              usageInDriveTrash: '0'
            }
          });
        }
      }

      if (url.startsWith('https://www.googleapis.com/drive/v3/files')) {
        const u = new URL(url);
        const q = u.searchParams.get('q') ?? '';
        if (q.includes("'root' in parents")) {
          return jsonRes({
            files: [
              {
                id: 'folder_vod',
                name: 'VOD Stream 2026',
                mimeType: 'application/vnd.google-apps.folder'
              },
              {
                id: 'file_1',
                name: 'highlight-ranked.mp4',
                mimeType: 'video/mp4',
                quotaBytesUsed: String(2 * 1024 ** 3)
              }
            ]
          });
        }
        if (authHeader === 'Bearer access_acc_1') {
          return jsonRes({
            files: [
              {
                id: 'heavy_1',
                name: 'backup-obs-full.zip',
                mimeType: 'application/zip',
                quotaBytesUsed: String(3 * 1024 ** 3)
              }
            ]
          });
        }
        if (authHeader === 'Bearer access_acc_2') {
          return jsonRes({
            files: [
              {
                id: 'heavy_2',
                name: 'stream-raw-4k.mkv',
                mimeType: 'video/x-matroska',
                quotaBytesUsed: String(5 * 1024 ** 3)
              }
            ]
          });
        }
      }

      return new Response('not found', { status: 404 });
    });

    // 1. Lưu cấu hình OAuth Client ID & Secret (Secret không được trả về client)
    const cfgRes = await call('/api/gdrive/oauth/config', {
      method: 'PUT',
      body: JSON.stringify({
        clientId: '1234567890-test.apps.googleusercontent.com',
        clientSecret: 'GOCSPX-super-secret-value'
      })
    });
    expect(cfgRes.status).toBe(200);
    const cfgBody = (await cfgRes.json()) as { oauth: GDriveOAuthConfigView };
    expect(cfgBody.oauth.configured).toBe(true);
    expect(JSON.stringify(cfgBody)).not.toContain('GOCSPX-super-secret-value');

    // 2. Kết nối tài khoản Google #1 qua OAuth start -> callback
    const start1 = (await (await call('/api/gdrive/oauth/start', { method: 'POST' })).json()) as {
      authUrl: string;
    };
    const u1 = new URL(start1.authUrl);
    expect(u1.searchParams.get('scope')).toContain('drive.metadata.readonly');
    expect(u1.searchParams.get('prompt')).toBe('select_account consent');
    const state1 = u1.searchParams.get('state')!;
    const cb1 = await call(`/api/gdrive/oauth/callback?code=code_acc_1&state=${encodeURIComponent(state1)}`);
    expect(cb1.status).toBe(302);
    expect(cb1.headers.get('Location')).toContain('connected=hung.main%40gmail.com');

    // 3. Kết nối tài khoản Google #2
    const start2 = (await (await call('/api/gdrive/oauth/start', { method: 'POST' })).json()) as {
      authUrl: string;
    };
    const state2 = new URL(start2.authUrl).searchParams.get('state')!;
    const cb2 = await call(`/api/gdrive/oauth/callback?code=code_acc_2&state=${encodeURIComponent(state2)}`);
    expect(cb2.status).toBe(302);
    expect(cb2.headers.get('Location')).toContain('connected=hung.stream%40gmail.com');

    // 4. Kiểm tra danh sách 2 tài khoản & dung lượng GB
    const ov = (await (await call('/api/gdrive/overview')).json()) as {
      accounts: GDriveAccountView[];
    };
    expect(ov.accounts).toHaveLength(2);
    expect(ov.accounts[0].email).toBe('hung.main@gmail.com');
    expect(ov.accounts[0].quotaUsageBytes).toBe(12 * 1024 ** 3);
    expect(ov.accounts[0].quotaOtherBytes).toBe(2 * 1024 ** 3);
    expect(JSON.stringify(ov)).not.toContain('refresh_acc_1');

    // 5. Đổi nhãn gợi nhớ cho tài khoản #2
    const patchRes = await call(`/api/gdrive/accounts/${ov.accounts[1].id}`, {
      method: 'PATCH',
      body: JSON.stringify({ label: 'Acc Lưu Clip Stream' })
    });
    expect(patchRes.status).toBe(200);

    // 6. Duyệt thư mục gốc của tài khoản #1
    const browseRes = await call(`/api/gdrive/accounts/${ov.accounts[0].id}/files?folderId=root`);
    expect(browseRes.status).toBe(200);
    const browseBody = (await browseRes.json()) as { items: GDriveFileItem[] };
    expect(browseBody.items).toHaveLength(2);
    expect(browseBody.items[0].isFolder).toBe(true);
    expect(browseBody.items[0].name).toBe('VOD Stream 2026');

    // 7. Gộp Top tệp nặng nhất trên cả 2 tài khoản -> 5 GB của acc2 phải đứng trên 3 GB của acc1
    const heavyRes = await call('/api/gdrive/heavy-files?mode=heavy&accountId=all');
    expect(heavyRes.status).toBe(200);
    const heavyBody = (await heavyRes.json()) as { items: GDriveFileItem[] };
    expect(heavyBody.items).toHaveLength(2);
    expect(heavyBody.items[0].name).toBe('stream-raw-4k.mkv');
    expect(heavyBody.items[0].accountLabel).toBe('Acc Lưu Clip Stream');
    expect(heavyBody.items[1].name).toBe('backup-obs-full.zip');
  });
});
