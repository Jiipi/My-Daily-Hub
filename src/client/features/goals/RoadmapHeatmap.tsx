import { startTransition, useMemo } from 'react';
import { useNavigate } from 'react-router';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { cn } from '@/lib/cn';
import { MONDAY_FIRST_ORDER, WD_FULL, WD_SHORT } from '../../../shared/roadmap/plan';
import {
  cellState,
  dayOfWeekVn,
  formatVnShortDate,
  getRoadmapStartVn,
  isGrabDay,
  planWeeksCount,
  roadmapEndVn,
  weekSlots,
  type CellStateKind,
  type TrackerState
} from '../../../shared/roadmap/logic';

interface RoadmapHeatmapProps {
  state: TrackerState;
  todayVn: string;
}

const STATE_LABEL: Record<CellStateKind, string> = {
  full: 'ngày đủ',
  min: 'giữ chuỗi',
  miss: 'bỏ lỡ',
  fut: 'chưa tới'
};

const MIN_STRIPE_STYLE: React.CSSProperties = {
  backgroundImage:
    'repeating-linear-gradient(-45deg, transparent, transparent 3px, color-mix(in oklch, var(--accent) 24%, transparent) 3px, color-mix(in oklch, var(--accent) 24%, transparent) 5px)'
};

export function RoadmapHeatmap({ state, todayVn }: RoadmapHeatmapProps) {
  const navigate = useNavigate();
  const roadmapStartVn = getRoadmapStartVn(state);
  const roadmapEndDate = roadmapEndVn(roadmapStartVn);
  const totalWeeks = planWeeksCount(roadmapStartVn);
  const finalPhaseSpan = Math.max(1, totalWeeks - 8);

  const cols = useMemo(
    () => Array.from({ length: totalWeeks }, (_, i) => weekSlots(i + 1, roadmapStartVn)),
    [totalWeeks, roadmapStartVn]
  );

  const stats = useMemo(() => {
    let full = 0;
    let min = 0;
    let miss = 0;
    for (const col of cols) {
      for (const k of col) {
        if (!k) continue;
        const st = cellState(state, k, todayVn);
        if (st === 'full') full++;
        else if (st === 'min') min++;
        else if (st === 'miss') miss++;
      }
    }
    return { full, min, miss, counted: full + min };
  }, [cols, state, todayVn]);

  const handleOpenDay = (dateKey: string) => {
    startTransition(() => {
      navigate(`/?date=${dateKey}`);
    });
  };

  return (
    <Card className="min-w-0">
      <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1 min-w-0">
          <CardTitle>
            <h2
              id="goals-heatmap-heading"
              className="font-display text-xl font-semibold text-ink"
            >
              Bản đồ 90 ngày ({totalWeeks} tuần)
            </h2>
          </CardTitle>
          <CardDescription className="text-ink-secondary">
            Từ {formatVnShortDate(roadmapStartVn)} đến {formatVnShortDate(roadmapEndDate)}. Mỗi cột là một tuần, mỗi ô là một ngày — bấm ô bất kỳ để mở ngày đó.
          </CardDescription>
        </div>

        <div className="flex flex-wrap items-center gap-2 font-mono text-xs tabular-nums shrink-0">
          <span className="rounded-full bg-accent-soft text-accent-soft-fg px-2.5 py-1 font-medium">
            {stats.counted}/90 ngày tính
          </span>
          {stats.full > 0 && (
            <span className="rounded-full bg-surface-2 text-ink-secondary px-2.5 py-1">
              {stats.full} đủ
            </span>
          )}
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        <div className="w-full max-w-2xl space-y-2">
          {/* Dynamic N x 7 Heatmap Grid (Monday-first) */}
          <div
            role="group"
            aria-label={`Bản đồ nhiệt lộ trình 90 ngày theo ${totalWeeks} tuần và 7 thứ trong tuần`}
            style={{ gridTemplateColumns: `24px repeat(${totalWeeks}, minmax(0, 1fr))` }}
            className="grid gap-[3px] sm:gap-1.5 items-center"
          >
            {/* Header row: blank corner + week numbers 1..N */}
            <span aria-hidden="true" />
            {Array.from({ length: totalWeeks }, (_, i) => (
              <span
                key={`wh-${i + 1}`}
                aria-hidden="true"
                className="text-center font-mono text-[10px] sm:text-xs tabular-nums text-ink-muted select-none"
              >
                {i + 1}
              </span>
            ))}

            {/* 7 weekday rows (T2..CN) */}
            {MONDAY_FIRST_ORDER.map((dowIdx, rowIdx) => (
              <div key={`row-${dowIdx}`} className="contents">
                <span
                  aria-hidden="true"
                  className="font-mono text-[10px] sm:text-xs text-ink-muted pr-1 select-none"
                >
                  {WD_SHORT[dowIdx]}
                </span>

                {cols.map((col, colIdx) => {
                  const dateKey = col[rowIdx];
                  if (!dateKey) {
                    return (
                      <span
                        key={`empty-${rowIdx}-${colIdx}`}
                        aria-hidden="true"
                        className="aspect-square w-full rounded-[4px] sm:rounded-md"
                      />
                    );
                  }

                  const st = cellState(state, dateKey, todayVn);
                  const grab = isGrabDay(state, dateKey);
                  const isToday = dateKey === todayVn;
                  const dDow = dayOfWeekVn(dateKey);
                  const desc = `${grab ? 'ngày Grab' : 'ngày tự do'}, ${STATE_LABEL[st]}`;
                  const shortDate = formatVnShortDate(dateKey);

                  return (
                    <button
                      key={dateKey}
                      type="button"
                      onClick={() => handleOpenDay(dateKey)}
                      title={`${WD_FULL[dDow]} ${shortDate}: ${desc}`}
                      aria-label={`${WD_FULL[dDow]} ${shortDate}, ${desc}`}
                      style={st === 'min' ? MIN_STRIPE_STYLE : undefined}
                      className={cn(
                        'aspect-square w-full rounded-[4px] sm:rounded-md border transition-transform duration-120 hover:scale-[1.08] cursor-pointer focus-visible:outline-2 focus-visible:outline-accent focus-visible:z-10',
                        st === 'full' && 'bg-accent border-accent',
                        st === 'min' && 'bg-accent-soft border-accent/45',
                        st === 'miss' && 'bg-surface-2 border-border-strong/75',
                        st === 'fut' && 'bg-bg border-dashed border-border',
                        isToday && 'ring-2 ring-ink ring-offset-1 ring-offset-surface z-10'
                      )}
                    />
                  );
                })}
              </div>
            ))}
          </div>

          {/* Phase bars aligned directly under the week columns */}
          <div
            style={{ gridTemplateColumns: `24px repeat(${totalWeeks}, minmax(0, 1fr))` }}
            className="grid gap-[3px] sm:gap-1.5 pt-1"
          >
            <span aria-hidden="true" />
            <div className="col-span-4 border-t-2 border-border-strong pt-1 text-center text-[11px] font-medium text-ink-secondary truncate">
              Nền móng
            </div>
            <div className="col-span-4 border-t-2 border-accent/55 pt-1 text-center text-[11px] font-medium text-ink-secondary truncate">
              Tăng tốc
            </div>
            <div
              style={{ gridColumn: `span ${finalPhaseSpan} / span ${finalPhaseSpan}` }}
              className="border-t-2 border-status-success/55 pt-1 text-center text-[11px] font-medium text-ink-secondary truncate"
            >
              Về đích
            </div>
          </div>
        </div>

        {/* Legend */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-ink-secondary pt-1">
          <span className="inline-flex items-center gap-1.5">
            <span className="size-3.5 rounded-[4px] bg-accent border border-accent inline-block" aria-hidden="true" />
            <span>Ngày đủ</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className="size-3.5 rounded-[4px] bg-accent-soft border border-accent/45 inline-block"
              style={MIN_STRIPE_STYLE}
              aria-hidden="true"
            />
            <span>Giữ chuỗi</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className="size-3.5 rounded-[4px] bg-surface-2 border border-border-strong/75 inline-block"
              aria-hidden="true"
            />
            <span>Bỏ lỡ</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="size-3.5 rounded-[4px] bg-bg border border-dashed border-border inline-block" aria-hidden="true" />
            <span>Chưa tới</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className="size-3.5 rounded-[4px] bg-surface border border-border ring-2 ring-ink ring-offset-1 ring-offset-surface inline-block"
              aria-hidden="true"
            />
            <span>Hôm nay</span>
          </span>
        </div>
      </CardContent>
    </Card>
  );
}
