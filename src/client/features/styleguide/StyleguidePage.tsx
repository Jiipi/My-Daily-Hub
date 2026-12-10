import { useState } from 'react';
import {
  AlertCircle,
  CalendarDays,
  Check,
  Inbox,
  Moon,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
  Sun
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
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/cn';

const SURFACE_SWATCHES = [
  { name: '--bg', label: 'Giấy nền', cls: 'bg-bg' },
  { name: '--surface', label: 'Bề mặt thẻ', cls: 'bg-surface' },
  { name: '--surface-2', label: 'Lớp thứ 2', cls: 'bg-surface-2' },
  { name: '--surface-3', label: 'Lớp nhấn nhẹ', cls: 'bg-surface-3' }
];

const EVENT_COLORS = [
  { key: 'cobalt', label: 'Cobalt · Họp & Việc chính', time: '08:30–10:00', bg: 'bg-ev-cobalt-bg', fg: 'text-ev-cobalt-fg', border: 'border-ev-cobalt-border' },
  { key: 'sage', label: 'Sage · Gym & Sức khỏe', time: '16:30–18:00', bg: 'bg-ev-sage-bg', fg: 'text-ev-sage-fg', border: 'border-ev-sage-border' },
  { key: 'amber', label: 'Amber · Quay dựng & Stream', time: '20:00–22:30', bg: 'bg-ev-amber-bg', fg: 'text-ev-amber-fg', border: 'border-ev-amber-border' },
  { key: 'terracotta', label: 'Terracotta · Hạn chót quan trọng', time: '14:00–15:00', bg: 'bg-ev-terracotta-bg', fg: 'text-ev-terracotta-fg', border: 'border-ev-terracotta-border' },
  { key: 'plum', label: 'Plum · Tiếng Anh & Nhật', time: '13:00–13:30', bg: 'bg-ev-plum-bg', fg: 'text-ev-plum-fg', border: 'border-ev-plum-border' },
  { key: 'slate', label: 'Slate · Google Calendar (chỉ đọc)', time: '10:30–11:15', bg: 'bg-ev-slate-bg', fg: 'text-ev-slate-fg', border: 'border-ev-slate-border' }
];

export function StyleguidePage() {
  const { resolvedTheme, toggleTheme, accent, setAccent, reducedMotion, setReducedMotion } = useTheme();
  const [checkedA, setCheckedA] = useState(true);
  const [checkedB, setCheckedB] = useState(false);
  const [switchVal, setSwitchVal] = useState(true);
  const [motionPulse, setMotionPulse] = useState(false);

  return (
    <div className="space-y-8 pb-8">
      {/* Masthead */}
      <section className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between border-b border-border pb-6">
        <div className="space-y-2 max-w-2xl">
          <div className="inline-flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-accent">
            <span>DESIGN.md</span>
            <span className="text-ink-muted">/</span>
            <span>Paper &amp; Ink · Cobalt</span>
          </div>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-ink">
            Hệ thống thiết kế Nhịp
          </h1>
          <p className="text-sm text-ink-secondary">
            Bề mặt giấy ấm, mực sâu có độ tương phản cao, chữ tự host hỗ trợ đủ dấu tiếng Việt (Fraunces · Geist · Geist Mono) và chuyển động tiết chế 120–260ms.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="default" onClick={toggleTheme}>
            {resolvedTheme === 'dark' ? <Sun className="size-4" /> : <Moon className="size-4" />}
            <span>{resolvedTheme === 'dark' ? 'Chuyển sang Sáng' : 'Chuyển sang Tối'}</span>
          </Button>
          <Button
            variant="secondary"
            size="default"
            onClick={() =>
              setReducedMotion(reducedMotion === 'always' ? 'system' : 'always')
            }
          >
            <SlidersHorizontal className="size-4" />
            <span>{reducedMotion === 'always' ? 'Đang giảm chuyển động' : 'Chuyển động chuẩn'}</span>
          </Button>
        </div>
      </section>

      {/* 1. Color Tokens & 5 Accent Presets */}
      <section className="space-y-4">
        <h2 className="font-display text-xl font-semibold text-ink">1. Bề mặt, Mực &amp; 5 Màu Điểm Nhấn</h2>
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
                <p className="text-sm font-medium text-ink">Mực chính (--ink) · Đọc tiêu đề &amp; nội dung trọng tâm</p>
                <p className="text-sm text-ink-secondary">Mực phụ (--ink-secondary) · Mô tả ngắn gọn và ngữ cảnh bổ trợ</p>
                <p className="text-xs text-ink-muted font-mono">Mực nhạt (--ink-muted) · 08:30–11:30 · Ngày 2/90 · Tuần 1</p>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>5 Accent Presets (Mặc định: Cobalt)</CardTitle>
              <CardDescription>Bấm chọn để xem toàn bộ giao diện đổi điểm nhấn tức thì</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-wrap gap-2">
                {ACCENT_PRESETS.map((p) => {
                  const active = accent === p.key;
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
                        style={{ backgroundColor: p.swatch }}
                        aria-hidden="true"
                      />
                      <span>{p.label}</span>
                      {active && <Check className="size-3.5" />}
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

      {/* 2. 6 Calendar Event Colors */}
      <section className="space-y-4">
        <h2 className="font-display text-xl font-semibold text-ink">2. 6 Màu Sự Kiện Lịch (WCAG AA)</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {EVENT_COLORS.map((ev) => (
            <div
              key={ev.key}
              className={cn(
                'rounded-lg border-l-[3px] border px-3.5 py-2.5 flex items-center justify-between gap-3',
                ev.bg,
                ev.fg,
                ev.border
              )}
            >
              <div className="min-w-0">
                <div className="text-sm font-medium truncate">{ev.label}</div>
                <div className="text-xs font-mono tabular-nums opacity-85">{ev.time}</div>
              </div>
              <CalendarDays className="size-4 shrink-0 opacity-75" />
            </div>
          ))}
        </div>
      </section>

      {/* 3. Typography */}
      <section className="space-y-4">
        <h2 className="font-display text-xl font-semibold text-ink">3. Kiểu chữ Tiếng Việt Tự Host</h2>
        <Card>
          <CardContent className="pt-2 space-y-4">
            <div className="space-y-1">
              <div className="text-xs font-mono text-ink-muted">Fraunces Variable · Display &amp; Số lớn</div>
              <p className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-ink">
                Thứ Tư, 09 tháng 12 · Đà Nẵng 26°C
              </p>
              <p className="font-display text-2xl font-semibold tabular-nums text-accent">
                14 ngày liên tiếp · 8,5 / 9 giờ IT
              </p>
            </div>
            <Separator />
            <div className="space-y-1">
              <div className="text-xs font-mono text-ink-muted">Geist Variable · Giao diện &amp; Đoạn văn</div>
              <p className="text-base font-medium text-ink">
                Hoàn thiện luồng công việc trọng tâm buổi sáng và kiểm tra lịch họp khách hàng.
              </p>
              <p className="text-sm text-ink-secondary">
                Đọc gọn trong 5 phút: giữ tối đa 3 việc trọng tâm (MIT), ưu tiên khung tập trung sâu 08:30–11:30.
              </p>
            </div>
            <Separator />
            <div className="space-y-1">
              <div className="text-xs font-mono text-ink-muted">Geist Mono Variable · Giờ, Tiền &amp; Phím tắt (tabular-nums)</div>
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

      {/* 4. Interactive Base UI Primitives */}
      <section className="space-y-4">
        <h2 className="font-display text-xl font-semibold text-ink">4. Thành phần Base UI (shadcn)</h2>
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Nút, Nhãn &amp; Hộp thoại</CardTitle>
              <CardDescription>Đủ trạng thái hover, focus-visible, active và disabled</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-wrap gap-2">
                <Button onClick={() => toast.success('Đã lưu thay đổi!')}>Hành động chính</Button>
                <Button variant="secondary">Thứ cấp</Button>
                <Button variant="outline">Viền mảnh</Button>
                <Button variant="ghost">Nhẹ</Button>
                <Button variant="destructive">Xoá bỏ</Button>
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
                      <Button onClick={() => toast('Đã xác nhận')}>Đồng ý</Button>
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
                  <TooltipTrigger render={<Button variant="ghost" size="sm" />}>Rê chuột xem Tooltip</TooltipTrigger>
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
                  <Input id="sg-invalid-input" aria-invalid="true" defaultValue="Giờ không hợp lệ" />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="sg-review-note">Ghi chú cuối ngày</Label>
                <Textarea id="sg-review-note" rows={2} placeholder="Hôm nay hoàn thành việc gì nổi bật?" />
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

      {/* 5. Motion & States (Loading / Empty / Error) */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <h2 className="font-display text-xl font-semibold text-ink">5. Chuyển động tiết chế &amp; Các trạng thái</h2>
          <Button variant="outline" size="sm" onClick={() => setMotionPulse((p) => !p)}>
            <Sparkles className="size-3.5" />
            <span>Thử dịch chuyển 180ms</span>
          </Button>
        </div>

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

          {/* Empty state */}
          <Card>
            <CardContent className="pt-6 flex flex-col items-center text-center gap-3">
              <div
                className="size-10 rounded-xl bg-surface-2 border border-border flex items-center justify-center text-ink-muted transition-transform duration-180"
                style={{ transform: motionPulse ? 'translateX(10px)' : 'translateX(0px)' }}
              >
                <Inbox className="size-5" />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-semibold text-ink">Hộp thư đang sạch sẽ</p>
                <p className="text-xs text-ink-muted">
                  Chưa có việc mới nào. Nhấn N hoặc gõ &ldquo;mai 9h họp&rdquo; để ghi nhanh.
                </p>
              </div>
              <Button size="sm" variant="outline">
                + Thêm việc đầu tiên
              </Button>
            </CardContent>
          </Card>

          {/* Error state */}
          <Card className="border-status-danger/35">
            <CardContent className="pt-6 flex flex-col items-center text-center gap-3">
              <div className="size-10 rounded-xl bg-status-danger-soft flex items-center justify-center text-status-danger-fg">
                <AlertCircle className="size-5" />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-semibold text-ink">Không tải được dữ liệu thời tiết</p>
                <p className="text-xs text-ink-muted">
                  Kết nối tạm gián đoạn. Dữ liệu cục bộ vẫn được giữ nguyên vẹn.
                </p>
              </div>
              <Button size="sm" variant="outline">
                <RefreshCw className="size-3.5" />
                <span>Thử lại</span>
              </Button>
            </CardContent>
          </Card>
        </div>
      </section>
    </div>
  );
}
