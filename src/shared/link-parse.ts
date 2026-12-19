import type { SavedLinkPlatform } from './types';

/**
 * Nhận diện & chuẩn hoá link mạng xã hội (YouTube, TikTok, Facebook, Instagram, Threads, X, Reddit, Pinterest)
 * để lưu vào "Đã lưu" và tải video. Logic thuần (không DOM, không mạng) — test trực tiếp bằng Vitest.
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
const IG_HOSTS = new Set(['instagram.com', 'm.instagram.com', 'instagr.am']);
const THREADS_HOSTS = new Set(['threads.net', 'threads.com']);
const X_HOSTS = new Set([
  'x.com',
  'mobile.x.com',
  'twitter.com',
  'mobile.twitter.com',
  'fxtwitter.com',
  'vxtwitter.com',
  'fixupx.com'
]);
const REDDIT_HOSTS = new Set([
  'reddit.com',
  'old.reddit.com',
  'np.reddit.com',
  'new.reddit.com',
  'm.reddit.com'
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
      /(?:^|\s)((?:www\.|m\.|music\.|vt\.|vm\.|old\.|v\.|s\.)?(?:youtube\.com|youtu\.be|tiktok\.com|facebook\.com|fb\.watch|instagram\.com|instagr\.am|threads\.net|threads\.com|x\.com|twitter\.com|t\.co|reddit\.com|redd\.it|pinterest\.com|pin\.it|shopee\.vn|shp\.ee|lazada\.vn|tiki\.vn|shop\.tiktok\.com)\/[^\s<>"'`]*)/i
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

function isPinterestHost(host: string): boolean {
  return host === 'pinterest.com' || host.endsWith('.pinterest.com') || host === 'pin.it';
}

function parseInstagram(url: URL): ParsedSocialLink | null {
  const segments = url.pathname.split('/').filter(Boolean);
  if (segments.length === 0) return null;

  if (segments[0] === 'share' && segments[1]) {
    const rest = segments.slice(1).join('/');
    return {
      platform: 'instagram',
      kind: 'share',
      externalId: null,
      canonicalKey: `igshare:${rest}`,
      cleanUrl: `https://www.instagram.com/share/${rest}/`,
      authorHint: null,
      needsResolve: true
    };
  }

  let username: string | null = null;
  let typeSeg: string | undefined;
  let code: string | undefined;

  if (['reel', 'reels', 'p', 'tv'].includes(segments[0] ?? '')) {
    typeSeg = segments[0];
    code = segments[1];
  } else if (['reel', 'reels', 'p', 'tv'].includes(segments[1] ?? '') && segments[2]) {
    username = segments[0]!.replace(/^@/, '');
    typeSeg = segments[1];
    code = segments[2];
  }

  if (typeSeg && code && /^[A-Za-z0-9_-]{5,32}$/.test(code)) {
    const kind: SocialLinkKind =
      typeSeg === 'reel' || typeSeg === 'reels'
        ? 'reel'
        : typeSeg === 'tv'
          ? 'video'
          : 'post';
    const pathPrefix = kind === 'reel' ? 'reel' : kind === 'video' ? 'tv' : 'p';
    return {
      platform: 'instagram',
      kind,
      externalId: code,
      canonicalKey: `ig:${code}`,
      cleanUrl: `https://www.instagram.com/${pathPrefix}/${code}/`,
      authorHint: username ? `@${username}` : null,
      needsResolve: false
    };
  }

  return null;
}

function parseThreads(url: URL): ParsedSocialLink | null {
  const segments = url.pathname.split('/').filter(Boolean);
  if (segments.length === 0) return null;

  // /@user/post/<code>
  if (segments[0]?.startsWith('@') && segments[1] === 'post' && segments[2]) {
    const code = segments[2];
    if (/^[A-Za-z0-9_-]{5,32}$/.test(code)) {
      const user = segments[0].slice(1);
      return {
        platform: 'threads',
        kind: 'post',
        externalId: code,
        canonicalKey: `th:${code}`,
        cleanUrl: `https://www.threads.net/@${user}/post/${code}`,
        authorHint: user ? `@${user}` : null,
        needsResolve: false
      };
    }
  }

  // /t/<code> hoặc /post/<code>
  if ((segments[0] === 't' || segments[0] === 'post') && segments[1]) {
    const code = segments[1];
    if (/^[A-Za-z0-9_-]{5,32}$/.test(code)) {
      return {
        platform: 'threads',
        kind: 'post',
        externalId: code,
        canonicalKey: `th:${code}`,
        cleanUrl: `https://www.threads.net/t/${code}`,
        authorHint: null,
        needsResolve: false
      };
    }
  }

  return null;
}

function parseX(url: URL, host: string): ParsedSocialLink | null {
  const segments = url.pathname.split('/').filter(Boolean);
  if (host === 't.co') {
    const code = segments[0];
    if (!code) return null;
    return {
      platform: 'x',
      kind: 'share',
      externalId: null,
      canonicalKey: `xshort:${code}`,
      cleanUrl: `https://t.co/${code}`,
      authorHint: null,
      needsResolve: true
    };
  }

  let user: string | null = null;
  let id: string | null = null;
  if (segments[0] === 'i' && segments[1] === 'web' && segments[2] === 'status' && segments[3]) {
    id = segments[3];
  } else if (segments[0] === 'i' && segments[1] === 'status' && segments[2]) {
    id = segments[2];
  } else if (segments[1] === 'status' && segments[2]) {
    user = segments[0]!.replace(/^@/, '');
    id = segments[2];
  }

  if (id && /^\d{6,25}$/.test(id)) {
    const cleanUser = user && user.toLowerCase() !== 'i' ? user : null;
    return {
      platform: 'x',
      kind: 'post',
      externalId: id,
      canonicalKey: `x:${id}`,
      cleanUrl: cleanUser ? `https://x.com/${cleanUser}/status/${id}` : `https://x.com/i/status/${id}`,
      authorHint: cleanUser ? `@${cleanUser}` : null,
      needsResolve: false
    };
  }

  return null;
}

function parseReddit(url: URL, host: string): ParsedSocialLink | null {
  const segments = url.pathname.split('/').filter(Boolean);
  if (host === 'redd.it') {
    const id = segments[0];
    if (!id || !/^[A-Za-z0-9]{4,16}$/.test(id)) return null;
    return {
      platform: 'reddit',
      kind: 'post',
      externalId: id,
      canonicalKey: `rd:${id}`,
      cleanUrl: `https://www.reddit.com/comments/${id}`,
      authorHint: null,
      needsResolve: false
    };
  }

  // /r/<sub>/s/<shareCode>
  if (segments[0] === 'r' && segments[1] && segments[2] === 's' && segments[3]) {
    const sub = segments[1];
    const code = segments[3];
    return {
      platform: 'reddit',
      kind: 'share',
      externalId: null,
      canonicalKey: `rdshare:${sub.toLowerCase()}/${code}`,
      cleanUrl: `https://www.reddit.com/r/${sub}/s/${code}`,
      authorHint: `r/${sub}`,
      needsResolve: true
    };
  }

  // /r/<sub>/comments/<id>/... hoặc /comments/<id>/...
  if (segments[0] === 'r' && segments[1] && segments[2] === 'comments' && segments[3]) {
    const sub = segments[1];
    const id = segments[3];
    if (/^[A-Za-z0-9]{4,16}$/.test(id)) {
      return {
        platform: 'reddit',
        kind: 'post',
        externalId: id,
        canonicalKey: `rd:${id}`,
        cleanUrl: `https://www.reddit.com/r/${sub}/comments/${id}`,
        authorHint: `r/${sub}`,
        needsResolve: false
      };
    }
  }
  if (segments[0] === 'comments' && segments[1] && /^[A-Za-z0-9]{4,16}$/.test(segments[1])) {
    const id = segments[1];
    return {
      platform: 'reddit',
      kind: 'post',
      externalId: id,
      canonicalKey: `rd:${id}`,
      cleanUrl: `https://www.reddit.com/comments/${id}`,
      authorHint: null,
      needsResolve: false
    };
  }

  return null;
}

function parsePinterest(url: URL, host: string): ParsedSocialLink | null {
  const segments = url.pathname.split('/').filter(Boolean);
  if (host === 'pin.it') {
    const code = segments[0];
    if (!code) return null;
    return {
      platform: 'pinterest',
      kind: 'share',
      externalId: null,
      canonicalKey: `pinshort:${code}`,
      cleanUrl: `https://pin.it/${code}/`,
      authorHint: null,
      needsResolve: true
    };
  }

  if (segments[0] === 'pin' && segments[1]) {
    const rawSeg = segments[1];
    const digitsMatch = rawSeg.match(/(\d{5,25})$/);
    const id = digitsMatch?.[1] ?? (/^[A-Za-z0-9_-]{5,32}$/.test(rawSeg) ? rawSeg : null);
    if (id) {
      return {
        platform: 'pinterest',
        kind: 'photo',
        externalId: id,
        canonicalKey: `pin:${id}`,
        cleanUrl: `https://www.pinterest.com/pin/${id}/`,
        authorHint: null,
        needsResolve: false
      };
    }
  }

  return null;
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
  } else if (IG_HOSTS.has(host)) {
    const ig = parseInstagram(url);
    if (ig) return ig;
  } else if (THREADS_HOSTS.has(host)) {
    const th = parseThreads(url);
    if (th) return th;
  } else if (X_HOSTS.has(host) || host === 't.co') {
    const x = parseX(url, host);
    if (x) return x;
  } else if (REDDIT_HOSTS.has(host) || host === 'redd.it') {
    const rd = parseReddit(url, host);
    if (rd) return rd;
  } else if (isPinterestHost(host)) {
    const pin = parsePinterest(url, host);
    if (pin) return pin;
  }

  // Link khác hoặc dạng chưa nhận diện: vẫn cho lưu, chỉ bỏ phần #
  url.hash = '';
  const known: SavedLinkPlatform =
    host === 'youtu.be' || YT_HOSTS.has(host)
      ? 'youtube'
      : TT_HOSTS.has(host) || TT_SHORT_HOSTS.has(host)
        ? 'tiktok'
        : FB_HOSTS.has(host) || host === 'fb.watch'
          ? 'facebook'
          : IG_HOSTS.has(host)
            ? 'instagram'
            : THREADS_HOSTS.has(host)
              ? 'threads'
              : X_HOSTS.has(host) || host === 't.co'
                ? 'x'
                : REDDIT_HOSTS.has(host) || host === 'redd.it'
                  ? 'reddit'
                  : isPinterestHost(host)
                    ? 'pinterest'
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

/** Cho biết link có hỗ trợ luồng tải video (.mp4) về máy hay không */
export function isDownloadableVideoLink(parsed: ParsedSocialLink | null): boolean {
  if (!parsed) return false;
  switch (parsed.platform) {
    case 'youtube':
      return parsed.kind === 'video' || parsed.kind === 'short' || parsed.kind === 'music';
    case 'tiktok':
      return parsed.kind === 'video' || parsed.kind === 'share';
    case 'facebook':
      return (
        parsed.kind === 'video' ||
        parsed.kind === 'reel' ||
        parsed.kind === 'share' ||
        parsed.kind === 'post'
      );
    case 'instagram':
      return (
        parsed.kind === 'reel' ||
        parsed.kind === 'video' ||
        parsed.kind === 'post' ||
        parsed.kind === 'share'
      );
    case 'threads':
    case 'x':
    case 'reddit':
    case 'pinterest':
      return parsed.kind !== 'page';
    default:
      return false;
  }
}

/** Nhận diện link mua sắm để gợi ý chuyển sang tab Chờ mua (Ví & Deal) */
export function detectShoppingPlatform(rawUrl: string | null | undefined): string | null {
  const extracted = extractFirstUrl(rawUrl ?? '');
  if (!extracted) return null;
  const url = parseUrl(extracted);
  if (!url) return null;
  const host = normalizeHost(url.hostname);
  if (host === 'shopee.vn' || host.endsWith('.shopee.vn') || host === 'shp.ee') return 'Shopee';
  if (host === 'lazada.vn' || host.endsWith('.lazada.vn')) return 'Lazada';
  if (host === 'tiki.vn' || host.endsWith('.tiki.vn')) return 'Tiki';
  if (host === 'shop.tiktok.com') return 'TikTok Shop';
  return null;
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
  instagram: 'Instagram',
  threads: 'Threads',
  x: 'X',
  reddit: 'Reddit',
  pinterest: 'Pinterest',
  other: 'Trang web'
};
