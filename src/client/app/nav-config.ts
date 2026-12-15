import {
  Bookmark,
  Briefcase,
  CalendarDays,
  CheckSquare,
  Clapperboard,
  Compass,
  Flame,
  HardDrive,
  Palette,
  PiggyBank,
  Radio,
  Settings,
  Share2,
  Shirt,
  Sun,
  Target,
  Video,
  type LucideIcon
} from 'lucide-react';

export type NavGroupId = 'core' | 'roadmap' | 'life' | 'vault' | 'system';

export interface NavItemConfig {
  id: string;
  label: string;
  shortLabel: string;
  path: string;
  group: NavGroupId;
  icon: LucideIcon;
  shortcut?: string;
  description: string;
  hiddenInNav?: boolean;
}

export const NAV_GROUPS: Array<{ id: NavGroupId; label: string }> = [
  { id: 'core', label: 'Hằng ngày' },
  { id: 'roadmap', label: 'Lộ trình' },
  { id: 'life', label: 'Đời sống' },
  { id: 'vault', label: 'Kho & Tiện ích' },
  { id: 'system', label: 'Hệ thống' }
];

export const NAV_ITEMS: NavItemConfig[] = [
  {
    id: 'today',
    label: 'Hôm nay',
    shortLabel: 'Hôm nay',
    path: '/',
    group: 'core',
    icon: Sun,
    shortcut: '1',
    description: 'Lịch hôm nay, MIT, thời tiết, tick ngày'
  },
  {
    id: 'calendar',
    label: 'Lịch',
    shortLabel: 'Lịch',
    path: '/calendar',
    group: 'core',
    icon: CalendarDays,
    shortcut: '2',
    description: 'Tháng, tuần, ngày, lịch trình'
  },
  {
    id: 'tasks',
    label: 'Việc',
    shortLabel: 'Việc',
    path: '/tasks',
    group: 'core',
    icon: CheckSquare,
    shortcut: '3',
    description: 'Hộp thư, MIT, việc sắp tới, dự án'
  },
  {
    id: 'habits',
    label: 'Thói quen',
    shortLabel: 'Thói quen',
    path: '/habits',
    group: 'core',
    icon: Flame,
    shortcut: '4',
    description: 'Chỉ số tuần, chuỗi ngày, thói quen'
  },
  {
    id: 'goals',
    label: 'Mục tiêu',
    shortLabel: 'Mục tiêu',
    path: '/goals',
    group: 'roadmap',
    icon: Target,
    description: 'Bản đồ 90 ngày, giai đoạn, quỹ tiết kiệm'
  },
  {
    id: 'cv',
    label: 'CV',
    shortLabel: 'CV',
    path: '/cv',
    group: 'roadmap',
    icon: Briefcase,
    description: 'Ứng tuyển IT và tỷ lệ phản hồi'
  },
  {
    id: 'wardrobe',
    label: 'Tủ đồ',
    shortLabel: 'Tủ đồ',
    path: '/wardrobe',
    group: 'life',
    icon: Shirt,
    description: 'Quần áo, đồ giặt, phối đồ'
  },
  {
    id: 'wealth',
    label: 'Ví & Deal',
    shortLabel: 'Ví & Deal',
    path: '/wealth',
    group: 'life',
    icon: PiggyBank,
    description: 'Chờ mua, giá Steam, bảo dưỡng'
  },
  {
    id: 'content',
    label: 'Nội dung',
    shortLabel: 'Nội dung',
    path: '/content',
    group: 'life',
    icon: Video,
    description: 'Dàn ý video, YouTube, kết quả 48h'
  },
  {
    id: 'socials',
    label: 'Mạng xã hội',
    shortLabel: 'Mạng XH',
    path: '/socials',
    group: 'life',
    icon: Share2,
    description: '10 nền tảng: YT, TikTok, Meta, Discord, GitHub…'
  },
  {
    id: 'movies',
    label: 'Phim',
    shortLabel: 'Phim',
    path: '/movies',
    group: 'vault',
    icon: Clapperboard,
    description: 'Tủ poster phim, chọn nhanh tối nay'
  },
  {
    id: 'saved',
    label: 'Đã lưu',
    shortLabel: 'Đã lưu',
    path: '/saved',
    group: 'vault',
    icon: Bookmark,
    description: 'Link YouTube, Facebook, TikTok'
  },
  {
    id: 'drive',
    label: 'Drive',
    shortLabel: 'Drive',
    path: '/drive',
    group: 'vault',
    icon: HardDrive,
    description: 'Dung lượng, thư mục, tệp nặng Google Drive'
  },
  {
    id: 'stream',
    label: 'Stream',
    shortLabel: 'Stream',
    path: '/stream',
    group: 'vault',
    icon: Radio,
    description: 'OBS tiệm net, lọc mic, backup OBS'
  },
  {
    id: 'genshin',
    label: 'Genshin',
    shortLabel: 'Genshin',
    path: '/genshin',
    group: 'vault',
    icon: Compass,
    description: 'Nhựa nguyên chất, ủy thác, nhân vật HoYoLAB'
  },
  {
    id: 'settings',
    label: 'Cài đặt',
    shortLabel: 'Cài đặt',
    path: '/settings',
    group: 'system',
    icon: Settings,
    description: 'Giao diện, lịch Grab, ngữ cảnh, sao lưu'
  },
  {
    id: 'styleguide',
    label: 'Styleguide',
    shortLabel: 'Styleguide',
    path: '/styleguide',
    group: 'system',
    icon: Palette,
    description: 'Hệ thống thiết kế Nhịp',
    hiddenInNav: true
  }
];

export const MOBILE_PRIMARY_NAV_IDS = ['today', 'calendar', 'tasks', 'habits'] as const;

export function findNavByPath(pathname: string): NavItemConfig {
  const exact = NAV_ITEMS.find((item) => item.path === pathname);
  if (exact) return exact;
  const prefix = NAV_ITEMS.find((item) => item.path !== '/' && pathname.startsWith(item.path));
  return prefix ?? NAV_ITEMS[0];
}
