import type {
  SocialAccountRole,
  SocialAccountStatus,
  SocialPlatformId,
  SocialPostFormat,
  SocialPostStatus
} from './types';

export type SocialSyncTier = 'auto_public' | 'auto_key' | 'manual_checkin';

export interface SocialPlatformMeta {
  id: SocialPlatformId;
  label: string;
  shortLabel: string;
  category: 'video' | 'social' | 'community' | 'professional';
  /** Badge style dùng OKLCH token chuẩn hệ thống để đảm bảo WCAG AA Sáng & Tối */
  badgeClass: string;
  /** Chấm màu nhận diện nhỏ (chỉ trang trí) */
  brandDot: string;
  metrics: {
    primary: string;
    secondary: string;
    tertiary: string;
  };
  syncTier: SocialSyncTier;
  syncBadge: string;
  syncHint: string;
  credentialLabel: string | null;
  credentialPlaceholder: string | null;
  defaultStudioUrl: string;
  defaultFormat: SocialPostFormat;
  handlePlaceholder: string;
  buildProfileUrl: (handle: string) => string;
}

export const SOCIAL_PLATFORM_IDS: readonly SocialPlatformId[] = [
  'youtube',
  'tiktok',
  'facebook',
  'instagram',
  'discord',
  'threads',
  'linkedin',
  'reddit',
  'github',
  'pinterest'
] as const;

