import { addDaysVn } from './date-vn';
import type { TaskPriority } from './types';

export const TASK_PRIORITY_LABELS: Record<TaskPriority, string> = {
  0: 'Thường',
  1: 'Trung bình',
  2: 'Cao',
  3: 'Gấp'
};

export function formatTaskPriorityLabel(priority: TaskPriority): string {
  return TASK_PRIORITY_LABELS[priority] ?? 'Thường';
}

export interface ParsedQuickAdd {
  title: string;
  dueDateVn: string | null;
  scheduledStart: string | null; // YYYY-MM-DDTHH:mm
  scheduledEnd: string | null;   // YYYY-MM-DDTHH:mm
  priority: TaskPriority;
  hasExplicitTime: boolean;
}

type PeriodHint = 'morning' | 'noon' | 'afternoon' | 'evening' | 'night';

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function dayOfWeekUtc(dateVn: string): number {
  const [y, m, d] = dateVn.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0=Sun..6=Sat
}

function nextWeekdayVn(todayVn: string, targetDow: number): string {
  const curDow = dayOfWeekUtc(todayVn);
  let delta = (targetDow - curDow + 7) % 7;
  if (delta === 0) delta = 7;
  return addDaysVn(todayVn, delta);
}

function isValidYmd(y: number, m: number, d: number): boolean {
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function diffCalendarDays(laterVn: string, earlierVn: string): number {
  const [ly, lm, ld] = laterVn.split('-').map(Number);
  const [ey, em, ed] = earlierVn.split('-').map(Number);
  return Math.round((Date.UTC(ly, lm - 1, ld) - Date.UTC(ey, em - 1, ed)) / 86_400_000);
}

function addMinutesToLocalDateTime(dateVn: string, hour: number, minute: number, addMin: number): string {
  const total = hour * 60 + minute + addMin;
  const dayShift = Math.floor(total / 1440);
  const rem = ((total % 1440) + 1440) % 1440;
  const targetDate = dayShift === 0 ? dateVn : addDaysVn(dateVn, dayShift);
  return `${targetDate}T${pad2(Math.floor(rem / 60))}:${pad2(rem % 60)}`;
}

function mapPeriodWord(word: string): PeriodHint {
  const w = word.toLowerCase();
  if (w === 'sáng') return 'morning';
  if (w === 'trưa') return 'noon';
  if (w === 'chiều') return 'afternoon';
  if (w === 'đêm' || w === 'khuya') return 'night';
  return 'evening';
}

function normalizeHourWithPeriod(
  rawHour: number,
  period: PeriodHint | null
): { hour: number; dayOffset: number } {
  let h = rawHour;
  let dayOffset = 0;

  if (period === 'morning') {
    if (h === 12) h = 0;
  } else if (period === 'noon') {
    if (h >= 1 && h <= 4) h += 12;
  } else if (period === 'afternoon') {
    if (h >= 1 && h <= 11) h += 12;
  } else if (period === 'evening') {
    if (h === 12) {
      h = 0;
      dayOffset = 1;
    } else if (h >= 1 && h <= 11) {
      h += 12;
    }
  } else if (period === 'night') {
    if (h === 12) {
      h = 0;
      dayOffset = 1;
    } else if (h >= 6 && h <= 11) {
      h += 12;
    }
  }

  return { hour: h, dayOffset };
}

const PERSON_HONORIFIC_BEFORE_NAME_RE =
  /(?:^|\s)(?:chị|anh|em|cô|dì|chú|bác|ông|bà|bạn|bé|thầy|cậu|mợ|sếp)\s*$/iu;

/**
 * Bộ đọc ngôn ngữ tự nhiên tiếng Việt cho ô thêm nhanh.
 * Hỗ trợ:
 * - "mai 9h họp", "hôm nay 19h30 stream", "ngày kia 14:00 review"
 * - "Gọi chị Mai 9h" -> không nhầm tên riêng "Mai" với ngày mai
 * - "thứ 6 14h30 tập gym", "t6 8h", "cn 10h"
 * - "15/12 nộp báo cáo", "5/12 đối soát" (ngày gần đây giữ nguyên năm hiện tại)
 * - "sáng nay", "chiều nay 7h", "tối nay 12h" (00:00 nửa đêm)
 * - Độ ưu tiên: "!1", "!2", "!3", "p1", "p2", "p3", "gấp"
 */
export function parseVietnameseQuickAdd(rawInput: string, todayVn: string): ParsedQuickAdd {
  let working = rawInput.trim();
  let dueDateVn: string | null = null;
  let periodHint: PeriodHint | null = null;
  let startHour: number | null = null;
  let startMin = 0;
  let midnightDayOffset = 0;
  let durationMin = 60;
  let priority: TaskPriority = 0;

  const consume = (re: RegExp, fn: (m: RegExpMatchArray) => boolean | void) => {
    const flags = re.flags.includes('g') ? re.flags : `${re.flags}g`;
    const globalRe = new RegExp(re.source, flags);
    for (const m of working.matchAll(globalRe)) {
      const accepted = fn(m);
      if (accepted === false) continue;
      const idx = m.index ?? 0;
      working = `${working.slice(0, idx)} ${working.slice(idx + m[0].length)}`
        .replace(/\s+/g, ' ')
        .trim();
      return true;
    }
    return false;
  };

  // 1. Priority tokens (!1..3 / p1..3 / gấp)
  const matchedPrioCode = consume(/(?:^|\s)(?:!([1-3])|p([1-3]))(?=\s|$)/i, (m) => {
    const n = Number(m[1] ?? m[2]);
    if (n >= 1 && n <= 3) {
      priority = n as TaskPriority;
      return true;
    }
    return false;
  });
  if (!matchedPrioCode) {
    consume(/(?:^|\s)(gấp|khẩn)(?=\s|$)/i, () => {
      priority = 3;
      return true;
    });
  }

  // 2. Period + relative day combos ("sáng mai", "chiều nay", "tối nay", "trưa nay", "đêm nay")
  consume(/(?:^|\s)(sáng|trưa|chiều|tối|đêm|khuya)\s+(nay|mai|mốt)(?=\s|$)/i, (m) => {
    periodHint = mapPeriodWord(m[1]);
    const dayWord = m[2].toLowerCase();
    dueDateVn =
      dayWord === 'nay' ? todayVn : dayWord === 'mai' ? addDaysVn(todayVn, 1) : addDaysVn(todayVn, 2);
    return true;
  });

  // 3. Explicit dd/mm or dd/mm/yyyy
  if (!dueDateVn) {
    consume(/(?:^|\s)(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?(?=\s|$)/, (m) => {
      const d = Number(m[1]);
      const mo = Number(m[2]);
      const todayYear = Number(todayVn.slice(0, 4));
      let y = m[3] ? Number(m[3]) : todayYear;
      if (!isValidYmd(y, mo, d)) return false;
      let candidate = `${y}-${pad2(mo)}-${pad2(d)}`;
      if (!m[3] && candidate < todayVn) {
        // Chỉ đẩy sang năm sau khi ngày đó đã qua hơn 90 ngày (ví dụ cuối năm gõ lịch tháng 1-2 năm tới)
        const elapsedDays = diffCalendarDays(todayVn, candidate);
        if (elapsedDays > 90) {
          y = todayYear + 1;
          if (isValidYmd(y, mo, d)) {
            candidate = `${y}-${pad2(mo)}-${pad2(d)}`;
          }
        }
      }
      dueDateVn = candidate;
      return true;
    });
  }

  // 4. Relative Vietnamese day keywords
  if (!dueDateVn) {
    consume(/(?:^|\s)(hôm nay|ngày mai|ngày kia|ngày mốt|mai|mốt)(?=\s|$)/i, (m) => {
      const rawToken = m[1];
      const w = rawToken.toLowerCase();
      if (w === 'mai' || w === 'mốt') {
        const matchIdx = m.index ?? 0;
        const tokenStart = matchIdx + (m[0].length - rawToken.length);
        const prefix = working.slice(0, tokenStart);
        const isCapitalizedMidSentence =
          tokenStart > 0 && rawToken[0] !== rawToken[0].toLowerCase();
        if (isCapitalizedMidSentence || PERSON_HONORIFIC_BEFORE_NAME_RE.test(prefix)) {
          return false;
        }
      }

      if (w === 'hôm nay') dueDateVn = todayVn;
      else if (w === 'mai' || w === 'ngày mai') dueDateVn = addDaysVn(todayVn, 1);
      else dueDateVn = addDaysVn(todayVn, 2);
      return true;
    });
  }

  // 5. Vietnamese weekdays ("thứ 2".."thứ 7", "t2".."t7", "chủ nhật", "cn")
  if (!dueDateVn) {
    consume(/(?:^|\s)(?:thứ\s*([2-7])|t([2-7])|chủ\s*nhật|cn)(?=\s|$)/i, (m) => {
      const digit = m[1] ?? m[2];
      const targetDow = digit ? Number(digit) - 1 : 0; // T2=1..T7=6, CN=0
      dueDateVn = nextWeekdayVn(todayVn, targetDow);
      return true;
    });
  }

  // 6. Standalone period hint ("sáng", "trưa", "chiều", "tối", "đêm", "khuya") before time
  if (!periodHint) {
    consume(/(?:^|\s)(sáng|trưa|chiều|tối|đêm|khuya)(?=\s+\d{1,2}(?:h|:))/i, (m) => {
      periodHint = mapPeriodWord(m[1]);
      return true;
    });
  }

  // 7. Time range ("9h-10h30", "14:00-15:30") or single time ("9h", "14h30", "9:30", "7h tối")
  const matchedRange = consume(
    /(?:^|\s)(\d{1,2})(?:h|:)(\d{2})?\s*[-–]\s*(\d{1,2})(?:h|:)(\d{2})?(?:\s*(sáng|trưa|chiều|tối|đêm|khuya))?(?=\s|$)/i,
    (m) => {
      const rawSh = Number(m[1]);
      const sm = m[2] ? Number(m[2]) : 0;
      const rawEh = Number(m[3]);
      const em = m[4] ? Number(m[4]) : 0;
      const effPeriod = m[5] ? mapPeriodWord(m[5]) : periodHint;

      const normStart = normalizeHourWithPeriod(rawSh, effPeriod);
      const normEnd = normalizeHourWithPeriod(rawEh, effPeriod);
      const sh = normStart.hour;
      const eh = normEnd.hour;

      if (sh >= 0 && sh <= 23 && sm >= 0 && sm <= 59 && eh >= 0 && eh <= 23 && em >= 0 && em <= 59) {
        startHour = sh;
        startMin = sm;
        midnightDayOffset = normStart.dayOffset;
        let diff = eh * 60 + em - (sh * 60 + sm);
        if (diff <= 0) diff += 1440;
        durationMin = diff > 0 && diff <= 1440 ? diff : 60;
        return true;
      }
      return false;
    }
  );

  if (!matchedRange) {
    consume(
      /(?:^|\s)(\d{1,2})(?:h(\d{2})?|:(\d{2}))(?:\s*(sáng|trưa|chiều|tối|đêm|khuya))?(?=\s|$)/i,
      (m) => {
        const rawH = Number(m[1]);
        const min = m[2] ? Number(m[2]) : m[3] ? Number(m[3]) : 0;
        const effPeriod = m[4] ? mapPeriodWord(m[4]) : periodHint;
        const norm = normalizeHourWithPeriod(rawH, effPeriod);

        if (norm.hour >= 0 && norm.hour <= 23 && min >= 0 && min <= 59) {
          startHour = norm.hour;
          startMin = min;
          midnightDayOffset = norm.dayOffset;
          return true;
        }
        return false;
      }
    );
  }

  // If period hint had no explicit time, keep dueDateVn without forcing fake time
  const hasExplicitTime = startHour !== null;
  let scheduledStart: string | null = null;
  let scheduledEnd: string | null = null;

  if (hasExplicitTime && startHour !== null) {
    const baseDate = dueDateVn ?? todayVn;
    const effectiveDate =
      midnightDayOffset > 0 ? addDaysVn(baseDate, midnightDayOffset) : baseDate;
    dueDateVn = effectiveDate;
    scheduledStart = `${effectiveDate}T${pad2(startHour)}:${pad2(startMin)}`;
    scheduledEnd = addMinutesToLocalDateTime(effectiveDate, startHour, startMin, durationMin);
  }

  const title = working.replace(/^[-–:,\s]+|[-–:,\s]+$/g, '') || rawInput.trim();

  return {
    title,
    dueDateVn,
    scheduledStart,
    scheduledEnd,
    priority,
    hasExplicitTime
  };
}

/**
 * Neo lại cặp scheduledStart/scheduledEnd sang ngày người dùng chọn tay,
 * giữ nguyên khung giờ và độ lệch ngày nếu sự kiện vắt qua nửa đêm.
 */
export function reanchorScheduleToDate(
  scheduledStart: string | null,
  scheduledEnd: string | null,
  targetDateVn: string
): { scheduledStart: string | null; scheduledEnd: string | null } {
  if (!scheduledStart || !/^\d{4}-\d{2}-\d{2}$/.test(targetDateVn)) {
    return { scheduledStart, scheduledEnd };
  }
  const origStartDate = scheduledStart.slice(0, 10);
  const startTimePart = scheduledStart.slice(11);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(origStartDate) || !startTimePart) {
    return { scheduledStart, scheduledEnd };
  }
  const nextStart = `${targetDateVn}T${startTimePart}`;
  if (!scheduledEnd) {
    return { scheduledStart: nextStart, scheduledEnd: null };
  }
  const origEndDate = scheduledEnd.slice(0, 10);
  const endTimePart = scheduledEnd.slice(11);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(origEndDate) || !endTimePart) {
    return { scheduledStart: nextStart, scheduledEnd };
  }
  const dayDiff = diffCalendarDays(origEndDate, origStartDate);
  const nextEndDate = dayDiff === 0 ? targetDateVn : addDaysVn(targetDateVn, dayDiff);
  return {
    scheduledStart: nextStart,
    scheduledEnd: `${nextEndDate}T${endTimePart}`
  };
}
