import React, { startTransition, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { BookmarkPlus, CalendarPlus, CheckSquare, PiggyBank, Shirt, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { processWardrobePhoto } from '@/lib/image-pipeline';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle
} from '@/components/ui/sheet';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { useTodayVn } from '@/lib/use-today-vn';
import { QuickSaveLinkForm } from '@/features/saved/QuickSaveLinkForm';
import { addDaysVn, formatDdMmVn } from '../../../shared/date-vn';
import { shiftEndTimePreservingDuration } from '../../../shared/event-layout';
import {
  formatTaskPriorityLabel,
  parseVietnameseQuickAdd,
  reanchorScheduleToDate
} from '../../../shared/nl-parse';
import type {
  CalendarCategory,
  CoolingCategory,
  FormalityLevel,
  LocationMode
} from '../../../shared/types';

export type QuickCaptureTab = 'task' | 'event' | 'cooling' | 'wardrobe' | 'link';

export interface QuickCapturePrefill {
  title?: string;
  url?: string;
  coolingCategory?: CoolingCategory;
  eventCategory?: CalendarCategory;
  locationMode?: LocationMode;
  formality?: FormalityLevel;
  eventDateVn?: string;
  wardrobeName?: string;
  /** Tiêu đề gốc khi chia sẻ (vd. tên video), dùng làm tên dự phòng cho Đã lưu */
  shareTitle?: string;
}

export type SharePrefill = QuickCapturePrefill;

interface QuickCaptureSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultTab?: QuickCaptureTab;
  sharePrefill?: QuickCapturePrefill;
}

