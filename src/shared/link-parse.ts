import type { SavedLinkPlatform } from './types';

/**
 * Nhận diện & chuẩn hoá link YouTube / Facebook / TikTok để lưu vào "Đã lưu".
 * Logic thuần (không DOM, không mạng) — test trực tiếp bằng Vitest.
 */

export type SocialLinkKind =
  | 'video'
  | 'short'
  | 'music'
  | 'playlist'
  | 'post'
  | 'reel'
  | 'photo'
  | 'share'
  | 'page';

export interface ParsedSocialLink {
  platform: SavedLinkPlatform;
  kind: SocialLinkKind;
  /** ID ổn định trên nền tảng (videoId YouTube, id video TikTok…) nếu đọc được từ link */
  externalId: string | null;
  /** Khoá chống lưu trùng, cùng một bài thì cùng khoá dù link khác tham số */
  canonicalKey: string;
  /** Link đã bỏ tham số theo dõi, dùng để mở lại đúng bài */
  cleanUrl: string;
  /** Tên tài khoản đọc được từ link (TikTok @user) */
  authorHint: string | null;
  /** Link rút gọn (vt.tiktok.com, fb.watch…) cần máy chủ đi theo chuyển hướng để lấy link thật */
  needsResolve: boolean;
}

const YT_ID = /^[A-Za-z0-9_-]{11}$/;
const YT_HOSTS = new Set(['youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtube-nocookie.com']);
const TT_HOSTS = new Set(['tiktok.com', 'm.tiktok.com']);
const TT_SHORT_HOSTS = new Set(['vt.tiktok.com', 'vm.tiktok.com']);
const FB_HOSTS = new Set([
  'facebook.com',
  'm.facebook.com',
  'mbasic.facebook.com',
  'web.facebook.com',
  'touch.facebook.com',
  'fb.com'
]);

/** Tham số Facebook có ý nghĩa (giữ lại); mọi tham số khác là theo dõi và bị bỏ */
const FB_KEEP_PARAMS = ['story_fbid', 'id', 'v', 'fbid', 'set', 'multi_permalinks'];

