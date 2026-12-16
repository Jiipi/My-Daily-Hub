import { startTransition, useState } from 'react';
import { useNavigate } from 'react-router';
import NumberFlow from '@number-flow/react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CloudRain,
  CloudSun,
  Droplets,
  RefreshCw,
  Shirt,
  Sun,
  ThumbsDown,
  ThumbsUp,
  Wind
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/cn';
import type {
  DaNangClimateMode,
  TodayBriefingResponse,
  WeatherLocationSource
} from '../../../shared/types';
import { LocationPickerPopover } from './LocationPickerPopover';

interface WeatherOutfitCardProps {
  briefing: TodayBriefingResponse | undefined;
  isLoading: boolean;
  isError: boolean;
  cityName: string;
  locationSource?: WeatherLocationSource;
  onRetry: () => void;
  onWearOutfit: (payload: { itemIds: string[]; source: 'ai_pick' | 'deterministic_fallback' }) => void;
  wearingOutfit: boolean;
  onSeedCloset: () => void;
  seedingCloset: boolean;
  onFeedback: (payload: {
    domain: 'outfit';
    targetRefId: string;
    vote: 1 | -1;
    reasonTag: 'used_now' | 'too_hot' | 'wrong_style';
    context: Record<string, unknown>;
  }) => void;
  sendingFeedback: boolean;
}

const CLIMATE_SURFACE: Record<DaNangClimateMode, string> = {
  heavy_rain: 'climate-glass-rain',
  extreme_heat: 'climate-glass-heat',
  cool_humid: 'climate-glass-cool',
  dry_warm: 'climate-glass-dry'
};

