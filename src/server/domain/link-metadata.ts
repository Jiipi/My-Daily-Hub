import {
  parseSocialLink,
  youtubeThumbnailUrl,
  type ParsedSocialLink
} from '../../shared/link-parse';
import {
  MAX_LINK_THUMBNAIL_BYTES,
  sniffLinkThumbnailMime
} from '../storage/media-store';

/**
 * Lấy tên bài, tác giả và ảnh bìa cho link YouTube / TikTok / Facebook.
 * Mọi lệnh mạng đều có giới hạn thời gian và kích thước; lỗi thì trả về phần lấy được,
 * để việc lưu link không bao giờ bị chặn vì nền tảng không trả lời.
 */

const FETCH_TIMEOUT_MS = 5000;
const MAX_HTML_BYTES = 768 * 1024;
const MAX_JSON_BYTES = 128 * 1024;
const MAX_REDIRECTS = 5;

const ALLOWED_HOST_SUFFIXES = [
  'youtube.com',
  'youtu.be',
  'ytimg.com',
  'tiktok.com',
  'tiktokcdn.com',
  'tiktokcdn-us.com',
  'tiktokcdn-eu.com',
  'facebook.com',
  'fb.watch',
  'fb.com',
  'fbcdn.net',
  'instagram.com',
  'instagr.am',
  'cdninstagram.com',
  'threads.net',
  'threads.com',
  'x.com',
  'twitter.com',
  't.co',
  'twimg.com',
  'vxtwitter.com',
  'fxtwitter.com',
  'reddit.com',
  'redd.it',
  'redditmedia.com',
  'redditstatic.com',
  'pinterest.com',
  'pin.it',
  'pinimg.com'
];

const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36';
const FACEBOOK_CRAWLER_UA = 'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)';

export interface LinkMetadataResult {
  /** Kết quả đọc link sau khi đã đi theo link rút gọn (nếu có) */
  parsed: ParsedSocialLink;
  title: string | null;
  authorName: string | null;
  /** Ảnh bìa ổn định có thể dùng thẳng (ảnh YouTube) */
  remoteThumbnailUrl: string | null;
  /** Ảnh bìa đã tải về, cần lưu lên máy chủ vì link gốc sẽ hết hạn (TikTok, Facebook) */
  thumbnailBytes: Uint8Array | null;
}

export function isAllowedMetadataHost(rawUrl: string): boolean {
  try {
    const url = new URL(rawUrl);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return false;
    if (url.username || url.password) return false;
    const host = url.hostname.toLowerCase().replace(/\.$/, '');
    return ALLOWED_HOST_SUFFIXES.some((suffix) => host === suffix || host.endsWith(`.${suffix}`));
  } catch {
    return false;
  }
}

async function readCapped(res: Response, maxBytes: number, allowPartial: boolean): Promise<Uint8Array | null> {
  const declared = Number(res.headers.get('content-length') ?? '');
  if (!allowPartial && Number.isFinite(declared) && declared > maxBytes) return null;
  if (!res.body) {
    const buf = new Uint8Array(await res.arrayBuffer());
    if (buf.byteLength > maxBytes) return allowPartial ? buf.slice(0, maxBytes) : null;
    return buf;
  }
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  let truncated = false;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      if (total + value.byteLength > maxBytes) {
        if (!allowPartial) {
          await reader.cancel();
          return null;
        }
        chunks.push(value.slice(0, maxBytes - total));
        total = maxBytes;
        truncated = true;
        await reader.cancel();
        break;
      }
      chunks.push(value);
      total += value.byteLength;
    }
  } finally {
    if (!truncated) reader.releaseLock();
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

/** Tải một URL trong danh sách tên miền cho phép, tự đi theo chuyển hướng (cũng phải trong danh sách) */
async function fetchAllowed(
  rawUrl: string,
  init: {
    userAgent?: string;
    accept?: string;
    /** Trả true để dừng ở một địa chỉ chuyển hướng mà không tải trang đó (res = null) */
    stopAtRedirect?: (nextUrl: string) => boolean;
  } = {}
): Promise<{ res: Response | null; finalUrl: string } | null> {
  let current = rawUrl;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    if (!isAllowedMetadataHost(current)) return null;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    let res: Response;
    try {
      res = await fetch(current, {
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent': init.userAgent ?? BROWSER_UA,
          Accept: init.accept ?? '*/*',
          'Accept-Language': 'vi-VN,vi;q=0.9,en;q=0.8'
        }
      });
    } catch {
      clearTimeout(timer);
      return null;
    }
    clearTimeout(timer);
    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location');
      await res.body?.cancel().catch(() => undefined);
      if (!location) return null;
      current = new URL(location, current).toString();
      if (init.stopAtRedirect?.(current)) return { res: null, finalUrl: current };
      continue;
    }
    return { res, finalUrl: current };
  }
  return null;
}

