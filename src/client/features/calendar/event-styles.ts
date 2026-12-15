import { NHIP_PALETTE, NHIP_PALETTE_LIST } from '../../../shared/palette';
import type { EventColor } from '../../../shared/types';

export interface EventColorMeta {
  label: string;
  shortLabel: string;
  role: string;
  bg: string;
  fg: string;
  border: string;
  dot: string;
  dotVar: string;
}

const DOT_CLASS_BY_COLOR: Record<EventColor, string> = {
  cobalt: 'bg-ev-cobalt-border',
  sage: 'bg-ev-sage-border',
  amber: 'bg-ev-amber-border',
  terracotta: 'bg-ev-terracotta-border',
  plum: 'bg-ev-plum-border',
  slate: 'bg-ev-slate-border'
};

function buildEventColorMeta(id: EventColor): EventColorMeta {
  const meta = NHIP_PALETTE[id];
  return {
    label: `${meta.label} · ${meta.role}`,
    shortLabel: meta.label,
    role: meta.role,
    bg: meta.bgClass,
    fg: meta.fgClass,
    border: meta.borderClass,
    dot: DOT_CLASS_BY_COLOR[id],
    dotVar: meta.dotVar
  };
}

export const EVENT_COLOR_META: Record<EventColor, EventColorMeta> = {
  cobalt: buildEventColorMeta('cobalt'),
  sage: buildEventColorMeta('sage'),
  amber: buildEventColorMeta('amber'),
  terracotta: buildEventColorMeta('terracotta'),
  plum: buildEventColorMeta('plum'),
  slate: buildEventColorMeta('slate')
};

export const EVENT_COLOR_LIST: EventColor[] = NHIP_PALETTE_LIST.map((item) => item.id);
