import { addDaysVn } from './date-vn';
import type { TaskPriority } from './types';

export interface ParsedQuickAdd {
  title: string;
  dueDateVn: string | null;
  scheduledStart: string | null; // YYYY-MM-DDTHH:mm
  scheduledEnd: string | null;   // YYYY-MM-DDTHH:mm
  priority: TaskPriority;
  hasExplicitTime: boolean;
}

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

function addMinutesToLocalDateTime(dateVn: string, hour: number, minute: number, addMin: number): string {
  const total = hour * 60 + minute + addMin;
  const dayShift = Math.floor(total / 1440);
  const rem = ((total % 1440) + 1440) % 1440;
  const targetDate = dayShift === 0 ? dateVn : addDaysVn(dateVn, dayShift);
  return `${targetDate}T${pad2(Math.floor(rem / 60))}:${pad2(rem % 60)}`;
}

/**
 * Bộ đọc ngôn ngữ tự nhiên tiếng Việt cho ô thêm nhanh.
 * Hỗ trợ:
 * - "mai 9h họp", "hôm nay 19h30 stream", "ngày kia 14:00 review"
 * - "thứ 6 14h30 tập gym", "t6 8h", "cn 10h"
 * - "15/12 nộp báo cáo", "15/12/2026 9h30"
 * - "sáng nay", "chiều nay 3h gọi khách", "tối nay 8h30"
 * - Độ ưu tiên: "!1", "!2", "!3", "p1", "p2", "p3", "gấp"
 */
export function parseVietnameseQuickAdd(rawInput: string, todayVn: string): ParsedQuickAdd {
  let working = rawInput.trim();
  let dueDateVn: string | null = null;
  let periodHint: 'morning' | 'afternoon' | 'evening' | null = null;
  let startHour: number | null = null;
  let startMin = 0;
  let durationMin = 60;
  let priority: TaskPriority = 0;

  const consume = (re: RegExp, fn: (m: RegExpMatchArray) => boolean | void) => {
    const m = working.match(re);
    if (!m) return false;
    const accepted = fn(m);
    if (accepted === false) return false;
    working = `${working.slice(0, m.index ?? 0)} ${working.slice((m.index ?? 0) + m[0].length)}`.replace(/\s+/g, ' ').trim();
    return true;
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

  // 2. Period + relative day combos ("sáng mai", "chiều nay", "tối nay", "sáng nay")
  consume(/(?:^|\s)(sáng|chiều|tối)\s+(nay|mai|mốt)(?=\s|$)/i, (m) => {
    const period = m[1].toLowerCase();
    const dayWord = m[2].toLowerCase();
    periodHint = period === 'sáng' ? 'morning' : period === 'chiều' ? 'afternoon' : 'evening';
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
        y = todayYear + 1;
        if (isValidYmd(y, mo, d)) {
          candidate = `${y}-${pad2(mo)}-${pad2(d)}`;
        }
      }
      dueDateVn = candidate;
      return true;
    });
  }

  // 4. Relative Vietnamese day keywords
  if (!dueDateVn) {
    consume(/(?:^|\s)(hôm nay|ngày mai|ngày kia|ngày mốt|mai|mốt)(?=\s|$)/i, (m) => {
      const w = m[1].toLowerCase();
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

  // 6. Standalone period hint ("sáng", "chiều", "tối") if followed by time
  if (!periodHint) {
    consume(/(?:^|\s)(sáng|chiều|tối)(?=\s+\d{1,2}(?:h|:))/i, (m) => {
      const p = m[1].toLowerCase();
      periodHint = p === 'sáng' ? 'morning' : p === 'chiều' ? 'afternoon' : 'evening';
      return true;
    });
  }

  // 7. Time range ("9h-10h30", "14:00-15:30") or single time ("9h", "14h30", "9:30", "3h")
  const matchedRange = consume(
    /(?:^|\s)(\d{1,2})(?:h|:)(\d{2})?\s*[-–]\s*(\d{1,2})(?:h|:)(\d{2})?(?=\s|$)/i,
    (m) => {
      let sh = Number(m[1]);
      const sm = m[2] ? Number(m[2]) : 0;
      let eh = Number(m[3]);
      const em = m[4] ? Number(m[4]) : 0;
      if ((periodHint === 'afternoon' || periodHint === 'evening') && sh >= 1 && sh <= 11) {
        sh += 12;
        if (eh >= 1 && eh <= 11) eh += 12;
      }
      if (sh >= 0 && sh <= 23 && sm >= 0 && sm <= 59 && eh >= 0 && eh <= 23 && em >= 0 && em <= 59) {
        startHour = sh;
        startMin = sm;
        const diff = eh * 60 + em - (sh * 60 + sm);
        durationMin = diff > 0 ? diff : 60;
        return true;
      }
      return false;
    }
  );

  if (!matchedRange) {
    consume(/(?:^|\s)(\d{1,2})(?:h(\d{2})?|:(\d{2}))(?=\s|$)/i, (m) => {
      let h = Number(m[1]);
      const min = m[2] ? Number(m[2]) : m[3] ? Number(m[3]) : 0;
      if (periodHint === 'afternoon' && h >= 1 && h <= 6) h += 12;
      else if (periodHint === 'evening' && h >= 6 && h <= 11) h += 12;
      if (h >= 0 && h <= 23 && min >= 0 && min <= 59) {
        startHour = h;
        startMin = min;
        return true;
      }
      return false;
    });
  }

  // If period hint had no explicit time, keep dueDateVn without forcing fake time
  const hasExplicitTime = startHour !== null;
  let scheduledStart: string | null = null;
  let scheduledEnd: string | null = null;

  if (hasExplicitTime && startHour !== null) {
    const effectiveDate = dueDateVn ?? todayVn;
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