async function fetchJson<T>(url: string): Promise<T | null> {
  const got = await fetchAllowed(url, { accept: 'application/json' });
  if (!got?.res?.ok) return null;
  const bytes = await readCapped(got.res, MAX_JSON_BYTES, false).catch(() => null);
  if (!bytes) return null;
  try {
    return JSON.parse(new TextDecoder().decode(bytes)) as T;
  } catch {
    return null;
  }
}

/** Tải ảnh bìa về (≤ 400 KB, chỉ nhận jpeg/png/webp theo byte đầu file) */
export async function downloadThumbnail(url: string | null | undefined): Promise<Uint8Array | null> {
  if (!url) return null;
  const got = await fetchAllowed(url, { accept: 'image/jpeg,image/png,image/webp,image/*;q=0.5' });
  if (!got?.res?.ok) return null;
  const bytes = await readCapped(got.res, MAX_LINK_THUMBNAIL_BYTES, false).catch(() => null);
  if (!bytes || !sniffLinkThumbnailMime(bytes)) return null;
  return bytes;
}

/** Đi theo link rút gọn (vt.tiktok.com, fb.watch, facebook.com/share/…, t.co, pin.it…) để lấy link thật */
export async function resolveShortLink(parsed: ParsedSocialLink): Promise<ParsedSocialLink> {
  if (!parsed.needsResolve) return parsed;
  const allowCrossPlatform = parsed.platform === 'x' && parsed.canonicalKey.startsWith('xshort:');
  const isResolvedTarget = (url: string) => {
    const next = parseSocialLink(url);
    if (!next || next.needsResolve || next.kind === 'page') return false;
    return allowCrossPlatform ? true : next.platform === parsed.platform;
  };
  const got = await fetchAllowed(parsed.cleanUrl, {
    userAgent:
      parsed.platform === 'facebook' || parsed.platform === 'instagram'
        ? FACEBOOK_CRAWLER_UA
        : BROWSER_UA,
    accept: 'text/html',
    // Dừng ngay khi chuyển hướng đã trỏ tới link bài thật, không cần tải trang đích
    stopAtRedirect: isResolvedTarget
  });
  if (!got) return parsed;
  await got.res?.body?.cancel().catch(() => undefined);
  if (/\/login|checkpoint/i.test(new URL(got.finalUrl).pathname)) return parsed;
  const reparsed = parseSocialLink(got.finalUrl);
  if (!reparsed || reparsed.needsResolve) return parsed;
  if (!allowCrossPlatform && reparsed.platform !== parsed.platform) return parsed;
  return reparsed;
}

const HTML_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' '
};

export function decodeHtmlEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, entity: string) => {
    if (entity[0] === '#') {
      const code = entity[1]?.toLowerCase() === 'x' ? parseInt(entity.slice(2), 16) : parseInt(entity.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : match;
    }
    return HTML_ENTITIES[entity.toLowerCase()] ?? match;
  });
}

/** Đọc thẻ <meta property="og:..."> trong HTML (không phụ thuộc thứ tự thuộc tính) */
export function readOpenGraph(html: string): Record<string, string> {
  const result: Record<string, string> = {};
  const metaTags = html.match(/<meta\s[^>]*>/gi) ?? [];
  for (const tag of metaTags) {
    const key = tag.match(/\b(?:property|name)\s*=\s*["']([^"']+)["']/i)?.[1]?.toLowerCase();
    const value = tag.match(/\bcontent\s*=\s*"([^"]*)"/i)?.[1] ?? tag.match(/\bcontent\s*=\s*'([^']*)'/i)?.[1];
    if (!key || value === undefined) continue;
    if (!(key in result)) result[key] = decodeHtmlEntities(value).trim();
  }
  return result;
}

