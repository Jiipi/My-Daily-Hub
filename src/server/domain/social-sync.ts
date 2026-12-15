import type { Env } from '../env';
import type {
  SocialAccountExtra,
  SocialExtraFeedItem,
  SocialPlatformId
} from '../../shared/types';
import { SOCIAL_PLATFORMS } from '../../shared/social-platforms';
import { sanitizeHttpUrl } from '../../shared/url-safety';
import { parseYoutubeAtomFeed } from './content-engine';

const HUB_UA = 'MyDailyHub/0.3 (+https://hub.tranngochung.id.vn)';
const FETCH_TIMEOUT_MS = 4500;
const MAX_BODY_BYTES = 512 * 1024;

const ALLOWED_SYNC_HOSTS = new Set([
  'api.github.com',
  'github.com',
  'www.youtube.com',
  'youtube.com',
  'www.googleapis.com',
  'www.reddit.com',
  'reddit.com',
  'discord.com',
  'discordapp.com',
  'www.tiktok.com',
  'www.pinterest.com'
]);

export interface SocialSyncResult {
  ok: boolean;
  message: string;
  displayName?: string;
  avatarUrl?: string | null;
  metricPrimary?: number;
  metricSecondary?: number;
  metricTertiary?: number;
  lastPostAt?: string | null;
  extra?: SocialAccountExtra;
}

export function isValidDiscordWebhookUrl(raw: string): boolean {
  return /^https:\/\/(?:discord\.com|discordapp\.com)\/api\/webhooks\/\d+\/[A-Za-z0-9_.-]+$/i.test(
    raw.trim()
  );
}

export function maskCredentialHint(raw: string): string {
  const clean = raw.trim();
  if (!clean) return '';
  if (isValidDiscordWebhookUrl(clean)) {
    const parts = clean.split('/');
    const id = parts[parts.length - 2] ?? '';
    return `Webhook …${id.slice(-4)}`;
  }
  if (clean.length <= 8) return '••••••••';
  return `${clean.slice(0, 4)}…${clean.slice(-4)}`;
}

