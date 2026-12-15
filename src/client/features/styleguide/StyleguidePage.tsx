import { useState } from 'react';
import {
  CalendarDays,
  Check,
  CloudRain,
  Flame,
  Inbox,
  Moon,
  Plus,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Target,
  ThermometerSun,
  Wind
} from 'lucide-react';
import { toast } from 'sonner';
import { getCmdShortcutLabel } from '@/lib/platform';
import { ACCENT_PRESETS, useTheme } from '@/app/providers/ThemeProvider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { RingProgress } from '@/components/ui/ring-progress';
import { Select } from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger
} from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/ui/state-blocks';
import { StatTile } from '@/components/ui/stat-tile';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/cn';
import { NHIP_PALETTE_LIST } from '../../../shared/palette';
import type { EventColor } from '../../../shared/types';

const SURFACE_SWATCHES = [
  { name: '--bg', label: 'Giấy nền', cls: 'bg-bg' },
  { name: '--surface', label: 'Bề mặt thẻ', cls: 'bg-surface' },
  { name: '--surface-2', label: 'Lớp thứ 2', cls: 'bg-surface-2' },
  { name: '--surface-3', label: 'Lớp nhấn nhẹ', cls: 'bg-surface-3' }
];

const EVENT_SAMPLE_TIMES: Record<EventColor, string> = {
  cobalt: '08:30–10:00',
  sage: '16:30–18:00',
  amber: '20:00–22:30',
  terracotta: '14:00–15:00',
  plum: '13:00–13:30',
  slate: '10:30–11:15'
};

const CLIMATE_SURFACES = [
  {
    id: 'rain',
    title: 'Mưa lớn · Độ ẩm cao',
    token: '--climate-rain-*',
    note: 'Ưu tiên áo khoác trượt nước & quần ống gọn.',
    cls: 'climate-glass-rain',
    icon: CloudRain
  },
  {
    id: 'heat',
    title: 'Nắng gắt · 35°C+',
    token: '--climate-heat-*',
    note: 'Chọn chất liệu linen/cotton thoáng khí, màu sáng.',
    cls: 'climate-glass-heat',
    icon: ThermometerSun
  },
  {
    id: 'cool',
    title: 'Se lạnh · Gió biển',
    token: '--climate-cool-*',
    note: 'Thêm lớp cardigan hoặc áo khoác gió nhẹ.',
    cls: 'climate-glass-cool',
    icon: Wind
  },
  {
    id: 'dry',
    title: 'Khô ráo · Dịu mát',
    token: '--climate-dry-*',
    note: 'Tự do phối đồ chuẩn nhịp sống hằng ngày.',
    cls: 'climate-glass-dry',
    icon: Sun
  }
] as const;

const MOTION_TRACKS = [
  { token: '--motion-fast', ms: 120, role: 'Hover, focus, chip, công tắc' },
  { token: '--motion-base', ms: 180, role: 'Tab, popover, tick hoàn thành' },
  { token: '--motion-slow', ms: 260, role: 'Dialog, ngăn trượt, sidebar' }
] as const;

