import type { EventColor } from '../../../shared/types';

export const EVENT_COLOR_META: Record<
  EventColor,
  { label: string; bg: string; fg: string; border: string; dot: string }
> = {
  cobalt: {
    label: 'Xanh dương · Việc chính',
    bg: 'bg-ev-cobalt-bg',
    fg: 'text-ev-cobalt-fg',
    border: 'border-ev-cobalt-border',
    dot: 'bg-ev-cobalt-border'
  },
  sage: {
    label: 'Xanh lá · Sức khỏe',
    bg: 'bg-ev-sage-bg',
    fg: 'text-ev-sage-fg',
    border: 'border-ev-sage-border',
    dot: 'bg-ev-sage-border'
  },
  amber: {
    label: 'Vàng hổ phách · Nội dung',
    bg: 'bg-ev-amber-bg',
    fg: 'text-ev-amber-fg',
    border: 'border-ev-amber-border',
    dot: 'bg-ev-amber-border'
  },
  terracotta: {
    label: 'Đất nung · Gấp',
    bg: 'bg-ev-terracotta-bg',
    fg: 'text-ev-terracotta-fg',
    border: 'border-ev-terracotta-border',
    dot: 'bg-ev-terracotta-border'
  },
  plum: {
    label: 'Tím mận · Học tập',
    bg: 'bg-ev-plum-bg',
    fg: 'text-ev-plum-fg',
    border: 'border-ev-plum-border',
    dot: 'bg-ev-plum-border'
  },
  slate: {
    label: 'Xám đá · Khác',
    bg: 'bg-ev-slate-bg',
    fg: 'text-ev-slate-fg',
    border: 'border-ev-slate-border',
    dot: 'bg-ev-slate-border'
  }
};

export const EVENT_COLOR_LIST: EventColor[] = [
  'cobalt',
  'sage',
  'amber',
  'terracotta',
  'plum',
  'slate'
];
