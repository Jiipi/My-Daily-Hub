import { addDaysVn, formatDdMmVn } from './date-vn';
import { addMinutesVnDateTime, computeDurationMinutesVn } from './event-layout';
import { dayOfWeekVn } from './roadmap/logic';
import type { PlannerEvent, UnifiedCalendarItem } from './types';

export const WEEKDAY_ORDER_MON_FIRST = [1, 2, 3, 4, 5, 6, 0] as const;

export const WEEKDAY_SHORT_VN: Record<number, string> = {
  0: 'CN',
  1: 'T2',
  2: 'T3',
  3: 'T4',
  4: 'T5',
  5: 'T6',
  6: 'T7'
};

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function diffCalendarDaysUtc(startDateVn: string, endDateVn: string): number {
  const [sy, sm, sd] = startDateVn.split('-').map(Number);
  const [ey, em, ed] = endDateVn.split('-').map(Number);
  return Math.round((Date.UTC(ey, em - 1, ed) - Date.UTC(sy, sm - 1, sd)) / 86_400_000);
}

export function normalizeRecurrenceDays(raw: unknown): number[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<number>();
  for (const item of raw) {
    const n = Number(item);
    if (Number.isInteger(n) && n >= 0 && n <= 6) {
      seen.add(n);
    }
  }
  return WEEKDAY_ORDER_MON_FIRST.filter((d) => seen.has(d));
}

export function normalizeRecurrenceExdates(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (typeof item === 'string' && ISO_DATE_RE.test(item)) {
      seen.add(item);
    }
  }
  return Array.from(seen).sort();
}

export function parseJsonRecurrenceDays(json: string | null | undefined): number[] {
  if (!json) return [];
  try {
    return normalizeRecurrenceDays(JSON.parse(json));
  } catch {
    return [];
  }
}

export function parseJsonRecurrenceExdates(json: string | null | undefined): string[] {
  if (!json) return [];
  try {
    return normalizeRecurrenceExdates(JSON.parse(json));
  } catch {
    return [];
  }
}

export function formatRecurrenceSummary(
  days: number[] | null | undefined,
  until?: string | null
): string {
  const normalized = normalizeRecurrenceDays(days);
  if (normalized.length === 0) return '';

  let label: string;
  if (normalized.length === 7) {
    label = 'Hằng ngày';
  } else if (
    normalized.length === 5 &&
    normalized.every((d, idx) => d === [1, 2, 3, 4, 5][idx])
  ) {
    label = 'Thứ 2 – Thứ 6';
  } else if (normalized.length === 2 && normalized[0] === 6 && normalized[1] === 0) {
    label = 'Cuối tuần (T7, CN)';
  } else {
    label = `Hằng tuần · ${normalized.map((d) => WEEKDAY_SHORT_VN[d]).join(', ')}`;
  }

  if (until && ISO_DATE_RE.test(until)) {
    return `${label} · đến ${formatDdMmVn(until)}`;
  }
  return label;
}

export function expandPlannerEventInRange(
  event: PlannerEvent,
  fromDateVn: string,
  toDateVn: string
): UnifiedCalendarItem[] {
  const rangeStart = `${fromDateVn}T00:00`;
  const rangeEnd = `${toDateVn}T23:59`;
  const recurrenceDays = normalizeRecurrenceDays(event.recurrenceDays);
  const recurrenceExdates = normalizeRecurrenceExdates(event.recurrenceExdates);
  const masterStartDate = event.startAt.slice(0, 10);

  if (recurrenceDays.length === 0) {
    if (event.startAt <= rangeEnd && event.endAt >= rangeStart) {
      return [
        {
          id: event.id,
          masterEventId: event.id,
          isRecurring: false,
          source: 'planner',
          readonly: false,
          title: event.title,
          notes: event.notes,
          startAt: event.startAt,
          endAt: event.endAt,
          allDay: event.allDay,
          color: event.color,
          locationMode: event.locationMode,
          formality: event.formality,
          category: event.category
        }
      ];
    }
    return [];
  }

  if (masterStartDate > toDateVn) return [];

  // Look 1 day earlier so overnight occurrences starting on (fromDateVn - 1) appear on fromDateVn
  const lookbackStart = addDaysVn(fromDateVn, -1);
  const iterStart = lookbackStart > masterStartDate ? lookbackStart : masterStartDate;
  const iterEnd =
    event.recurrenceUntil && ISO_DATE_RE.test(event.recurrenceUntil) && event.recurrenceUntil < toDateVn
      ? event.recurrenceUntil
      : toDateVn;

  if (iterStart > iterEnd) return [];

  const daySet = new Set<number>(recurrenceDays);
  const exdateSet = new Set<string>(recurrenceExdates);
  const masterEndDate = event.endAt.slice(0, 10);
  const allDaySpanDays = event.allDay
    ? Math.max(0, diffCalendarDaysUtc(masterStartDate, masterEndDate))
    : 0;
  const durationMin = event.allDay ? 0 : computeDurationMinutesVn(event.startAt, event.endAt, 15);
  const startHHmm = event.startAt.slice(11, 16) || '09:00';

  const results: UnifiedCalendarItem[] = [];
  let cursor = iterStart;
  let guard = 0;

  while (cursor <= iterEnd && guard < 400) {
    guard++;
    if (!exdateSet.has(cursor) && daySet.has(dayOfWeekVn(cursor))) {
      const occStartAt = event.allDay ? `${cursor}T00:00` : `${cursor}T${startHHmm}`;
      const occEndAt = event.allDay
        ? `${addDaysVn(cursor, allDaySpanDays)}T23:59`
        : addMinutesVnDateTime(occStartAt, durationMin);

      if (occStartAt <= rangeEnd && occEndAt >= rangeStart) {
        results.push({
          id: `${event.id}::${cursor}`,
          masterEventId: event.id,
          occurrenceDateVn: cursor,
          masterStartDateVn: masterStartDate,
          isRecurring: true,
          recurrenceDays,
          recurrenceUntil: event.recurrenceUntil ?? null,
          recurrenceExdates,
          source: 'planner',
          readonly: false,
          title: event.title,
          notes: event.notes,
          startAt: occStartAt,
          endAt: occEndAt,
          allDay: event.allDay,
          color: event.color,
          locationMode: event.locationMode,
          formality: event.formality,
          category: event.category
        });
      }
    }
    cursor = addDaysVn(cursor, 1);
  }

  return results;
}

export function plannerEventTouchesDateVn(event: PlannerEvent, dateVn: string): boolean {
  return expandPlannerEventInRange(event, dateVn, dateVn).length > 0;
}
