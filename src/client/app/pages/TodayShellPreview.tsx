import { startTransition } from 'react';
import { useNavigate, useOutletContext } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import {
  CalendarDays,
  CheckCircle2,
  Circle,
  CloudSun,
  Flame,
  Palette,
  Plus,
  Shirt,
  Sparkles,
  Video
} from 'lucide-react';
import { api } from '@/lib/api';
import type { QuickCaptureTab } from '@/app/shell/QuickCaptureSheet';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { getVnDateParts } from '../../../shared/date-vn';

const WEEKDAYS = ['Chủ nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];

export function TodayShellPreview() {
  const navigate = useNavigate();
  const outlet = useOutletContext<{ openQuickCapture?: (tab?: QuickCaptureTab) => void } | null>();
  const vn = getVnDateParts();

  const briefingQuery = useQuery({
    queryKey: ['briefing', 'today'],
    queryFn: () => api.getTodayBriefing()
  });

  const b = briefingQuery.data;

  const go = (to: string) => {
    startTransition(() => navigate(to));
  };

  return (
    <div className="space-y-6">
      {/* Date Masthead */}
      <section className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-ink-muted">
            <span className="tabular-nums">{vn.dateVn}</span>
            <span>·</span>
            <span>{vn.isoWeekVn}</span>
            <span>·</span>
            <span>Đà Nẵng</span>
          </div>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-ink">
            {WEEKDAYS[vn.dayOfWeek]}, {String(vn.day).padStart(2, '0')} tháng {vn.month}
          </h1>
          <p className="text-sm text-ink-secondary max-w-2xl">
            {b?.briefingHeadline ??
              'Khung giao diện Nhịp (Paper & Ink · Cobalt) đã sẵn sàng. Giai đoạn 4–9 sẽ kết nối đầy đủ Lịch tương tác, Việc, Thói quen và Lộ trình 90 ngày.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => go('/styleguide')}>
            <Palette className="size-4" />
            <span>Xem Styleguide</span>
          </Button>
          <Button size="sm" onClick={() => outlet?.openQuickCapture?.('task')} className="sm:hidden">
            <Plus className="size-4" />
            <span>Thêm nhanh</span>
          </Button>
        </div>
      </section>

      {/* Bento Grid Preview */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Primary Tile: Today Timeline (7 cols) */}
        <Card className="min-w-0 lg:col-span-7">
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2">
                <CalendarDays className="size-4 text-accent" />
                <span>Dòng thời gian hôm nay</span>
              </CardTitle>
              <CardDescription>Sự kiện lịch, việc đã xếp giờ và khung ngày mẫu</CardDescription>
            </div>
            <Badge variant="outline" className="font-mono">
              {b ? `${b.calendarEvents.length} mốc` : 'Đang tải'}
            </Badge>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {briefingQuery.isLoading ? (
              <div className="space-y-2.5">
                <Skeleton className="h-12 w-full rounded-lg" />
                <Skeleton className="h-12 w-full rounded-lg" />
                <Skeleton className="h-12 w-4/5 rounded-lg" />
              </div>
            ) : b && b.calendarEvents.length > 0 ? (
              b.calendarEvents.map((ev) => (
                <div
                  key={ev.id}
                  className="rounded-lg border-l-[3px] border border-ev-cobalt-border bg-ev-cobalt-bg text-ev-cobalt-fg px-3.5 py-2.5 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-medium truncate">{ev.privateTitle}</div>
                    <div className="text-xs opacity-80 capitalize">
                      {ev.locationMode} · {ev.formality.replace('_', ' ')}
                    </div>
                  </div>
                  <span className="font-mono text-xs tabular-nums shrink-0">{ev.timeSlot}</span>
                </div>
              ))
            ) : (
              <div className="rounded-lg border border-dashed border-border bg-surface-2/60 p-5 text-center space-y-2">
                <p className="text-sm font-medium text-ink">Hôm nay lịch khá thoáng</p>
                <p className="text-xs text-ink-muted">
                  Nhấn <kbd className="font-mono px-1 py-0.5 rounded bg-surface border border-border">N</kbd> để tạo sự kiện hoặc giữ trọn khung 08:30–11:30 cho Deep Work.
                </p>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Secondary Column: MITs + Weather/Outfit (5 cols) */}
        <div className="min-w-0 lg:col-span-5 space-y-4">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-2">
              <div>
                <CardTitle>1–3 Việc Quan Trọng Nhất (MITs)</CardTitle>
                <CardDescription>Rào chắn WIP: {b?.activeProjects.length ?? 0}/3 dự án mở</CardDescription>
              </div>
              <Button variant="ghost" size="sm" onClick={() => go('/tasks')}>
                Mở Việc →
              </Button>
            </CardHeader>
            <CardContent className="space-y-2">
              {briefingQuery.isLoading ? (
                <div className="space-y-2">
                  <Skeleton className="h-9 w-full rounded-lg" />
                  <Skeleton className="h-9 w-5/6 rounded-lg" />
                </div>
              ) : b && b.mits.length > 0 ? (
                b.mits.map((mit) => (
                  <div
                    key={mit.id}
                    className="flex items-center gap-2.5 rounded-lg border border-border bg-bg px-3 py-2 text-sm"
                  >
                    {mit.status === 'done' ? (
                      <CheckCircle2 className="size-4 text-status-success shrink-0" />
                    ) : (
                      <Circle className="size-4 text-ink-muted shrink-0" />
                    )}
                    <span
                      className={
                        mit.status === 'done'
                          ? 'line-through text-ink-muted flex-1 truncate'
                          : 'text-ink flex-1 truncate'
                      }
                    >
                      {mit.title}
                    </span>
                    <span className="font-mono text-[11px] text-ink-muted">#{mit.slot}</span>
                  </div>
                ))
              ) : (
                <p className="text-xs text-ink-muted py-2">
                  Chưa chốt MIT nào cho hôm nay. Nhấn <strong>Thêm nhanh</strong> để bắt đầu.
                </p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-2">
              <div className="min-w-0">
                <CardTitle className="flex items-center gap-2">
                  <CloudSun className="size-4 text-accent" />
                  <span className="truncate">{b?.climate.label ?? 'Thời tiết Đà Nẵng'}</span>
                </CardTitle>
                <CardDescription>
                  {b
                    ? `${Math.round(b.weather.tempMinC)}–${Math.round(b.weather.tempMaxC)}°C · Mưa ${b.weather.maxRainProbPct}% · Ẩm ${b.weather.humidityPct}%`
                    : 'Đang đồng bộ Open-Meteo…'}
                </CardDescription>
              </div>
              <span className="font-display text-2xl font-semibold tabular-nums text-ink shrink-0">
                {b ? `${Math.round(b.weather.tempCurrentC)}°C` : '--°C'}
              </span>
            </CardHeader>
            <CardContent className="space-y-3">
              <p className="text-xs text-ink-secondary leading-relaxed">
                {b?.climate.summary ?? 'Dữ liệu khí hậu giúp lọc tự động tủ đồ Đà Nẵng.'}
              </p>
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" size="sm" onClick={() => go('/wardrobe')}>
                  <Shirt className="size-3.5" />
                  <span>Tủ đồ ({b?.wardrobeStats.cleanCount ?? 0} sạch)</span>
                </Button>
                <Button variant="outline" size="sm" onClick={() => go('/habits')}>
                  <Flame className="size-3.5" />
                  <span>Tick hôm nay</span>
                </Button>
                <Button variant="outline" size="sm" onClick={() => go('/content')}>
                  <Video className="size-3.5" />
                  <span>Góc nội dung</span>
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      </section>

      {/* Checkpoint A Status Banner */}
      <Card className="bg-surface-2/60">
        <CardContent className="py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="size-9 rounded-lg bg-accent-soft text-accent-soft-fg flex items-center justify-center shrink-0 mt-0.5">
              <Sparkles className="size-4" />
            </div>
            <div className="space-y-0.5">
              <p className="text-sm font-semibold text-ink">
                Điểm dừng A — Duyệt nền móng &amp; khung ứng dụng Nhịp
              </p>
              <p className="text-xs text-ink-secondary">
                Thử phím tắt <kbd className="font-mono px-1 rounded bg-surface border border-border">⌘K</kbd>,{' '}
                <kbd className="font-mono px-1 rounded bg-surface border border-border">N</kbd>,{' '}
                <kbd className="font-mono px-1 rounded bg-surface border border-border">1–4</kbd>, đổi Sáng/Tối và 5 màu nhấn ở trang Styleguide.
              </p>
            </div>
          </div>
          <a
            href="/classic"
            className="text-xs font-medium text-accent hover:underline shrink-0"
          >
            Mở Tracker cũ (/classic) →
          </a>
        </CardContent>
      </Card>
    </div>
  );
}
