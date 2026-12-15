import { startTransition, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { ArrowRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { RingProgress } from '@/components/ui/ring-progress';
import { cn } from '@/lib/cn';
import { MONDAY_FIRST_ORDER, ROADMAP_DAYS, WD_FULL, WD_SHORT } from '../../../shared/roadmap/plan';
import {
  cellState,
  dayOfWeekVn,
  formatVnShortDate,
  getRoadmapStartVn,
  isGrabDay,
  isInPlan,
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
  full: 'Ngày đủ',
  min: 'Giữ chuỗi',
  miss: 'Bỏ lỡ',
  fut: 'Chưa tới'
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

  const [isSmallMobile, setIsSmallMobile] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 640 : false
  );
  const [selectedCellDate, setSelectedCellDate] = useState<string>(() =>
    isInPlan(todayVn, roadmapStartVn) ? todayVn : roadmapStartVn
  );

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(max-width: 639px)');
    const sync = () => setIsSmallMobile(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  useEffect(() => {
    setSelectedCellDate(isInPlan(todayVn, roadmapStartVn) ? todayVn : roadmapStartVn);
  }, [todayVn, roadmapStartVn]);

  const cols = useMemo(
    () => Array.from({ length: totalWeeks }, (_, i) => weekSlots(i + 1, roadmapStartVn)),
    [totalWeeks, roadmapStartVn]
  );

  const stats = useMemo(() => {
    let full = 0;
    let min = 0;
    let miss = 0;
    let fut = 0;
    for (const col of cols) {
      for (const k of col) {
        if (!k) continue;
        const st = cellState(state, k, todayVn);
        if (st === 'full') full++;
        else if (st === 'min') min++;
        else if (st === 'miss') miss++;
        else fut++;
      }
    }
    return { full, min, miss, fut, counted: full + min };
  }, [cols, state, todayVn]);

  const progressPct = Math.round((stats.counted / ROADMAP_DAYS) * 100);

  const handleOpenDay = (dateKey: string) => {
    startTransition(() => {
      navigate(`/?date=${dateKey}`);
    });
  };

  const handleCellClick = (dateKey: string) => {
    if (isSmallMobile) {
      setSelectedCellDate(dateKey);
      return;
    }
    handleOpenDay(dateKey);
  };

  const previewDateKey = selectedCellDate;
  const previewDow = dayOfWeekVn(previewDateKey);
  const previewState = cellState(state, previewDateKey, todayVn);
  const previewGrab = isGrabDay(state, previewDateKey);

  return (
    <Card className="min-w-0">
      <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-0.5 min-w-0">
          <CardTitle>
            <h2
              id="goals-heatmap-heading"
              className="font-display text-xl font-semibold text-ink"
            >
              Bản đồ 90 ngày ({totalWeeks} tuần)
            </h2>
          </CardTitle>
          <CardDescription className="font-mono text-xs tabular-nums text-ink-muted">
            {formatVnShortDate(roadmapStartVn)} → {formatVnShortDate(roadmapEndDate)}
          </CardDescription>
        </div>

        <div className="flex flex-wrap items-center gap-2 font-mono text-xs tabular-nums shrink-0 lg:hidden">
          <span className="rounded-full bg-accent-soft text-accent-soft-fg px-2.5 py-1 font-medium">
            {stats.counted}/{ROADMAP_DAYS} ngày
          </span>
          {stats.full > 0 && (
            <span className="rounded-full bg-surface-2 text-ink-secondary px-2.5 py-1">
              {stats.full} đủ
            </span>
          )}
        </div>
      </CardHeader>

      <CardContent>
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
          {/* Left 8 columns on Desktop: Heatmap + Phases + Mobile Inline Preview + Legend */}
          <div className="lg:col-span-8 space-y-3.5 min-w-0">
            <div className="w-full space-y-2">
              <div
                role="group"
                aria-label={`Bản đồ nhiệt lộ trình 90 ngày theo ${totalWeeks} tuần và 7 thứ trong tuần`}
                style={{ gridTemplateColumns: `24px repeat(${totalWeeks}, minmax(0, 1fr))` }}
                className="grid gap-[3px] sm:gap-1.5 items-center"
              >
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
                      const isMobileSelected = isSmallMobile && dateKey === selectedCellDate;
                      const dDow = dayOfWeekVn(dateKey);
                      const desc = `${grab ? 'ngày Grab' : 'ngày tự do'}, ${STATE_LABEL[st].toLowerCase()}`;
                      const shortDate = formatVnShortDate(dateKey);

                      return (
                        <button
                          key={dateKey}
                          type="button"
                          onClick={() => handleCellClick(dateKey)}
                          aria-pressed={isSmallMobile ? isMobileSelected : undefined}
                          title={`${WD_FULL[dDow]} ${shortDate}: ${desc}`}
                          aria-label={`${WD_FULL[dDow]} ${shortDate}, ${desc}`}
                          style={st === 'min' ? MIN_STRIPE_STYLE : undefined}
                          className={cn(
                            'aspect-square w-full rounded-[4px] sm:rounded-md border transition-transform duration-120 hover:scale-[1.08] cursor-pointer focus-visible:outline-2 focus-visible:outline-accent focus-visible:z-10',
                            st === 'full' && 'bg-accent border-accent',
                            st === 'min' && 'bg-accent-soft border-accent/45',
                            st === 'miss' && 'bg-surface-2 border-border-strong/75',
                            st === 'fut' && 'bg-bg border-dashed border-border',
                            isToday && 'ring-2 ring-ink ring-offset-1 ring-offset-surface z-10',
                            isMobileSelected &&
                              !isToday &&
                              'ring-2 ring-accent ring-offset-1 ring-offset-surface z-10'
                          )}
                        />
                      );
                    })}
                  </div>
                ))}
              </div>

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

            {/* Mobile (< sm) Inline Preview Bar — prevents accidental navigation on tiny cells */}
            <div className="sm:hidden rounded-[var(--radius-md)] border border-border bg-bg/80 px-3 py-2.5 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-ink font-mono tabular-nums truncate">
                  {WD_SHORT[previewDow]} {formatVnShortDate(previewDateKey)} ·{' '}
                  {STATE_LABEL[previewState]}
                </p>
                <p className="text-[11px] text-ink-muted truncate">
                  {previewGrab ? 'Ngày Grab' : 'Ngày tự do'}
                  {previewDateKey === todayVn ? ' · Hôm nay' : ''}
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={() => handleOpenDay(previewDateKey)}
                className="min-h-9 shrink-0 bg-surface text-ink"
              >
                <span>Mở ngày này</span>
                <ArrowRight className="size-3.5" aria-hidden="true" />
              </Button>
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-ink-secondary pt-0.5">
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="size-3.5 rounded-[4px] bg-accent border border-accent inline-block"
                  aria-hidden="true"
                />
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
                <span
                  className="size-3.5 rounded-[4px] bg-bg border border-dashed border-border inline-block"
                  aria-hidden="true"
                />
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
          </div>

          {/* Right 4 columns on Desktop: Nhịp 90 Ngày Summary Panel */}
          <div className="lg:col-span-4 rounded-[var(--radius-lg)] border border-border bg-bg/65 p-4 space-y-4">
            <div className="flex items-center gap-3.5">
              <RingProgress
                value={progressPct}
                size={60}
                strokeWidth={5}
                tone={progressPct >= 75 ? 'success' : 'accent'}
                label={`${progressPct}%`}
                ariaLabel={`Tiến độ Nhịp 90 ngày: ${stats.counted} trên ${ROADMAP_DAYS} ngày`}
              />
              <div className="min-w-0">
                <p className="text-xs font-mono uppercase tracking-wider text-ink-muted">
                  Nhịp 90 ngày
                </p>
                <p className="font-display text-xl font-semibold tabular-nums text-ink leading-tight">
                  {stats.counted}/{ROADMAP_DAYS} ngày
                </p>
                <p className="text-xs text-ink-secondary font-mono tabular-nums">
                  Còn {stats.fut} ngày tới hạn
                </p>
              </div>
            </div>

            <dl className="grid grid-cols-2 gap-2 pt-2 border-t border-border text-xs">
              <div className="rounded-md border border-border bg-surface px-2.5 py-2">
                <dt className="text-[11px] text-ink-muted">Ngày đủ</dt>
                <dd className="font-mono text-base font-semibold tabular-nums text-accent">
                  {stats.full}
                </dd>
              </div>
              <div className="rounded-md border border-border bg-surface px-2.5 py-2">
                <dt className="text-[11px] text-ink-muted">Giữ chuỗi</dt>
                <dd className="font-mono text-base font-semibold tabular-nums text-ink">
                  {stats.min}
                </dd>
              </div>
              <div className="rounded-md border border-border bg-surface px-2.5 py-2">
                <dt className="text-[11px] text-ink-muted">Bỏ lỡ</dt>
                <dd className="font-mono text-base font-semibold tabular-nums text-ink-secondary">
                  {stats.miss}
                </dd>
              </div>
              <div className="rounded-md border border-border bg-surface px-2.5 py-2">
                <dt className="text-[11px] text-ink-muted">Ngày còn lại</dt>
                <dd className="font-mono text-base font-semibold tabular-nums text-ink">
                  {stats.fut}
                </dd>
              </div>
            </dl>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