/** Tải trang bằng User-Agent của trình thu thập (nền tảng trả thẻ og:* cho bot xem trước link) */
async function fetchOpenGraph(url: string): Promise<Record<string, string>> {
  const got = await fetchAllowed(url, { userAgent: FACEBOOK_CRAWLER_UA, accept: 'text/html' });
  if (!got?.res?.ok) {
    await got?.res?.body?.cancel().catch(() => undefined);
    return {};
  }
  const res = got.res;
  const bytes = await readCapped(res, MAX_HTML_BYTES, true).catch(() => null);
  return bytes ? readOpenGraph(new TextDecoder('utf-8', { fatal: false }).decode(bytes)) : {};
}

/** Bỏ phần thừa Facebook gắn vào tiêu đề: "2,8 triệu lượt xem · 1,3K cảm xúc | … | Facebook" */
export function cleanFacebookTitle(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const parts = raw
    .split('|')
    .map((part) => part.trim())
    .filter(Boolean)
    .filter((part) => !/^facebook$/i.test(part))
    .filter((part) => !/(lượt xem|views|cảm xúc|reactions|bình luận|comments|lượt chia sẻ|shares)/i.test(part));
  return parts.length > 0 ? parts.join(' | ') : null;
}

function cleanText(text: string | null | undefined, max = 200): string | null {
  if (!text) return null;
  const compact = text.replace(/\s+/g, ' ').trim();
  if (!compact) return null;
  return compact.length > max ? `${compact.slice(0, max - 1)}…` : compact;
}

interface OEmbedResponse {
  title?: string;
  author_name?: string;
  author_unique_id?: string;
  thumbnail_url?: string;
}

async function youtubeMetadata(parsed: ParsedSocialLink): Promise<LinkMetadataResult> {
  const oembed = await fetchJson<OEmbedResponse>(
    `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(parsed.cleanUrl)}`
  );
  const remoteThumbnailUrl =
    parsed.kind !== 'playlist' && parsed.externalId
      ? youtubeThumbnailUrl(parsed.externalId)
      : oembed?.thumbnail_url && isAllowedMetadataHost(oembed.thumbnail_url)
        ? oembed.thumbnail_url
        : null;
  return {
    parsed,
    title: cleanText(oembed?.title),
    authorName: cleanText(oembed?.author_name, 120),
    remoteThumbnailUrl,
    thumbnailBytes: null
  };
}

async function tiktokMetadata(parsed: ParsedSocialLink): Promise<LinkMetadataResult> {
  const oembed = await fetchJson<OEmbedResponse>(
    `https://www.tiktok.com/oembed?url=${encodeURIComponent(parsed.cleanUrl)}`
  );
  const author =
    oembed?.author_unique_id ? `@${oembed.author_unique_id}` : cleanText(oembed?.author_name, 120) ?? parsed.authorHint;
  // Thẻ chia sẻ của trang video là ảnh ngang 1200×630, vừa khung 16:9 hơn ảnh dọc của oEmbed
  const og = parsed.kind === 'page' ? {} : await fetchOpenGraph(parsed.cleanUrl);
  const thumbnailBytes =
    (await downloadThumbnail(og['og:image'])) ?? (await downloadThumbnail(oembed?.thumbnail_url));
  return {
    parsed,
    title: cleanText(oembed?.title),
    authorName: author,
    remoteThumbnailUrl: null,
    thumbnailBytes
  };
}

async function facebookMetadata(parsed: ParsedSocialLink): Promise<LinkMetadataResult> {
  const og = await fetchOpenGraph(parsed.cleanUrl);
  const rawTitle = og['og:title'] ?? null;
  // Trang đăng nhập Facebook trả og:title chung chung, không phải nội dung bài
  const isLoginWall = !rawTitle || /^(facebook|log in|đăng nhập)/i.test(rawTitle);
  if (isLoginWall) {
    return { parsed, title: null, authorName: null, remoteThumbnailUrl: null, thumbnailBytes: null };
  }
  const titleFromHeader = cleanFacebookTitle(rawTitle);
  const description = cleanText(og['og:description']);
  // Bài đăng: og:description là nội dung bài, og:title thường là tên trang → dùng làm tác giả
  const title = description ?? cleanText(titleFromHeader);
  const authorName = description && titleFromHeader && titleFromHeader !== description ? cleanText(titleFromHeader, 120) : null;
  const thumbnailBytes = await downloadThumbnail(og['og:image']);
  return { parsed, title, authorName, remoteThumbnailUrl: null, thumbnailBytes };
}

