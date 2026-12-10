import { addDaysVn } from '../date-vn';
import type {
  TrackerAppItem,
  TrackerDayDoc,
  TrackerFundId,
  TrackerFundWithdrawal,
  TrackerPrefsDoc,
  TrackerRoadDoc
} from '../types';
import {
  ROADMAP_BACKBONE_DEFAULT,
  ROADMAP_DAYS,
  ROADMAP_START_VN,
  TRACKER_CV_TARGETS,
  TRACKER_DAY_DEFAULT,
  TRACKER_FUNDS,
  TRACKER_PREFS_DEFAULT
} from './plan';

export interface TrackerState {
  days: Record<string, TrackerDayDoc>;
  road: TrackerRoadDoc;
  apps: { list: TrackerAppItem[] };
  prefs: TrackerPrefsDoc;
}

export type DayStatusKind = 'full' | 'min' | 'none';
export type CellStateKind = 'full' | 'min' | 'miss' | 'fut';

export interface TemplateScheduleBlock {
  t: string;
  e: string;
  l: string;
  s?: string;
  hard?: boolean;
}

export interface WeekGoalMetric {
  l: string;
  s?: string;
  v: number;
  t: number;
  u: string;
}

export type WeekGoalGroup = [string, WeekGoalMetric[]];

export interface FundProgress {
  id: TrackerFundId;
  name: string;
  note: string;
  tg: number;
  got: number;
  spent: number;
}

export function isDayKey(k: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(k);
}

