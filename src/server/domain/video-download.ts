import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { promisify } from 'node:util';
import {
  SAVED_LINK_PLATFORM_LABEL,
  parseSocialLink,
  type ParsedSocialLink
} from '../../shared/link-parse';
import type { PreparedVideoDownload, SavedLinkPlatform } from '../../shared/types';
import { assertSafePublicHttpsUrl } from '../privacy/safe-fetch';
import { decodeHtmlEntities, readOpenGraph, resolveShortLink } from './link-metadata';

const execFileAsync = promisify(execFile);

export const MAX_VIDEO_BYTES = 150 * 1024 * 1024; // 150 MiB
const TICKET_TTL_MS = 10 * 60 * 1000; // 10 phút
const MAX_ACTIVE_TICKETS = 30;
const YTDLP_TIMEOUT_MS = 60_000;
const DIRECT_TIMEOUT_MS = 10_000;
const MAX_DIRECT_HTML_BYTES = 1024 * 1024; // 1 MiB
const TEMP_VIDEO_DIR = path.resolve(process.cwd(), '.scratch', 'video-downloads');

const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const MOBILE_UA =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';

interface FileTicketEntry {
  kind: 'file';
  filePath: string;
  fileName: string;
  title: string;
  platform: SavedLinkPlatform;
  sizeBytes: number;
  expiresAt: number;
}

interface RemoteTicketEntry {
  kind: 'remote';
  remoteUrl: string;
  requestHeaders: Record<string, string>;
  fileName: string;
  title: string;
  platform: SavedLinkPlatform;
  sizeBytes: number | null;
  expiresAt: number;
}

type VideoTicketEntry = FileTicketEntry | RemoteTicketEntry;

export type YtDlpRunner = (args: {
  url: string;
  outputPath: string;
}) => Promise<{ ok: true; title?: string; sizeBytes: number } | { ok: false; reason: string }>;

const ticketStore = new Map<string, VideoTicketEntry>();
let cachedYtDlpBin: string | null | undefined;
let testYtDlpRunner: YtDlpRunner | null | undefined;

/** Hook dành riêng cho Vitest để giả lập hoặc tắt yt-dlp */
export function setYtDlpRunnerForTests(runner: YtDlpRunner | null | undefined): void {
  testYtDlpRunner = runner;
}

export function clearVideoTicketsForTests(): void {
  for (const entry of ticketStore.values()) {
    if (entry.kind === 'file') {
      void fsp.unlink(entry.filePath).catch(() => undefined);
    }
  }
  ticketStore.clear();
}

function purgeExpiredTickets(): void {
  const now = Date.now();
  for (const [key, entry] of ticketStore.entries()) {
    if (entry.expiresAt <= now) {
      ticketStore.delete(key);
      if (entry.kind === 'file') {
        void fsp.unlink(entry.filePath).catch(() => undefined);
      }
    }
  }
  while (ticketStore.size > MAX_ACTIVE_TICKETS) {
    const oldestKey = ticketStore.keys().next().value;
    if (!oldestKey) break;
    const entry = ticketStore.get(oldestKey);
    ticketStore.delete(oldestKey);
    if (entry?.kind === 'file') {
      void fsp.unlink(entry.filePath).catch(() => undefined);
    }
  }
}

const cleanupTimer = setInterval(purgeExpiredTickets, 60_000);
cleanupTimer.unref?.();

function sanitizeFileSlug(raw: string): string {
  const ascii = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/[^A-Za-z0-9_-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 64);
  return ascii || 'video';
}

function buildVideoFileName(platform: SavedLinkPlatform, titleHint: string, externalId: string | null): string {
  const base = sanitizeFileSlug(titleHint || externalId || platform);
  const stamp = externalId ? sanitizeFileSlug(externalId).slice(0, 16) : randomBytes(3).toString('hex');
  return `nhip-${platform}-${base}-${stamp}.mp4`;
}

