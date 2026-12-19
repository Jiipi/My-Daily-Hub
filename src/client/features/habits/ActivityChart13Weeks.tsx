import { useMemo, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { cn } from '@/lib/cn';
import { addDaysVn } from '../../../shared/date-vn';
import { dayOfWeekVn, formatVnShortDate } from '../../../shared/roadmap/logic';
import type { Habit, HabitLog } from '../../../shared/types';

interface ActivityChart13WeeksProps {
  habits: Habit[];
  habitLogs: HabitLog[];
  todayVn: string;
  weekStartsOn: 0 | 1;
}

interface HabitWeekPoint {
  index: number;
  label: string;
  startVn: string;
  endVn: string;
  habitChecks: number;
  habitTarget: number;
  ratio: number;
  isCurrent: boolean;
}

function getWeekStartVn(anchorDateVn: string, weekStartsOn: 0 | 1): string {
  const dow = dayOfWeekVn(anchorDateVn);
  const diff = weekStartsOn === 1 ? (dow === 0 ? -6 : 1 - dow) : -dow;
  return addDaysVn(anchorDateVn, diff);
}

export function ActivityChart13Weeks({
  habits,
  habitLogs,
  todayVn,
  weekStartsOn
}: ActivityChart13WeeksProps) {
  const TOTAL_WEEKS = 13;
  const [selectedIdx, setSelectedIdx] = useState<number>(TOTAL_WEEKS - 1);

  const totalHabitTarget = useMemo(
    () => habits.reduce((sum, h) => sum + h.targetPerWeek, 0),
    [habits]
  );

  const weeks = useMemo<HabitWeekPoint[]>(() => {
    const dailyTargetMap = new Map<string, number>();
    for (const h of habits) {
      dailyTargetMap.set(h.id, Math.max(1, h.dailyTarget ?? 1));
    }

    const checksByDate = new Map<string, number>();
    for (const log of habitLogs) {
      const needed = dailyTargetMap.get(log.habitId);
      if (needed === undefined) continue;
      if (log.value >= needed) {
        checksByDate.set(log.dateVn, (checksByDate.get(log.dateVn) ?? 0) + 1);
      }
    }

    const currentWeekStart = getWeekStartVn(todayVn, weekStartsOn);
    return Array.from({ length: TOTAL_WEEKS }, (_, idx) => {
      const offsetWeeks = idx - (TOTAL_WEEKS - 1);
      const startVn = addDaysVn(currentWeekStart, offsetWeeks * 7);
      const endVn = addDaysVn(startVn, 6);
      let habitChecks = 0;
      for (let d = 0; d < 7; d++) {
        habitChecks += checksByDate.get(addDaysVn(startVn, d)) ?? 0;
      }
      const ratio = totalHabitTarget > 0 ? Math.min(1, habitChecks / totalHabitTarget) : 0;
      return {
        index: idx,
        label: `T${idx + 1}`,
        startVn,
        endVn,
        habitChecks,
        habitTarget: totalHabitTarget,
        ratio,
        isCurrent: idx === TOTAL_WEEKS - 1
      };
    });
  }, [habits, habitLogs, todayVn, weekStartsOn, totalHabitTarget]);

  const activePoint = weeks[selectedIdx] ?? weeks[weeks.length - 1];
  const activePct =
    activePoint && activePoint.habitTarget > 0
      ? Math.min(100, Math.round((activePoint.habitChecks / activePoint.habitTarget) * 100))
      : 0;

  const chartHeight = 112;
  const topPad = 14;
  const colWidth = 48;
  const barWidth = 22;

  return (
    <Card className="min-w-0">
      <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <CardTitle>
          <h2 id="chart-13w-heading" className="font-display text-base font-normal text-ink">
            Nhịp duy trì 13 tuần gần nhất
          </h2>
        </CardTitle>

        <div className="flex flex-wrap items-center gap-3 text-xs text-ink-muted shrink-0">
          <span className="inline-flex items-center gap-1.5">
            <span
              className="size-2.5 rounded-xs"
              style={{ backgroundColor: 'var(--accent)' }}
              aria-hidden="true"
            />
            <span>Đạt mục tiêu</span>
          </span>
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

      <CardContent className="space-y-3.5">
        {activePoint && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-surface-2/70 px-3 py-2 text-xs">
            <div className="flex flex-wrap items-center gap-2 text-ink">
              <span className="font-semibold">
                {activePoint.isCurrent ? 'Tuần này' : `Tuần ${formatVnShortDate(activePoint.startVn)}`}
              </span>
              <span className="text-ink-muted font-mono tabular-nums">
                {formatVnShortDate(activePoint.startVn)}–{formatVnShortDate(activePoint.endVn)}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-3 font-mono tabular-nums text-ink-secondary">
              <span>
                Hoàn thành:{' '}
                <strong className="text-ink">
                  {activePoint.habitChecks}/{activePoint.habitTarget}
                </strong>{' '}
                lượt ({activePct}%)
              </span>
            </div>
          </div>
        )}

        <div className="w-full min-w-0 overflow-x-auto pb-1">
          <div className="min-w-[420px] sm:min-w-0">
            <svg
              viewBox={`0 0 ${TOTAL_WEEKS * colWidth} ${topPad + chartHeight + 16}`}
              className="w-full h-auto block"
              role="img"
              aria-label={`Biểu đồ duy trì thói quen 13 tuần. Đang xem tuần ${formatVnShortDate(activePoint.startVn)} đến ${formatVnShortDate(activePoint.endVn)}: ${activePoint.habitChecks} trên ${activePoint.habitTarget} lượt.`}
            >
              <line
                x1={8}
                x2={TOTAL_WEEKS * colWidth - 8}
                y1={topPad}
                y2={topPad}
                stroke="var(--border)"
                strokeDasharray="3 3"
                strokeWidth={1}
              />
              <line
                x1={8}
                x2={TOTAL_WEEKS * colWidth - 8}
                y1={topPad + chartHeight / 2}
                y2={topPad + chartHeight / 2}
                stroke="var(--border)"
                strokeDasharray="3 3"
                strokeWidth={1}
              />
              <line
                x1={8}
                x2={TOTAL_WEEKS * colWidth - 8}
                y1={topPad + chartHeight}
                y2={topPad + chartHeight}
                stroke="var(--border-strong)"
                strokeWidth={1}
              />

              {weeks.map((pt, idx) => {
                const xCenter = idx * colWidth + colWidth / 2;
                const barX = xCenter - barWidth / 2;
                const fillH = Math.max(
                  pt.ratio > 0 ? 6 : 0,
                  Math.round(pt.ratio * chartHeight)
                );
                const fillY = topPad + chartHeight - fillH;
                const isSelected = pt.index === selectedIdx;

                return (
                  <g key={pt.startVn} onClick={() => setSelectedIdx(pt.index)} className="cursor-pointer">
                    <title>
                      {`${formatVnShortDate(pt.startVn)}–${formatVnShortDate(pt.endVn)}: ${pt.habitChecks}/${pt.habitTarget} lượt`}
                    </title>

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

                    <rect
                      x={barX}
                      y={topPad}
                      width={barWidth}
                      height={chartHeight}
                      rx={6}
                      fill="var(--surface-3)"
                      opacity={0.9}
                    />

                    {fillH > 0 && (
                      <rect
                        x={barX}
                        y={fillY}
                        width={barWidth}
                        height={fillH}
                        rx={6}
                        fill={pt.ratio >= 1 ? 'var(--status-success)' : 'var(--accent)'}
                        opacity={isSelected ? 1 : 0.82}
                      />
                    )}

                    {pt.isCurrent && (
                      <circle
                        cx={xCenter}
                        cy={topPad + chartHeight + 9}
                        r={3}
                        fill="var(--accent)"
                      />
                    )}
                  </g>
                );
              })}
            </svg>

            <div
              role="group"
              aria-label="Chọn tuần trên biểu đồ 13 tuần"
              style={{ gridTemplateColumns: `repeat(${TOTAL_WEEKS}, minmax(0, 1fr))` }}
              className="grid gap-1 mt-1"
            >
              {weeks.map((pt) => {
                const isSelected = pt.index === selectedIdx;
                return (
                  <button
                    key={pt.startVn}
                    type="button"
                    onClick={() => setSelectedIdx(pt.index)}
                    aria-pressed={isSelected}
                    aria-label={`Tuần ${formatVnShortDate(pt.startVn)}: ${pt.habitChecks} trên ${pt.habitTarget} lượt`}
                    className={cn(
                      'flex items-center justify-center rounded-md px-0 py-1 font-mono text-xs tabular-nums transition-colors duration-120 cursor-pointer min-h-9 sm:min-h-7',
                      isSelected
                        ? 'bg-accent text-accent-fg font-semibold'
                        : pt.isCurrent
                          ? 'bg-accent-soft text-accent-soft-fg font-medium hover:bg-accent-soft/80'
                          : 'text-ink-muted hover:bg-surface-2 hover:text-ink'
                    )}
                  >
                    {pt.startVn.slice(8, 10)}/{pt.startVn.slice(5, 7)}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
