import {
  Bookmark,
  Briefcase,
  CalendarDays,
  CheckSquare,
  Clapperboard,
  Flame,
  HardDrive,
  Palette,
  PiggyBank,
  Radio,
  Settings,
  Shirt,
  Sparkles,
  Sun,
  Target,
  Video,
  type LucideIcon
} from 'lucide-react';

export type NavGroupId = 'core' | 'roadmap' | 'life' | 'system';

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
  { id: 'roadmap', label: 'Lộ trình 90 ngày' },
  { id: 'life', label: 'Đời sống' },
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
    description: 'Bản tin sáng, dòng thời gian hôm nay, MITs và tick trong ngày'
  },
  {
    id: 'calendar',
    label: 'Lịch',
    shortLabel: 'Lịch',
    path: '/calendar',
    group: 'core',
    icon: CalendarDays,
    shortcut: '2',
    description: 'Xem Tháng, Tuần, Ngày, Lịch trình cùng sự kiện và khung ngày mẫu'
  },
  {
    id: 'tasks',
    label: 'Việc',
    shortLabel: 'Việc',
    path: '/tasks',
    group: 'core',
    icon: CheckSquare,
    shortcut: '3',
    description: 'Hộp thư, 1–3 MITs hôm nay, việc sắp tới và rào chắn WIP 3 dự án'
  },
  {
    id: 'habits',
    label: 'Thói quen',
    shortLabel: 'Thói quen',
    path: '/habits',
    group: 'core',
    icon: Flame,
    shortcut: '4',
    description: 'Mục tiêu tuần, chuỗi ngày, lưới 13 tuần và thói quen cá nhân'
  },
  {
    id: 'goals',
    label: 'Mục tiêu',
    shortLabel: 'Mục tiêu',
    path: '/goals',
    group: 'roadmap',
    icon: Target,
    description: 'Bản đồ nhiệt 90 ngày, 3 giai đoạn và tiến độ quỹ tiết kiệm'
  },
  {
    id: 'cv',
    label: 'CV',
    shortLabel: 'CV',
    path: '/cv',
    group: 'roadmap',
    icon: Briefcase,
    description: 'Nhật ký ứng tuyển và tỷ lệ phản hồi theo từng hướng IT'
  },
  {
    id: 'wardrobe',
    label: 'Tủ đồ',
    shortLabel: 'Tủ đồ',
    path: '/wardrobe',
    group: 'life',
    icon: Shirt,
    description: 'Tủ đồ theo thời tiết, khoá giặt 3 ngày và tách nền tự động'
  },
  {
    id: 'content',
    label: 'Nội dung',
    shortLabel: 'Nội dung',
    path: '/content',
    group: 'life',
    icon: Video,
    description: 'Xưởng ý tưởng YouTube và cầu nối Đời sống → Nội dung'
  },
  {
    id: 'stream',
    label: 'Stream',
    shortLabel: 'Stream',
    path: '/stream',
    group: 'life',
    icon: Radio,
    description: 'Trạm setup OBS nhanh ở tiệm net, lọc ồn mic và kho backup OBS cá nhân'
  },
  {
    id: 'movies',
    label: 'Phim',
    shortLabel: 'Phim',
    path: '/movies',
    group: 'life',
    icon: Clapperboard,
    description: 'Tủ lưu poster phim theo quốc gia và đài truyền hình phát sóng'
  },
  {
    id: 'genshin',
    label: 'Genshin',
    shortLabel: 'Genshin',
    path: '/genshin',
    group: 'life',
    icon: Sparkles,
    description: 'Theo dõi Nhựa nguyên chất theo thời gian thực, Ủy thác và Nhân vật qua HoYoLAB'
  },
  {
    id: 'drive',
    label: 'Drive',
    shortLabel: 'Drive',
    path: '/drive',
    group: 'life',
    icon: HardDrive,
    description: 'Quản lý dung lượng GB, cây thư mục và tệp nặng trên nhiều tài khoản Google Drive'
  },
  {
    id: 'saved',
    label: 'Đã lưu',
    shortLabel: 'Đã lưu',
    path: '/saved',
    group: 'life',
    icon: Bookmark,
    description: 'Nhạc, video và bài hay từ YouTube, Facebook, TikTok: ảnh bìa, mở đúng bài'
  },
  {
    id: 'wealth',
    label: 'Ví & Deal',
    shortLabel: 'Ví & Deal',
    path: '/wealth',
    group: 'life',
    icon: PiggyBank,
    description: 'Kho làm nguội 48h–60d, bảo dưỡng thiết bị và radar đáy giá game'
  },
  {
    id: 'settings',
    label: 'Cài đặt',
    shortLabel: 'Cài đặt',
    path: '/settings',
    group: 'system',
    icon: Settings,
    description: 'Giao diện, ngày Grab, Hồ sơ DNA, nhập/xuất dữ liệu và PIN'
  },
  {
    id: 'styleguide',
    label: 'Styleguide',
    shortLabel: 'Styleguide',
    path: '/styleguide',
    group: 'system',
    icon: Palette,
    description: 'Hệ thống thiết kế Nhịp và trạng thái giao diện',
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