interface VxTwitterResponse {
  text?: string;
  user_name?: string;
  user_screen_name?: string;
  media_extended?: Array<{
    type?: string;
    url?: string;
    thumbnail_url?: string;
  }>;
}

interface RedditListingResponse {
  data?: {
    children?: Array<{
      data?: {
        title?: string;
        subreddit_name_prefixed?: string;
        author?: string;
        thumbnail?: string;
        preview?: {
          images?: Array<{
            source?: { url?: string };
          }>;
        };
      };
    }>;
  };
}

async function instagramMetadata(parsed: ParsedSocialLink): Promise<LinkMetadataResult> {
  const og = await fetchOpenGraph(parsed.cleanUrl);
  const rawTitle = og['og:title'] ?? null;
  const rawDesc = og['og:description'] ?? null;
  const isLoginWall = (!rawTitle && !rawDesc) || (/^(instagram|log in|đăng nhập)$/i.test(rawTitle ?? '') && !rawDesc);
  if (isLoginWall) {
    return { parsed, title: null, authorName: parsed.authorHint, remoteThumbnailUrl: null, thumbnailBytes: null };
  }
  // VD: `User (@handle) on Instagram: "Caption..."`
  const authorMatch = rawTitle?.match(/\(@([A-Za-z0-9_.]+)\)/) ?? rawDesc?.match(/- ([A-Za-z0-9_.]+) on /i);
  const authorName = authorMatch?.[1] ? `@${authorMatch[1]}` : parsed.authorHint;
  const quoted = rawTitle?.match(/:\s*["“](.+?)["”]\s*$/)?.[1] ?? rawDesc?.match(/:\s*["“](.+?)["”]\s*$/)?.[1];
  const cleanedTitle = cleanText(
    quoted ??
      rawDesc?.replace(/^[\d.,KMB]+\s+likes?,\s+[\d.,KMB]+\s+comments?\s*[-–]\s*[^:]+:\s*/i, '') ??
      rawTitle?.replace(/\s*[•·|]\s*Instagram\s*$/i, '')
  );
  const thumbnailBytes = await downloadThumbnail(og['og:image']);
  return {
    parsed,
    title: cleanedTitle,
    authorName: cleanText(authorName, 120),
    remoteThumbnailUrl: null,
    thumbnailBytes
  };
}

async function threadsMetadata(parsed: ParsedSocialLink): Promise<LinkMetadataResult> {
  const og = await fetchOpenGraph(parsed.cleanUrl);
  const rawTitle = og['og:title'] ?? null;
  const rawDesc = og['og:description'] ?? null;
  const authorMatch = rawTitle?.match(/\(@([A-Za-z0-9_.]+)\)/);
  const authorName = authorMatch?.[1] ? `@${authorMatch[1]}` : parsed.authorHint;
  const title = cleanText(
    rawDesc ?? rawTitle?.replace(/\s*\(@[^)]+\)\s*on Threads\s*$/i, '').replace(/\s*[•·|]\s*Threads\s*$/i, '')
  );
  const thumbnailBytes = await downloadThumbnail(og['og:image']);
  return {
    parsed,
    title,
    authorName: cleanText(authorName, 120),
    remoteThumbnailUrl: null,
    thumbnailBytes
  };
}

