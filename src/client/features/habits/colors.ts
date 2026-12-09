import type { EventColor } from '../../../shared/types';

export interface HabitColorMeta {
  key: EventColor;
  label: string;
  bgClass: string;
  fgClass: string;
  borderClass: string;
  dotVar: string;
}

export const HABIT_COLORS: HabitColorMeta[] = [
  {
    key: 'cobalt',
    label: 'Cobalt',
    bgClass: 'bg-ev-cobalt-bg',
    fgClass: 'text-ev-cobalt-fg',
    borderClass: 'border-ev-cobalt-border',
    dotVar: 'var(--ev-cobalt-fg)'
  },
  {
    key: 'sage',
    label: 'Xanh lá',
    bgClass: 'bg-ev-sage-bg',
    fgClass: 'text-ev-sage-fg',
    borderClass: 'border-ev-sage-border',
    dotVar: 'var(--ev-sage-fg)'
  },
  {
    key: 'amber',
    label: 'Hổ phách',
    bgClass: 'bg-ev-amber-bg',
    fgClass: 'text-ev-amber-fg',
    borderClass: 'border-ev-amber-border',
    dotVar: 'var(--ev-amber-fg)'
  },
  {
    key: 'terracotta',
    label: 'Đất nung',
    bgClass: 'bg-ev-terracotta-bg',
    fgClass: 'text-ev-terracotta-fg',
    borderClass: 'border-ev-terracotta-border',
    dotVar: 'var(--ev-terracotta-fg)'
  },
  {
    key: 'plum',
    label: 'Mận tím',
    bgClass: 'bg-ev-plum-bg',
    fgClass: 'text-ev-plum-fg',
    borderClass: 'border-ev-plum-border',
    dotVar: 'var(--ev-plum-fg)'
  },
  {
    key: 'slate',
    label: 'Xám đá',
    bgClass: 'bg-ev-slate-bg',
    fgClass: 'text-ev-slate-fg',
    borderClass: 'border-ev-slate-border',
    dotVar: 'var(--ev-slate-fg)'
  }
];

export function getHabitColorMeta(color: EventColor): HabitColorMeta {
  return HABIT_COLORS.find((c) => c.key === color) ?? HABIT_COLORS[0];
}
