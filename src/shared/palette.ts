import type { EventColor } from './types';

export interface PaletteColorMeta {
  id: EventColor;
  label: string;
  role: string;
  bgClass: string;
  fgClass: string;
  borderClass: string;
  bgVar: string;
  fgVar: string;
  borderVar: string;
  dotVar: string;
}

export const NHIP_PALETTE: Record<EventColor, PaletteColorMeta> = {
  cobalt: {
    id: 'cobalt',
    label: 'Cobalt',
    role: 'Công việc / Họp chính',
    bgClass: 'bg-ev-cobalt-bg',
    fgClass: 'text-ev-cobalt-fg',
    borderClass: 'border-ev-cobalt-border',
    bgVar: 'var(--ev-cobalt-bg)',
    fgVar: 'var(--ev-cobalt-fg)',
    borderVar: 'var(--ev-cobalt-border)',
    dotVar: 'var(--ev-cobalt-fg)'
  },
  sage: {
    id: 'sage',
    label: 'Xô thơm',
    role: 'Sức khỏe / Gym / Cá nhân',
    bgClass: 'bg-ev-sage-bg',
    fgClass: 'text-ev-sage-fg',
    borderClass: 'border-ev-sage-border',
    bgVar: 'var(--ev-sage-bg)',
    fgVar: 'var(--ev-sage-fg)',
    borderVar: 'var(--ev-sage-border)',
    dotVar: 'var(--ev-sage-fg)'
  },
  amber: {
    id: 'amber',
    label: 'Hổ phách',
    role: 'Sáng tạo nội dung / Stream',
    bgClass: 'bg-ev-amber-bg',
    fgClass: 'text-ev-amber-fg',
    borderClass: 'border-ev-amber-border',
    bgVar: 'var(--ev-amber-bg)',
    fgVar: 'var(--ev-amber-fg)',
    borderVar: 'var(--ev-amber-border)',
    dotVar: 'var(--ev-amber-fg)'
  },
  terracotta: {
    id: 'terracotta',
    label: 'Đất nung',
    role: 'Việc gấp / Hạn chót',
    bgClass: 'bg-ev-terracotta-bg',
    fgClass: 'text-ev-terracotta-fg',
    borderClass: 'border-ev-terracotta-border',
    bgVar: 'var(--ev-terracotta-bg)',
    fgVar: 'var(--ev-terracotta-fg)',
    borderVar: 'var(--ev-terracotta-border)',
    dotVar: 'var(--ev-terracotta-fg)'
  },
  plum: {
    id: 'plum',
    label: 'Mận tím',
    role: 'Học tập / Ngôn ngữ',
    bgClass: 'bg-ev-plum-bg',
    fgClass: 'text-ev-plum-fg',
    borderClass: 'border-ev-plum-border',
    bgVar: 'var(--ev-plum-bg)',
    fgVar: 'var(--ev-plum-fg)',
    borderVar: 'var(--ev-plum-border)',
    dotVar: 'var(--ev-plum-fg)'
  },
  slate: {
    id: 'slate',
    label: 'Đá phiến',
    role: 'Lịch Google / Khung mẫu',
    bgClass: 'bg-ev-slate-bg',
    fgClass: 'text-ev-slate-fg',
    borderClass: 'border-ev-slate-border',
    bgVar: 'var(--ev-slate-bg)',
    fgVar: 'var(--ev-slate-fg)',
    borderVar: 'var(--ev-slate-border)',
    dotVar: 'var(--ev-slate-fg)'
  }
};

export const NHIP_PALETTE_LIST: PaletteColorMeta[] = [
  NHIP_PALETTE.cobalt,
  NHIP_PALETTE.sage,
  NHIP_PALETTE.amber,
  NHIP_PALETTE.terracotta,
  NHIP_PALETTE.plum,
  NHIP_PALETTE.slate
];

export const NHIP_EDITABLE_COLORS: EventColor[] = [
  'cobalt',
  'sage',
  'amber',
  'terracotta',
  'plum'
];