async function detectYtDlpBin(): Promise<string | null> {
  if (cachedYtDlpBin !== undefined) return cachedYtDlpBin;
  const candidates = [
    process.env.YT_DLP_PATH?.trim(),
    process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp',
    'yt-dlp'
  ].filter((x): x is string => Boolean(x));

  for (const bin of candidates) {
    try {
      await execFileAsync(bin, ['--version'], { timeout: 5000, windowsHide: true });
      cachedYtDlpBin = bin;
      return bin;
    } catch {
      // thử ứng viên tiếp theo
    }
  }
  cachedYtDlpBin = null;
  return null;
}

async function runRealYtDlp(url: string, outputPath: string): Promise<{ ok: true; sizeBytes: number } | { ok: false; reason: string }> {
  const bin = await detectYtDlpBin();
  if (!bin) return { ok: false, reason: 'YTDLP_NOT_INSTALLED' };

  await fsp.mkdir(path.dirname(outputPath), { recursive: true });
  const args = [
    '--no-playlist',
    '--no-exec',
    '--no-warnings',
    '--socket-timeout',
    '12',
    '--max-filesize',
    '150M',
    '-f',
    'best[ext=mp4][vcodec!=none][acodec!=none][filesize<150M]/best[ext=mp4][vcodec!=none][acodec!=none]/best[ext=mp4]/best',
    '--merge-output-format',
    'mp4',
    '-o',
    outputPath,
    '--',
    url
  ];

  try {
    await execFileAsync(bin, args, { timeout: YTDLP_TIMEOUT_MS, windowsHide: true, maxBuffer: 2 * 1024 * 1024 });
    const stat = await fsp.stat(outputPath).catch(() => null);
    if (!stat || !stat.isFile() || stat.size <= 0) {
      await fsp.unlink(outputPath).catch(() => undefined);
      return { ok: false, reason: 'YTDLP_NO_OUTPUT' };
    }
    if (stat.size > MAX_VIDEO_BYTES) {
      await fsp.unlink(outputPath).catch(() => undefined);
      return { ok: false, reason: 'VIDEO_TOO_LARGE' };
    }
    return { ok: true, sizeBytes: stat.size };
  } catch (err) {
    await fsp.unlink(outputPath).catch(() => undefined);
    const msg = err instanceof Error ? err.message : String(err);
    if (/Sign in|login|private|confirm your age/i.test(msg)) {
      return { ok: false, reason: 'LOGIN_REQUIRED' };
    }
    if (/File is larger than max-filesize/i.test(msg)) {
      return { ok: false, reason: 'VIDEO_TOO_LARGE' };
    }
    return { ok: false, reason: 'YTDLP_FAILED' };
  }
}

const MAX_REDIRECT_HOPS = 5;
const ORPHAN_FILE_MAX_AGE_MS = 30 * 60 * 1000;
let lastOrphanCleanupMs = 0;

/** Dọn file tạm .mp4/.part mồ côi quá 30 phút trong .scratch/video-downloads */
export async function cleanupOrphanVideoDownloads(): Promise<void> {
  const now = Date.now();
  if (now - lastOrphanCleanupMs < 5 * 60 * 1000) return;
  lastOrphanCleanupMs = now;
  try {
    const entries = await fsp.readdir(TEMP_VIDEO_DIR);
    for (const name of entries) {
      const fullPath = path.join(TEMP_VIDEO_DIR, name);
      const stat = await fsp.stat(fullPath).catch(() => null);
      if (stat && stat.isFile() && now - stat.mtimeMs > ORPHAN_FILE_MAX_AGE_MS) {
        await fsp.unlink(fullPath).catch(() => undefined);
      }
    }
  } catch {
    // thư mục chưa tồn tại
  }
}

/** Chặn SSRF qua chuyển hướng 301/302: xác thực từng chặng URL trước khi đi tiếp */
async function fetchWithSafeRedirects(
  rawUrl: string,
  init: Omit<RequestInit, 'redirect'>
): Promise<{ response: Response; finalUrl: string; cookies: string } | null> {
  let currentUrl = rawUrl;
  const collectedCookies: string[] = [];

  for (let hop = 0; hop <= MAX_REDIRECT_HOPS; hop++) {
    const safeUrl = await assertSafePublicHttpsUrl(currentUrl);
    if (!safeUrl) return null;

    const res = await fetch(safeUrl, {
      ...init,
      redirect: 'manual'
    });

    const rawCookies = res.headers.getSetCookie?.() ?? [];
    for (const entry of rawCookies) {
      const pair = entry.split(';')[0]?.trim();
      if (pair) collectedCookies.push(pair);
    }

    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location');
      await res.body?.cancel().catch(() => undefined);
      if (!loc) return null;
      try {
        currentUrl = new URL(loc, safeUrl).toString();
      } catch {
        return null;
      }
      continue;
    }

    return {
      response: res,
      finalUrl: safeUrl,
      cookies: collectedCookies.join('; ')
    };
  }
  return null;
}