export function QuickCaptureSheet({
  open,
  onOpenChange,
  defaultTab = 'task',
  sharePrefill
}: QuickCaptureSheetProps) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<QuickCaptureTab>(defaultTab);
  const [saving, setSaving] = useState(false);

  const todayVn = useTodayVn();

  // Task fields — mặc định không gán hạn (vào Hộp thư để tránh tạo nghĩa địa quá hạn)
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDue, setTaskDue] = useState('');
  const [forceInbox, setForceInbox] = useState(false);
  const [taskNotes, setTaskNotes] = useState('');
  const parsedTaskPreview = useMemo(
    () => (taskTitle.trim() ? parseVietnameseQuickAdd(taskTitle, todayVn) : null),
    [taskTitle, todayVn]
  );
  const effectiveTaskDue = forceInbox ? '' : taskDue || parsedTaskPreview?.dueDateVn || '';

  // Event fields
  const [evTitle, setEvTitle] = useState('');
  const [evDate, setEvDate] = useState(todayVn);
  const [evStart, setEvStart] = useState('09:00');
  const [evEnd, setEvEnd] = useState('10:00');
  const [evLocation, setEvLocation] = useState<LocationMode>('indoor');
  const [evFormality, setEvFormality] = useState<FormalityLevel>('casual');
  const [evCategory, setEvCategory] = useState<CalendarCategory>('general');

  // Cooling fields
  const [coolTitle, setCoolTitle] = useState('');
  const [coolPrice, setCoolPrice] = useState('');
  const [coolCategory, setCoolCategory] = useState<CoolingCategory>('tech');
  const [coolUrl, setCoolUrl] = useState('');
  const [coolPlanned, setCoolPlanned] = useState(false);

  // Wardrobe quick upload fields
  const [wardrobeName, setWardrobeName] = useState('');
  const [wardrobeFile, setWardrobeFile] = useState<File | null>(null);
  const [wardrobeRemoveBg, setWardrobeRemoveBg] = useState(false);

  useEffect(() => {
    if (open) {
      setTab(defaultTab);
      // Luôn khởi tạo sạch theo prefill hiện tại (hoặc mặc định) để tránh rò rỉ dữ liệu từ lần mở trước
      setTaskTitle(defaultTab === 'task' ? (sharePrefill?.title ?? '') : '');
      setTaskDue('');
      setForceInbox(false);
      setTaskNotes('');

      setEvTitle(defaultTab === 'event' ? (sharePrefill?.title ?? '') : '');
      setEvDate(defaultTab === 'event' ? (sharePrefill?.eventDateVn ?? todayVn) : todayVn);
      setEvStart('09:00');
      setEvEnd('10:00');
      setEvLocation(defaultTab === 'event' ? (sharePrefill?.locationMode ?? 'indoor') : 'indoor');
      setEvFormality(defaultTab === 'event' ? (sharePrefill?.formality ?? 'casual') : 'casual');
      setEvCategory(defaultTab === 'event' ? (sharePrefill?.eventCategory ?? 'general') : 'general');

      setCoolTitle(defaultTab === 'cooling' ? (sharePrefill?.title ?? '') : '');
      setCoolPrice('');
      setCoolUrl(defaultTab === 'cooling' ? (sharePrefill?.url ?? '') : '');
      setCoolCategory(defaultTab === 'cooling' ? (sharePrefill?.coolingCategory ?? 'tech') : 'tech');
      setCoolPlanned(false);

      setWardrobeName(
        defaultTab === 'wardrobe' ? (sharePrefill?.wardrobeName ?? sharePrefill?.title ?? '') : ''
      );
      setWardrobeFile(null);
    }
  }, [open, defaultTab, sharePrefill, todayVn]);

  const handleSaveTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskTitle.trim()) return;
    setSaving(true);
    try {
      const parsed = parseVietnameseQuickAdd(taskTitle, todayVn);
      const effectiveDue = forceInbox ? null : taskDue || parsed.dueDateVn || null;
      const anchored = forceInbox
        ? { scheduledStart: null, scheduledEnd: null }
        : taskDue && parsed.scheduledStart
          ? reanchorScheduleToDate(parsed.scheduledStart, parsed.scheduledEnd, taskDue)
          : { scheduledStart: parsed.scheduledStart, scheduledEnd: parsed.scheduledEnd };
      await api.createTask({
        title: parsed.title,
        dueDateVn: effectiveDue,
        scheduledStart: anchored.scheduledStart,
        scheduledEnd: anchored.scheduledEnd,
        priority: parsed.priority,
        notes: taskNotes.trim()
      });
      toast.success(
        effectiveDue
          ? `Đã thêm việc (hạn ${formatDdMmVn(effectiveDue)})`
          : 'Đã thêm việc vào Hộp thư'
      );
      setTaskTitle('');
      setTaskDue('');
      setForceInbox(false);
      setTaskNotes('');
      await queryClient.invalidateQueries({ queryKey: ['tasks'] });
      await queryClient.invalidateQueries({ queryKey: ['calendar'] });
      await queryClient.invalidateQueries({ queryKey: ['briefing'] });
      onOpenChange(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Lỗi tạo việc mới');
    } finally {
      setSaving(false);
    }
  };

  const evValidDate = /^\d{4}-\d{2}-\d{2}$/.test(evDate);
  const evZeroDuration = Boolean(evStart && evEnd && evStart === evEnd);
  const evCrossesMidnight = Boolean(evStart && evEnd && evEnd < evStart);

  const handleSaveEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!evTitle.trim() || !evValidDate || evZeroDuration) return;
    setSaving(true);
    try {
      const endDate = evCrossesMidnight ? addDaysVn(evDate, 1) : evDate;
      await api.createEvent({
        title: evTitle.trim(),
        startAt: `${evDate}T${evStart}`,
        endAt: `${endDate}T${evEnd}`,
        allDay: false,
        color: 'cobalt',
        locationMode: evLocation,
        formality: evFormality,
        category: evCategory
      });
      toast.success('Đã lưu sự kiện vào lịch');
      setEvTitle('');
      setEvDate(todayVn);
      setEvLocation('indoor');
      setEvFormality('casual');
      setEvCategory('general');
      await queryClient.invalidateQueries({ queryKey: ['calendar'] });
      await queryClient.invalidateQueries({ queryKey: ['briefing'] });
      onOpenChange(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Lỗi tạo sự kiện');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveCooling = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericPrice = Number(coolPrice.replace(/[^\d]/g, ''));
    if (!coolTitle.trim() || !Number.isFinite(numericPrice) || numericPrice < 1000) {
      toast.error('Nhập tên món và giá hợp lệ (từ 1.000₫).');
      return;
    }
    setSaving(true);
    try {
      const res = await api.createCoolingItem({
        title: coolTitle.trim(),
        category: coolCategory,
        priceVnd: numericPrice,
        sourceUrl: coolUrl.trim() || null,
        isPlannedNeed: coolPlanned
      });
      toast.success(
        res.coolingDays === 0
          ? 'Đã ghi nhu cầu có kế hoạch (sẵn sàng quyết định)'
          : `Đã đưa vào Kho làm nguội ${res.coolingDays} ngày`
      );
      setCoolTitle('');
      setCoolPrice('');
      setCoolCategory('tech');
      setCoolUrl('');
      setCoolPlanned(false);
      await queryClient.invalidateQueries({ queryKey: ['protection'] });
      await queryClient.invalidateQueries({ queryKey: ['briefing'] });
      onOpenChange(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể lưu vào Kho làm nguội');
    } finally {
      setSaving(false);
    }
  };

  const handleUploadWardrobe = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!wardrobeFile) {
      toast.error('Chọn hoặc chụp một ảnh món đồ.');
      return;
    }
    setSaving(true);
    try {
      const processed = await processWardrobePhoto(wardrobeFile, wardrobeRemoveBg);
      try {
        const fd = new FormData();
        fd.append('image', new File([processed.webpBlob], 'garment.webp', { type: 'image/webp' }));
        if (wardrobeName.trim()) fd.append('name', wardrobeName.trim());
        fd.append('dominantColor', processed.dominantColorVi);
        fd.append('bgRemoved', processed.bgRemoved ? '1' : '0');
        await api.uploadWardrobeItem(fd);
      } finally {
        URL.revokeObjectURL(processed.previewUrl);
      }
      toast.success('Đã thêm món đồ mới vào Tủ đồ');
      setWardrobeName('');
      setWardrobeFile(null);
      await queryClient.invalidateQueries({ queryKey: ['wardrobe'] });
      await queryClient.invalidateQueries({ queryKey: ['briefing'] });
      onOpenChange(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể tải ảnh món đồ');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full sm:max-w-md overflow-y-auto">
        <SheetHeader>
          <SheetTitle className="font-display text-xl">Thêm nhanh</SheetTitle>
          <SheetDescription>
            Ghi việc, xếp lịch, khóa mua sắm bốc đồng, bổ sung tủ đồ hoặc lưu link nhạc, video.
          </SheetDescription>
        </SheetHeader>

        <div className="px-4 pb-6">
          <Tabs value={tab} onValueChange={(v) => setTab(v as QuickCaptureTab)}>
            <TabsList className="w-full grid grid-cols-5 h-10">
              <TabsTrigger value="task" className="text-xs gap-1">
                <CheckSquare className="size-3.5 hidden sm:block" />
                <span>Việc</span>
              </TabsTrigger>
              <TabsTrigger value="event" className="text-xs gap-1">
                <CalendarPlus className="size-3.5 hidden sm:block" />
                <span>Lịch</span>
              </TabsTrigger>
              <TabsTrigger value="cooling" className="text-xs gap-1">
                <PiggyBank className="size-3.5 hidden sm:block" />
                <span>Làm nguội</span>
              </TabsTrigger>
              <TabsTrigger value="wardrobe" className="text-xs gap-1">
                <Shirt className="size-3.5 hidden sm:block" />
                <span>Tủ đồ</span>
              </TabsTrigger>
              <TabsTrigger value="link" className="text-xs gap-1">
                <BookmarkPlus className="size-3.5 hidden sm:block" />
                <span>Link</span>
              </TabsTrigger>
            </TabsList>

            <TabsContent value="task" className="pt-4">
              <form onSubmit={handleSaveTask} className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="qc-task-title">Tên việc cần làm</Label>
                  <Input
                    id="qc-task-title"
                    value={taskTitle}
                    onChange={(e) => {
                      setTaskTitle(e.target.value);
                      if (forceInbox) setForceInbox(false);
                    }}
                    placeholder="VD: mai 9h họp, 15/12 nộp CV, gấp sửa slide…"
                    autoFocus
                  />
                  {parsedTaskPreview &&
                    (effectiveTaskDue ||
                      (!forceInbox && parsedTaskPreview.hasExplicitTime) ||
                      parsedTaskPreview.priority > 0) && (
                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-[11px]">
                        <span className="text-ink-muted">Tự hiểu:</span>
                        {effectiveTaskDue && (
                          <Badge variant="outline" className="text-[10px] font-mono">
                            Hạn {formatDdMmVn(effectiveTaskDue)}
                          </Badge>
                        )}
                        {!forceInbox &&
                          parsedTaskPreview.scheduledStart &&
                          parsedTaskPreview.scheduledEnd && (
                            <Badge variant="outline" className="text-[10px] font-mono text-accent">
                              {parsedTaskPreview.scheduledStart.slice(11, 16)}–
                              {parsedTaskPreview.scheduledEnd.slice(11, 16)}
                            </Badge>
                          )}
                        {parsedTaskPreview.priority > 0 && (
                          <Badge variant="secondary" className="text-[10px]">
                            {formatTaskPriorityLabel(parsedTaskPreview.priority)}
                          </Badge>
                        )}
                      </div>
                    )}
                </div>
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <Label htmlFor="qc-task-due">Ngày dự kiến (để trống = Hộp thư)</Label>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        ['', 'Hộp thư'],
                        [todayVn, 'Hôm nay'],
                        [addDaysVn(todayVn, 1), 'Mai']
                      ] as const
                    ).map(([val, lbl]) => {
                      const active = effectiveTaskDue === val;
                      return (
                        <button
                          key={lbl}
                          type="button"
                          onClick={() => {
                            setTaskDue(val);
                            setForceInbox(val === '');
                          }}
                          aria-pressed={active}
                          className={`rounded-md border px-2.5 h-8 text-xs font-medium cursor-pointer transition-colors ${
                            active
                              ? 'border-accent bg-accent-soft text-accent-soft-fg font-semibold'
                              : 'border-border bg-bg text-ink-secondary hover:bg-surface-2'
                          }`}
                        >
                          {lbl}
                        </button>
                      );
                    })}
                  </div>
                  <Input
                    id="qc-task-due"
                    type="date"
                    value={effectiveTaskDue}
                    onChange={(e) => {
                      const nextVal = e.target.value;
                      setTaskDue(nextVal);
                      setForceInbox(nextVal === '');
                    }}
                    className="font-mono"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="qc-task-notes">Ghi chú (tùy chọn)</Label>
                  <Textarea
                    id="qc-task-notes"
                    rows={3}
                    value={taskNotes}
                    onChange={(e) => setTaskNotes(e.target.value)}
                    placeholder="Bước tiếp theo nhỏ nhất…"
                  />
                </div>
                <Button type="submit" disabled={saving || !taskTitle.trim()} className="w-full h-10">
                  {saving ? 'Đang lưu…' : 'Lưu việc'}
                </Button>
              </form>
            </TabsContent>

            <TabsContent value="event" className="pt-4">
              <form onSubmit={handleSaveEvent} className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="qc-ev-title">Tên sự kiện</Label>
                  <Input
                    id="qc-ev-title"
                    value={evTitle}
                    onChange={(e) => setEvTitle(e.target.value)}
                    placeholder="Ví dụ: Họp đồng bộ dự án"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="qc-ev-date">Ngày</Label>
                  <Input
                    id="qc-ev-date"
                    type="date"
                    value={evDate}
                    onChange={(e) => setEvDate(e.target.value)}
                    className="font-mono"
                  />
                </div>
                <div className="space-y-1.5">
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="qc-ev-start">Bắt đầu</Label>
                      <Input
                        id="qc-ev-start"
                        type="time"
                        value={evStart}
                        onChange={(e) => {
                          const nextS = e.target.value;
                          setEvEnd(shiftEndTimePreservingDuration(evStart, evEnd, nextS));
                          setEvStart(nextS);
                        }}
                        className="font-mono"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="qc-ev-end">Kết thúc</Label>
                      <Input
                        id="qc-ev-end"
                        type="time"
                        value={evEnd}
                        onChange={(e) => setEvEnd(e.target.value)}
                        className="font-mono"
                      />
                    </div>
                  </div>
                  {evCrossesMidnight && evValidDate && (
                    <p className="text-xs font-medium text-accent">
                      Kết thúc ngày hôm sau ({formatDdMmVn(addDaysVn(evDate, 1))})
                    </p>
                  )}
                  {evZeroDuration && (
                    <p role="alert" className="text-xs font-medium text-status-danger-fg">
                      Giờ kết thúc phải khác giờ bắt đầu.
                    </p>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="qc-ev-loc">Địa điểm</Label>
                    <select
                      id="qc-ev-loc"
                      value={evLocation}
                      onChange={(e) => setEvLocation(e.target.value as LocationMode)}
                      className="h-9 w-full rounded-md border border-input bg-surface px-2.5 text-xs text-ink"
                    >
                      <option value="indoor">Trong nhà</option>
                      <option value="outdoor">Ngoài trời</option>
                      <option value="transit">Di chuyển</option>
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="qc-ev-form">Trang phục</Label>
                    <select
                      id="qc-ev-form"
                      value={evFormality}
                      onChange={(e) => setEvFormality(e.target.value as FormalityLevel)}
                      className="h-9 w-full rounded-md border border-input bg-surface px-2.5 text-xs text-ink"
                    >
                      <option value="casual">Thoải mái</option>
                      <option value="smart_casual">Smart Casual</option>
                      <option value="formal">Lịch sự</option>
                      <option value="sporty">Thể thao</option>
                    </select>
                  </div>
                </div>
                <Button
                  type="submit"
                  disabled={saving || !evTitle.trim() || !evValidDate || evZeroDuration}
                  className="w-full h-10"
                >
                  {saving ? 'Đang lưu…' : 'Lưu sự kiện'}
                </Button>
              </form>
            </TabsContent>

            <TabsContent value="cooling" className="pt-4">
              <form onSubmit={handleSaveCooling} className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="qc-cool-title">Món đang muốn mua</Label>
                  <Input
                    id="qc-cool-title"
                    value={coolTitle}
                    onChange={(e) => setCoolTitle(e.target.value)}
                    placeholder="Ví dụ: Bàn phím cơ low-profile"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="qc-cool-price">Giá (VND)</Label>
                    <Input
                      id="qc-cool-price"
                      inputMode="numeric"
                      value={coolPrice}
                      onChange={(e) => setCoolPrice(e.target.value)}
                      placeholder="1850000"
                      className="font-mono"
                    />
                    {(() => {
                      const n = Number(coolPrice.replace(/[^\d]/g, ''));
                      return n > 0 ? (
                        <p className="text-[11px] font-mono tabular-nums text-accent">
                          = {n.toLocaleString('vi-VN')}₫
                        </p>
                      ) : null;
                    })()}
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="qc-cool-cat">Nhóm</Label>
                    <select
                      id="qc-cool-cat"
                      value={coolCategory}
                      onChange={(e) => setCoolCategory(e.target.value as CoolingCategory)}
                      className="h-8 w-full rounded-lg border border-input bg-surface px-2.5 text-sm text-ink"
                    >
                      <option value="tech">Công nghệ</option>
                      <option value="clothing">Quần áo</option>
                      <option value="game">Game</option>
                      <option value="figure_hobby">Sở thích</option>
                    </select>
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="qc-cool-url">Đường dẫn sản phẩm (tùy chọn)</Label>
                  <Input
                    id="qc-cool-url"
                    type="url"
                    value={coolUrl}
                    onChange={(e) => setCoolUrl(e.target.value)}
                    placeholder="https://..."
                  />
                </div>
                <label className="flex items-center justify-between gap-3 rounded-lg border border-border bg-surface-2 px-3 py-2.5 cursor-pointer">
                  <span className="text-xs text-ink-secondary">
                    Đã lên kế hoạch trước (bỏ qua khóa làm nguội)
                  </span>
                  <Switch checked={coolPlanned} onCheckedChange={(v) => setCoolPlanned(Boolean(v))} />
                </label>
                <Button type="submit" disabled={saving || !coolTitle.trim()} className="w-full h-10">
                  {saving ? 'Đang lưu…' : 'Khóa vào Kho làm nguội'}
                </Button>
              </form>
            </TabsContent>

            <TabsContent value="wardrobe" className="pt-4 space-y-4">
              <form onSubmit={handleUploadWardrobe} className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="qc-wardrobe-name">Tên món đồ (tùy chọn — AI sẽ tự đặt)</Label>
                  <Input
                    id="qc-wardrobe-name"
                    value={wardrobeName}
                    onChange={(e) => setWardrobeName(e.target.value)}
                    placeholder="Ví dụ: Áo khoác gió đen chống mưa"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="qc-wardrobe-file">Chụp hoặc chọn ảnh (tự tối ưu &amp; xoá vị trí)</Label>
                  <label className="flex items-center justify-center gap-2 rounded-lg border border-dashed border-border-strong bg-surface-2/60 px-3 py-5 text-xs font-medium text-ink-secondary cursor-pointer hover:bg-surface-2 transition-colors">
                    <Upload className="size-4 text-accent" />
                    <span>{wardrobeFile ? wardrobeFile.name : 'Chọn ảnh từ máy hoặc camera'}</span>
                    <input
                      id="qc-wardrobe-file"
                      type="file"
                      accept="image/*"
                      onChange={(e) => setWardrobeFile(e.target.files?.[0] ?? null)}
                      className="sr-only"
                    />
                  </label>
                </div>
                <label className="flex items-center justify-between gap-3 rounded-lg border border-border bg-surface-2 px-3 py-2.5 cursor-pointer">
                  <span className="text-xs text-ink-secondary">
                    Tách nền bằng AI ngay trên trình duyệt
                  </span>
                  <Switch
                    checked={wardrobeRemoveBg}
                    onCheckedChange={(v) => setWardrobeRemoveBg(Boolean(v))}
                  />
                </label>
                <div className="flex items-center gap-2">
                  <Button type="submit" disabled={saving || !wardrobeFile} className="flex-1 h-10">
                    {saving ? 'Đang nén & tải…' : 'Lưu vào Tủ đồ'}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    className="h-10"
                    onClick={() => {
                      onOpenChange(false);
                      startTransition(() => {
                        navigate('/wardrobe');
                      });
                    }}
                  >
                    Mở Tủ đồ →
                  </Button>
                </div>
              </form>
            </TabsContent>
            <TabsContent value="link" className="pt-4">
              <QuickSaveLinkForm
                key={`${open}-${sharePrefill?.url ?? ''}`}
                initialUrl={defaultTab === 'link' ? sharePrefill?.url : undefined}
                titleHint={defaultTab === 'link' ? sharePrefill?.shareTitle : undefined}
                onDone={() => onOpenChange(false)}
              />
            </TabsContent>
          </Tabs>
        </div>
      </SheetContent>
    </Sheet>
  );
}