export function StyleguidePage() {
  const { resolvedTheme, toggleTheme, accent, setAccent, reducedMotion, setReducedMotion } =
    useTheme();
  const [checkedA, setCheckedA] = useState(true);
  const [checkedB, setCheckedB] = useState(false);
  const [switchVal, setSwitchVal] = useState(true);

  // Interactive Paper & Ink 2.0 specimen states
  const [specimenSelect, setSpecimenSelect] = useState('week');
  const [specimenSmallSelect, setSpecimenSmallSelect] = useState('all');
  const [activeTile, setActiveTile] = useState<'focus' | 'streak' | 'saving' | 'alert'>('focus');
  const [ringValue, setRingValue] = useState(72);

  // Interactive Motion Comparator & States
  const [motionEnd, setMotionEnd] = useState(false);
  const [demoTasksCount, setDemoTasksCount] = useState(0);
  const [errorRecovered, setErrorRecovered] = useState(false);

  const ringTone: 'accent' | 'success' | 'warning' | 'danger' =
    ringValue >= 95 ? 'danger' : ringValue >= 80 ? 'warning' : ringValue >= 60 ? 'accent' : 'success';

  return (
    <div className="space-y-8 pb-8">
      {/* Hero Bento Masthead */}
      <section className="bento-hero-surface rounded-[var(--radius-xl)] border border-accent/25 p-5 sm:p-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-2 max-w-2xl">
          <div className="inline-flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-accent font-semibold">
            <span>DESIGN SYSTEM 3.0</span>
            <span className="text-ink-muted">/</span>
            <span>Modern Bento &amp; Glass</span>
          </div>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-ink leading-none">
            Hệ thống thiết kế Nhịp
          </h1>
          <p className="text-sm text-ink-secondary">
            Thẻ Bento nổi khối, bề mặt kính mờ phản xạ sắc thái màu điểm nhấn &amp; thời tiết,
            tương phản WCAG 2.1 AA ở cả Sáng lẫn Tối, chữ tự host tiếng Việt (Fraunces · Geist · Geist Mono).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="default" className="min-h-10" onClick={toggleTheme}>
            {resolvedTheme === 'dark' ? (
              <Sun className="size-4" aria-hidden="true" />
            ) : (
              <Moon className="size-4" aria-hidden="true" />
            )}
            <span>{resolvedTheme === 'dark' ? 'Chuyển sang Sáng' : 'Chuyển sang Tối'}</span>
          </Button>
          <Button
            variant="secondary"
            size="default"
            className="min-h-10"
            onClick={() =>
              setReducedMotion(reducedMotion === 'always' ? 'system' : 'always')
            }
          >
            <SlidersHorizontal className="size-4" aria-hidden="true" />
            <span>
              {reducedMotion === 'always' ? 'Đang giảm chuyển động' : 'Chuyển động chuẩn'}
            </span>
          </Button>
        </div>
      </section>

      {/* 1. Color Tokens & 5 Accent Presets */}
      <section className="space-y-4">
        <h2 className="font-display text-xl font-semibold text-ink">
          1. Bề mặt, Mực &amp; 5 Màu Điểm Nhấn
        </h2>
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Bề mặt Paper &amp; Ink</CardTitle>
              <CardDescription>Phân tầng nhẹ bằng sắc độ giấy và viền mảnh 1px</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {SURFACE_SWATCHES.map((s) => (
                  <div key={s.name} className="space-y-1.5">
                    <div className={cn('h-14 rounded-lg border border-border', s.cls)} />
                    <div className="text-xs font-medium text-ink">{s.label}</div>
                    <div className="text-[11px] font-mono text-ink-muted">{s.name}</div>
                  </div>
                ))}
              </div>
              <Separator />
              <div className="space-y-1.5">
                <p className="text-sm font-medium text-ink">
                  Mực chính (--ink) · Đọc tiêu đề &amp; nội dung trọng tâm
                </p>
                <p className="text-sm text-ink-secondary">
                  Mực phụ (--ink-secondary) · Mô tả ngắn gọn và ngữ cảnh bổ trợ
                </p>
                <p className="text-xs text-ink-muted font-mono">
                  Mực nhạt (--ink-muted) · 08:30–11:30 · Ngày 2/90 · Tuần 1
                </p>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>5 Accent Presets (Mặc định: Cobalt)</CardTitle>
              <CardDescription>
                Bấm chọn để xem toàn bộ giao diện đổi điểm nhấn tức thì
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-wrap gap-2">
                {ACCENT_PRESETS.map((p) => {
                  const active = accent === p.key;
                  const swatchColor = resolvedTheme === 'dark' ? p.swatchDark : p.swatch;
                  return (
                    <button
                      key={p.key}
                      type="button"
                      onClick={() => setAccent(p.key)}
                      aria-pressed={active}
                      className={cn(
                        'inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium transition-colors cursor-pointer min-h-10',
                        active
                          ? 'border-accent bg-accent-soft text-accent-soft-fg'
                          : 'border-border bg-surface text-ink hover:bg-surface-2'
                      )}
                    >
                      <span
                        className="size-3.5 rounded-full border border-border-strong shrink-0"
                        style={{ backgroundColor: swatchColor }}
                        aria-hidden="true"
                      />
                      <span>{p.label}</span>
                      {active && <Check className="size-3.5" aria-hidden="true" />}
                    </button>
                  );
                })}
              </div>

              <div className="rounded-lg border border-border bg-surface-2 p-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center rounded-full bg-accent px-2.5 py-1 text-xs font-medium text-accent-fg">
                    Nút chính
                  </span>
                  <span className="inline-flex items-center rounded-full bg-accent-soft px-2.5 py-1 text-xs font-medium text-accent-soft-fg">
                    Nhãn đang chọn
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="rounded-full bg-status-success-soft px-2.5 py-0.5 text-xs font-medium text-status-success-fg">
                    Ngày đủ
                  </span>
                  <span className="rounded-full bg-status-warning-soft px-2.5 py-0.5 text-xs font-medium text-status-warning-fg">
                    Sắp tới hạn
                  </span>
                  <span className="rounded-full bg-status-danger-soft px-2.5 py-0.5 text-xs font-medium text-status-danger-fg">
                    Quá hạn
                  </span>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </section>

      {/* 2. 6 Calendar Event Colors (nguồn duy nhất từ shared/palette) */}
      <section className="space-y-4">
        <h2 className="font-display text-xl font-semibold text-ink">
          2. 6 Màu Sự Kiện Lịch (WCAG AA)
        </h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {NHIP_PALETTE_LIST.map((ev) => (
            <div
              key={ev.id}
              className={cn(
                'rounded-lg border-l-[3px] border px-3.5 py-2.5 flex items-center justify-between gap-3',
                ev.bgClass,
                ev.fgClass,
                ev.borderClass
              )}
            >
              <div className="min-w-0">
                <div className="text-sm font-medium truncate">
                  {ev.label} · {ev.role}
                </div>
                <div className="text-xs font-mono tabular-nums opacity-85">
                  {EVENT_SAMPLE_TIMES[ev.id]}
                </div>
              </div>
              <CalendarDays className="size-4 shrink-0 opacity-75" aria-hidden="true" />
            </div>
          ))}
        </div>
      </section>

      {/* 3. Typography */}
      <section className="space-y-4">
        <h2 className="font-display text-xl font-semibold text-ink">
          3. Kiểu chữ Tiếng Việt Tự Host
        </h2>
        <Card>
          <CardContent className="pt-2 space-y-4">
            <div className="space-y-1">
              <div className="text-xs font-mono text-ink-muted">
                Fraunces Variable · Display &amp; Số lớn
              </div>
              <p className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-ink">
                Thứ Tư, 09 tháng 12 · Đà Nẵng 26°C
              </p>
              <p className="font-display text-2xl font-semibold tabular-nums text-accent">
                14 ngày liên tiếp · 8,5 / 9 giờ IT
              </p>
            </div>
            <Separator />
            <div className="space-y-1">
              <div className="text-xs font-mono text-ink-muted">
                Geist Variable · Giao diện &amp; Đoạn văn
              </div>
              <p className="text-base font-medium text-ink">
                Hoàn thiện luồng công việc trọng tâm buổi sáng và kiểm tra lịch họp khách hàng.
              </p>
              <p className="text-sm text-ink-secondary">
                Đọc gọn trong 5 phút: giữ tối đa 3 việc trọng tâm (MIT), ưu tiên khung tập trung sâu
                08:30–11:30.
              </p>
            </div>
            <Separator />
            <div className="space-y-1">
              <div className="text-xs font-mono text-ink-muted">
                Geist Mono Variable · Giờ, Tiền &amp; Phím tắt (tabular-nums)
              </div>
              <div className="flex flex-wrap items-center gap-4 font-mono text-sm tabular-nums text-ink">
                <span>08:30–11:30</span>
                <span>15.450.000₫</span>
                <span>2026-12-09</span>
                <kbd className="rounded-md border border-border bg-surface-2 px-2 py-0.5 text-xs text-ink-secondary">
                  {getCmdShortcutLabel()}
                </kbd>
              </div>
            </div>
          </CardContent>
        </Card>
      </section>

      {/* 4. Paper & Ink 2.0 Specimen (Primitives mới + Climate Ambient Surfaces) */}
      <section className="space-y-4">
        <div className="space-y-1">
          <h2 className="font-display text-xl font-semibold text-ink">
            4. Paper &amp; Ink 2.0 Specimen
          </h2>
          <p className="text-xs sm:text-sm text-ink-secondary">
            Các primitive dùng chung mới (&lt;Select&gt;, &lt;StatTile&gt;, &lt;RingProgress&gt;) và
            bề mặt thời tiết ambient theo khí hậu Đà Nẵng.
          </p>
        </div>

        {/* StatTile interactive strip */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatTile
            label="Tập trung sáng"
            value="2h 45m"
            hint="Khung 08:30–11:30"
            icon={<Target className="size-3.5" />}
            tone="accent"
            active={activeTile === 'focus'}
            onClick={() => {
              setActiveTile('focus');
              toast.info('Đã chọn ô Tập trung sáng');
            }}
          />
          <StatTile
            label="Chuỗi giữ nhịp"
            value="14 ngày"
            hint="Đạt chuẩn ≥ 5/7 ngày"
            icon={<Flame className="size-3.5" />}
            tone="success"
            active={activeTile === 'streak'}
            onClick={() => {
              setActiveTile('streak');
              toast.info('Đã chọn ô Chuỗi giữ nhịp');
            }}
          />
          <StatTile
            label="Tiết kiệm tháng"
            value="4,2 tr"
            hint="Tăng 12% so với tuần trước"
            tone="default"
            active={activeTile === 'saving'}
            onClick={() => {
              setActiveTile('saving');
              toast.info('Đã chọn ô Tiết kiệm tháng');
            }}
          />
          <StatTile
            label="Cảnh báo Nhựa"
            value="185/200"
            hint="Sắp đầy trong 2 giờ"
            tone="warning"
            active={activeTile === 'alert'}
            onClick={() => {
              setActiveTile('alert');
              toast.warning('Nhựa gần đầy — nên tiêu sớm!');
            }}
          />
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          {/* Select & RingProgress */}
          <Card>
            <CardHeader>
              <CardTitle>Select &amp; RingProgress</CardTitle>
              <CardDescription>
                Control chọn thống nhất chạm tốt trên mobile và vòng tiến độ SVG tiết chế
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="sg-select-default" className="text-xs">
                    Select chuẩn (default)
                  </Label>
                  <Select
                    id="sg-select-default"
                    value={specimenSelect}
                    onChange={(e) => setSpecimenSelect(e.target.value)}
                  >
                    <option value="day">Xem theo Ngày</option>
                    <option value="week">Xem theo Tuần</option>
                    <option value="month">Xem theo Tháng</option>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="sg-select-sm" className="text-xs">
                    Select gọn (sm)
                  </Label>
                  <Select
                    id="sg-select-sm"
                    selectSize="sm"
                    value={specimenSmallSelect}
                    onChange={(e) => setSpecimenSmallSelect(e.target.value)}
                  >
                    <option value="all">Tất cả mục</option>
                    <option value="active">Đang hoạt động</option>
                    <option value="done">Đã hoàn thành</option>
                  </Select>
                </div>
              </div>

              <Separator />

              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3.5">
                  <RingProgress
                    value={ringValue}
                    size={64}
                    strokeWidth={5}
                    tone={ringTone}
                    label={`${ringValue}%`}
                    ariaLabel="Tiến độ mẫu RingProgress"
                  />
                  <div className="space-y-0.5">
                    <p className="text-sm font-medium text-ink">
                      Mức tiến độ: <span className="font-mono tabular-nums">{ringValue}%</span>
                    </p>
                    <p className="text-xs text-ink-muted">
                      Tự đổi sắc thái theo ngưỡng (xanh → cobalt → hổ phách → đỏ)
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {[35, 72, 85, 96].map((pct) => (
                    <Button
                      key={pct}
                      type="button"
                      size="xs"
                      variant={ringValue === pct ? 'default' : 'outline'}
                      onClick={() => setRingValue(pct)}
                      className="min-h-9 sm:min-h-7 font-mono"
                    >
                      {pct}%
                    </Button>
                  ))}
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Climate Ambient Surfaces */}
          <Card>
            <CardHeader>
              <CardTitle>Bề mặt Khí hậu (Climate Ambient Surfaces)</CardTitle>
              <CardDescription>
                4 sắc giấy theo thời tiết thực tế — luôn giữ tương phản WCAG AA trên cả Sáng &amp; Tối
              </CardDescription>
            </CardHeader>
            <CardContent className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {CLIMATE_SURFACES.map((c) => {
                const Icon = c.icon;
                return (
                  <div
                    key={c.id}
                    className={cn(
                      'rounded-[var(--radius-md)] border p-3 space-y-1 transition-colors',
                      c.cls
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-ink">{c.title}</span>
                      <Icon className="size-4 text-ink-secondary shrink-0" aria-hidden="true" />
                    </div>
                    <p className="text-[11px] text-ink-secondary leading-snug">{c.note}</p>
                    <p className="font-mono text-[10px] text-ink-secondary">{c.token}</p>
                  </div>
                );
              })}
            </CardContent>
          </Card>
        </div>
      </section>

      {/* 5. Interactive Base UI Primitives */}
      <section className="space-y-4">
        <h2 className="font-display text-xl font-semibold text-ink">
          5. Thành phần Base UI (shadcn)
        </h2>
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Nút, Nhãn &amp; Hộp thoại</CardTitle>
              <CardDescription>
                Đủ trạng thái hover, focus-visible, active và disabled — bấm thử từng nút
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-wrap gap-2">
                <Button onClick={() => toast.success('Đã lưu thay đổi!')}>Hành động chính</Button>
                <Button
                  variant="secondary"
                  onClick={() => toast.info('Đã kích hoạt hành động thứ cấp.')}
                >
                  Thứ cấp
                </Button>
                <Button variant="outline" onClick={() => toast('Đã bấm nút viền mảnh.')}>
                  Viền mảnh
                </Button>
                <Button variant="ghost" onClick={() => toast('Đã bấm nút nhẹ (ghost).')}>
                  Nhẹ
                </Button>
                <Button
                  variant="destructive"
                  onClick={() => toast.error('Mô phỏng hành động xoá (không ảnh hưởng dữ liệu).')}
                >
                  Xoá bỏ
                </Button>
                <Button disabled>Đang khóa</Button>
              </div>

              <div className="flex flex-wrap gap-2">
                <Badge>Cobalt</Badge>
                <Badge variant="secondary">Ngày tự do</Badge>
                <Badge variant="outline">Google · Chỉ đọc</Badge>
                <Badge variant="destructive">Quá hạn</Badge>
              </div>

              <Separator />

              <div className="flex flex-wrap items-center gap-2">
                <Dialog>
                  <DialogTrigger render={<Button variant="outline" />}>Mở Dialog</DialogTrigger>
                  <DialogContent>
                    <DialogHeader>
                      <DialogTitle>Xác nhận giữ nhịp tuần này</DialogTitle>
                      <DialogDescription>
                        Dialog dựng bằng Base UI đảm bảo bẫy focus bàn phím và đóng bằng phím Esc.
                      </DialogDescription>
                    </DialogHeader>
                    <DialogFooter showCloseButton>
                      <Button onClick={() => toast.success('Đã xác nhận giữ nhịp!')}>Đồng ý</Button>
                    </DialogFooter>
                  </DialogContent>
                </Dialog>

                <Sheet>
                  <SheetTrigger render={<Button variant="outline" />}>Mở Sheet</SheetTrigger>
                  <SheetContent>
                    <SheetHeader>
                      <SheetTitle>Ngăn trượt bên phải</SheetTitle>
                      <SheetDescription>
                        Dùng cho QuickCapture, chi tiết việc và menu Thêm trên điện thoại.
                      </SheetDescription>
                    </SheetHeader>
                    <div className="px-4 text-sm text-ink-secondary">
                      Không gian thoáng, dễ thao tác một tay.
                    </div>
                  </SheetContent>
                </Sheet>

                <Popover>
                  <PopoverTrigger render={<Button variant="outline" />}>Popover</PopoverTrigger>
                  <PopoverContent className="w-64 space-y-1">
                    <p className="text-sm font-medium text-ink">Chi tiết sự kiện nhanh</p>
                    <p className="text-xs text-ink-muted">09:30–10:30 · Họp đồng bộ dự án tuần</p>
                  </PopoverContent>
                </Popover>

                <Tooltip>
                  <TooltipTrigger render={<Button variant="ghost" size="sm" />}>
                    Rê chuột xem Tooltip
                  </TooltipTrigger>
                  <TooltipContent>Phím tắt toàn cục: nhấn N để thêm nhanh</TooltipContent>
                </Tooltip>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Biểu mẫu, Công tắc &amp; Tabs</CardTitle>
              <CardDescription>Gắn nhãn đầy đủ (a11y) và phản hồi mượt 120–180ms</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="sg-task-input">Thêm nhanh bằng câu tự nhiên</Label>
                  <Input id="sg-task-input" placeholder="mai 9h họp dự án..." />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="sg-invalid-input">Ô báo lỗi hợp lệ</Label>
                  <Input
                    id="sg-invalid-input"
                    aria-invalid="true"
                    defaultValue="Giờ không hợp lệ"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="sg-review-note">Ghi chú cuối ngày</Label>
                <Textarea
                  id="sg-review-note"
                  rows={2}
                  placeholder="Hôm nay hoàn thành việc gì nổi bật?"
                />
              </div>

              <div className="flex flex-wrap items-center gap-6">
                <label className="inline-flex items-center gap-2.5 text-sm text-ink cursor-pointer">
                  <Checkbox
                    aria-label="Hoàn thành MIT #1"
                    checked={checkedA}
                    onCheckedChange={(v) => setCheckedA(Boolean(v))}
                  />
                  <span>Hoàn thành MIT #1</span>
                </label>
                <label className="inline-flex items-center gap-2.5 text-sm text-ink cursor-pointer">
                  <Checkbox
                    aria-label="20 phút tiếng Anh"
                    checked={checkedB}
                    onCheckedChange={(v) => setCheckedB(Boolean(v))}
                  />
                  <span>20 phút tiếng Anh</span>
                </label>
                <label className="inline-flex items-center gap-2.5 text-sm text-ink cursor-pointer">
                  <Switch
                    aria-label="Khung ngày mẫu"
                    checked={switchVal}
                    onCheckedChange={(v) => setSwitchVal(Boolean(v))}
                  />
                  <span>Khung ngày mẫu</span>
                </label>
              </div>

              <Tabs defaultValue="week">
                <TabsList>
                  <TabsTrigger value="day">Ngày</TabsTrigger>
                  <TabsTrigger value="week">Tuần</TabsTrigger>
                  <TabsTrigger value="month">Tháng</TabsTrigger>
                  <TabsTrigger value="agenda">Lịch trình</TabsTrigger>
                </TabsList>
                <TabsContent value="day" className="pt-2 text-xs text-ink-muted">
                  Chế độ xem 1 ngày với vạch giờ hiện tại và khung mẫu.
                </TabsContent>
                <TabsContent value="week" className="pt-2 text-xs text-ink-muted">
                  Lưới 7 ngày kéo thả sự kiện theo bước 15 phút.
                </TabsContent>
                <TabsContent value="month" className="pt-2 text-xs text-ink-muted">
                  Tổng quan tháng gọn mắt, hiển thị mật độ sự kiện và việc đến hạn.
                </TabsContent>
                <TabsContent value="agenda" className="pt-2 text-xs text-ink-muted">
                  Danh sách cuộn dọc mặc định cho điện thoại một tay.
                </TabsContent>
              </Tabs>
            </CardContent>
          </Card>
        </div>
      </section>

      {/* 6. Motion Comparator & Required States (Loading / Empty / Error) */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <h2 className="font-display text-xl font-semibold text-ink">
            6. So sánh Chuyển động &amp; Các trạng thái
          </h2>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="min-h-10 sm:min-h-9"
            onClick={() => setMotionEnd((prev) => !prev)}
          >
            <Sparkles className="size-3.5" aria-hidden="true" />
            <span>Chạy so sánh 120 / 180 / 260ms</span>
          </Button>
        </div>

        {/* Interactive Motion Comparator */}
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Motion Comparator (ease-out-quart)</CardTitle>
            <CardDescription>
              Chỉ dịch chuyển bằng <code>transform</code> &amp; <code>opacity</code> — tự tắt khi bật
              Giảm chuyển động.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {MOTION_TRACKS.map((track) => (
              <div
                key={track.token}
                className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-4"
              >
                <div className="w-full sm:w-56 shrink-0 flex items-center justify-between sm:block">
                  <span className="font-mono text-xs font-semibold text-ink">
                    {track.ms}ms{' '}
                    <span className="font-normal text-ink-muted">({track.token})</span>
                  </span>
                  <p className="text-[11px] text-ink-muted">{track.role}</p>
                </div>
                <div className="relative h-8 flex-1 overflow-hidden rounded-lg border border-border bg-surface-2 px-2 flex items-center">
                  <div
                    className="h-5 w-20 rounded-md bg-accent shadow-xs will-change-transform"
                    style={{
                      transitionProperty: 'transform',
                      transitionDuration: `${track.ms}ms`,
                      transitionTimingFunction: 'var(--ease-out-quart)',
                      transform: motionEnd ? 'translateX(calc(100% + 48px))' : 'translateX(0px)'
                    }}
                  />
                </div>
              </div>
            ))}
          </CardContent>
        </Card>

        <div className="grid gap-4 md:grid-cols-3">
          {/* Skeleton */}
          <Card>
            <CardHeader>
              <CardTitle className="text-sm">Trạng thái Đang tải (Skeleton)</CardTitle>
              <CardDescription>Đúng hình khối thẻ Bento thực tế</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <Skeleton className="h-5 w-2/3" />
              <Skeleton className="h-3.5 w-full" />
              <div className="space-y-2 pt-1">
                <Skeleton className="h-9 w-full rounded-lg" />
                <Skeleton className="h-9 w-5/6 rounded-lg" />
              </div>
            </CardContent>
          </Card>

          {/* EmptyState primitive (interactive demo) */}
          <EmptyState
            icon={<Inbox className="size-5" />}
            title={
              demoTasksCount === 0
                ? 'Hộp thư đang sạch sẽ'
                : `Đã thêm thử ${demoTasksCount} việc mẫu`
            }
            description={
              demoTasksCount === 0
                ? 'Chưa có việc mới nào. Nhấn N hoặc gõ "mai 9h họp" để ghi nhanh.'
                : 'Bấm đặt lại để quay về trạng thái trống ban đầu.'
            }
            action={
              <div className="flex flex-wrap items-center justify-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="min-h-10 sm:min-h-8"
                  onClick={() => {
                    setDemoTasksCount((c) => c + 1);
                    toast.success('Đã thêm 1 việc mẫu (demo).');
                  }}
                >
                  <Plus className="size-3.5" aria-hidden="true" />
                  <span>Thêm việc đầu tiên</span>
                </Button>
                {demoTasksCount > 0 && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="min-h-10 sm:min-h-8"
                    onClick={() => setDemoTasksCount(0)}
                  >
                    Đặt lại
                  </Button>
                )}
              </div>
            }
          />

          {/* ErrorState primitive (interactive demo) */}
          {errorRecovered ? (
            <Card className="border-status-success/40 bg-status-success-soft/30">
              <CardContent className="pt-6 flex flex-col items-center text-center gap-3">
                <div className="size-11 rounded-[var(--radius-md)] bg-status-success-soft text-status-success-fg flex items-center justify-center">
                  <Check className="size-5" aria-hidden="true" />
                </div>
                <div className="space-y-1">
                  <p className="text-base font-semibold text-ink">Đã kết nối lại thành công</p>
                  <p className="text-xs text-ink-secondary">
                    Dữ liệu thời tiết Đà Nẵng đã được tải lại ổn định.
                  </p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="bg-surface min-h-10 sm:min-h-8"
                  onClick={() => setErrorRecovered(false)}
                >
                  <RefreshCw className="size-3.5" aria-hidden="true" />
                  <span>Xem lại trạng thái lỗi</span>
                </Button>
              </CardContent>
            </Card>
          ) : (
            <ErrorState
              title="Không tải được dữ liệu thời tiết"
              description="Kết nối tạm gián đoạn. Dữ liệu cục bộ vẫn được giữ nguyên vẹn."
              onRetry={() => {
                setErrorRecovered(true);
                toast.success('Đã thử lại và khôi phục kết nối mẫu.');
              }}
            />
          )}
        </div>
      </section>
    </div>
  );
}
