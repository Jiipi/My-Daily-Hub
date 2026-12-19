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
  Lightbulb,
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
  TodayBriefingResponse,
  WeatherLocationSource
} from '../../../shared/types';
import { GarmentVisual, isStarterDemoItem } from '../wardrobe/GarmentVisual';
import { LocationPickerPopover } from './LocationPickerPopover';

interface WeatherOutfitCardProps {
  briefing: TodayBriefingResponse | undefined;
  isLoading: boolean;
  isError: boolean;
  cityName: string;
  locationSource?: WeatherLocationSource;
  defaultCollapsed?: boolean;
  heroMode?: boolean;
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

export function WeatherOutfitCard({
  briefing,
  isLoading,
  isError,
  cityName,
  locationSource,
  defaultCollapsed = false,
  heroMode = false,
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
  const [expanded, setExpanded] = useState(!defaultCollapsed);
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

  const hourly = briefing?.weather.hourlySample ?? [];
  const firstOutfitTitle = briefing?.outfitPicks[0]?.title;
  const compactHint =
    firstOutfitTitle ?? briefing?.climate.summary ?? briefing?.climate.label ?? null;

  // Editorial Bento Hero Mode: hiện sẵn Thời tiết + Mini Flat-Lay Outfit ngay trên trang Hôm nay
  if (heroMode) {
    const picks = briefing?.outfitPicks ?? [];
    const safeIdx = picks.length > 0 ? outfitIdx % picks.length : 0;
    const activePick = picks[safeIdx] ?? null;
    const activeItemIds = activePick ? activePick.items.map((it) => it.id) : [];

    return (
      <Card variant="editorial" className="min-w-0 py-0 gap-0 h-full flex flex-col justify-between">
        <div className="p-4 space-y-3">
          {/* Weather Header Row */}
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <span className="size-10 rounded-lg bg-surface border border-border inline-flex items-center justify-center shrink-0">
                {climateIcon}
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  {!isError && briefing && (
                    <span className="font-display text-3xl font-normal tabular-nums text-ink leading-none">
                      <NumberFlow value={Math.round(briefing.weather.tempCurrentC)} suffix="°" />
                    </span>
                  )}
                  <LocationPickerPopover
                    currentName={cityName}
                    currentSource={locationSource}
                    compact
                  />
                </div>
                <p className="text-xs font-mono tabular-nums text-ink-secondary mt-1 truncate">
                  {isError
                    ? 'Không tải được thời tiết'
                    : isLoading
                      ? 'Đang tải thời tiết…'
                      : briefing
                        ? `${Math.round(briefing.weather.tempMinC)}–${Math.round(briefing.weather.tempMaxC)}°C · Mưa ${briefing.weather.maxRainProbPct}% · Ẩm ${briefing.weather.humidityPct}%`
                        : '—'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {briefing && briefing.weather.peakRainHours.length > 0 && (
                <Badge
                  variant="outline"
                  className="bg-status-warning-soft text-status-warning-fg border-status-warning/35 font-mono text-xs tabular-nums"
                >
                  Mưa rộ {briefing.weather.peakRainHours[0]}
                </Badge>
              )}
              {hourly.length > 0 && (
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  aria-expanded={hourlyOpen}
                  onClick={() => setHourlyOpen((o) => !o)}
                  className="bg-surface text-ink-secondary hover:text-ink min-h-9 sm:min-h-7"
                >
                  <Droplets className="size-3.5 text-accent" aria-hidden="true" />
                  <span>Giờ mưa</span>
                  <ChevronDown
                    className={cn('size-3.5 transition-transform duration-180', hourlyOpen && 'rotate-180')}
                    aria-hidden="true"
                  />
                </Button>
              )}
            </div>
          </div>

          {/* Expandable Hourly Rain Strip */}
          {hourlyOpen && hourly.length > 0 && briefing && (
            <div
              aria-label="Dự báo mưa và nhiệt độ theo giờ"
              className="rounded-lg border border-border bg-surface p-3"
            >
              <div
                className="grid gap-1.5"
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
                          'font-mono text-xs tabular-nums leading-none',
                          isRainy ? 'text-accent font-semibold' : 'text-ink-muted'
                        )}
                      >
                        {slot.rainProb}%
                      </span>
                      <div className="w-full max-w-6 h-7 rounded-sm bg-surface-2 flex items-end overflow-hidden p-0.5">
                        <div
                          className={cn(
                            'w-full rounded-[2px] transition-[height,background-color] duration-240',
                            isRainy ? 'bg-accent' : 'bg-border-strong/75'
                          )}
                          style={{ height: `${barHeight}%` }}
                        />
                      </div>
                      <span className="font-mono text-xs tabular-nums text-ink font-medium leading-none">
                        {Math.round(slot.tempC)}°
                      </span>
                      <span className="font-mono text-xs tabular-nums text-ink-muted leading-none">
                        {slot.hour.slice(0, 2)}h
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Calendar-Weather Conflict Alert */}
          {briefing && briefing.calendarAlerts.length > 0 && (
            <div className="rounded-md bg-status-warning-soft border border-status-warning/30 text-status-warning-fg px-3 py-2 text-xs flex items-start gap-2">
              <AlertTriangle className="size-3.5 shrink-0 mt-0.5" aria-hidden="true" />
              <span className="leading-snug">{briefing.calendarAlerts[0]}</span>
            </div>
          )}

          {/* Live Flat-Lay Outfit Preview */}
          {isLoading ? (
            <Skeleton className="h-24 w-full rounded-lg" />
          ) : isError ? (
            <div className="rounded-lg border border-status-danger/35 bg-surface p-3 flex items-center justify-between gap-2">
              <p className="text-xs text-status-danger-fg">Không tải được thời tiết và phối đồ.</p>
              <Button type="button" size="xs" variant="outline" onClick={onRetry}>
                <RefreshCw className="size-3.5" aria-hidden="true" />
                <span>Thử lại</span>
              </Button>
            </div>
          ) : activePick ? (
            <div className="rounded-lg border border-border bg-surface p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Shirt className="size-3.5 text-accent shrink-0" aria-hidden="true" />
                  <span className="text-xs font-semibold text-ink truncate">{activePick.title}</span>
                  {activePick.isWornToday && (
                    <Badge
                      variant="outline"
                      className="text-xs bg-status-success-soft text-status-success-fg border-transparent shrink-0"
                    >
                      Đã mặc
                    </Badge>
                  )}
                </div>
                {picks.length > 1 && (
                  <div className="inline-flex items-center rounded-md border border-border bg-bg p-0.5 shrink-0">
                    <button
                      type="button"
                      aria-label="Bộ đồ trước"
                      onClick={() => {
                        setDownvoteMenuOpen(false);
                        setOutfitIdx((prev) => (prev - 1 + picks.length) % picks.length);
                      }}
                      className="size-7 sm:size-6 inline-flex items-center justify-center rounded text-ink-muted hover:text-ink cursor-pointer"
                    >
                      <ChevronLeft className="size-3.5" />
                    </button>
                    <span className="font-mono text-xs px-1 text-ink-secondary tabular-nums">
                      {safeIdx + 1}/{picks.length}
                    </span>
                    <button
                      type="button"
                      aria-label="Bộ đồ khác"
                      onClick={() => {
                        setDownvoteMenuOpen(false);
                        setOutfitIdx((prev) => (prev + 1) % picks.length);
                      }}
                      className="size-7 sm:size-6 inline-flex items-center justify-center rounded text-ink-muted hover:text-ink cursor-pointer"
                    >
                      <ChevronRight className="size-3.5" />
                    </button>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                {activePick.items.slice(0, 4).map((it) => (
                  <div
                    key={it.id}
                    className="min-w-0 flex items-center gap-2 rounded-md border border-border/75 bg-bg p-1.5"
                    title={it.name}
                  >
                    <div className="size-10 rounded-sm overflow-hidden bg-surface-2 shrink-0 media-inset-ring">
                      <GarmentVisual item={it} size="thumb" />
                    </div>
                    <span className="text-xs font-medium text-ink line-clamp-2 leading-tight min-w-0">
                      {it.name}
                    </span>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                <Button
                  size="xs"
                  variant="secondary"
                  className="min-h-9 sm:min-h-8 px-3 text-accent-soft-fg bg-accent-soft hover:bg-accent-soft/80 border-accent/25"
                  disabled={wearingOutfit || activePick.isWornToday}
                  onClick={() => onWearOutfit({ itemIds: activeItemIds, source: activePick.source })}
                >
                  <Shirt className="size-3.5" aria-hidden="true" />
                  <span>{activePick.isWornToday ? 'Đã mặc bộ này' : 'Mặc bộ này'}</span>
                </Button>

                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  className="min-h-9 sm:min-h-8 bg-surface text-ink-secondary hover:text-ink"
                  onClick={() =>
                    startTransition(() =>
                      navigate(
                        `/content?sourceText=${encodeURIComponent(
                          `Phối đồ ${cityName} (${Math.round(briefing?.weather.tempCurrentC ?? 28)}°C): ${activePick.title} — ${activePick.items.map((i) => i.name).join(', ')}`
                        )}`
                      )
                    )
                  }
                >
                  <Lightbulb className="size-3.5 text-accent" aria-hidden="true" />
                  <span>Ý tưởng video</span>
                </Button>

                <div className="ml-auto flex items-center gap-1">
                  <Button
                    size="icon-xs"
                    variant="outline"
                    aria-label="Hợp gu hôm nay"
                    className="min-h-9 min-w-9 sm:min-h-8 sm:min-w-8 bg-surface"
                    onClick={() =>
                      onFeedback({
                        domain: 'outfit',
                        targetRefId: activePick.id,
                        vote: 1,
                        reasonTag: 'used_now',
                        context: { climateMode: briefing?.climate.mode, itemIds: activeItemIds }
                      })
                    }
                  >
                    <ThumbsUp className="size-3.5" />
                  </Button>
                  <Button
                    size="icon-xs"
                    variant={downvoteMenuOpen ? 'secondary' : 'outline'}
                    aria-label="Chưa hợp gu hôm nay"
                    aria-expanded={downvoteMenuOpen}
                    className="min-h-9 min-w-9 sm:min-h-8 sm:min-w-8 bg-surface"
                    onClick={() => setDownvoteMenuOpen((o) => !o)}
                  >
                    <ThumbsDown className="size-3.5" />
                  </Button>
                </div>
              </div>

              {downvoteMenuOpen && (
                <div className="rounded-md border border-border bg-bg p-2 flex flex-wrap items-center justify-between gap-1.5 text-xs">
                  <span className="text-ink-muted">Chưa ưng vì:</span>
                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      size="xs"
                      variant="outline"
                      disabled={sendingFeedback}
                      onClick={() => {
                        setDownvoteMenuOpen(false);
                        onFeedback({
                          domain: 'outfit',
                          targetRefId: activePick.id,
                          vote: -1,
                          reasonTag: 'too_hot',
                          context: { climateMode: briefing?.climate.mode, itemIds: activeItemIds }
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
                      onClick={() => {
                        setDownvoteMenuOpen(false);
                        onFeedback({
                          domain: 'outfit',
                          targetRefId: activePick.id,
                          vote: -1,
                          reasonTag: 'wrong_style',
                          context: { climateMode: briefing?.climate.mode, itemIds: activeItemIds }
                        });
                      }}
                    >
                      Chưa hợp gu
                    </Button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="rounded-lg border border-dashed border-border bg-surface p-3 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-ink-secondary">
                Nạp 10 món mẫu hoặc thêm tủ đồ để Nhịp phối set mỗi sáng.
              </span>
              <div className="flex items-center gap-1.5">
                <Button size="xs" disabled={seedingCloset} onClick={onSeedCloset}>
                  Nạp 10 món mẫu
                </Button>
                <Button
                  size="xs"
                  variant="outline"
                  onClick={() => startTransition(() => navigate('/wardrobe'))}
                >
                  Mở Tủ đồ
                </Button>
              </div>
            </div>
          )}
        </div>
      </Card>
    );
  }

  if (defaultCollapsed && !expanded) {
    return (
      <Card className="min-w-0 py-0">
        <CardContent className="px-3.5 py-2.5 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <span className="size-9 rounded-lg bg-surface-2 border border-border inline-flex items-center justify-center shrink-0">
              {climateIcon}
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                {!isError && briefing && (
                  <span className="font-display text-xl font-normal tabular-nums text-ink leading-none">
                    <NumberFlow value={Math.round(briefing.weather.tempCurrentC)} suffix="°" />
                  </span>
                )}
                <LocationPickerPopover
                  currentName={cityName}
                  currentSource={locationSource}
                  compact
                />
                <span className="text-xs font-mono tabular-nums text-ink-secondary">
                  {isError
                    ? 'Không tải được thời tiết'
                    : isLoading
                      ? 'Đang tải…'
                      : briefing
                        ? `${Math.round(briefing.weather.tempMinC)}–${Math.round(briefing.weather.tempMaxC)}°C · Mưa ${briefing.weather.maxRainProbPct}%`
                        : '—'}
                </span>
                {briefing && briefing.weather.peakRainHours.length > 0 && (
                  <span className="font-mono text-xs text-status-warning-fg font-medium">
                    · Mưa rộ {briefing.weather.peakRainHours[0]}
                  </span>
                )}
              </div>
              {compactHint && !isError && (
                <p className="text-xs text-ink-muted truncate mt-0.5">{compactHint}</p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-center">
            {isError && (
              <Button
                type="button"
                size="xs"
                variant="outline"
                onClick={onRetry}
                className="bg-surface text-ink min-h-9 sm:min-h-8"
              >
                <RefreshCw className="size-3.5" aria-hidden="true" />
                <span>Thử lại</span>
              </Button>
            )}
            <Button
              type="button"
              size="xs"
              variant="outline"
              aria-expanded={false}
              onClick={() => setExpanded(true)}
              className="bg-bg text-ink-secondary hover:text-ink min-h-9 sm:min-h-8"
            >
              <Shirt className="size-3.5 text-accent" aria-hidden="true" />
              <span>Phối đồ &amp; giờ mưa</span>
              <ChevronDown className="size-3.5" aria-hidden="true" />
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="min-w-0">
      <CardHeader className="flex flex-row items-start justify-between gap-2">
        <div className="min-w-0 space-y-1.5">
          <CardTitle className="flex items-center gap-2">
            <span className="size-8 rounded-lg bg-surface-2 border border-border inline-flex items-center justify-center shrink-0">
              {climateIcon}
            </span>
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
        <div className="flex items-start gap-2 shrink-0">
          {!isError && (
            <div className="text-right shrink-0">
              <span className="font-display text-4xl font-normal tabular-nums text-ink leading-none tracking-tight">
                {briefing ? (
                  <NumberFlow value={Math.round(briefing.weather.tempCurrentC)} suffix="°" />
                ) : (
                  '—'
                )}
              </span>
              {briefing && (
                <span className="block font-mono text-xs text-ink-secondary mt-1 tabular-nums">
                  Cảm giác {Math.round(briefing.weather.apparentTempC)}°
                </span>
              )}
            </div>
          )}
          {defaultCollapsed && (
            <Button
              type="button"
              size="xs"
              variant="ghost"
              aria-expanded={true}
              aria-label="Thu gọn thẻ thời tiết và phối đồ"
              onClick={() => setExpanded(false)}
              className="min-h-9 sm:min-h-7 text-ink-muted hover:text-ink"
            >
              <span>Thu gọn</span>
              <ChevronDown className="size-3.5 rotate-180" aria-hidden="true" />
            </Button>
          )}
        </div>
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
                className="border-t border-border pt-3"
              >
                <div
                  className={cn(
                    'relative flex items-center justify-between gap-2 px-0.5',
                    hourlyOpen ? 'mb-2' : 'mb-0 sm:mb-2'
                  )}
                >
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-ink-secondary">
                    <Droplets className="size-3 text-accent" aria-hidden="true" />
                    Xác suất mưa theo giờ
                  </span>
                  <div className="flex items-center gap-2">
                    {briefing.weather.peakRainHours.length > 0 ? (
                      <span className="font-mono text-xs text-status-warning-fg font-semibold tabular-nums">
                        Mưa rộ: {briefing.weather.peakRainHours.slice(0, 3).join(', ')}
                      </span>
                    ) : (
                      <span className="font-mono text-xs text-status-success-fg font-medium">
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
                            'font-mono text-xs tabular-nums leading-none',
                            isRainy ? 'text-accent font-semibold' : 'text-ink-muted'
                          )}
                        >
                          {slot.rainProb}%
                        </span>
                        <div className="w-full max-w-6 h-8 rounded-md bg-surface-2/90 flex items-end overflow-hidden p-0.5">
                          <div
                            className={cn(
                              'w-full rounded-[3px] transition-[height,background-color,opacity] duration-260 ease-[var(--ease-spring-out)]',
                              isRainy ? 'bg-accent' : 'bg-border-strong/75'
                            )}
                            style={{ height: `${barHeight}%` }}
                          />
                        </div>
                        <span className="font-mono text-xs tabular-nums text-ink font-medium leading-none">
                          {Math.round(slot.tempC)}°
                        </span>
                        <span className="font-mono text-xs tabular-nums text-ink-muted leading-none">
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
                const hasStarterDemo = pick.items.some((it) => isStarterDemoItem(it));

                return (
                  <div className="border-t border-border pt-3 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="text-xs font-semibold text-ink truncate">{pick.title}</span>
                        {pick.isWornToday && (
                          <Badge
                            variant="outline"
                            className="text-xs bg-status-success-soft text-status-success-fg border-transparent shrink-0"
                          >
                            Đã mặc
                          </Badge>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => startTransition(() => navigate('/wardrobe'))}
                        className="cursor-pointer text-xs font-medium text-accent hover:underline shrink-0 inline-flex items-center min-h-11 sm:min-h-0 px-1 -my-2 sm:my-0"
                      >
                        {hasStarterDemo ? 'Tủ đồ (thay đồ thật) →' : 'Tủ đồ →'}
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
                            <div className="relative aspect-[4/5] w-full overflow-hidden rounded-[6px] bg-surface-2/85 border border-border/60">
                              <GarmentVisual item={it} size="thumb" />
                              <span className="pointer-events-none absolute top-1 left-1 rounded-[4px] border border-border/80 bg-surface/92 px-1.5 py-0.5 text-[11px] font-medium text-ink-secondary">
                                {catShort}
                              </span>
                            </div>
                            <p
                              className="text-xs font-medium leading-tight text-ink line-clamp-2 min-h-[2rem]"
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
                                "relative h-2 rounded-full transition-[width,background-color,opacity] duration-180 ease-[var(--ease-spring-out)] cursor-pointer before:absolute before:-inset-x-1 before:-inset-y-4 before:content-['']",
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
                          <span className="font-mono text-xs px-1.5 text-ink-secondary tabular-nums">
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
                      <div className="rounded-lg border border-border bg-bg p-2 flex flex-wrap items-center justify-between gap-1.5 text-xs">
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
