import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { cn } from '@/lib/cn';
import {
  dayStatus,
  formatVnShortDate,
  getRoadmapStartVn,
  phaseOfWeek,
  planWeeksCount,
  startOffsetOf,
  weekDays,
  type TrackerState
} from '../../../shared/roadmap/logic';
import { addDaysVn } from '../../../shared/date-vn';
import type { Habit, HabitLog } from '../../../shared/types';

interface ActivityChart13WeeksProps {
  trackerState: TrackerState;
  habits: Habit[];
  habitLogs: HabitLog[];
  selectedWeek: number;
  todayVn: string;
  onSelectWeek: (week: number) => void;
}

interface WeekPoint {
  week: number;
  startVn: string;
  endVn: string;
  planCounted: number;
  planFull: number;
  planTotal: number;
  habitChecks: number;
  habitTarget: number;
  combinedRatio: number;
  isFuture: boolean;
  isCurrent: boolean;
}

export function ActivityChart13Weeks({
  trackerState,
  habits,
  habitLogs,
  selectedWeek,
  todayVn,
  onSelectWeek
}: ActivityChart13WeeksProps) {
  const activeHabitIds = new Set(habits.map((h) => h.id));
  const totalHabitTarget = habits.reduce((sum, h) => sum + h.targetPerWeek, 0);

  const checksByDate = new Map<string, number>();
  for (const log of habitLogs) {
    if (log.value > 0 && activeHabitIds.has(log.habitId)) {
      checksByDate.set(log.dateVn, (checksByDate.get(log.dateVn) ?? 0) + 1);
    }
  }

  const roadmapStartVn = getRoadmapStartVn(trackerState);
  const roadmapOffset = startOffsetOf(roadmapStartVn);
  const totalWeeks = planWeeksCount(roadmapStartVn);

  const weeks: WeekPoint[] = Array.from({ length: totalWeeks }, (_, idx) => {
    const w = idx + 1;
    const ks = weekDays(w, roadmapStartVn);
    const fullWeekMonToSun = Array.from({ length: 7 }, (_, i) =>
      addDaysVn(roadmapStartVn, (w - 1) * 7 + i - roadmapOffset)
    );

    const planCounted = ks.filter((k) => dayStatus(trackerState, k) !== 'none').length;
    const planFull = ks.filter((k) => dayStatus(trackerState, k) === 'full').length;
    const planTotal = ks.length;

    const habitChecks = fullWeekMonToSun.reduce(
      (sum, d) => sum + (checksByDate.get(d) ?? 0),
      0
    );

    const planRatio = planTotal > 0 ? planCounted / planTotal : 0;
    const habitRatio = totalHabitTarget > 0 ? Math.min(1, habitChecks / totalHabitTarget) : 0;
    const combinedRatio =
      totalHabitTarget > 0 ? planRatio * 0.65 + habitRatio * 0.35 : planRatio;

    const startVn = ks[0] ?? fullWeekMonToSun[0];
    const endVn = ks[ks.length - 1] ?? fullWeekMonToSun[6];

    return {
      week: w,
      startVn,
      endVn,
      planCounted,
      planFull,
      planTotal,
      habitChecks,
      habitTarget: totalHabitTarget,
      combinedRatio,
      isFuture: startVn > todayVn,
      isCurrent: ks.includes(todayVn)
    };
  });

  const activePoint = weeks[selectedWeek - 1] ?? weeks[0];

  // SVG coordinate layout (viewBox 650 x 176)
  const chartHeight = 128;
  const topPad = 18;
  const colWidth = 50;
  const barWidth = 22;

  return (
    <Card className="min-w-0">
      <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 space-y-1">
          <CardTitle>
            <h2
              id="chart-13w-heading"
              className="font-display text-xl font-semibold text-ink"
            >
              Biểu đồ {totalWeeks} tuần
            </h2>
          </CardTitle>
          <CardDescription className="text-ink-secondary">
            Nhịp độ tích luỹ kết hợp ngày được tính của Lộ trình và lượt hoàn thành thói quen cá nhân.
          </CardDescription>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs text-ink-muted shrink-0">
          <span className="inline-flex items-center gap-1.5">
            <span
              className="size-2.5 rounded-xs"
              style={{ backgroundColor: 'var(--accent)' }}
              aria-hidden="true"
            />
            <span>Hoàn thành</span>
          </span>
          {totalHabitTarget > 0 && (
            <span className="inline-flex items-center gap-1.5">
              <span
                className="size-2.5 rounded-full"
                style={{ backgroundColor: 'var(--ev-sage-fg)' }}
                aria-hidden="true"
              />
              <span>Có thói quen cá nhân</span>
            </span>
          )}
          <span className="inline-flex items-center gap-1.5">
            <span
              className="size-2.5 rounded-xs"
              style={{ backgroundColor: 'var(--surface-3)' }}
              aria-hidden="true"
            />
            <span>Khung tuần</span>
          </span>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {/* Selected week detail readout */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-surface-2/70 px-3 py-2 text-xs">
          <div className="flex flex-wrap items-center gap-2 text-ink">
            <span className="font-semibold">
              Tuần {activePoint.week}
              {activePoint.isCurrent ? ' (tuần này)' : ''}
            </span>
            <span className="text-ink-muted font-mono tabular-nums">
              {formatVnShortDate(activePoint.startVn)}–{formatVnShortDate(activePoint.endVn)}
            </span>
            <span className="text-ink-muted">· {phaseOfWeek(activePoint.week)}</span>
          </div>
          <div className="flex flex-wrap items-center gap-3 font-mono tabular-nums text-ink-secondary">
            <span>
              Lộ trình: <strong className="text-ink">{activePoint.planCounted}/{activePoint.planTotal}</strong> ngày
              {activePoint.planFull > 0 ? ` (${activePoint.planFull} đủ)` : ''}
            </span>
            {totalHabitTarget > 0 && (
              <span>
                Thói quen: <strong className="text-ink">{activePoint.habitChecks}/{activePoint.habitTarget}</strong> lượt
              </span>
            )}
          </div>
        </div>

        {/* Responsive SVG bar/dot chart */}
        <div className="w-full min-w-0">
          <svg
            viewBox={`0 0 ${totalWeeks * colWidth} ${topPad + chartHeight + 18}`}
            className="w-full h-auto block"
            role="img"
            aria-label={`Biểu đồ hoạt động ${totalWeeks} tuần. Đang chọn tuần ${activePoint.week}: ${activePoint.planCounted} trên ${activePoint.planTotal} ngày lộ trình${totalHabitTarget > 0 ? ` và ${activePoint.habitChecks} lượt thói quen cá nhân` : ''}.`}
          >
            {/* Subtle horizontal reference lines at 50% and 100% */}
            <line
              x1={8}
              x2={totalWeeks * colWidth - 8}
              y1={topPad}
              y2={topPad}
              stroke="var(--border)"
              strokeDasharray="3 3"
              strokeWidth={1}
            />
            <line
              x1={8}
              x2={totalWeeks * colWidth - 8}
              y1={topPad + chartHeight / 2}
              y2={topPad + chartHeight / 2}
              stroke="var(--border)"
              strokeDasharray="3 3"
              strokeWidth={1}
            />
            <line
              x1={8}
              x2={totalWeeks * colWidth - 8}
              y1={topPad + chartHeight}
              y2={topPad + chartHeight}
              stroke="var(--border-strong)"
              strokeWidth={1}
            />

            {weeks.map((pt, idx) => {
              const xCenter = idx * colWidth + colWidth / 2;
              const barX = xCenter - barWidth / 2;
              const fillH = Math.max(
                pt.combinedRatio > 0 ? 6 : 0,
                Math.round(pt.combinedRatio * chartHeight)
              );
              const fillY = topPad + chartHeight - fillH;
              const isSelected = pt.week === selectedWeek;

              return (
                <g
                  key={pt.week}
                  onClick={() => onSelectWeek(pt.week)}
                  className="cursor-pointer"
                >
                  <title>
                    {`Tuần ${pt.week} (${formatVnShortDate(pt.startVn)}–${formatVnShortDate(pt.endVn)}): ${pt.planCounted}/${pt.planTotal} ngày lộ trình${totalHabitTarget > 0 ? `, ${pt.habitChecks}/${pt.habitTarget} lượt thói quen` : ''}`}
                  </title>

                  {/* Selected column highlight frame */}
                  {isSelected && (
                    <rect
                      x={barX - 5}
                      y={topPad - 6}
                      width={barWidth + 10}
                      height={chartHeight + 12}
                      rx={8}
                      fill="var(--accent-soft)"
                      opacity={0.75}
                    />
                  )}

                  {/* Track bar */}
                  <rect
                    x={barX}
                    y={topPad}
                    width={barWidth}
                    height={chartHeight}
                    rx={6}
                    fill="var(--surface-3)"
                    opacity={pt.isFuture ? 0.55 : 0.9}
                  />

                  {/* Activity fill bar */}
                  {fillH > 0 && (
                    <rect
                      x={barX}
                      y={fillY}
                      width={barWidth}
                      height={fillH}
                      rx={6}
                      fill="var(--accent)"
                      opacity={isSelected ? 1 : pt.isFuture ? 0.45 : 0.82}
                    />
                  )}

                  {/* Custom habit activity dot above bar */}
                  {pt.habitChecks > 0 && (
                    <circle
                      cx={xCenter}
                      cy={Math.max(8, fillY - 8)}
                      r={4}
                      fill="var(--ev-sage-fg)"
                    />
                  )}

                  {/* Current week indicator dot at bottom */}
                  {pt.isCurrent && (
                    <circle
                      cx={xCenter}
                      cy={topPad + chartHeight + 10}
                      r={3}
                      fill="var(--accent)"
                    />
                  )}
                </g>
              );
            })}
          </svg>

          {/* Accessible keyboard-focusable week selector row T1..T13 */}
          <div
            role="group"
            aria-label="Chọn tuần trên biểu đồ 13 tuần"
            className="grid grid-cols-[repeat(13,minmax(0,1fr))] gap-0.5 sm:gap-1 mt-1"
          >
            {weeks.map((pt) => {
              const isSelected = pt.week === selectedWeek;
              return (
                <button
                  key={pt.week}
                  type="button"
                  onClick={() => onSelectWeek(pt.week)}
                  aria-pressed={isSelected}
                  aria-label={`Chọn tuần ${pt.week}: ${pt.planCounted} trên ${pt.planTotal} ngày`}
                  className={cn(
                    'flex items-center justify-center rounded-md px-0 py-1.5 min-w-0 font-mono text-[11px] tabular-nums transition-colors duration-120 cursor-pointer min-h-9 sm:min-h-8',
                    isSelected
                      ? 'bg-accent text-accent-fg font-semibold'
                      : pt.isCurrent
                        ? 'bg-accent-soft text-accent-soft-fg font-medium hover:bg-accent-soft/80'
                        : 'text-ink-muted hover:bg-surface-2 hover:text-ink'
                  )}
                >
                  {pt.week}
                </button>
              );
            })}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
