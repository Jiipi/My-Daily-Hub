import { NHIP_PALETTE, NHIP_PALETTE_LIST } from '../../../shared/palette';
import type { EventColor } from '../../../shared/types';

export interface HabitColorMeta {
  key: EventColor;
  label: string;
  bgClass: string;
  fgClass: string;
  borderClass: string;
  dotVar: string;
}

export const HABIT_COLORS: HabitColorMeta[] = NHIP_PALETTE_LIST.map((meta) => ({
  key: meta.id,
  label: meta.label,
  bgClass: meta.bgClass,
  fgClass: meta.fgClass,
  borderClass: meta.borderClass,
  dotVar: meta.dotVar
}));

export function getHabitColorMeta(color: EventColor): HabitColorMeta {
  const meta = NHIP_PALETTE[color] ?? NHIP_PALETTE.cobalt;
  return {
    key: meta.id,
    label: meta.label,
    bgClass: meta.bgClass,
    fgClass: meta.fgClass,
    borderClass: meta.borderClass,
    dotVar: meta.dotVar
  };
}