export const SOCIAL_PLATFORMS: Record<SocialPlatformId, SocialPlatformMeta> = {
  youtube: {
    id: 'youtube',
    label: 'YouTube',
    shortLabel: 'YT',
    category: 'video',
    badgeClass: 'bg-ev-terracotta-bg text-ev-terracotta-fg border-ev-terracotta-border/70',
    brandDot: '#FF0033',
    metrics: { primary: 'Người đăng ký', secondary: 'Tổng lượt xem', tertiary: 'Video' },
    syncTier: 'auto_key',
    syncBadge: 'RSS + API v3',
    syncHint: 'Tự lấy 5 video mới nhất (0 key). Dán YouTube API Key miễn phí để kéo thêm Subs & Views.',
    credentialLabel: 'YouTube Data API Key (tuỳ chọn)',
    credentialPlaceholder: 'AIzaSy... (miễn phí 10.000 lượt/ngày trên Google Cloud)',
    defaultStudioUrl: 'https://studio.youtube.com/',
    defaultFormat: 'video',
    handlePlaceholder: '@tenkenh hoặc UCxxxx',
    buildProfileUrl: (h) => {
      const clean = h.trim();
      if (!clean) return 'https://www.youtube.com/';
      if (/^UC[A-Za-z0-9_-]{20,}$/.test(clean)) return `https://www.youtube.com/channel/${clean}`;
      return `https://www.youtube.com/${clean.startsWith('@') ? clean : `@${clean}`}`;
    }
  },
  tiktok: {
    id: 'tiktok',
    label: 'TikTok',
    shortLabel: 'TT',
    category: 'video',
    badgeClass: 'bg-ev-slate-bg text-ev-slate-fg border-ev-slate-border/75',
    brandDot: '#111827',
    metrics: { primary: 'Follower', secondary: 'Tổng lượt thích', tertiary: 'Video' },
    syncTier: 'manual_checkin',
    syncBadge: 'Check-in + oEmbed',
    syncHint: 'Dán link video TikTok tự lấy tiêu đề/ảnh bìa; cập nhật Follower qua bảng Check-in 10s.',
    credentialLabel: null,
    credentialPlaceholder: null,
    defaultStudioUrl: 'https://www.tiktok.com/tiktokstudio',
    defaultFormat: 'short',
    handlePlaceholder: '@username',
    buildProfileUrl: (h) => {
      const clean = h.trim().replace(/^@/, '');
      return clean ? `https://www.tiktok.com/@${clean}` : 'https://www.tiktok.com/';
    }
  },
  facebook: {
    id: 'facebook',
    label: 'Facebook',
    shortLabel: 'FB',
    category: 'social',
    badgeClass: 'bg-ev-cobalt-bg text-ev-cobalt-fg border-ev-cobalt-border/70',
    brandDot: '#1877F2',
    metrics: { primary: 'Người theo dõi', secondary: 'Tiếp cận 28 ngày', tertiary: 'Bài viết' },
    syncTier: 'manual_checkin',
    syncBadge: 'Check-in + Suite',
    syncHint: 'Facebook khoá API profile cá nhân — quản lý hồ sơ, lịch đăng & cập nhật số liệu nhanh 10s.',
    credentialLabel: null,
    credentialPlaceholder: null,
    defaultStudioUrl: 'https://business.facebook.com/',
    defaultFormat: 'post',
    handlePlaceholder: 'ten.trang hoặc profile.id',
    buildProfileUrl: (h) => {
      const clean = h.trim().replace(/^@/, '');
      return clean ? `https://www.facebook.com/${clean}` : 'https://www.facebook.com/';
    }
  },
  instagram: {
    id: 'instagram',
    label: 'Instagram',
    shortLabel: 'IG',
    category: 'social',
    badgeClass: 'bg-ev-plum-bg text-ev-plum-fg border-ev-plum-border/70',
    brandDot: '#E1306C',
    metrics: { primary: 'Follower', secondary: 'Tiếp cận 30 ngày', tertiary: 'Bài / Reels' },
    syncTier: 'manual_checkin',
    syncBadge: 'Check-in + Reels',
    syncHint: 'Quản lý tài khoản IG, lịch Reels/Carousel và cập nhật nhanh Follower & Reach.',
    credentialLabel: null,
    credentialPlaceholder: null,
    defaultStudioUrl: 'https://www.instagram.com/',
    defaultFormat: 'reel',
    handlePlaceholder: '@username',
    buildProfileUrl: (h) => {
      const clean = h.trim().replace(/^@/, '');
      return clean ? `https://www.instagram.com/${clean}/` : 'https://www.instagram.com/';
    }
  },
  discord: {
    id: 'discord',
    label: 'Discord',
    shortLabel: 'DC',
    category: 'community',
    badgeClass: 'bg-ev-cobalt-bg text-ev-cobalt-fg border-ev-cobalt-border/70',
    brandDot: '#5865F2',
    metrics: { primary: 'Thành viên', secondary: 'Đang online', tertiary: 'Kênh chính' },
    syncTier: 'auto_public',
    syncBadge: 'Tự động + Webhook',
    syncHint: 'Nhập mã mời Server (VD: myserver) để kéo thành viên thật + dán Webhook URL để bắn thông báo 1 chạm.',
    credentialLabel: 'Discord Webhook URL (để bắn bài mới)',
    credentialPlaceholder: 'https://discord.com/api/webhooks/...',
    defaultStudioUrl: 'https://discord.com/channels/@me',
    defaultFormat: 'announcement',
    handlePlaceholder: 'mã invite server (VD: myhub)',
    buildProfileUrl: (h) => {
      const clean = h.trim().replace(/^https?:\/\/(www\.)?discord\.(gg|com\/invite)\//i, '').replace(/\/+$/, '');
      return clean ? `https://discord.gg/${clean}` : 'https://discord.com/app';
    }
  },
  threads: {
    id: 'threads',
    label: 'Threads',
    shortLabel: 'TH',
    category: 'social',
    badgeClass: 'bg-ev-slate-bg text-ev-slate-fg border-ev-slate-border/75',
    brandDot: '#18181B',
    metrics: { primary: 'Follower', secondary: 'Lượt xem 7 ngày', tertiary: 'Threads' },
    syncTier: 'manual_checkin',
    syncBadge: 'Check-in + Lịch đăng',
    syncHint: 'Quản lý chuỗi bài ngắn Threads, tái chế ý từ YouTube/TikTok & ghi nhận tăng trưởng tuần.',
    credentialLabel: null,
    credentialPlaceholder: null,
    defaultStudioUrl: 'https://www.threads.net/',
    defaultFormat: 'thread',
    handlePlaceholder: '@username',
    buildProfileUrl: (h) => {
      const clean = h.trim().replace(/^@/, '');
      return clean ? `https://www.threads.net/@${clean}` : 'https://www.threads.net/';
    }
  },
  linkedin: {
    id: 'linkedin',
    label: 'LinkedIn',
    shortLabel: 'IN',
    category: 'professional',
    badgeClass: 'bg-ev-cobalt-bg text-ev-cobalt-fg border-ev-cobalt-border/70',
    brandDot: '#0A66C2',
    metrics: { primary: 'Kết nối / Follower', secondary: 'Hiển thị 7 ngày', tertiary: 'Bài viết' },
    syncTier: 'manual_checkin',
    syncBadge: 'Personal Brand + CV',
    syncHint: 'LinkedIn khoá API số liệu cá nhân — quản lý lịch viết bài chuyên môn song song nhật ký CV IT.',
    credentialLabel: null,
    credentialPlaceholder: null,
    defaultStudioUrl: 'https://www.linkedin.com/analytics/',
    defaultFormat: 'post',
    handlePlaceholder: 'username (sau /in/)',
    buildProfileUrl: (h) => {
      const clean = h.trim().replace(/^@/, '').replace(/^in\//i, '');
      return clean ? `https://www.linkedin.com/in/${clean}/` : 'https://www.linkedin.com/';
    }
  },
  reddit: {
    id: 'reddit',
    label: 'Reddit',
    shortLabel: 'RD',
    category: 'community',
    badgeClass: 'bg-ev-amber-bg text-ev-amber-fg border-ev-amber-border/70',
    brandDot: '#FF4500',
    metrics: { primary: 'Tổng Karma', secondary: 'Post Karma', tertiary: 'Comment Karma' },
    syncTier: 'auto_public',
    syncBadge: 'Tự động 100%',
    syncHint: 'Tự động kéo Post/Comment Karma, Avatar và 5 bài đăng gần nhất qua Reddit JSON công khai.',
    credentialLabel: null,
    credentialPlaceholder: null,
    defaultStudioUrl: 'https://www.reddit.com/',
    defaultFormat: 'post',
    handlePlaceholder: 'u/username',
    buildProfileUrl: (h) => {
      const clean = h.trim().replace(/^u\//i, '').replace(/^@/, '');
      return clean ? `https://www.reddit.com/user/${clean}` : 'https://www.reddit.com/';
    }
  },
  github: {
    id: 'github',
    label: 'GitHub',
    shortLabel: 'GH',
    category: 'professional',
    badgeClass: 'bg-ev-sage-bg text-ev-sage-fg border-ev-sage-border/70',
    brandDot: '#24292F',
    metrics: { primary: 'Tổng Stars', secondary: 'Followers', tertiary: 'Public Repos' },
    syncTier: 'auto_public',
    syncBadge: 'Tự động 100%',
    syncHint: 'Tự động kéo Stars, Followers, Public Repos và Top 5 Repo mới cập nhật. Dán PAT nếu cần xem private.',
    credentialLabel: 'GitHub Personal Access Token (tuỳ chọn)',
    credentialPlaceholder: 'ghp_... hoặc github_pat_...',
    defaultStudioUrl: 'https://github.com/',
    defaultFormat: 'repo',
    handlePlaceholder: 'username',
    buildProfileUrl: (h) => {
      const clean = h.trim().replace(/^@/, '');
      return clean ? `https://github.com/${clean}` : 'https://github.com/';
    }
  },
  pinterest: {
    id: 'pinterest',
    label: 'Pinterest',
    shortLabel: 'PI',
    category: 'social',
    badgeClass: 'bg-ev-terracotta-bg text-ev-terracotta-fg border-ev-terracotta-border/70',
    brandDot: '#E60023',
    metrics: { primary: 'Lượt xem tháng', secondary: 'Followers', tertiary: 'Pins / Boards' },
    syncTier: 'manual_checkin',
    syncBadge: 'Check-in + Pin',
    syncHint: 'Quản lý bảng cảm hứng & lịch đăng Pin / Infographic tái chế từ bài viết hoặc Tủ đồ.',
    credentialLabel: null,
    credentialPlaceholder: null,
    defaultStudioUrl: 'https://www.pinterest.com/business/hub/',
    defaultFormat: 'pin',
    handlePlaceholder: 'username',
    buildProfileUrl: (h) => {
      const clean = h.trim().replace(/^@/, '');
      return clean ? `https://www.pinterest.com/${clean}/` : 'https://www.pinterest.com/';
    }
  }
};

export const SOCIAL_PLATFORM_LIST: SocialPlatformMeta[] = SOCIAL_PLATFORM_IDS.map(
  (id) => SOCIAL_PLATFORMS[id]
);

export const SOCIAL_ROLE_LABELS: Record<SocialAccountRole, string> = {
  primary: 'Kênh chính',
  secondary: 'Kênh phụ',
  page: 'Fanpage / Brand',
  community: 'Cộng đồng / Server',
  portfolio: 'Hồ sơ / Portfolio'
};

export const SOCIAL_STATUS_LABELS: Record<SocialAccountStatus, string> = {
  active: 'Đang hoạt động',
  growing: 'Đang đẩy mạnh',
  paused: 'Tạm nghỉ',
  archived: 'Lưu trữ'
};

export const SOCIAL_POST_STATUS_LABELS: Record<SocialPostStatus, string> = {
  idea: 'Ý tưởng',
  drafting: 'Đang làm',
  scheduled: 'Đã lên lịch',
  published: 'Đã đăng',
  archived: 'Lưu trữ'
};

export const SOCIAL_POST_FORMAT_LABELS: Record<SocialPostFormat, string> = {
  video: 'Video dài',
  short: 'Video ngắn / Shorts',
  reel: 'Reels',
  post: 'Bài viết',
  thread: 'Chuỗi Thread',
  pin: 'Pin / Ảnh',
  repo: 'Repo / Release',
  announcement: 'Thông báo'
};

export interface ParsedSocialProfile {
  platform: SocialPlatformId;
  handle: string;
  profileUrl: string;
  displayNameHint: string;
}

/** Tự động nhận diện nền tảng & tách handle từ link profile người dùng dán vào */
export function parseSocialProfileUrl(rawInput: string): ParsedSocialProfile | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;
  let u: URL;
  try {
    u = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
  } catch {
    return null;
  }
  const host = u.hostname.toLowerCase().replace(/^www\./, '').replace(/^m\./, '');
  const segs = u.pathname.split('/').filter(Boolean);

  if (host === 'youtube.com' || host === 'youtu.be') {
    if (segs[0]?.startsWith('@')) {
      const handle = segs[0];
      return {
        platform: 'youtube',
        handle,
        profileUrl: `https://www.youtube.com/${handle}`,
        displayNameHint: handle.slice(1)
      };
    }
    if (segs[0] === 'channel' && segs[1]) {
      return {
        platform: 'youtube',
        handle: segs[1],
        profileUrl: `https://www.youtube.com/channel/${segs[1]}`,
        displayNameHint: segs[1]
      };
    }
    if (segs[0] === 'c' && segs[1]) {
      return {
        platform: 'youtube',
        handle: `@${segs[1]}`,
        profileUrl: `https://www.youtube.com/@${segs[1]}`,
        displayNameHint: segs[1]
      };
    }
    return {
      platform: 'youtube',
      handle: segs[0] ?? '',
      profileUrl: u.toString(),
      displayNameHint: segs[0] ?? 'YouTube'
    };
  }

  if (host === 'tiktok.com') {
    const rawHandle = segs[0]?.startsWith('@') ? segs[0] : segs[0] ? `@${segs[0]}` : '';
    return {
      platform: 'tiktok',
      handle: rawHandle,
      profileUrl: rawHandle ? `https://www.tiktok.com/${rawHandle}` : 'https://www.tiktok.com/',
      displayNameHint: rawHandle.replace(/^@/, '') || 'TikTok'
    };
  }

  if (host === 'facebook.com' || host === 'fb.com' || host === 'web.facebook.com') {
    const first = segs[0] === 'profile.php' ? u.searchParams.get('id') ?? '' : (segs[0] ?? '');
    return {
      platform: 'facebook',
      handle: first,
      profileUrl: u.toString(),
      displayNameHint: first || 'Facebook'
    };
  }

  if (host === 'instagram.com' || host === 'instagr.am') {
    const first = segs[0] ?? '';
    return {
      platform: 'instagram',
      handle: first ? `@${first.replace(/^@/, '')}` : '',
      profileUrl: first ? `https://www.instagram.com/${first.replace(/^@/, '')}/` : 'https://www.instagram.com/',
      displayNameHint: first.replace(/^@/, '') || 'Instagram'
    };
  }

  if (host === 'discord.gg' || host === 'discord.com' || host === 'discordapp.com') {
    const code = host === 'discord.gg' ? (segs[0] ?? '') : segs[0] === 'invite' ? (segs[1] ?? '') : '';
    return {
      platform: 'discord',
      handle: code,
      profileUrl: code ? `https://discord.gg/${code}` : u.toString(),
      displayNameHint: code ? `Discord · ${code}` : 'Discord'
    };
  }

  if (host === 'threads.net' || host === 'threads.com') {
    const first = segs[0] ?? '';
    const clean = first.replace(/^@/, '');
    return {
      platform: 'threads',
      handle: clean ? `@${clean}` : '',
      profileUrl: clean ? `https://www.threads.net/@${clean}` : 'https://www.threads.net/',
      displayNameHint: clean || 'Threads'
    };
  }

  if (host === 'linkedin.com' || host.endsWith('.linkedin.com')) {
    const slug = (segs[0] === 'in' || segs[0] === 'company') && segs[1] ? segs[1] : (segs[0] ?? '');
    return {
      platform: 'linkedin',
      handle: slug,
      profileUrl: u.toString(),
      displayNameHint: slug || 'LinkedIn'
    };
  }

  if (host === 'reddit.com' || host === 'old.reddit.com') {
    const slug = (segs[0] === 'u' || segs[0] === 'user' || segs[0] === 'r') && segs[1] ? segs[1] : (segs[0] ?? '');
    const prefix = segs[0] === 'r' ? 'r/' : 'u/';
    return {
      platform: 'reddit',
      handle: slug ? `${prefix}${slug}` : '',
      profileUrl: slug ? `https://www.reddit.com/${segs[0] === 'r' ? 'r' : 'user'}/${slug}` : 'https://www.reddit.com/',
      displayNameHint: slug ? `${prefix}${slug}` : 'Reddit'
    };
  }

  if (host === 'github.com') {
    const user = segs[0] ?? '';
    return {
      platform: 'github',
      handle: user,
      profileUrl: user ? `https://github.com/${user}` : 'https://github.com/',
      displayNameHint: user || 'GitHub'
    };
  }

  if (host === 'pinterest.com' || host.endsWith('.pinterest.com') || host === 'pin.it') {
    const user = host === 'pin.it' ? '' : (segs[0] ?? '');
    return {
      platform: 'pinterest',
      handle: user,
      profileUrl: user ? `https://www.pinterest.com/${user}/` : u.toString(),
      displayNameHint: user || 'Pinterest'
    };
  }

  return null;
}

export function formatCompactNumberVi(value: number): string {
  const n = Math.round(Number(value) || 0);
  const abs = Math.abs(n);
  if (abs >= 1_000_000) {
    return `${(n / 1_000_000).toFixed(abs >= 10_000_000 ? 1 : 2).replace(/\.?0+$/, '').replace('.', ',')} Tr`;
  }
  if (abs >= 10_000) {
    return `${(n / 1_000).toFixed(1).replace(/\.0$/, '').replace('.', ',')}K`;
  }
  return n.toLocaleString('vi-VN');
}