export function WeatherOutfitCard({
  briefing,
  isLoading,
  isError,
  cityName,
  locationSource,
  onRetry,
  onWearOutfit,
  wearingOutfit,
  onSeedCloset,
  seedingCloset,
  onFeedback,
  sendingFeedback
}: WeatherOutfitCardProps) {
  const navigate = useNavigate();
  const [outfitIdx, setOutfitIdx] = useState(0);
  const [downvoteMenuOpen, setDownvoteMenuOpen] = useState(false);
  // Mobile mặc định thu gọn dải mưa theo giờ để trang Hôm nay bớt dày;
  // desktop vẫn luôn hiện đầy đủ.
  const [hourlyOpen, setHourlyOpen] = useState(false);

  const climateIcon =
    briefing?.climate.mode === 'heavy_rain' ? (
      <CloudRain className="size-5 text-accent" />
    ) : briefing?.climate.mode === 'extreme_heat' ? (
      <Sun className="size-5 text-status-warning" />
    ) : briefing?.climate.mode === 'cool_humid' ? (
      <Wind className="size-5 text-accent" />
    ) : (
      <CloudSun className="size-5 text-status-warning" />
    );

  const ambientClass = briefing
    ? CLIMATE_SURFACE[briefing.climate.mode]
    : 'bg-surface border-border';

  const hourly = briefing?.weather.hourlySample ?? [];

  return (
    <Card className={cn('order-4 lg:order-none min-w-0 transition-colors', ambientClass)}>
      <CardHeader className="flex flex-row items-start justify-between gap-2">
        <div className="min-w-0 space-y-1.5">
          <CardTitle className="flex items-center gap-2">
            {climateIcon}
            <span className="truncate">
              {isError
                ? `Thời tiết ${cityName}`
                : (briefing?.climate.label ?? `Thời tiết ${cityName}`)}
            </span>
          </CardTitle>
          <div className="flex flex-wrap items-center gap-2">
            <LocationPickerPopover
              currentName={cityName}
              currentSource={locationSource}
              compact
            />
            <span className="text-xs font-mono tabular-nums text-ink-secondary">
              {isError
                ? 'Không tải được dữ liệu'
                : briefing
                  ? `${Math.round(briefing.weather.tempMinC)}–${Math.round(briefing.weather.tempMaxC)}°C · Mưa ${briefing.weather.maxRainProbPct}% · Ẩm ${briefing.weather.humidityPct}%`
                  : 'Đang tải…'}
            </span>
          </div>
        </div>
        {!isError && (
          <div className="text-right shrink-0">
            <span className="font-display text-4xl font-semibold tabular-nums text-ink leading-none tracking-tight">
              {briefing ? (
                <NumberFlow value={Math.round(briefing.weather.tempCurrentC)} suffix="°" />
              ) : (
                '—'
              )}
            </span>
            {briefing && (
              <span className="block font-mono text-[10px] text-ink-secondary mt-1 tabular-nums">
                Cảm giác {Math.round(briefing.weather.apparentTempC)}°
              </span>
            )}
          </div>
        )}
      </CardHeader>

      <CardContent className="space-y-3">
        {isLoading ? (
          <Skeleton className="h-32 w-full rounded-lg" />
        ) : isError ? (
          <div className="rounded-lg border border-status-danger/35 bg-surface/90 p-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-status-danger-fg">Không tải được thời tiết và phối đồ.</p>
            <Button
              type="button"
              size="xs"
              variant="outline"
              onClick={onRetry}
              className="bg-surface text-ink min-h-11 sm:min-h-7"
            >
              <RefreshCw className="size-3.5" aria-hidden="true" />
              <span>Thử lại</span>
            </Button>
          </div>
        ) : briefing ? (
          <>
            {/* Hourly Rain & Temp Strip (Critical for Da Nang motorbike / Grab commutes) */}
            {hourly.length > 0 && (
              <div
                aria-label="Dự báo mưa và nhiệt độ theo giờ"
                className="rounded-2xl border border-border/75 bg-surface/80 dark:bg-surface/65 backdrop-blur-md px-3 py-2.5 shadow-2xs"
              >
                <div
                  className={cn(
                    'relative flex items-center justify-between gap-2 px-0.5',
                    hourlyOpen ? 'mb-2' : 'mb-0 sm:mb-2'
                  )}
                >
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-ink-secondary">
                    <Droplets className="size-3 text-accent" aria-hidden="true" />
                    Xác suất mưa theo giờ
                  </span>
                  <div className="flex items-center gap-2">
                    {briefing.weather.peakRainHours.length > 0 ? (
                      <span className="font-mono text-[10px] text-status-warning-fg font-semibold tabular-nums">
                        Mưa rộ: {briefing.weather.peakRainHours.slice(0, 3).join(', ')}
                      </span>
                    ) : (
                      <span className="font-mono text-[10px] text-status-success-fg font-medium">
                        Khô ráo dễ đi
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => setHourlyOpen((o) => !o)}
                      aria-expanded={hourlyOpen}
                      aria-controls="today-hourly-strip"
                      className="sm:hidden -my-1 min-h-11 min-w-11 inline-flex items-center justify-center rounded-md text-ink-muted hover:text-ink cursor-pointer before:absolute before:inset-0 before:content-['']"
                      aria-label={hourlyOpen ? 'Thu gọn dự báo theo giờ' : 'Xem dự báo theo giờ'}
                    >
                      <ChevronDown
                        className={cn(
                          'size-4 transition-transform duration-180',
                          hourlyOpen && 'rotate-180'
                        )}
                        aria-hidden="true"
                      />
                    </button>
                  </div>
                </div>
                <div
                  id="today-hourly-strip"
                  className={cn('grid gap-1.5', !hourlyOpen && 'hidden sm:grid')}
                  style={{ gridTemplateColumns: `repeat(${hourly.length}, minmax(0, 1fr))` }}
                >
                  {hourly.map((slot) => {
                    const isRainy = slot.rainProb >= 60;
                    const barHeight = Math.max(12, Math.min(100, slot.rainProb));
                    return (
                      <div
                        key={slot.hour}
                        className="flex flex-col items-center gap-1 min-w-0"
                        title={`${slot.hour}: ${slot.tempC}°C, mưa ${slot.rainProb}% (${slot.precipMm}mm)`}
                      >
                        <span
                          className={cn(
                            'font-mono text-[10px] tabular-nums leading-none',
                            isRainy ? 'text-accent font-semibold' : 'text-ink-muted'
                          )}
                        >
                          {slot.rainProb}%
                        </span>
                        <div className="w-full max-w-6 h-8 rounded-md bg-surface-2/90 flex items-end overflow-hidden p-0.5">
                          <div
                            className={cn(
                              'w-full rounded-[3px] transition-all duration-260',
                              isRainy ? 'bg-accent' : 'bg-border-strong/75'
                            )}
                            style={{ height: `${barHeight}%` }}
                          />
                        </div>
                        <span className="font-mono text-[10px] tabular-nums text-ink font-medium leading-none">
                          {Math.round(slot.tempC)}°
                        </span>
                        <span className="font-mono text-[10px] tabular-nums text-ink-muted leading-none">
                          {slot.hour.slice(0, 2)}h
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Calendar-Weather Conflict Alerts */}
            {briefing.calendarAlerts.length > 0 && (
              <div className="space-y-1.5">
                {briefing.calendarAlerts.slice(0, 2).map((al, i) => (
                  <div
                    key={i}
                    className="rounded-lg bg-status-warning-soft/90 border border-status-warning/30 text-status-warning-fg px-3 py-2 text-xs flex items-start gap-2"
                  >
                    <AlertTriangle className="size-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                    <span className="leading-snug">{al}</span>
                  </div>
                ))}
              </div>
            )}

            {/* Outfit Flat-Lay Studio */}
            {briefing.outfitPicks.length > 0 ? (
              (() => {
                const safeIdx = outfitIdx % briefing.outfitPicks.length;
                const pick = briefing.outfitPicks[safeIdx];
                const itemIds = pick.items.map((it) => it.id);
                const hasSeedSvg = pick.items.some((it) => it.imageFileId.includes('seed-'));

                return (
                  <div className="rounded-2xl border border-border/80 bg-surface/88 dark:bg-surface/75 backdrop-blur-md p-3.5 space-y-3 shadow-2xs">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="text-xs font-semibold text-ink truncate">{pick.title}</span>
                        {pick.isWornToday && (
                          <Badge
                            variant="outline"
                            className="text-[10px] bg-status-success-soft text-status-success-fg border-transparent shrink-0"
                          >
                            Đã mặc
                          </Badge>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => startTransition(() => navigate('/wardrobe'))}
                        className="cursor-pointer text-[11px] font-medium text-accent hover:underline shrink-0 inline-flex items-center min-h-11 sm:min-h-0 px-1 -my-2 sm:my-0"
                      >
                        {hasSeedSvg ? 'Đổi ảnh đồ thật →' : 'Tủ đồ →'}
                      </button>
                    </div>

                    <div
                      className={cn(
                        'grid gap-2',
                        pick.items.length === 4 ? 'grid-cols-2' : 'grid-cols-2 sm:grid-cols-3'
                      )}
                    >
                      {pick.items.map((it) => {
                        const catShort =
                          it.category === 'top'
                            ? 'Áo'
                            : it.category === 'bottom'
                              ? 'Quần'
                              : it.category === 'outerwear'
                                ? 'Áo khoác'
                                : it.category === 'shoes'
                                  ? 'Giày'
                                  : it.category === 'onepiece'
                                    ? 'Nguyên bộ'
                                    : 'Phụ kiện';
                        return (
                          <div
                            key={it.id}
                            className="min-w-0 rounded-lg border border-border/80 bg-bg/75 p-1.5 space-y-1.5"
                          >
                            <div className="relative aspect-square w-full overflow-hidden rounded-md bg-surface-2/85">
                              <img
                                src={it.imageUrl}
                                alt={it.name}
                                className={cn(
                                  'size-full',
                                  it.bgRemoved ? 'object-contain p-1.5' : 'object-cover'
                                )}
                              />
                              <span className="pointer-events-none absolute top-1 left-1 rounded border border-border/80 bg-surface/90 px-1.5 py-0.5 text-[10px] font-medium text-ink-secondary">
                                {catShort}
                              </span>
                            </div>
                            <p
                              className="text-[11px] font-medium leading-tight text-ink line-clamp-2 min-h-[2rem]"
                              title={it.name}
                            >
                              {it.name}
                            </p>
                          </div>
                        );
                      })}
                    </div>

                    {/* Ergonomic Outfit Switcher directly above Wear CTA */}
                    {briefing.outfitPicks.length > 1 && (
                      <div className="flex items-center justify-between gap-2 pt-0.5">
                        <div className="flex items-center gap-2.5" role="tablist" aria-label="Chọn bộ đồ gợi ý">
                          {briefing.outfitPicks.map((p, idx) => (
                            <button
                              key={p.id}
                              type="button"
                              role="tab"
                              aria-selected={idx === safeIdx}
                              aria-label={`Bộ ${idx + 1}: ${p.title}`}
                              onClick={() => {
                                setDownvoteMenuOpen(false);
                                setOutfitIdx(idx);
                              }}
                              className={cn(
                                "relative h-2 rounded-full transition-all duration-180 cursor-pointer before:absolute before:-inset-x-1 before:-inset-y-4 before:content-['']",
                                idx === safeIdx ? 'w-6 bg-accent' : 'w-2 bg-surface-3 hover:bg-border-strong'
                              )}
                            />
                          ))}
                        </div>
                        <div className="inline-flex items-center rounded-md border border-border bg-bg p-0.5">
                          <button
                            type="button"
                            aria-label="Bộ đồ trước"
                            onClick={() => {
                              setDownvoteMenuOpen(false);
                              setOutfitIdx(
                                (prev) => (prev - 1 + briefing.outfitPicks.length) % briefing.outfitPicks.length
                              );
                            }}
                            className="min-h-11 min-w-11 sm:min-h-6 sm:min-w-6 inline-flex items-center justify-center rounded text-ink-muted hover:text-ink cursor-pointer"
                          >
                            <ChevronLeft className="size-3.5 sm:size-3" />
                          </button>
                          <span className="font-mono text-[10px] px-1.5 text-ink-secondary tabular-nums">
                            {safeIdx + 1}/{briefing.outfitPicks.length}
                          </span>
                          <button
                            type="button"
                            aria-label="Bộ đồ khác"
                            onClick={() => {
                              setDownvoteMenuOpen(false);
                              setOutfitIdx((prev) => (prev + 1) % briefing.outfitPicks.length);
                            }}
                            className="min-h-11 min-w-11 sm:min-h-6 sm:min-w-6 inline-flex items-center justify-center rounded text-ink-muted hover:text-ink cursor-pointer"
                          >
                            <ChevronRight className="size-3.5 sm:size-3" />
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Primary Wear + 1-Tap Feedback Bar */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Button
                        size="sm"
                        variant="secondary"
                        className="flex-1 min-h-11 sm:min-h-9 text-accent-soft-fg bg-accent-soft hover:bg-accent-soft/80 border-accent/25"
                        disabled={wearingOutfit || pick.isWornToday}
                        onClick={() => onWearOutfit({ itemIds, source: pick.source })}
                      >
                        <Shirt className="size-4 sm:size-3.5" />
                        <span>{pick.isWornToday ? 'Đã mặc bộ này' : 'Mặc bộ này'}</span>
                      </Button>
                      <Button
                        size="icon"
                        variant="outline"
                        aria-label="Hợp gu hôm nay"
                        className="min-h-11 min-w-11 sm:min-h-9 sm:min-w-9 bg-surface"
                        onClick={() =>
                          onFeedback({
                            domain: 'outfit',
                            targetRefId: pick.id,
                            vote: 1,
                            reasonTag: 'used_now',
                            context: { climateMode: briefing.climate.mode, itemIds }
                          })
                        }
                      >
                        <ThumbsUp className="size-3.5" />
                      </Button>
                      <Button
                        size="icon"
                        variant={downvoteMenuOpen ? 'secondary' : 'outline'}
                        aria-label="Chưa hợp gu hôm nay"
                        aria-expanded={downvoteMenuOpen}
                        className="min-h-11 min-w-11 sm:min-h-9 sm:min-w-9 bg-surface"
                        onClick={() => setDownvoteMenuOpen((o) => !o)}
                      >
                        <ThumbsDown className="size-3.5" />
                      </Button>
                    </div>

                    {downvoteMenuOpen && (
                      <div className="rounded-lg border border-border bg-bg p-2 flex flex-wrap items-center justify-between gap-1.5 text-[11px]">
                        <span className="text-ink-muted">Lý do:</span>
                        <div className="flex items-center gap-1">
                          <Button
                            type="button"
                            size="xs"
                            variant="outline"
                            disabled={sendingFeedback}
                            className="min-h-11 sm:min-h-7"
                            onClick={() => {
                              setDownvoteMenuOpen(false);
                              onFeedback({
                                domain: 'outfit',
                                targetRefId: pick.id,
                                vote: -1,
                                reasonTag: 'too_hot',
                                context: { climateMode: briefing.climate.mode, itemIds }
                              });
                            }}
                          >
                            Nóng / bí
                          </Button>
                          <Button
                            type="button"
                            size="xs"
                            variant="outline"
                            disabled={sendingFeedback}
                            className="min-h-11 sm:min-h-7"
                            onClick={() => {
                              setDownvoteMenuOpen(false);
                              onFeedback({
                                domain: 'outfit',
                                targetRefId: pick.id,
                                vote: -1,
                                reasonTag: 'wrong_style',
                                context: { climateMode: briefing.climate.mode, itemIds }
                              });
                            }}
                          >
                            Chưa hợp gu
                          </Button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()
            ) : (
              <div className="rounded-lg border border-dashed border-border bg-surface/80 p-4 text-center space-y-2.5">
                <p className="text-xs text-ink-secondary">Tủ đồ chưa có món sạch.</p>
                <div className="flex flex-wrap justify-center gap-2">
                  <Button size="xs" disabled={seedingCloset} onClick={onSeedCloset} className="min-h-11 sm:min-h-7">
                    Nạp 10 món mẫu
                  </Button>
                  <Button
                    size="xs"
                    variant="outline"
                    onClick={() => startTransition(() => navigate('/wardrobe'))}
                    className="min-h-11 sm:min-h-7"
                  >
                    Mở Tủ đồ
                  </Button>
                </div>
              </div>
            )}
          </>
        ) : null}
      </CardContent>
    </Card>
  );
}