/** Lấy link http(s) đầu tiên trong một đoạn chữ chia sẻ, kể cả khi thiếu "https://" */
export function extractFirstUrl(text: string | null | undefined): string | null {
  if (!text) return null;
  const withScheme = text.match(/https?:\/\/[^\s<>"'`]+/i);
  let candidate = withScheme?.[0] ?? null;
  if (!candidate) {
    const bare = text.match(
      /(?:^|\s)((?:www\.|m\.|music\.|vt\.|vm\.)?(?:youtube\.com|youtu\.be|tiktok\.com|facebook\.com|fb\.watch)\/[^\s<>"'`]*)/i
    );
    if (bare) candidate = `https://${bare[1]}`;
  }
  if (!candidate) return null;
  // Bỏ dấu câu dính cuối link khi chép từ tin nhắn
  return candidate.replace(/[),.;!?\]}>]+$/, '');
}

function normalizeHost(hostname: string): string {
  const host = hostname.toLowerCase().replace(/\.$/, '');
  return host.startsWith('www.') ? host.slice(4) : host;
}

function parseUrl(raw: string): URL | null {
  try {
    const url = new URL(raw.trim());
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    return url;
  } catch {
    return null;
  }
}

function youtubeStartParam(url: URL): string | null {
  const t = url.searchParams.get('t') ?? url.searchParams.get('start');
  if (!t) return null;
  return /^\d+[smh]?$|^(\d+h)?(\d+m)?(\d+s)?$/.test(t) ? t : null;
}

function parseYoutube(url: URL, host: string): ParsedSocialLink | null {
  const segments = url.pathname.split('/').filter(Boolean);
  let videoId: string | null = null;
  let kind: SocialLinkKind = 'video';

  if (host === 'youtu.be') {
    videoId = segments[0] ?? null;
  } else if (segments[0] === 'watch') {
    videoId = url.searchParams.get('v');
  } else if (['shorts', 'live', 'embed', 'v', 'e'].includes(segments[0] ?? '')) {
    videoId = segments[1] ?? null;
    if (segments[0] === 'shorts') kind = 'short';
  } else if (segments.length === 0 || segments[0] === 'playlist') {
    videoId = url.searchParams.get('v');
  }

  if (videoId && !YT_ID.test(videoId)) videoId = null;
  const isMusic = host === 'music.youtube.com';

  if (videoId) {
    if (isMusic) kind = 'music';
    const start = youtubeStartParam(url);
    let cleanUrl: string;
    if (kind === 'short') {
      cleanUrl = `https://www.youtube.com/shorts/${videoId}`;
    } else {
      const base = isMusic ? 'https://music.youtube.com' : 'https://www.youtube.com';
      cleanUrl = `${base}/watch?v=${videoId}${start ? `&t=${start}` : ''}`;
    }
    return {
      platform: 'youtube',
      kind,
      externalId: videoId,
      canonicalKey: `yt:${videoId}`,
      cleanUrl,
      authorHint: null,
      needsResolve: false
    };
  }

  const listId = url.searchParams.get('list');
  if (listId && /^[A-Za-z0-9_-]{10,64}$/.test(listId)) {
    const base = isMusic ? 'https://music.youtube.com' : 'https://www.youtube.com';
    return {
      platform: 'youtube',
      kind: 'playlist',
      externalId: listId,
      canonicalKey: `ytpl:${listId}`,
      cleanUrl: `${base}/playlist?list=${listId}`,
      authorHint: null,
      needsResolve: false
    };
  }

  return null;
}

function parseTiktok(url: URL, host: string): ParsedSocialLink | null {
  if (TT_SHORT_HOSTS.has(host)) {
    const code = url.pathname.split('/').filter(Boolean)[0];
    if (!code) return null;
    return {
      platform: 'tiktok',
      kind: 'share',
      externalId: null,
      canonicalKey: `ttshort:${code}`,
      cleanUrl: `https://${host}/${code}/`,
      authorHint: null,
      needsResolve: true
    };
  }

  const segments = url.pathname.split('/').filter(Boolean);
  // /@user/video/123 hoặc /@user/photo/123
  if (segments[0]?.startsWith('@') && (segments[1] === 'video' || segments[1] === 'photo')) {
    const id = segments[2];
    if (id && /^\d{6,25}$/.test(id)) {
      const user = segments[0].slice(1);
      return {
        platform: 'tiktok',
        kind: segments[1] === 'photo' ? 'photo' : 'video',
        externalId: id,
        canonicalKey: `tt:${id}`,
        cleanUrl: `https://www.tiktok.com/@${user}/${segments[1]}/${id}`,
        authorHint: user ? `@${user}` : null,
        needsResolve: false
      };
    }
  }
  // m.tiktok.com/v/123.html
  if (segments[0] === 'v' && segments[1]) {
    const id = segments[1].replace(/\.html$/, '');
    if (/^\d{6,25}$/.test(id)) {
      return {
        platform: 'tiktok',
        kind: 'video',
        externalId: id,
        canonicalKey: `tt:${id}`,
        cleanUrl: `https://www.tiktok.com/video/${id}`,
        authorHint: null,
        needsResolve: true
      };
    }
  }
  // /t/ZSxxxx (link chia sẻ dạng ngắn trên tên miền chính)
  if (segments[0] === 't' && segments[1]) {
    return {
      platform: 'tiktok',
      kind: 'share',
      externalId: null,
      canonicalKey: `ttshort:${segments[1]}`,
      cleanUrl: `https://www.tiktok.com/t/${segments[1]}/`,
      authorHint: null,
      needsResolve: true
    };
  }
  // Trang hồ sơ @user
  if (segments[0]?.startsWith('@') && segments.length === 1) {
    const user = segments[0].slice(1);
    return {
      platform: 'tiktok',
      kind: 'page',
      externalId: null,
      canonicalKey: `ttuser:${user.toLowerCase()}`,
      cleanUrl: `https://www.tiktok.com/@${user}`,
      authorHint: `@${user}`,
      needsResolve: false
    };
  }
  return null;
}

function parseFacebook(url: URL, host: string): ParsedSocialLink | null {
  if (host === 'fb.watch') {
    const code = url.pathname.split('/').filter(Boolean)[0];
    if (!code) return null;
    return {
      platform: 'facebook',
      kind: 'video',
      externalId: null,
      canonicalKey: `fbw:${code}`,
      cleanUrl: `https://fb.watch/${code}/`,
      authorHint: null,
      needsResolve: true
    };
  }

  const segments = url.pathname.split('/').filter(Boolean);
  if (segments.length === 0 && !url.searchParams.get('story_fbid') && !url.searchParams.get('v')) {
    return null;
  }

  const kept = new URLSearchParams();
  for (const key of FB_KEEP_PARAMS) {
    const val = url.searchParams.get(key);
    if (val) kept.set(key, val);
  }
  const path = `/${segments.join('/')}`;
  const query = kept.toString();
  const cleanUrl = `https://www.facebook.com${path}${query ? `?${query}` : ''}`;

  let kind: SocialLinkKind = 'post';
  let externalId: string | null = null;

  if (segments[0] === 'share') {
    kind = 'share';
    const shareCode = segments[segments.length - 1] ?? '';
    return {
      platform: 'facebook',
      kind,
      externalId: null,
      canonicalKey: `fbshare:${segments.slice(1).join('/')}`,
      cleanUrl,
      authorHint: null,
      needsResolve: Boolean(shareCode)
    };
  }

  if (segments[0] === 'watch' && kept.get('v')) {
    kind = 'video';
    externalId = kept.get('v');
  } else if (segments[0] === 'reel' && segments[1]) {
    kind = 'reel';
    externalId = segments[1];
  } else if (segments.includes('videos')) {
    kind = 'video';
    externalId = segments[segments.indexOf('videos') + 1] ?? null;
  } else if (segments.includes('posts')) {
    externalId = segments[segments.indexOf('posts') + 1] ?? null;
  } else if (segments.includes('permalink')) {
    externalId = segments[segments.indexOf('permalink') + 1] ?? null;
  } else if (segments[0] === 'permalink.php' || segments[0] === 'story.php') {
    externalId = kept.get('story_fbid');
  } else if (segments[0] === 'photo' || segments[0] === 'photo.php') {
    kind = 'photo';
    externalId = kept.get('fbid');
  } else if (segments.length === 1) {
    kind = 'page';
  }

  const canonicalKey =
    externalId && /^[A-Za-z0-9_.-]{4,64}$/.test(externalId)
      ? `fb:${kind}:${externalId}`
      : `fbpath:${path.toLowerCase()}${query ? `?${query}` : ''}`;

  return {
    platform: 'facebook',
    kind,
    externalId,
    canonicalKey,
    cleanUrl,
    authorHint: null,
    needsResolve: false
  };
}

/** Nhận diện link mạng xã hội. Trả null nếu không phải link http(s) hợp lệ. */
export function parseSocialLink(raw: string | null | undefined): ParsedSocialLink | null {
  const extracted = extractFirstUrl(raw ?? '');
  if (!extracted) return null;
  const url = parseUrl(extracted);
  if (!url) return null;
  const host = normalizeHost(url.hostname);

  if (host === 'youtu.be' || YT_HOSTS.has(host)) {
    const yt = parseYoutube(url, host);
    if (yt) return yt;
  } else if (TT_HOSTS.has(host) || TT_SHORT_HOSTS.has(host)) {
    const tt = parseTiktok(url, host);
    if (tt) return tt;
  } else if (FB_HOSTS.has(host) || host === 'fb.watch') {
    const fb = parseFacebook(url, host);
    if (fb) return fb;
  }

  // Link khác hoặc dạng chưa nhận diện: vẫn cho lưu, chỉ bỏ phần #
  url.hash = '';
  const known = host === 'youtu.be' || YT_HOSTS.has(host)
    ? 'youtube'
    : TT_HOSTS.has(host) || TT_SHORT_HOSTS.has(host)
      ? 'tiktok'
      : FB_HOSTS.has(host) || host === 'fb.watch'
        ? 'facebook'
        : 'other';
  return {
    platform: known,
    kind: 'page',
    externalId: null,
    canonicalKey: `url:${host}${url.pathname.replace(/\/+$/, '')}${url.search}`,
    cleanUrl: url.toString(),
    authorHint: null,
    needsResolve: false
  };
}

export function youtubeThumbnailUrl(videoId: string): string {
  return `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
}

export function savedLinkHostLabel(rawUrl: string): string {
  const url = parseUrl(rawUrl);
  return url ? normalizeHost(url.hostname) : rawUrl;
}

export const SAVED_LINK_PLATFORM_LABEL: Record<SavedLinkPlatform, string> = {
  youtube: 'YouTube',
  facebook: 'Facebook',
  tiktok: 'TikTok',
  other: 'Trang web'
};
