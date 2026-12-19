import React, { useEffect, useMemo, useState } from 'react';
import { BookmarkPlus, CalendarPlus, CheckSquare, ClipboardPaste, PiggyBank, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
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

export type QuickCaptureTab = 'task' | 'event' | 'cooling' | 'link';

export interface QuickCapturePrefill {
  title?: string;
  url?: string;
  coolingCategory?: CoolingCategory;
  eventCategory?: CalendarCategory;
  locationMode?: LocationMode;
  formality?: FormalityLevel;
  eventDateVn?: string;
  /** Ngày mặc định cho Việc khi mở từ một trang đang xem ngày cụ thể (VD: Hôm nay). */
  taskDueVn?: string;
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
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<QuickCaptureTab>(defaultTab);
  const [saving, setSaving] = useState(false);

  const todayVn = useTodayVn();
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(max-width: 639px)').matches : false
  );

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(max-width: 639px)');
    const sync = () => setIsMobile(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  const handlePasteCoolingUrl = async () => {
    try {
      const text = (await navigator.clipboard.readText()).trim();
      if (!text) {
        toast.info('Clipboard đang trống.');
        return;
      }
      const match = text.match(/https?:\/\/[^\s]+/);
      setCoolUrl(match ? match[0] : text);
      toast.success('Đã dán link từ Clipboard');
    } catch {
      toast.error('Trình duyệt chưa cấp quyền đọc Clipboard.');
    }
  };

  // Task fields — mặc định không gán hạn (vào Hộp thư)
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDue, setTaskDue] = useState('');
  // Hạn mặc định theo ngữ cảnh trang (VD: mở từ Hôm nay) — câu gõ "mai…" vẫn ưu tiên hơn.
  const [fallbackDue, setFallbackDue] = useState('');
  const [forceInbox, setForceInbox] = useState(false);
  const [taskNotes, setTaskNotes] = useState('');
  const [showTaskNotes, setShowTaskNotes] = useState(false);
  const parsedTaskPreview = useMemo(
    () => (taskTitle.trim() ? parseVietnameseQuickAdd(taskTitle, todayVn) : null),
    [taskTitle, todayVn]
  );
  const effectiveTaskDue = forceInbox
    ? ''
    : taskDue || parsedTaskPreview?.dueDateVn || fallbackDue || '';

  // Event fields (prefill metadata preserved silently for interview events)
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

  useEffect(() => {
    if (open) {
      setTab(defaultTab);
      setTaskTitle(sharePrefill?.title ?? '');
      setTaskDue('');
      setFallbackDue(sharePrefill?.taskDueVn ?? '');
      setForceInbox(false);
      setTaskNotes(sharePrefill?.url && defaultTab !== 'link' ? sharePrefill.url : '');
      setShowTaskNotes(Boolean(sharePrefill?.url && defaultTab === 'task'));

      setEvTitle(sharePrefill?.title ?? '');
      setEvDate(sharePrefill?.eventDateVn ?? todayVn);
      setEvStart('09:00');
      setEvEnd('10:00');
      setEvLocation(sharePrefill?.locationMode ?? 'indoor');
      setEvFormality(sharePrefill?.formality ?? 'casual');
      setEvCategory(sharePrefill?.eventCategory ?? 'general');

      setCoolTitle(sharePrefill?.title ?? '');
      setCoolPrice('');
      setCoolUrl(sharePrefill?.url ?? '');
      setCoolCategory(sharePrefill?.coolingCategory ?? 'tech');
      setCoolPlanned(false);
    }
  }, [open, defaultTab, sharePrefill, todayVn]);

  const handleSaveTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskTitle.trim()) return;
    setSaving(true);
    try {
      const parsed = parseVietnameseQuickAdd(taskTitle, todayVn);
      const effectiveDue = forceInbox
        ? null
        : taskDue || parsed.dueDateVn || fallbackDue || null;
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
          ? `Đã thêm việc (${formatDdMmVn(effectiveDue)})`
          : 'Đã thêm vào Hộp thư'
      );
      setTaskTitle('');
      setTaskDue('');
      setForceInbox(false);
      setTaskNotes('');
      setShowTaskNotes(false);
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
      toast.success('Đã lưu sự kiện');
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
      toast.error('Nhập tên món và giá từ 1.000₫.');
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
          ? 'Đã lưu nhu cầu có kế hoạch'
          : `Đã đưa vào Chờ mua (${res.coolingDays} ngày)`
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
      toast.error(err instanceof Error ? err.message : 'Không thể lưu món chờ mua');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side={isMobile ? 'bottom' : 'right'}
        className={
          isMobile
            ? 'rounded-t-2xl max-h-[88dvh] overflow-y-auto pb-8 bg-surface'
            : 'w-full sm:max-w-md overflow-y-auto'
        }
      >
        {isMobile && (
          <div className="flex justify-center pt-2 pb-1" aria-hidden="true">
            <span className="h-1 w-10 rounded-full bg-border-strong" />
          </div>
        )}
        <SheetHeader>
          <SheetTitle className="font-display text-xl">Thêm nhanh</SheetTitle>
        </SheetHeader>

        <div className="px-4 pb-6">
          <Tabs value={tab} onValueChange={(v) => setTab(v as QuickCaptureTab)}>
            <TabsList className="w-full grid grid-cols-4 h-10">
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
                <span>Chờ mua</span>
              </TabsTrigger>
              <TabsTrigger value="link" className="text-xs gap-1">
                <BookmarkPlus className="size-3.5 hidden sm:block" />
                <span>Link</span>
              </TabsTrigger>
            </TabsList>

            <TabsContent value="task" className="pt-4">
              <form onSubmit={handleSaveTask} className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="qc-task-title">Việc cần làm</Label>
                  <Input
                    id="qc-task-title"
                    value={taskTitle}
                    onChange={(e) => {
                      setTaskTitle(e.target.value);
                      if (forceInbox) setForceInbox(false);
                    }}
                    placeholder="VD: mai 9h họp, 15/12 nộp CV…"
                    autoFocus
                  />
                  {parsedTaskPreview &&
                    (effectiveTaskDue ||
                      (!forceInbox && parsedTaskPreview.hasExplicitTime) ||
                      parsedTaskPreview.priority > 0) && (
                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-xs">
                        {effectiveTaskDue && (
                          <Badge variant="outline" className="text-xs font-mono">
                            {formatDdMmVn(effectiveTaskDue)}
                          </Badge>
                        )}
                        {!forceInbox &&
                          parsedTaskPreview.scheduledStart &&
                          parsedTaskPreview.scheduledEnd && (
                            <Badge variant="outline" className="text-xs font-mono text-accent">
                              {parsedTaskPreview.scheduledStart.slice(11, 16)}–
                              {parsedTaskPreview.scheduledEnd.slice(11, 16)}
                            </Badge>
                          )}
                        {parsedTaskPreview.priority > 0 && (
                          <Badge variant="secondary" className="text-xs">
                            {formatTaskPriorityLabel(parsedTaskPreview.priority)}
                          </Badge>
                        )}
                      </div>
                    )}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="qc-task-due">Ngày</Label>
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
                          className={`rounded-md border px-2.5 h-11 sm:h-8 text-xs font-medium cursor-pointer transition-colors ${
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

                {showTaskNotes ? (
                  <div className="space-y-1.5">
                    <Label htmlFor="qc-task-notes">Ghi chú</Label>
                    <Textarea
                      id="qc-task-notes"
                      rows={3}
                      value={taskNotes}
                      onChange={(e) => setTaskNotes(e.target.value)}
                      placeholder="Ghi chú ngắn…"
                    />
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setShowTaskNotes(true)}
                    className="inline-flex items-center gap-1 min-h-11 sm:min-h-0 text-xs font-medium text-ink-muted hover:text-ink cursor-pointer"
                  >
                    <Plus className="size-3.5" />
                    <span>Ghi chú</span>
                  </button>
                )}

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
                    placeholder="VD: Họp dự án"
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
                    placeholder="VD: Bàn phím cơ"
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
                        <p className="text-xs font-mono tabular-nums text-accent">
                          = {n.toLocaleString('vi-VN')}₫
                        </p>
                      ) : null;
                    })()}
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="qc-cool-cat">Nhóm</Label>
                    <Select
                      id="qc-cool-cat"
                      value={coolCategory}
                      onChange={(e) => setCoolCategory(e.target.value as CoolingCategory)}
                    >
                      <option value="tech">Công nghệ</option>
                      <option value="clothing">Quần áo</option>
                      <option value="game">Game</option>
                      <option value="figure_hobby">Sở thích</option>
                    </Select>
                  </div>
                </div>
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <Label htmlFor="qc-cool-url">Link sản phẩm</Label>
                    <button
                      type="button"
                      onClick={() => void handlePasteCoolingUrl()}
                      className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline cursor-pointer"
                    >
                      <ClipboardPaste className="size-3.5" aria-hidden="true" />
                      <span>Dán Clipboard</span>
                    </button>
                  </div>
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
                    Đã lên kế hoạch trước (không chờ)
                  </span>
                  <Switch checked={coolPlanned} onCheckedChange={(v) => setCoolPlanned(Boolean(v))} />
                </label>
                <Button type="submit" disabled={saving || !coolTitle.trim()} className="w-full h-10">
                  {saving ? 'Đang lưu…' : 'Lưu vào Chờ mua'}
                </Button>
              </form>
            </TabsContent>

            <TabsContent value="link" className="pt-4">
              <QuickSaveLinkForm
                key={`${open}-${sharePrefill?.url ?? ''}`}
                initialUrl={sharePrefill?.url}
                titleHint={sharePrefill?.shareTitle || sharePrefill?.title}
                onDone={() => onOpenChange(false)}
                onSwitchToCooling={(shoppingUrl) => {
                  setCoolUrl(shoppingUrl);
                  setTab('cooling');
                }}
              />
            </TabsContent>
          </Tabs>
        </div>
      </SheetContent>
    </Sheet>
  );
}