async function xMetadata(parsed: ParsedSocialLink): Promise<LinkMetadataResult> {
  if (parsed.externalId) {
    const vx = await fetchJson<VxTwitterResponse>(
      `https://api.vxtwitter.com/Twitter/status/${parsed.externalId}`
    );
    if (vx && (vx.text || vx.user_screen_name || vx.media_extended?.length)) {
      const thumbUrl = vx.media_extended?.[0]?.thumbnail_url ?? vx.media_extended?.[0]?.url ?? null;
      const thumbnailBytes = await downloadThumbnail(thumbUrl);
      const author = vx.user_screen_name
        ? `@${vx.user_screen_name}`
        : cleanText(vx.user_name, 120) ?? parsed.authorHint;
      return {
        parsed,
        title: cleanText(vx.text),
        authorName: author,
        remoteThumbnailUrl: null,
        thumbnailBytes
      };
    }
  }
  const oembed = await fetchJson<OEmbedResponse>(
    `https://publish.twitter.com/oembed?omit_script=true&url=${encodeURIComponent(parsed.cleanUrl)}`
  );
  return {
    parsed,
    title: cleanText(oembed?.title),
    authorName: cleanText(oembed?.author_name, 120) ?? parsed.authorHint,
    remoteThumbnailUrl: null,
    thumbnailBytes: null
  };
}

async function redditMetadata(parsed: ParsedSocialLink): Promise<LinkMetadataResult> {
  if (parsed.externalId) {
    const got = await fetchAllowed(
      `https://www.reddit.com/by_id/t3_${parsed.externalId}.json?raw_json=1`,
      { userAgent: 'NhipDailyHub/1.0 (+https://hub.tranngochung.id.vn)', accept: 'application/json' }
    );
    if (got?.res?.ok) {
      const bytes = await readCapped(got.res, MAX_JSON_BYTES, false).catch(() => null);
      if (bytes) {
        try {
          const listing = JSON.parse(new TextDecoder().decode(bytes)) as RedditListingResponse;
          const post = listing.data?.children?.[0]?.data;
          if (post?.title) {
            const previewUrl = post.preview?.images?.[0]?.source?.url;
            const thumbCandidate =
              previewUrl ??
              (post.thumbnail && post.thumbnail.startsWith('http') ? post.thumbnail : null);
            const thumbnailBytes = await downloadThumbnail(thumbCandidate);
            return {
              parsed,
              title: cleanText(post.title),
              authorName: cleanText(post.subreddit_name_prefixed ?? parsed.authorHint, 120),
              remoteThumbnailUrl: null,
              thumbnailBytes
            };
          }
        } catch {
          // fallback sang OpenGraph bên dưới
        }
      }
    }
  }
  const og = await fetchOpenGraph(parsed.cleanUrl);
  const thumbnailBytes = await downloadThumbnail(og['og:image']);
  return {
    parsed,
    title: cleanText(og['og:title']?.replace(/\s*:\s*r\/\w+\s*$/i, '')),
    authorName: parsed.authorHint,
    remoteThumbnailUrl: null,
    thumbnailBytes
  };
}

async function pinterestMetadata(parsed: ParsedSocialLink): Promise<LinkMetadataResult> {
  const og = await fetchOpenGraph(parsed.cleanUrl);
  const rawTitle = og['og:title']?.replace(/\s*[|–-]\s*Pinterest\s*$/i, '') ?? null;
  const title = cleanText(rawTitle && !/^pinterest$/i.test(rawTitle) ? rawTitle : og['og:description']);
  const thumbnailBytes = await downloadThumbnail(og['og:image']);
  return {
    parsed,
    title,
    authorName: parsed.authorHint,
    remoteThumbnailUrl: null,
    thumbnailBytes
  };
}

export async function fetchLinkMetadata(input: ParsedSocialLink): Promise<LinkMetadataResult> {
  const parsed = await resolveShortLink(input);
  try {
    if (parsed.platform === 'youtube') return await youtubeMetadata(parsed);
    if (parsed.platform === 'tiktok') return await tiktokMetadata(parsed);
    if (parsed.platform === 'facebook') return await facebookMetadata(parsed);
    if (parsed.platform === 'instagram') return await instagramMetadata(parsed);
    if (parsed.platform === 'threads') return await threadsMetadata(parsed);
    if (parsed.platform === 'x') return await xMetadata(parsed);
    if (parsed.platform === 'reddit') return await redditMetadata(parsed);
    if (parsed.platform === 'pinterest') return await pinterestMetadata(parsed);
  } catch {
    // Nền tảng lỗi hoặc đổi định dạng: vẫn lưu link với tên tạm
  }
  return {
    parsed,
    title: null,
    authorName: parsed.authorHint,
    remoteThumbnailUrl: null,
    thumbnailBytes: null
  };
}
