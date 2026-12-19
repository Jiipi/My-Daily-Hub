/**
 * Tiện ích chuẩn hóa ngày giờ theo múi giờ Việt Nam (Asia/Ho_Chi_Minh, UTC+7).
 * Khắc phục triệt để lỗi lệch ngày khi Cron chạy lúc 05:50 sáng VN (22:50 UTC hôm trước).
 */

export interface VnDateParts {
  dateVn: string;       // YYYY-MM-DD
  year: number;
  month: number;        // 1..12
  day: number;          // 1..31
  hour: number;         // 0..23
  minute: number;       // 0..59
  dayOfWeek: number;    // 0 (Chủ nhật) .. 6 (Thứ bảy)
  isoWeekVn: string;    // YYYY-Www
}

const WEEKDAY_MAP: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6
};

export function getVnDateParts(now: Date = new Date()): VnDateParts {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    weekday: 'short',
    hourCycle: 'h23'
  });

  const parts = formatter.formatToParts(now);
  const map: Record<string, string> = {};
  for (const p of parts) {
    if (p.type !== 'literal') {
      map[p.type] = p.value;
    }
  }

  const year = Number(map.year);
  const month = Number(map.month);
  const day = Number(map.day);
  const hour = Number(map.hour === '24' ? '0' : map.hour);
  const minute = Number(map.minute);
  const dayOfWeek = WEEKDAY_MAP[map.weekday] ?? 0;
  const dateVn = `${map.year}-${map.month}-${map.day}`;

  return {
    dateVn,
    year,
    month,
    day,
    hour,
    minute,
    dayOfWeek,
    isoWeekVn: computeIsoWeek(year, month, day)
  };
}

export function computeIsoWeek(year: number, month: number, day: number): string {
  const utc = new Date(Date.UTC(year, month - 1, day));
  const dayNum = utc.getUTCDay() || 7;
  utc.setUTCDate(utc.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((utc.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${utc.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export function addDaysVn(dateVn: string, days: number): string {
  const [y, m, d] = dateVn.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function isItemCleanOnDate(washUntilDateVn: string | null, todayVn: string): boolean {
  if (!washUntilDateVn) return true;
  return washUntilDateVn <= todayVn;
}

/**
 * Ngày tính cho rà soát cuối ngày: nếu người dùng viết trước 04:00 sáng VN (00:00–03:59),
 * ghi nhận cho ngày hôm trước để sáng dậy vẫn còn lời dặn "Sáng mai làm gì đầu tiên".
 */
export function getEffectiveReviewDateVn(now: Date = new Date()): string {
  const vn = getVnDateParts(now);
  return vn.hour < 4 ? addDaysVn(vn.dateVn, -1) : vn.dateVn;
}

/**
 * Định dạng gọn dd/MM cho thông báo toast & nhãn thân thiện tiếng Việt.
 */
export function formatDdMmVn(dateVn: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateVn);
  if (!m) return dateVn;
  return `${m[3]}/${m[2]}`;
}

/**
 * Định dạng đầy đủ dd/MM/yyyy cho ngày bảo hành hoặc ngày khác năm.
 */
export function formatDdMmYyyyVn(dateVn: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateVn);
  if (!m) return dateVn;
  return `${m[3]}/${m[2]}/${m[1]}`;
}

/**
 * Định dạng dd/MM nếu cùng năm với referenceTodayVn, ngược lại kèm đủ năm dd/MM/yyyy.
 */
export function formatSmartDateVn(dateVn: string, referenceTodayVn: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateVn);
  if (!m) return dateVn;
  const refYear = referenceTodayVn.slice(0, 4);
  return m[1] === refYear ? `${m[3]}/${m[2]}` : `${m[3]}/${m[2]}/${m[1]}`;
}

/**
 * Chuyển đổi an toàn ISO timestamp (UTC hoặc có offset) sang ngày lịch Việt Nam YYYY-MM-DD.
 * Nếu đầu vào đã là YYYY-MM-DD thì giữ nguyên, tránh lỗi lệch ngày trong khung 00:00–06:59 VN.
 */
export function isoToDateVn(isoOrDate: string): string {
  const trimmed = isoOrDate.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  const dt = new Date(trimmed);
  if (!Number.isNaN(dt.getTime())) {
    return getVnDateParts(dt).dateVn;
  }
  return trimmed.slice(0, 10);
}