async function safeFetchAllowedText(
  rawUrl: string,
  init: RequestInit = {},
  timeoutMs = FETCH_TIMEOUT_MS
): Promise<{ ok: boolean; status: number; text: string } | null> {
  let u: URL;
  try {
    u = new URL(rawUrl);
  } catch {
    return null;
  }
  if (u.protocol !== 'https:') return null;
  if (!ALLOWED_SYNC_HOSTS.has(u.hostname.toLowerCase())) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(u.toString(), {
      ...init,
      signal: controller.signal
    });
    const text = (await res.text()).slice(0, MAX_BODY_BYTES);
    return { ok: res.ok, status: res.status, text };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function safeFetchAllowedJson<T>(
  rawUrl: string,
  init: RequestInit = {},
  timeoutMs = FETCH_TIMEOUT_MS
): Promise<{ ok: boolean; status: number; data: T | null } | null> {
  const res = await safeFetchAllowedText(rawUrl, init, timeoutMs);
  if (!res) return null;
  try {
    return { ok: res.ok, status: res.status, data: JSON.parse(res.text) as T };
  } catch {
    return { ok: res.ok, status: res.status, data: null };
  }
}

// ─── 1. GitHub Sync (Public REST API + Optional PAT) ─────────────────────────
async function syncGithub(handle: string, pat?: string | null): Promise<SocialSyncResult> {
  const cleanUser = handle.trim().replace(/^@/, '').replace(/^https?:\/\/(www\.)?github\.com\//i, '').split('/')[0] ?? '';
  if (!cleanUser && !pat) {
    return { ok: false, message: 'Cần nhập username GitHub (VD: octocat) để đồng bộ.' };
  }

  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': HUB_UA
  };
  if (pat?.trim()) {
    headers.Authorization = `Bearer ${pat.trim()}`;
  }

  const userUrl = cleanUser
    ? `https://api.github.com/users/${encodeURIComponent(cleanUser)}`
    : 'https://api.github.com/user';
  const userRes = await safeFetchAllowedJson<{
    login?: string;
    name?: string | null;
    avatar_url?: string | null;
    bio?: string | null;
    followers?: number;
    public_repos?: number;
  }>(userUrl, { headers });

  if (!userRes) {
    return { ok: false, message: 'Không kết nối được tới GitHub API (hết thời gian chờ).' };
  }
  if (!userRes.ok || !userRes.data?.login) {
    return {
      ok: false,
      message:
        userRes.status === 404
          ? `Không tìm thấy tài khoản GitHub "${cleanUser}".`
          : userRes.status === 403
            ? 'GitHub giới hạn tốc độ tạm thời (gắn PAT cá nhân để tăng lên 5.000 lượt/giờ).'
            : `GitHub API trả lỗi HTTP ${userRes.status}.`
    };
  }

  const login = userRes.data.login;
  const reposUrl = `https://api.github.com/users/${encodeURIComponent(login)}/repos?sort=updated&per_page=100`;
  const reposRes = await safeFetchAllowedJson<
    Array<{
      name?: string;
      html_url?: string;
      description?: string | null;
      stargazers_count?: number;
      language?: string | null;
      pushed_at?: string | null;
      fork?: boolean;
    }>
  >(reposUrl, { headers });

  const repos = Array.isArray(reposRes?.data) ? reposRes.data : [];
  let totalStars = 0;
  const langCounts = new Map<string, number>();
  let latestPush: string | null = null;

  for (const r of repos) {
    totalStars += Number(r.stargazers_count ?? 0);
    if (r.language) {
      langCounts.set(r.language, (langCounts.get(r.language) ?? 0) + 1);
    }
    if (r.pushed_at && (!latestPush || r.pushed_at > latestPush)) {
      latestPush = r.pushed_at;
    }
  }

  const topLanguages = Array.from(langCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([lang]) => lang);

  const recentItems: SocialExtraFeedItem[] = repos
    .filter((r) => Boolean(r.name && r.html_url))
    .slice(0, 5)
    .map((r) => ({
      title: r.name!,
      url: sanitizeHttpUrl(r.html_url) ?? `https://github.com/${login}/${r.name}`,
      subtitle: r.description?.slice(0, 120) ?? (r.language || 'Repository'),
      publishedAt: r.pushed_at ?? null,
      metricLabel: `${r.stargazers_count ?? 0} ★${r.language ? ` · ${r.language}` : ''}`
    }));

  return {
    ok: true,
    message: `Đã đồng bộ GitHub @${login}: ${totalStars} ★ · ${userRes.data.followers ?? 0} followers · ${userRes.data.public_repos ?? repos.length} repos.`,
    displayName: userRes.data.name || login,
    avatarUrl: sanitizeHttpUrl(userRes.data.avatar_url),
    metricPrimary: totalStars,
    metricSecondary: Number(userRes.data.followers ?? 0),
    metricTertiary: Number(userRes.data.public_repos ?? repos.length),
    lastPostAt: latestPush,
    extra: {
      bio: userRes.data.bio ?? null,
      recentItems,
      languages: topLanguages
    }
  };
}

// ─── 2. YouTube Sync (Atom RSS 0-key + Optional YouTube Data API v3) ─────────
async function resolveYoutubeChannelId(
  handle: string,
  profileUrl: string,
  apiKey?: string | null
): Promise<{
  channelId: string | null;
  apiStats?: {
    title?: string;
    avatarUrl?: string | null;
    bio?: string | null;
    subs: number;
    views: number;
    videos: number;
  };
}> {
  const cleanHandle = handle.trim();
  const ucMatch =
    cleanHandle.match(/^(UC[A-Za-z0-9_-]{20,})$/) ??
    profileUrl.match(/\/channel\/(UC[A-Za-z0-9_-]{20,})/);

  if (ucMatch && !apiKey) {
    return { channelId: ucMatch[1] };
  }

  if (apiKey?.trim()) {
    const keyParam = encodeURIComponent(apiKey.trim());
    const lookupParam = ucMatch
      ? `id=${encodeURIComponent(ucMatch[1])}`
      : `forHandle=${encodeURIComponent(cleanHandle.replace(/^@/, ''))}`;
    const apiRes = await safeFetchAllowedJson<{
      items?: Array<{
        id?: string;
        snippet?: {
          title?: string;
          description?: string;
          thumbnails?: { medium?: { url?: string }; default?: { url?: string } };
        };
        statistics?: {
          subscriberCount?: string;
          viewCount?: string;
          videoCount?: string;
        };
      }>;
    }>(
      `https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics&${lookupParam}&key=${keyParam}`,
      { headers: { 'User-Agent': HUB_UA } }
    );

    const item = apiRes?.ok ? apiRes.data?.items?.[0] : null;
    if (item?.id) {
      return {
        channelId: item.id,
        apiStats: {
          title: item.snippet?.title,
          avatarUrl: sanitizeHttpUrl(
            item.snippet?.thumbnails?.medium?.url ?? item.snippet?.thumbnails?.default?.url
          ),
          bio: item.snippet?.description?.slice(0, 240) ?? null,
          subs: Number(item.statistics?.subscriberCount ?? 0),
          views: Number(item.statistics?.viewCount ?? 0),
          videos: Number(item.statistics?.videoCount ?? 0)
        }
      };
    }
  }

  if (ucMatch) {
    return { channelId: ucMatch[1] };
  }

  // Fallback nhẹ: đọc trang kênh công khai để tách channelId UC... cho Atom RSS
  const pageUrl =
    sanitizeHttpUrl(profileUrl) ??
    SOCIAL_PLATFORMS.youtube.buildProfileUrl(cleanHandle);
  const htmlRes = await safeFetchAllowedText(pageUrl, {
    headers: { 'User-Agent': HUB_UA, 'Accept-Language': 'vi-VN,vi;q=0.9,en;q=0.8' }
  });
  if (htmlRes?.ok && htmlRes.text) {
    const m =
      htmlRes.text.match(/"channelId":"(UC[A-Za-z0-9_-]{20,})"/) ??
      htmlRes.text.match(/<meta\s+itemprop="identifier"\s+content="(UC[A-Za-z0-9_-]{20,})"/i) ??
      htmlRes.text.match(/channel_id=(UC[A-Za-z0-9_-]{20,})/);
    if (m) return { channelId: m[1] };
  }

  return { channelId: null };
}

async function syncYoutube(
  env: Env,
  handle: string,
  profileUrl: string,
  existingMetrics: { primary: number; secondary: number; tertiary: number },
  accountApiKey?: string | null
): Promise<SocialSyncResult> {
  const effectiveKey = accountApiKey?.trim() || env.YOUTUBE_API_KEY?.trim() || null;
  const resolved = await resolveYoutubeChannelId(handle, profileUrl, effectiveKey);

  if (!resolved.channelId) {
    return {
      ok: false,
      message:
        'Không đọc được Channel ID (UC…). Nhập trực tiếp mã UC… hoặc gắn YouTube Data API Key miễn phí.'
    };
  }

  const rssUrl = `https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(resolved.channelId)}`;
  const rssRes = await safeFetchAllowedText(rssUrl, { headers: { 'User-Agent': HUB_UA } });
  const entries = rssRes?.ok ? parseYoutubeAtomFeed(rssRes.text, handle || 'YouTube') : [];

  const recentItems: SocialExtraFeedItem[] = entries.slice(0, 5).map((v) => ({
    title: v.videoTitle,
    url: v.videoUrl,
    subtitle: v.channelTitle,
    thumbnailUrl: `https://i.ytimg.com/vi/${v.videoId}/mqdefault.jpg`,
    publishedAt: v.publishedAt,
    metricLabel: 'Video mới'
  }));

  const latestPub = entries[0]?.publishedAt ?? null;

  if (resolved.apiStats) {
    return {
      ok: true,
      message: `Đã đồng bộ YouTube: ${resolved.apiStats.subs.toLocaleString('vi-VN')} subs · ${resolved.apiStats.videos} video · ${entries.length} video mới.`,
      displayName: resolved.apiStats.title,
      avatarUrl: resolved.apiStats.avatarUrl ?? null,
      metricPrimary: resolved.apiStats.subs,
      metricSecondary: resolved.apiStats.views,
      metricTertiary: resolved.apiStats.videos,
      lastPostAt: latestPub,
      extra: {
        bio: resolved.apiStats.bio ?? null,
        channelId: resolved.channelId,
        recentItems
      }
    };
  }

  return {
    ok: true,
    message:
      entries.length > 0
        ? `Đã kéo ${entries.length} video mới nhất qua RSS (gắn thêm YouTube API Key miễn phí nếu muốn tự cập nhật Subs/Views).`
        : 'Đã nhận diện Channel ID YouTube (chưa có video RSS mới).',
    metricPrimary: existingMetrics.primary,
    metricSecondary: existingMetrics.secondary,
    metricTertiary: Math.max(existingMetrics.tertiary, entries.length),
    lastPostAt: latestPub,
    extra: {
      channelId: resolved.channelId,
      recentItems
    }
  };
}

// ─── 3. Reddit Sync (Public JSON) ────────────────────────────────────────────
async function syncReddit(handle: string): Promise<SocialSyncResult> {
  const cleanUser = handle
    .trim()
    .replace(/^https?:\/\/(www\.|old\.)?reddit\.com\/(u|user)\//i, '')
    .replace(/^u\//i, '')
    .replace(/^@/, '')
    .split('/')[0] ?? '';
  if (!cleanUser) {
    return { ok: false, message: 'Cần nhập username Reddit (VD: u/tenban) để đồng bộ.' };
  }

  const headers = { 'User-Agent': HUB_UA, Accept: 'application/json' };
  const [aboutRes, postsRes] = await Promise.all([
    safeFetchAllowedJson<{
      data?: {
        name?: string;
        total_karma?: number;
        link_karma?: number;
        comment_karma?: number;
        icon_img?: string;
        snoovatar_img?: string;
        subreddit?: { public_description?: string };
      };
    }>(`https://www.reddit.com/user/${encodeURIComponent(cleanUser)}/about.json?raw_json=1`, {
      headers
    }),
    safeFetchAllowedJson<{
      data?: {
        children?: Array<{
          data?: {
            title?: string;
            permalink?: string;
            subreddit_name_prefixed?: string;
            score?: number;
            num_comments?: number;
            created_utc?: number;
          };
        }>;
      };
    }>(
      `https://www.reddit.com/user/${encodeURIComponent(cleanUser)}/submitted.json?limit=5&raw_json=1`,
      { headers }
    )
  ]);

  if (!aboutRes?.ok || !aboutRes.data?.data?.name) {
    return {
      ok: false,
      message:
        aboutRes?.status === 404
          ? `Không tìm thấy tài khoản Reddit u/${cleanUser}.`
          : aboutRes?.status === 429
            ? 'Reddit giới hạn tốc độ tạm thời — thử lại sau ít phút.'
            : 'Không lấy được dữ liệu từ Reddit công khai.'
    };
  }

  const d = aboutRes.data.data;
  const linkKarma = Number(d.link_karma ?? 0);
  const commentKarma = Number(d.comment_karma ?? 0);
  const totalKarma = Number(d.total_karma ?? linkKarma + commentKarma);
  const avatar = sanitizeHttpUrl(d.snoovatar_img || d.icon_img);

  const children = postsRes?.ok ? (postsRes.data?.data?.children ?? []) : [];
  const recentItems: SocialExtraFeedItem[] = children
    .filter((c) => Boolean(c.data?.title && c.data?.permalink))
    .slice(0, 5)
    .map((c) => {
      const p = c.data!;
      return {
        title: p.title!.slice(0, 140),
        url: `https://www.reddit.com${p.permalink}`,
        subtitle: p.subreddit_name_prefixed ?? 'Reddit',
        publishedAt: p.created_utc ? new Date(p.created_utc * 1000).toISOString() : null,
        metricLabel: `${p.score ?? 0} ▲ · ${p.num_comments ?? 0} bình luận`
      };
    });

  return {
    ok: true,
    message: `Đã đồng bộ Reddit u/${d.name}: ${totalKarma.toLocaleString('vi-VN')} Karma.`,
    displayName: `u/${d.name}`,
    avatarUrl: avatar,
    metricPrimary: totalKarma,
    metricSecondary: linkKarma,
    metricTertiary: commentKarma,
    lastPostAt: recentItems[0]?.publishedAt ?? null,
    extra: {
      bio: d.subreddit?.public_description?.slice(0, 240) ?? null,
      recentItems
    }
  };
}

// ─── 4. Discord Sync (Public Invite Counts + Webhook Notification) ───────────
async function syncDiscord(handle: string, profileUrl: string): Promise<SocialSyncResult> {
  const raw = handle.trim() || profileUrl.trim();
  const codeMatch =
    raw.match(/discord\.(?:gg|com\/invite)\/([A-Za-z0-9-]+)/i) ??
    raw.match(/^([A-Za-z0-9-]{2,32})$/);
  const code = codeMatch?.[1] ?? '';
  if (!code) {
    return {
      ok: false,
      message: 'Nhập mã mời Server Discord (VD: myserver hoặc link discord.gg/...) để kéo số thành viên.'
    };
  }

  const res = await safeFetchAllowedJson<{
    code?: string;
    approximate_member_count?: number;
    approximate_presence_count?: number;
    guild?: {
      id?: string;
      name?: string;
      description?: string | null;
      icon?: string | null;
    };
  }>(`https://discord.com/api/v10/invites/${encodeURIComponent(code)}?with_counts=true`, {
    headers: { 'User-Agent': HUB_UA }
  });

  if (!res?.ok || !res.data?.guild?.name) {
    return {
      ok: false,
      message:
        res?.status === 404
          ? `Mã mời Discord "${code}" không tồn tại hoặc đã hết hạn.`
          : 'Không lấy được thông tin Server Discord.'
    };
  }

  const guild = res.data.guild;
  const members = Number(res.data.approximate_member_count ?? 0);
  const online = Number(res.data.approximate_presence_count ?? 0);
  const avatarUrl =
    guild.id && guild.icon
      ? `https://cdn.discordapp.com/icons/${guild.id}/${guild.icon}.png?size=128`
      : null;

  return {
    ok: true,
    message: `Đã đồng bộ Discord "${guild.name}": ${members.toLocaleString('vi-VN')} thành viên (${online} online).`,
    displayName: guild.name,
    avatarUrl,
    metricPrimary: members,
    metricSecondary: online,
    extra: {
      bio: guild.description ?? null,
      serverName: guild.name
    }
  };
}

export async function syncSocialAccountLive(
  env: Env,
  params: {
    platform: SocialPlatformId;
    handle: string;
    profileUrl: string;
    existingMetrics: { primary: number; secondary: number; tertiary: number };
    credential: string | null;
  }
): Promise<SocialSyncResult> {
  if (params.platform === 'github') {
    return syncGithub(params.handle, params.credential);
  }
  if (params.platform === 'youtube') {
    return syncYoutube(env, params.handle, params.profileUrl, params.existingMetrics, params.credential);
  }
  if (params.platform === 'reddit') {
    return syncReddit(params.handle);
  }
  if (params.platform === 'discord') {
    return syncDiscord(params.handle, params.profileUrl);
  }

  const meta = SOCIAL_PLATFORMS[params.platform];
  return {
    ok: false,
    message: `${meta.label} không mở API công khai cho số liệu cá nhân — hãy dùng Bảng Check-in nhanh (10 giây) để cập nhật.`
  };
}

export async function sendDiscordWebhookPost(params: {
  webhookUrl: string;
  title: string;
  platform: SocialPlatformId;
  postUrl?: string | null;
  captionDraft?: string;
  thumbnailUrl?: string | null;
  customMessage?: string;
}): Promise<{ ok: boolean; message: string }> {
  if (!isValidDiscordWebhookUrl(params.webhookUrl)) {
    return { ok: false, message: 'Link Discord Webhook không hợp lệ.' };
  }
  const meta = SOCIAL_PLATFORMS[params.platform];
  const content =
    params.customMessage?.trim() ||
    `📢 Bài mới trên **${meta.label}**: **${params.title}**${params.postUrl ? `\n${params.postUrl}` : ''}`;

  const payload = {
    username: 'Nhịp · Hub',
    content: content.slice(0, 1900),
    embeds: [
      {
        title: params.title.slice(0, 240),
        url: sanitizeHttpUrl(params.postUrl) ?? undefined,
        description: params.captionDraft?.trim()
          ? params.captionDraft.trim().slice(0, 320)
          : `Phát hành qua ${meta.label}`,
        color: 0x3b66f5,
        thumbnail: sanitizeHttpUrl(params.thumbnailUrl)
          ? { url: sanitizeHttpUrl(params.thumbnailUrl)! }
          : undefined,
        footer: { text: `Nhịp · ${meta.label}` },
        timestamp: new Date().toISOString()
      }
    ]
  };

  const res = await safeFetchAllowedText(params.webhookUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'User-Agent': HUB_UA },
    body: JSON.stringify(payload)
  });

  if (!res || !res.ok) {
    return {
      ok: false,
      message: res ? `Discord Webhook trả lỗi HTTP ${res.status}.` : 'Không gửi được tới Discord Webhook.'
    };
  }
  return { ok: true, message: 'Đã gửi thông báo sang Discord thành công.' };
}

/** Lấy ảnh bìa & tiêu đề nhanh qua oEmbed công khai (YouTube / TikTok / Reddit / Pinterest) */
export async function fetchSocialPostPreview(
  postUrl: string | null | undefined
): Promise<{ title?: string; thumbnailUrl?: string | null }> {
  const safe = sanitizeHttpUrl(postUrl);
  if (!safe) return {};
  let u: URL;
  try {
    u = new URL(safe);
  } catch {
    return {};
  }
  const host = u.hostname.toLowerCase().replace(/^www\./, '');

  // YouTube fast thumbnail without extra request
  const ytMatch =
    safe.match(/(?:youtube\.com\/(?:watch\?v=|shorts\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/) ??
    null;
  if (ytMatch) {
    return { thumbnailUrl: `https://i.ytimg.com/vi/${ytMatch[1]}/mqdefault.jpg` };
  }

  let oembedUrl: string | null = null;
  if (host === 'tiktok.com' || host === 'm.tiktok.com') {
    oembedUrl = `https://www.tiktok.com/oembed?url=${encodeURIComponent(safe)}`;
  } else if (host === 'reddit.com' || host === 'old.reddit.com') {
    oembedUrl = `https://www.reddit.com/oembed?url=${encodeURIComponent(safe)}`;
  }

  if (!oembedUrl) return {};
  const res = await safeFetchAllowedJson<{ title?: string; thumbnail_url?: string }>(
    oembedUrl,
    { headers: { 'User-Agent': HUB_UA } },
    2600
  );
  if (!res?.ok || !res.data) return {};
  return {
    title: res.data.title?.slice(0, 180),
    thumbnailUrl: sanitizeHttpUrl(res.data.thumbnail_url)
  };
}