function toUtcMs(dateVn: string): number {
  const [y, m, d] = dateVn.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

export function dayOfWeekVn(dateVn: string): number {
  const [y, m, d] = dateVn.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function nextDayKey(dateVn: string): string {
  return addDaysVn(dateVn, 1);
}

export function getRoadmapStartVn(stateOrPrefs?: { prefs?: TrackerPrefsDoc } | TrackerPrefsDoc | null): string {
  const prefs =
    stateOrPrefs && 'prefs' in stateOrPrefs ? stateOrPrefs.prefs : (stateOrPrefs as TrackerPrefsDoc | undefined);
  const raw = prefs?.roadmapStartVn;
  return typeof raw === 'string' && isDayKey(raw) ? raw : ROADMAP_START_VN;
}

export function getRoadmapBackbone(stateOrPrefs?: { prefs?: TrackerPrefsDoc } | TrackerPrefsDoc | null): string {
  const prefs =
    stateOrPrefs && 'prefs' in stateOrPrefs ? stateOrPrefs.prefs : (stateOrPrefs as TrackerPrefsDoc | undefined);
  const raw = prefs?.backboneGoal?.trim();
  return raw ? raw : ROADMAP_BACKBONE_DEFAULT;
}

export function startOffsetOf(startVn: string = ROADMAP_START_VN): number {
  return (dayOfWeekVn(startVn) + 6) % 7;
}

export function planWeeksCount(startVn: string = ROADMAP_START_VN): number {
  return Math.ceil((ROADMAP_DAYS + startOffsetOf(startVn)) / 7);
}

export function roadmapEndVn(startVn: string = ROADMAP_START_VN): string {
  return addDaysVn(startVn, ROADMAP_DAYS - 1);
}

export function idxOfPlanDay(dateVn: string, startVn: string = ROADMAP_START_VN): number {
  return Math.round((toUtcMs(dateVn) - toUtcMs(startVn)) / 86_400_000);
}

export function clampPlanWeek(w: number, startVn: string = ROADMAP_START_VN): number {
  return Math.max(1, Math.min(planWeeksCount(startVn), w));
}

export function weekOfPlanDay(dateVn: string, startVn: string = ROADMAP_START_VN): number {
  return clampPlanWeek(
    Math.floor((idxOfPlanDay(dateVn, startVn) + startOffsetOf(startVn)) / 7) + 1,
    startVn
  );
}

export function isInPlan(dateVn: string, startVn: string = ROADMAP_START_VN): boolean {
  const idx = idxOfPlanDay(dateVn, startVn);
  return idx >= 0 && idx < ROADMAP_DAYS;
}

export function isAfterPlan(dateVn: string, startVn: string = ROADMAP_START_VN): boolean {
  return idxOfPlanDay(dateVn, startVn) >= ROADMAP_DAYS;
}

export function isBeforePlan(dateVn: string, startVn: string = ROADMAP_START_VN): boolean {
  return idxOfPlanDay(dateVn, startVn) < 0;
}

export function planStatus(dateVn: string, startVn: string = ROADMAP_START_VN): 'before' | 'active' | 'completed' {
  const idx = idxOfPlanDay(dateVn, startVn);
  if (idx < 0) return 'before';
  if (idx >= ROADMAP_DAYS) return 'completed';
  return 'active';
}

export function roadWeekFor(planWeek: number): number {
  return Math.min(12, Math.max(1, planWeek));
}

export function phaseOfWeek(planWeek: number): string {
  return planWeek <= 4 ? 'Nền móng' : planWeek <= 8 ? 'Tăng tốc' : 'Về đích';
}

export function calWeekDays(dateVn: string): string[] {
  const dow = dayOfWeekVn(dateVn);
  const mondayOffset = -((dow + 6) % 7);
  return Array.from({ length: 7 }, (_, i) => addDaysVn(dateVn, mondayOffset + i));
}

export function weekSlots(planWeek: number, startVn: string = ROADMAP_START_VN): Array<string | null> {
  const offset = startOffsetOf(startVn);
  return Array.from({ length: 7 }, (_, i) => {
    const j = (planWeek - 1) * 7 + i - offset;
    return j >= 0 && j < ROADMAP_DAYS ? addDaysVn(startVn, j) : null;
  });
}

export function weekDays(planWeek: number, startVn: string = ROADMAP_START_VN): string[] {
  return weekSlots(planWeek, startVn).filter((k): k is string => k !== null);
}

export function thisWeekDays(todayVn: string, startVn: string = ROADMAP_START_VN): string[] {
  return isInPlan(todayVn, startVn) ? weekDays(weekOfPlanDay(todayVn, startVn), startVn) : calWeekDays(todayVn);
}

export function formatVnShortDate(dateVn: string): string {
  const [, m, d] = dateVn.split('-');
  return `${d}/${m}`;
}

export function formatVnFullDate(dateVn: string): string {
  const [y, m, d] = dateVn.split('-');
  return `${d}/${m}/${y}`;
}

export function formatNumberVi(v: number): string {
  return String(v).replace('.', ',');
}

export function formatDurationVi(hours: number): string {
  return hours < 1 ? `${Math.round(hours * 60)} phút` : `${formatNumberVi(hours)} giờ`;
}

export function formatMoneyShort(v: number): string {
  const rounded = Math.round(Number(v) || 0);
  if (rounded >= 1e6) return `${formatNumberVi(Math.round(rounded / 1e5) / 10)} triệu`;
  if (rounded >= 1000) return `${formatNumberVi(Math.round(rounded / 1000))} nghìn`;
  return `${rounded} đ`;
}

export function normalizeTrackerPrefs(v: Partial<TrackerPrefsDoc> | undefined | null): TrackerPrefsDoc {
  const t: Partial<TrackerPrefsDoc['targets']> = v?.targets ?? {};
  const pos = (x: unknown) => Math.max(0, Math.round(Number(x) || 0));
  const grab = (Array.isArray(v?.grab) ? v.grab : [])
    .filter((g) => g && isDayKey(String(g.from)) && Array.isArray(g.days))
    .map((g) => ({
      from: g.from,
      days: g.days.filter((n) => Number.isInteger(n) && n >= 0 && n <= 6)
    }))
    .sort((a, b) => a.from.localeCompare(b.from));

  const withdrawals: TrackerFundWithdrawal[] = (Array.isArray(v?.withdrawals) ? v.withdrawals : [])
    .filter(
      (w): w is TrackerFundWithdrawal =>
        Boolean(w) &&
        typeof w.id === 'string' &&
        w.id.trim().length > 0 &&
        isDayKey(String(w.date)) &&
        Number.isFinite(Number(w.amount)) &&
        Number(w.amount) > 0
    )
    .map((w) => {
      const normalized: TrackerFundWithdrawal = {
        id: w.id.trim().slice(0, 64),
        date: w.date,
        amount: pos(w.amount),
        note: typeof w.note === 'string' ? w.note.slice(0, 200) : ''
      };
      if (w.fundId === 'sg' || w.fundId === 'pc' || w.fundId === 'moto') {
        normalized.fundId = w.fundId;
      }
      return normalized;
    });

  const base: TrackerPrefsDoc = {
    grab: grab.length ? grab : TRACKER_PREFS_DEFAULT.grab.map((g) => ({ ...g, days: [...g.days] })),
    start: pos(v?.start),
    targets: {
      sg: pos(t.sg),
      pc: pos(t.pc),
      moto: pos(t.moto)
    }
  };
  if (withdrawals.length > 0) {
    base.withdrawals = withdrawals;
  }
  if (typeof v?.roadmapStartVn === 'string' && isDayKey(v.roadmapStartVn)) {
    base.roadmapStartVn = v.roadmapStartVn;
  }
  if (typeof v?.backboneGoal === 'string' && v.backboneGoal.trim().length > 0) {
    base.backboneGoal = v.backboneGoal.trim().slice(0, 400);
  }
  return base;
}

export function buildTrackerStateFromDocs(docs: Record<string, unknown>): TrackerState {
  const days: Record<string, TrackerDayDoc> = {};
  let road: TrackerRoadDoc = { done: {} };
  let apps: { list: TrackerAppItem[] } = { list: [] };
  let prefs: TrackerPrefsDoc = normalizeTrackerPrefs(TRACKER_PREFS_DEFAULT);

  for (const [id, raw] of Object.entries(docs)) {
    if (!raw || typeof raw !== 'object') continue;
    if (id === 'road') {
      const r = raw as TrackerRoadDoc;
      road = { done: { ...(r.done ?? {}) } };
    } else if (id === 'apps') {
      const a = raw as { list?: TrackerAppItem[] };
      apps = { list: Array.isArray(a.list) ? a.list.slice() : [] };
    } else if (id === 'prefs') {
      prefs = normalizeTrackerPrefs(raw as Partial<TrackerPrefsDoc>);
    } else if (id.startsWith('d-') && isDayKey(id.slice(2))) {
      days[id.slice(2)] = { ...(raw as TrackerDayDoc) };
    }
  }

  return { days, road, apps, prefs };
}

export function getDayDoc(state: TrackerState, dateVn: string): Required<Omit<TrackerDayDoc, 'type'>> & {
  type?: 'grab' | 'free';
} {
  return { ...TRACKER_DAY_DEFAULT, ...(state.days[dateVn] ?? {}) };
}

export function appsOnDay(state: TrackerState, dateVn: string): number {
  return state.apps.list.filter((a) => a.date === dateVn).length;
}

export function grabSetOn(state: TrackerState, dateVn: string): number[] {
  const rules = state.prefs.grab.length ? state.prefs.grab : TRACKER_PREFS_DEFAULT.grab;
  let current = rules[0].days;
  for (const g of rules) {
    if (g.from <= dateVn) current = g.days;
  }
  return current;
}

export function isDefaultGrabDay(state: TrackerState, dateVn: string): boolean {
  return grabSetOn(state, dateVn).includes(dayOfWeekVn(dateVn));
}

export function isGrabDay(state: TrackerState, dateVn: string): boolean {
  const explicit = state.days[dateVn]?.type;
  return explicit ? explicit === 'grab' : isDefaultGrabDay(state, dateVn);
}

// Language turn follows sessions actually completed before dateVn (2 Anh -> 1 Nhật)
export function langOfDay(state: TrackerState, dateVn: string): 'Anh' | 'Nhật' {
  let completedBefore = 0;
  for (const k of Object.keys(state.days)) {
    if (k < dateVn && state.days[k]?.lang) {
      completedBefore++;
    }
  }
  return completedBefore % 3 === 2 ? 'Nhật' : 'Anh';
}

export function videosPostedCount(d: Pick<TrackerDayDoc, 'vshort' | 'vlong'>): number {
  return (d.vshort ?? 0) + (d.vlong ?? 0);
}

// Tomorrow is a free day => tonight stream & bedtime run an hour later (+3h stream vs +2.5h)
export function isLateNight(state: TrackerState, dateVn: string): boolean {
  return !isGrabDay(state, nextDayKey(dateVn));
}

export function bedTimeOf(state: TrackerState, dateVn: string): '23:30' | '22:30' {
  return isLateNight(state, dateVn) ? '23:30' : '22:30';
}

export function streamLengthHours(state: TrackerState, dateVn: string): 3 | 2.5 {
  return isLateNight(state, dateVn) ? 3 : 2.5;
}

export function contentHoursOf(state: TrackerState, dateVn: string, d = getDayDoc(state, dateVn)): number {
  return (d.content ?? 0) + (d.stream ? streamLengthHours(state, dateVn) : 0);
}

export function dayStatus(state: TrackerState, dateVn: string): DayStatusKind {
  const d = getDayDoc(state, dateVn);
  const cv = appsOnDay(state, dateVn);
  if (isGrabDay(state, dateVn)) {
    const small = cv >= 1 || videosPostedCount(d) >= 1;
    if (d.lang && small) return 'full';
    return d.lang || small ? 'min' : 'none';
  }
  if (d.deep >= 3 && contentHoursOf(state, dateVn, d) >= 2) return 'full';
  if (d.deep >= 3 || (d.deep >= 0.5 && (d.commit >= 1 || cv >= 1))) return 'min';
  return 'none';
}

export function dayStatusLabel(
  state: TrackerState,
  dateVn: string,
  todayVn: string
): { title: string; subtitle: string; kind: DayStatusKind } {
  const st = dayStatus(state, dateVn);
  const g = isGrabDay(state, dateVn);
  const d = getDayDoc(state, dateVn);
  const cv = appsOnDay(state, dateVn);
  const lg = langOfDay(state, dateVn);
  const past = dateVn < todayVn;
  const future = dateVn > todayVn;
  const missed = past ? 'Quên ghi thì tick bù ở dưới.' : '';

  if (g) {
    if (st === 'full') return { kind: st, title: 'Ngày Grab trọn vẹn', subtitle: 'Có ngôn ngữ và một việc cho mục tiêu.' };
    if (st === 'min') {
      return {
        kind: st,
        title: 'Đã giữ chuỗi',
        subtitle: `Thêm ${d.lang ? '1 CV hoặc đăng 1 video' : `20 phút tiếng ${lg}`} để trọn ngày.`
      };
    }
    if (future) return { kind: st, title: 'Chưa tới', subtitle: 'Ngày chạy Grab: chỉ cần 1 việc nhỏ dưới đây.' };
    return {
      kind: st,
      title: past ? 'Bỏ lỡ' : 'Chưa tính',
      subtitle: missed || 'Chỉ cần 1 việc nhỏ, làm lúc chờ khách.'
    };
  }

  const ch = contentHoursOf(state, dateVn, d);
  const nIT = Math.max(0, 3 - d.deep);
  const nCT = Math.max(0, 2 - ch);
  const toFull = [nIT ? `${formatDurationVi(nIT)} IT` : '', nCT ? `${formatDurationVi(nCT)} content` : '']
    .filter(Boolean)
    .join(' và ');

  if (st === 'full') return { kind: st, title: 'Ngày đủ', subtitle: 'Đủ 3 giờ IT và 2 giờ content.' };
  if (st === 'min') return { kind: st, title: 'Đã giữ chuỗi', subtitle: `Thêm ${toFull} để thành ngày đủ.` };
  if (future) return { kind: st, title: 'Chưa tới', subtitle: 'Ngày tự do: 3 giờ IT và 2 giờ content là ngày đủ.' };

  const need: string[] = [];
  if (d.deep < 0.5) need.push(`${formatDurationVi(0.5 - d.deep)} IT`);
  if (d.commit < 1 && cv < 1) need.push('1 commit hoặc 1 CV');
  return {
    kind: st,
    title: past ? 'Bỏ lỡ' : 'Chưa tính',
    subtitle: missed || `Để giữ chuỗi: thêm ${need.join(' và ')}.`
  };
}

export function cellState(state: TrackerState, dateVn: string, todayVn: string): CellStateKind {
  const st = dayStatus(state, dateVn);
  if (st !== 'none') return st;
  return dateVn < todayVn ? 'miss' : 'fut';
}

export function computeStreak(state: TrackerState, todayVn: string): number {
  let cursor = todayVn;
  if (dayStatus(state, cursor) === 'none') {
    cursor = addDaysVn(cursor, -1);
  }
  let count = 0;
  while (count < 400 && dayStatus(state, cursor) !== 'none') {
    count++;
    cursor = addDaysVn(cursor, -1);
  }
  return count;
}

export function computeWeekGoals(
  state: TrackerState,
  dayKeys: string[],
  cvTarget: number
): WeekGoalGroup[] {
  const ds = dayKeys.map((k) => getDayDoc(state, k));
  const n = dayKeys.length;
  const free = dayKeys.filter((k) => !isGrabDay(state, k)).length;
  const sum = (f: 'deep' | 'commit' | 'vlong' | 'vshort') =>
    ds.reduce((s, d) => s + (Number(d[f]) || 0), 0);
  const cnt = (f: 'stream' | 'lang' | 'gym' | 'wake' | 'sleep') =>
    ds.filter((d) => Boolean(d[f])).length;
  const langCount = (l: 'Anh' | 'Nhật') =>
    dayKeys.filter((k) => getDayDoc(state, k).lang && langOfDay(state, k) === l).length;

  return [
    [
      'IT',
      [
        { l: 'Giờ IT', v: sum('deep'), t: 3 * free, u: ' giờ' },
        {
          l: 'CV đã gửi',
          v: state.apps.list.filter((a) => dayKeys.includes(a.date)).length,
          t: cvTarget,
          u: ''
        },
        { l: 'Commit', v: sum('commit'), t: free, u: '' }
      ]
    ],
    [
      'Content',
      [
        { l: 'Stream', v: cnt('stream'), t: Math.min(3, free), u: ' buổi' },
        { l: 'Video dài', v: sum('vlong'), t: 2, u: '' },
        { l: 'Short', v: sum('vshort'), t: 3, u: '' }
      ]
    ],
    [
      'Ngôn ngữ',
      [
        {
          l: 'Ngày có học',
          s: `Anh ${langCount('Anh')} · Nhật ${langCount('Nhật')}`,
          v: cnt('lang'),
          t: Math.max(1, n - 1),
          u: ' ngày'
        }
      ]
    ],
    [
      'Sức khỏe',
      [
        { l: 'Gym', v: cnt('gym'), t: Math.min(3, free), u: ' buổi' },
        { l: 'Dậy đúng giờ', v: cnt('wake'), t: n, u: ' ngày' },
        { l: 'Lên giường đúng giờ', v: cnt('sleep'), t: n, u: ' ngày' }
      ]
    ]
  ];
}

export function getCvTargetForPlanWeek(planWeek: number): number {
  return TRACKER_CV_TARGETS[planWeek - 1] ?? 0;
}

export function computeMoneySavedGross(state: TrackerState): number {
  const saved = Object.values(state.days).reduce((sum, d) => sum + (Number(d.money) || 0), 0);
  return (state.prefs.start || 0) + saved;
}

export function computeMoneyWithdrawn(state: TrackerState): number {
  return (state.prefs.withdrawals ?? []).reduce((sum, w) => sum + (Number(w.amount) || 0), 0);
}

export function computeMoneyTotal(state: TrackerState): number {
  return Math.max(0, computeMoneySavedGross(state) - computeMoneyWithdrawn(state));
}

export function computeFundsState(state: TrackerState): {
  funds: FundProgress[];
  current: FundProgress | null;
  leftover: number;
  total: number;
  gross: number;
  withdrawn: number;
} {
  const gross = computeMoneySavedGross(state);
  const withdrawn = computeMoneyWithdrawn(state);
  const total = Math.max(0, gross - withdrawn);

  const spentByFund: Record<TrackerFundId, number> = { sg: 0, pc: 0, moto: 0 };
  for (const w of state.prefs.withdrawals ?? []) {
    if (w.fundId === 'sg' || w.fundId === 'pc' || w.fundId === 'moto') {
      spentByFund[w.fundId] += Number(w.amount) || 0;
    }
  }

  let left = total;
  let stop = false;

  const funds: FundProgress[] = TRACKER_FUNDS.map((f) => {
    const tg = state.prefs.targets[f.id] || 0;
    const spent = spentByFund[f.id];
    let got = 0;
    if (!stop) {
      if (!tg) {
        stop = true;
      } else {
        const remainingNeed = Math.max(0, tg - spent);
        got = Math.min(left, remainingNeed);
        left -= got;
        if (got + spent < tg) stop = true;
      }
    }
    return { id: f.id, name: f.name, note: f.note, tg, got, spent };
  });

  const current = funds.find((f) => !f.tg || f.got + f.spent < f.tg) ?? null;
  return { funds, current, leftover: left, total, gross, withdrawn };
}

export function parseDeepWorkWindow(raw?: string): { start: string; end: string } | null {
  if (!raw) return null;
  const m = raw.trim().match(/^(\d{2}:\d{2})\s*[-–]\s*(\d{2}:\d{2})$/);
  if (!m) return null;
  const [, start, end] = m;
  const [sh, sm] = start.split(':').map(Number);
  const [eh, em] = end.split(':').map(Number);
  if (sh > 23 || sm > 59 || eh > 23 || em > 59) return null;
  // Chỉ áp dụng nếu khung hợp lệ nằm gọn trong buổi sáng (sau thức dậy 07:35 và trước 13:00 để giữ khung ăn trưa)
  if (start < '07:35' || end >= '13:00' || end <= start) return null;
  return { start, end };
}

export function templatePlanOfDay(
  state: TrackerState,
  dateVn: string,
  deepWorkWindow?: string
): TemplateScheduleBlock[] {
  const late = isLateNight(state, dateVn);
  const bed = bedTimeOf(state, dateVn);
  const dow = dayOfWeekVn(dateVn);
  const langLabel = `Ngôn ngữ 20 phút: tiếng ${langOfDay(state, dateVn)}`;

  if (isGrabDay(state, dateVn)) {
    return [
      { t: '05:45', e: '06:00', l: 'Dậy, giãn cơ 10 phút', hard: true },
      { t: '06:00', e: '06:30', l: langLabel, s: 'Làm trước khi đi, hoặc lúc chờ khách đầu tiên' },
      {
        t: '06:30',
        e: '21:00',
        l: 'Chạy Grab',
        s: 'Lúc dừng chờ khách: gửi 1 CV, đăng short dựng sẵn, chụp 1 tấm ảnh'
      },
      { t: '21:00', e: '22:00', l: 'Về, tắm, ăn, cất tiền để dành' },
      late
        ? { t: '22:00', e: bed, l: 'Ghi lại ngày, rồi phim, game thoải mái', s: 'Mai là ngày tự do' }
        : { t: '22:00', e: bed, l: 'Ghi lại ngày trong 2 phút, thư giãn nhẹ' },
      { t: bed, e: '', l: 'Lên giường', hard: true, s: late ? '' : 'Mai chạy Grab từ sáng sớm' }
    ];
  }

  const dw = parseDeepWorkWindow(deepWorkWindow) ?? { start: '08:30', end: '11:30' };
  const ss = late ? '20:00' : '19:30';
  const se = late ? '23:00' : '22:00';
  return [
    {
      t: '07:30',
      e: dw.start,
      l: 'Dậy, vận động 10 phút, ăn sáng',
      hard: true,
      s: dow === 1 ? 'Thứ hai: thêm 15 phút mở tab Thói quen, chọn việc chính' : ''
    },
    { t: dw.start, e: dw.end, l: 'IT (Deep Work)', hard: true, s: 'Làm 1 việc chính của tuần. Điện thoại để xa' },
    { t: dw.end, e: '13:00', l: 'Ăn trưa, nghỉ' },
    { t: '13:00', e: '13:30', l: langLabel },
    dow === 5
      ? { t: '13:30', e: '16:30', l: 'Content hoặc ô mở', s: 'Dựng video, thử thứ mới, hoặc nghỉ hẳn' }
      : { t: '13:30', e: '16:30', l: 'Content', s: 'Dựng video, thumbnail, cắt short' },
    { t: '16:30', e: '18:00', l: 'Gym, tắm' },
    { t: '18:00', e: ss, l: 'Ăn tối, chuẩn bị stream' },
    { t: ss, e: se, l: 'Stream', hard: true, s: 'Giờ cố định để người xem biết lúc nào vào' },
    { t: se, e: bed, l: 'Ghi lại ngày, review 3 dòng' },
    { t: bed, e: '', l: 'Lên giường', hard: true, s: late ? 'Mai là ngày tự do' : 'Mai chạy Grab từ sáng sớm' }
  ];
}

export function parseThousandVndInput(raw: string): number {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return 0;
  const thousands = Number.parseInt(digits, 10);
  if (!Number.isFinite(thousands) || thousands <= 0) return 0;
  return Math.min(1_000_000_000, thousands * 1000);
}