async function fetchDirectText(
  rawUrl: string,
  headers: Record<string, string>
): Promise<{ text: string; cookies: string; finalUrl: string } | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), DIRECT_TIMEOUT_MS);
  try {
    const fetched = await fetchWithSafeRedirects(rawUrl, {
      signal: controller.signal,
      headers
    });
    if (!fetched || !fetched.response.ok) return null;
    const buf = new Uint8Array(await fetched.response.arrayBuffer());
    const capped = buf.byteLength > MAX_DIRECT_HTML_BYTES ? buf.slice(0, MAX_DIRECT_HTML_BYTES) : buf;
    return {
      text: new TextDecoder('utf-8', { fatal: false }).decode(capped),
      cookies: fetched.cookies,
      finalUrl: fetched.finalUrl
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function unescapeJsonUrl(raw: string): string {
  return decodeHtmlEntities(
    raw
      .replace(/\\u002F/gi, '/')
      .replace(/\\u0026/gi, '&')
      .replace(/\\\//g, '/')
      .trim()
  );
}

interface DirectExtractResult {
  remoteUrl: string;
  requestHeaders: Record<string, string>;
  title?: string;
}

async function extractDirectMp4(parsed: ParsedSocialLink): Promise<DirectExtractResult | null> {
  // 1. X / Twitter qua API công khai vxtwitter
  if (parsed.platform === 'x' && parsed.externalId) {
    const res = await fetchDirectText(
      `https://api.vxtwitter.com/Twitter/status/${parsed.externalId}`,
      { 'User-Agent': BROWSER_UA, Accept: 'application/json' }
    );
    if (res) {
      try {
        const json = JSON.parse(res.text) as {
          text?: string;
          media_extended?: Array<{ type?: string; url?: string }>;
        };
        const media = json.media_extended?.find(
          (m) => (m.type === 'video' || m.type === 'gif') && typeof m.url === 'string' && m.url.startsWith('https://')
        );
        if (media?.url) {
          const safeMedia = await assertSafePublicHttpsUrl(media.url);
          if (safeMedia) {
            return {
              remoteUrl: safeMedia,
              requestHeaders: { 'User-Agent': BROWSER_UA },
              title: json.text?.slice(0, 120)
            };
          }
        }
      } catch {
        // bỏ qua lỗi JSON
      }
    }
  }

  // 2. Reddit video công khai
  if (parsed.platform === 'reddit' && parsed.externalId) {
    const res = await fetchDirectText(
      `https://www.reddit.com/by_id/t3_${parsed.externalId}.json?raw_json=1`,
      { 'User-Agent': 'NhipDailyHub/1.0 (+https://hub.tranngochung.id.vn)', Accept: 'application/json' }
    );
    if (res) {
      try {
        const listing = JSON.parse(res.text) as {
          data?: {
            children?: Array<{
              data?: {
                title?: string;
                secure_media?: { reddit_video?: { fallback_url?: string } };
                preview?: { reddit_video_preview?: { fallback_url?: string } };
              };
            }>;
          };
        };
        const post = listing.data?.children?.[0]?.data;
        const mp4 =
          post?.secure_media?.reddit_video?.fallback_url ??
          post?.preview?.reddit_video_preview?.fallback_url;
        if (mp4) {
          const safeMedia = await assertSafePublicHttpsUrl(mp4);
          if (safeMedia) {
            return {
              remoteUrl: safeMedia,
              requestHeaders: { 'User-Agent': BROWSER_UA },
              title: post?.title?.slice(0, 120)
            };
          }
        }
      } catch {
        // bỏ qua
      }
    }
  }

  // 3. TikTok trang web công khai
  if (parsed.platform === 'tiktok') {
    const res = await fetchDirectText(parsed.cleanUrl, {
      'User-Agent': BROWSER_UA,
      Accept: 'text/html,application/xhtml+xml',
      'Accept-Language': 'vi-VN,vi;q=0.9,en;q=0.8'
    });
    if (res) {
      const playMatch =
        res.text.match(/"playAddr"\s*:\s*"(https?:[^"]+)"/) ??
        res.text.match(/"downloadAddr"\s*:\s*"(https?:[^"]+)"/);
      const og = readOpenGraph(res.text);
      const rawMedia = playMatch?.[1] ? unescapeJsonUrl(playMatch[1]) : (og['og:video:secure_url'] ?? og['og:video']);
      if (rawMedia) {
        const safeMedia = await assertSafePublicHttpsUrl(rawMedia);
        if (safeMedia) {
          const headers: Record<string, string> = {
            'User-Agent': BROWSER_UA,
            Referer: 'https://www.tiktok.com/'
          };
          if (res.cookies) headers.Cookie = res.cookies;
          return {
            remoteUrl: safeMedia,
            requestHeaders: headers,
            title: og['og:title']?.slice(0, 120)
          };
        }
      }
    }
  }

  // 4. Facebook Reels / Watch / Video công khai
  if (parsed.platform === 'facebook') {
    const res = await fetchDirectText(parsed.cleanUrl, {
      'User-Agent': MOBILE_UA,
      Accept: 'text/html,application/xhtml+xml',
      'Accept-Language': 'vi-VN,vi;q=0.9,en;q=0.8'
    });
    if (res) {
      const fbMatch =
        res.text.match(/"browser_native_hd_url"\s*:\s*"(https?:[^"]+)"/) ??
        res.text.match(/"playable_url_quality_hd"\s*:\s*"(https?:[^"]+)"/) ??
        res.text.match(/"browser_native_sd_url"\s*:\s*"(https?:[^"]+)"/) ??
        res.text.match(/"playable_url"\s*:\s*"(https?:[^"]+)"/);
      const og = readOpenGraph(res.text);
      const rawMedia = fbMatch?.[1] ? unescapeJsonUrl(fbMatch[1]) : (og['og:video:secure_url'] ?? og['og:video']);
      if (rawMedia) {
        const safeMedia = await assertSafePublicHttpsUrl(rawMedia);
        if (safeMedia) {
          return {
            remoteUrl: safeMedia,
            requestHeaders: { 'User-Agent': MOBILE_UA },
            title: og['og:title']?.slice(0, 120)
          };
        }
      }
    }
  }

  // 5. Instagram Reels / Post công khai (qua embed captioned)
  if (parsed.platform === 'instagram' && parsed.externalId) {
    const embedUrl = `https://www.instagram.com/p/${parsed.externalId}/embed/captioned/`;
    const res = await fetchDirectText(embedUrl, {
      'User-Agent': BROWSER_UA,
      Accept: 'text/html,application/xhtml+xml'
    });
    if (res) {
      const igMatch = res.text.match(/"video_url"\s*:\s*"(https?:[^"]+)"/);
      const og = readOpenGraph(res.text);
      const rawMedia = igMatch?.[1] ? unescapeJsonUrl(igMatch[1]) : (og['og:video:secure_url'] ?? og['og:video']);
      if (rawMedia) {
        const safeMedia = await assertSafePublicHttpsUrl(rawMedia);
        if (safeMedia) {
          return {
            remoteUrl: safeMedia,
            requestHeaders: { 'User-Agent': BROWSER_UA, Referer: 'https://www.instagram.com/' },
            title: og['og:title']?.slice(0, 120)
          };
        }
      }
    }
  }

  // 6. Threads & Pinterest OpenGraph / video pin
  if (parsed.platform === 'threads' || parsed.platform === 'pinterest') {
    const res = await fetchDirectText(parsed.cleanUrl, {
      'User-Agent': BROWSER_UA,
      Accept: 'text/html,application/xhtml+xml'
    });
    if (res) {
      const og = readOpenGraph(res.text);
      const pinMp4 =
        parsed.platform === 'pinterest'
          ? res.text.match(/https:\/\/v\d*\.pinimg\.com\/videos\/[^\s"'<>]+\.mp4/i)?.[0]
          : null;
      const rawMedia = og['og:video:secure_url'] ?? og['og:video'] ?? pinMp4;
      if (rawMedia) {
        const safeMedia = await assertSafePublicHttpsUrl(unescapeJsonUrl(rawMedia));
        if (safeMedia) {
          return {
            remoteUrl: safeMedia,
            requestHeaders: { 'User-Agent': BROWSER_UA },
            title: og['og:title']?.slice(0, 120)
          };
        }
      }
    }
  }

  return null;
}

export type PrepareVideoResult =
  | PreparedVideoDownload
  | { ok: false; status: 400 | 422; error: string; message: string };

/**
 * Chuẩn bị luồng tải video (.mp4) theo chiến lược 2 tầng:
 * - Tầng 1: yt-dlp qua execFile (ổn định đa nền tảng, hỗ trợ YouTube/TikTok/FB/IG/Threads/X/Reddit/Pinterest)
 * - Tầng 2: Bộ giải mã Node.js thuần khi máy chủ chưa có yt-dlp hoặc tầng 1 thất bại
 */
export async function prepareVideoDownload(input: {
  url: string;
  titleHint?: string;
}): Promise<PrepareVideoResult> {
  purgeExpiredTickets();

  const initialParsed = parseSocialLink(input.url);
  if (!initialParsed) {
    return {
      ok: false,
      status: 400,
      error: 'INVALID_VIDEO_URL',
      message: 'Đường dẫn không hợp lệ. Hãy dán link bắt đầu bằng https://'
    };
  }

  const initialSafe = await assertSafePublicHttpsUrl(initialParsed.cleanUrl);
  if (!initialSafe) {
    return {
      ok: false,
      status: 400,
      error: 'INVALID_VIDEO_URL',
      message: 'Đường dẫn không an toàn hoặc thuộc mạng nội bộ nên không thể tải.'
    };
  }

  const resolved = await resolveShortLink(initialParsed);
  const safeTargetUrl = await assertSafePublicHttpsUrl(resolved.cleanUrl);
  if (!safeTargetUrl) {
    return {
      ok: false,
      status: 400,
      error: 'INVALID_VIDEO_URL',
      message: 'Địa chỉ đích của link rút gọn không hợp lệ.'
    };
  }

  const ticket = randomBytes(32).toString('hex');
  const displayTitle =
    input.titleHint?.trim().slice(0, 160) ||
    `Video ${SAVED_LINK_PLATFORM_LABEL[resolved.platform]}`;
  const fileName = buildVideoFileName(resolved.platform, displayTitle, resolved.externalId);
  const expiresAt = Date.now() + TICKET_TTL_MS;

  // Tầng 1: yt-dlp (hoặc mock runner trong test)
  const outFilePath = path.join(TEMP_VIDEO_DIR, `vid-${ticket}.mp4`);
  let ytdlpReason: string | null = null;

  if (testYtDlpRunner !== undefined) {
    if (testYtDlpRunner !== null) {
      const mocked = await testYtDlpRunner({ url: safeTargetUrl, outputPath: outFilePath });
      if (mocked.ok) {
        ticketStore.set(ticket, {
          kind: 'file',
          filePath: outFilePath,
          fileName,
          title: mocked.title ?? displayTitle,
          platform: resolved.platform,
          sizeBytes: mocked.sizeBytes,
          expiresAt
        });
        return {
          ok: true,
          downloadUrl: `/api/video/stream/${ticket}`,
          fileName,
          title: mocked.title ?? displayTitle,
          platform: resolved.platform,
          sizeBytes: mocked.sizeBytes,
          engine: 'yt-dlp'
        };
      }
      ytdlpReason = mocked.reason;
    }
  } else {
    const ytdlpRes = await runRealYtDlp(safeTargetUrl, outFilePath);
    if (ytdlpRes.ok) {
      ticketStore.set(ticket, {
        kind: 'file',
        filePath: outFilePath,
        fileName,
        title: displayTitle,
        platform: resolved.platform,
        sizeBytes: ytdlpRes.sizeBytes,
        expiresAt
      });
      return {
        ok: true,
        downloadUrl: `/api/video/stream/${ticket}`,
        fileName,
        title: displayTitle,
        platform: resolved.platform,
        sizeBytes: ytdlpRes.sizeBytes,
        engine: 'yt-dlp'
      };
    }
    ytdlpReason = ytdlpRes.reason;
  }

  if (ytdlpReason === 'VIDEO_TOO_LARGE') {
    return {
      ok: false,
      status: 422,
      error: 'VIDEO_TOO_LARGE',
      message: 'Video vượt quá giới hạn 150 MB để tải trực tiếp. Link vẫn có thể lưu trong Đã lưu.'
    };
  }

  // Tầng 2: Direct Extractor thuần Node.js
  const direct = await extractDirectMp4(resolved);
  if (direct) {
    const finalTitle = direct.title || displayTitle;
    const finalFileName = buildVideoFileName(resolved.platform, finalTitle, resolved.externalId);
    ticketStore.set(ticket, {
      kind: 'remote',
      remoteUrl: direct.remoteUrl,
      requestHeaders: direct.requestHeaders,
      fileName: finalFileName,
      title: finalTitle,
      platform: resolved.platform,
      sizeBytes: null,
      expiresAt
    });
    return {
      ok: true,
      downloadUrl: `/api/video/stream/${ticket}`,
      fileName: finalFileName,
      title: finalTitle,
      platform: resolved.platform,
      sizeBytes: null,
      engine: 'direct'
    };
  }

  if (ytdlpReason === 'LOGIN_REQUIRED') {
    return {
      ok: false,
      status: 422,
      error: 'LOGIN_REQUIRED',
      message:
        'Video này ở chế độ riêng tư hoặc yêu cầu đăng nhập trên nền tảng gốc nên không tải được file .mp4.'
    };
  }

  return {
    ok: false,
    status: 422,
    error: 'VIDEO_UNAVAILABLE',
    message:
      'Không trích xuất được luồng video .mp4 công khai từ link này (có thể bài không có video, bị chặn vùng hoặc máy chủ chưa cài yt-dlp).'
  };
}

function buildContentDisposition(fileName: string): string {
  const safeAscii = fileName.replace(/[^A-Za-z0-9._-]/g, '_');
  return `attachment; filename="${safeAscii}"; filename*=UTF-8''${encodeURIComponent(fileName)}`;
}

/** Phục vụ luồng tải .mp4 qua ticket 256-bit (hỗ trợ Android DownloadManager & Range request) */
export async function streamPreparedVideo(
  ticket: string,
  rangeHeader?: string | null
): Promise<Response> {
  purgeExpiredTickets();
  if (!/^[a-f0-9]{64}$/i.test(ticket)) {
    return new Response(JSON.stringify({ error: 'INVALID_TICKET' }), {
      status: 404,
      headers: { 'Content-Type': 'application/json' }
    });
  }
  const entry = ticketStore.get(ticket);
  if (!entry || entry.expiresAt <= Date.now()) {
    return new Response(JSON.stringify({ error: 'TICKET_EXPIRED', message: 'Link tải đã hết hạn, hãy bấm tải lại.' }), {
      status: 404,
      headers: { 'Content-Type': 'application/json' }
    });
  }

  const baseHeaders: Record<string, string> = {
    'Content-Type': 'video/mp4',
    'Content-Disposition': buildContentDisposition(entry.fileName),
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'private, max-age=300',
    'X-Content-Type-Options': 'nosniff'
  };

  if (entry.kind === 'file') {
    const stat = await fsp.stat(entry.filePath).catch(() => null);
    if (!stat || !stat.isFile()) {
      ticketStore.delete(ticket);
      return new Response(JSON.stringify({ error: 'FILE_EXPIRED' }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' }
      });
    }
    const total = stat.size;
    if (rangeHeader) {
      const m = rangeHeader.match(/^bytes=(\d+)-(\d*)$/i);
      if (m) {
        const start = Number(m[1]);
        const end = m[2] ? Math.min(Number(m[2]), total - 1) : total - 1;
        if (Number.isFinite(start) && Number.isFinite(end) && start >= 0 && start <= end && start < total) {
          const nodeStream = fs.createReadStream(entry.filePath, { start, end });
          const webStream = Readable.toWeb(nodeStream) as unknown as ReadableStream;
          return new Response(webStream, {
            status: 206,
            headers: {
              ...baseHeaders,
              'Content-Range': `bytes ${start}-${end}/${total}`,
              'Content-Length': String(end - start + 1)
            }
          });
        }
      }
    }
    const nodeStream = fs.createReadStream(entry.filePath);
    const webStream = Readable.toWeb(nodeStream) as unknown as ReadableStream;
    return new Response(webStream, {
      status: 200,
      headers: {
        ...baseHeaders,
        'Content-Length': String(total)
      }
    });
  }

  // Remote direct stream với kiểm tra an toàn từng chặng redirect + giới hạn 150 MiB
  void cleanupOrphanVideoDownloads();
  const upstreamHeaders: Record<string, string> = { ...entry.requestHeaders };
  if (rangeHeader) upstreamHeaders.Range = rangeHeader;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30_000);
  let upstream: Response;
  try {
    const fetched = await fetchWithSafeRedirects(entry.remoteUrl, {
      headers: upstreamHeaders,
      signal: controller.signal
    });
    if (!fetched) {
      clearTimeout(timer);
      ticketStore.delete(ticket);
      return new Response(JSON.stringify({ error: 'BLOCKED_UPSTREAM' }), {
        status: 403,
        headers: { 'Content-Type': 'application/json' }
      });
    }
    upstream = fetched.response;
  } catch {
    clearTimeout(timer);
    return new Response(JSON.stringify({ error: 'UPSTREAM_FAILED' }), {
      status: 502,
      headers: { 'Content-Type': 'application/json' }
    });
  }
  clearTimeout(timer);

  if (!upstream.ok && upstream.status !== 206) {
    await upstream.body?.cancel().catch(() => undefined);
    return new Response(JSON.stringify({ error: 'UPSTREAM_UNAVAILABLE' }), {
      status: 502,
      headers: { 'Content-Type': 'application/json' }
    });
  }

  const declaredLen = Number(upstream.headers.get('content-length') ?? '');
  if (Number.isFinite(declaredLen) && declaredLen > MAX_VIDEO_BYTES) {
    await upstream.body?.cancel().catch(() => undefined);
    return new Response(JSON.stringify({ error: 'VIDEO_TOO_LARGE' }), {
      status: 413,
      headers: { 'Content-Type': 'application/json' }
    });
  }

  const responseHeaders: Record<string, string> = { ...baseHeaders };
  const upstreamCt = upstream.headers.get('content-type');
  if (upstreamCt && upstreamCt.startsWith('video/')) {
    responseHeaders['Content-Type'] = upstreamCt;
  }
  if (upstream.headers.get('content-length')) {
    responseHeaders['Content-Length'] = upstream.headers.get('content-length')!;
  }
  if (upstream.headers.get('content-range')) {
    responseHeaders['Content-Range'] = upstream.headers.get('content-range')!;
  }

  if (!upstream.body) {
    const buf = new Uint8Array(await upstream.arrayBuffer());
    if (buf.byteLength > MAX_VIDEO_BYTES) {
      return new Response(JSON.stringify({ error: 'VIDEO_TOO_LARGE' }), {
        status: 413,
        headers: { 'Content-Type': 'application/json' }
      });
    }
    return new Response(buf, { status: upstream.status, headers: responseHeaders });
  }

  let streamed = 0;
  const limiter = new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, ctrl) {
      streamed += chunk.byteLength;
      if (streamed > MAX_VIDEO_BYTES) {
        ctrl.error(new Error('VIDEO_TOO_LARGE'));
        return;
      }
      ctrl.enqueue(chunk);
    }
  });

  return new Response(upstream.body.pipeThrough(limiter), {
    status: upstream.status,
    headers: responseHeaders
  });
}
