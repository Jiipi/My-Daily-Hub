import { describe, expect, it } from 'vitest';
import {
  buildTrackerStateFromDocs,
  cellState,
  computeFundsState,
  computeStreak,
  computeWeekGoals,
  contentHoursOf,
  dayStatus,
  dayStatusLabel,
  isGrabDay,
  langOfDay,
  streamLengthHours,
  templatePlanOfDay,
  weekDays
} from '../src/shared/roadmap/logic';
import { ROADMAP_WEEK_TASKS, TRACKER_PREFS_DEFAULT } from '../src/shared/roadmap/plan';
import { parseVietnameseQuickAdd } from '../src/shared/nl-parse';
import { layoutOverlappingBlocks } from '../src/shared/event-layout';

describe('Shared Pure Logic — Lộ trình 90 ngày, NL Parser & Calendar Layout', () => {
  it('preserves exact 12-week roadmap task counts and stream bonus hours depending on tomorrow day type', () => {
    expect(ROADMAP_WEEK_TASKS).toHaveLength(12);
    expect(ROADMAP_WEEK_TASKS[0][0]).toEqual(['IT', 'Dọn repo đồ án, viết README có ảnh kết quả']);

    const state = buildTrackerStateFromDocs({ prefs: TRACKER_PREFS_DEFAULT });
    // Default Grab days: CN(0), T3(2), T4(3), T7(6) => Free days: T2(1), T5(4), T6(5)
    // 2026-12-10 is Thu (T5, free), tomorrow 2026-12-11 is Fri (T6, free) => lateNight => streamLen = 3h
    expect(isGrabDay(state, '2026-12-10')).toBe(false);
    expect(isGrabDay(state, '2026-12-11')).toBe(false);
    expect(streamLengthHours(state, '2026-12-10')).toBe(3);

    // 2026-12-11 is Fri (T6, free), tomorrow 2026-12-12 is Sat (T7, Grab) => early bedtime => streamLen = 2.5h
    expect(isGrabDay(state, '2026-12-12')).toBe(true);
    expect(streamLengthHours(state, '2026-12-11')).toBe(2.5);

    // Ticking stream alone on free day adds 3h or 2.5h content
    const withStream = buildTrackerStateFromDocs({
      prefs: TRACKER_PREFS_DEFAULT,
      'd-2026-12-10': { deep: 3, stream: true },
      'd-2026-12-11': { deep: 3, stream: true }
    });
    expect(contentHoursOf(withStream, '2026-12-10')).toBe(3);
    expect(contentHoursOf(withStream, '2026-12-11')).toBe(2.5);
    expect(dayStatus(withStream, '2026-12-10')).toBe('full');
  });

  it('rotates language strictly by completed sessions (2 Anh -> 1 Nhật) so skipped days never skip Japanese', () => {
    const state = buildTrackerStateFromDocs({
      'd-2026-12-08': { lang: true },  // session #1 (Anh)
      'd-2026-12-09': { lang: false }, // skipped
      'd-2026-12-10': { lang: true }   // session #2 (Anh)
    });
    expect(langOfDay(state, '2026-12-08')).toBe('Anh');
    expect(langOfDay(state, '2026-12-10')).toBe('Anh');
    expect(langOfDay(state, '2026-12-11')).toBe('Nhật');
    expect(langOfDay(state, '2026-12-12')).toBe('Nhật'); // still Nhật until a session completes
  });

  it('computes streak, Grab vs Free status labels, week goals, and waterfall savings funds accurately', () => {
    const state = buildTrackerStateFromDocs({
      prefs: {
        grab: [{ from: '2000-01-01', days: [0, 2, 3, 6] }],
        start: 10_000_000,
        targets: { sg: 12_000_000, pc: 15_000_000, moto: 40_000_000 }
      },
      'd-2026-12-08': { lang: true, vshort: 1, money: 500_000 }, // Tue Grab -> full
      'd-2026-12-09': { lang: true, money: 2_500_000 },          // Wed Grab -> min (kept streak)
      'd-2026-12-10': { deep: 0.5, commit: 1 }                   // Thu Free -> min
    });

    expect(dayStatus(state, '2026-12-08')).toBe('full');
    expect(dayStatus(state, '2026-12-09')).toBe('min');
    expect(dayStatus(state, '2026-12-10')).toBe('min');
    expect(dayStatusLabel(state, '2026-12-08', '2026-12-11').title).toBe('Ngày Grab trọn vẹn');
    expect(dayStatusLabel(state, '2026-12-10', '2026-12-11').title).toBe('Đã giữ chuỗi');
    // Today (12-11) empty => streak counts back from yesterday (12-10 -> 12-09 -> 12-08) = 3
    expect(computeStreak(state, '2026-12-11')).toBe(3);
    expect(cellState(state, '2026-12-11', '2026-12-11')).toBe('fut');

    // Savings: start 10M + 0.5M + 2.5M = 13M -> sg gets 12M (full!), pc gets 1M, moto 0
    const funds = computeFundsState(state);
    expect(funds.total).toBe(13_000_000);
    expect(funds.funds[0].got).toBe(12_000_000);
    expect(funds.funds[1].got).toBe(1_000_000);
    expect(funds.current?.id).toBe('pc');

    const w1 = weekDays(1);
    expect(w1).toHaveLength(6); // Tue 08/12..Sun 13/12
    const goals = computeWeekGoals(state, w1, 0);
    expect(goals[0][0]).toBe('IT');
    expect(templatePlanOfDay(state, '2026-12-08')[0].t).toBe('05:45');
    expect(templatePlanOfDay(state, '2026-12-10')[0].t).toBe('07:30');
  });

  it('parses Vietnamese natural-language quick-add strings accurately', () => {
    const today = '2026-12-09'; // Wednesday (T4)

    const p1 = parseVietnameseQuickAdd('mai 9h họp dự án', today);
    expect(p1.dueDateVn).toBe('2026-12-10');
    expect(p1.scheduledStart).toBe('2026-12-10T09:00');
    expect(p1.scheduledEnd).toBe('2026-12-10T10:00');
    expect(p1.title).toBe('họp dự án');

    const p2 = parseVietnameseQuickAdd('thứ 6 14h30 tập gym !2', today);
    expect(p2.dueDateVn).toBe('2026-12-11');
    expect(p2.scheduledStart).toBe('2026-12-11T14:30');
    expect(p2.priority).toBe(2);
    expect(p2.title).toBe('tập gym');

    const p3 = parseVietnameseQuickAdd('15/12 nộp báo cáo', today);
    expect(p3.dueDateVn).toBe('2026-12-15');
    expect(p3.hasExplicitTime).toBe(false);
    expect(p3.title).toBe('nộp báo cáo');

    const p4 = parseVietnameseQuickAdd('chiều nay 3h gọi khách', today);
    expect(p4.dueDateVn).toBe('2026-12-09');
    expect(p4.scheduledStart).toBe('2026-12-09T15:00');
    expect(p4.title).toBe('gọi khách');

    // Invalid date-like tokens (e.g. "50/50") must remain intact in title; "gấp" sets P3
    const p5 = parseVietnameseQuickAdd('Chia tiền 50/50 với Minh gấp', today);
    expect(p5.dueDateVn).toBeNull();
    expect(p5.priority).toBe(3);
    expect(p5.title).toBe('Chia tiền 50/50 với Minh');
  });

  it('lays out overlapping calendar events side-by-side and clamps early/late boundaries safely', () => {
    const layout = layoutOverlappingBlocks([
      { id: 'a', startMin: 540, endMin: 660 }, // 09:00-11:00
      { id: 'b', startMin: 570, endMin: 630 }, // 09:30-10:30 (overlaps a)
      { id: 'c', startMin: 630, endMin: 690 }, // 10:30-11:30 (reuses lane 1)
      { id: 'd', startMin: 840, endMin: 900 }  // 14:00-15:00 (separate cluster)
    ]);

    const byId = Object.fromEntries(layout.map((x) => [x.item.id, x]));
    expect(byId.a.columnCount).toBe(2);
    expect(byId.a.column).toBe(0);
    expect(byId.b.column).toBe(1);
    expect(byId.c.column).toBe(1);
    expect(byId.d.columnCount).toBe(1);
    expect(byId.d.column).toBe(0);

    // Pre-05:00 event clamped into 05:00..24:00 grid must not collide in column 0 with a 05:00 event
    const clamped = layoutOverlappingBlocks(
      [
        { id: 'early', startMin: 60, endMin: 120 },  // 01:00-02:00
        { id: 'five', startMin: 300, endMin: 360 },  // 05:00-06:00
        { id: 'late', startMin: 1430, endMin: 1439 } // 23:50-23:59
      ],
      300,
      1440
    );
    const cById = Object.fromEntries(clamped.map((x) => [x.item.id, x]));
    expect(cById.early.columnCount).toBe(2);
    expect(cById.early.column).not.toBe(cById.five.column);
    expect(cById.late.topPct + cById.late.heightPct).toBeLessThanOrEqual(101);
  });
});
