import React, { useEffect, useState } from 'react';
import { ChevronDown, ChevronUp, Repeat, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/cn';
import { addDaysVn, formatDdMmVn } from '../../../shared/date-vn';
import {
  addMinutesVnDateTime,
  parseLocalTimeMinutes,
  shiftEndTimePreservingDuration
} from '../../../shared/event-layout';
import {
  formatRecurrenceSummary,
  normalizeRecurrenceDays,
  WEEKDAY_ORDER_MON_FIRST,
  WEEKDAY_SHORT_VN
} from '../../../shared/recurrence';
import { dayOfWeekVn } from '../../../shared/roadmap/logic';
import type {
  CalendarCategory,
  EventColor,
  FormalityLevel,
  LocationMode,
  UnifiedCalendarItem
} from '../../../shared/types';
import { EVENT_COLOR_LIST, EVENT_COLOR_META } from './event-styles';
import { useCreateEvent, useDeleteEvent, useUpdateEvent } from './queries';

export interface EventDialogDraft {
  id?: string;
  occurrenceDateVn?: string;
  title: string;
  notes: string;
  dateVn: string;
  endDateVn?: string;
  startTime: string;
  endTime: string;
  allDay: boolean;
  color: EventColor;
  category: CalendarCategory;
  locationMode: LocationMode;
  formality: FormalityLevel;
  recurrenceDays?: number[];
  recurrenceUntil?: string;
  preserveStyle?: boolean;
}

interface EventDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  draft: EventDialogDraft | null;
}

export function calendarItemToDraft(item: UnifiedCalendarItem): EventDialogDraft {
  const startDate = item.masterStartDateVn ?? item.startAt.slice(0, 10);
  const rawEndDate = item.endAt.slice(0, 10);
  return {
    id: item.masterEventId ?? item.id,
    occurrenceDateVn: item.isRecurring ? item.occurrenceDateVn : undefined,
    title: item.title,
    notes: item.notes ?? '',
    dateVn: startDate,
    endDateVn: item.allDay && rawEndDate >= startDate ? rawEndDate : startDate,
    startTime: item.startAt.slice(11, 16) || '09:00',
    endTime: item.endAt.slice(11, 16) || '10:00',
    allDay: item.allDay,
    color: item.color,
    category: item.category ?? 'general',
    locationMode: item.locationMode ?? 'indoor',
    formality: item.formality ?? 'casual',
    recurrenceDays: item.recurrenceDays ? [...item.recurrenceDays] : [],
    recurrenceUntil: item.recurrenceUntil ?? ''
  };
}

const QUICK_DURATIONS_MIN = [
  { label: '30p', mins: 30 },
  { label: '1g', mins: 60 },
  { label: '1g30', mins: 90 },
  { label: '2g', mins: 120 },
  { label: '3g', mins: 180 }
] as const;

function inferEventDefaultsFromTitle(rawTitle: string): {
  category: CalendarCategory;
  locationMode: LocationMode;
  formality: FormalityLevel;
  color: EventColor;
} {
  const lower = rawTitle.toLowerCase();
  if (/gym|tập|chạy bộ|cầu lông|đá bóng|bơi|thể thao/.test(lower)) {
    return { category: 'workout', locationMode: 'indoor', formality: 'sporty', color: 'sage' };
  }
  if (/stream|quay|dựng|video|content|tiktok|youtube/.test(lower)) {
    return { category: 'deep_work', locationMode: 'indoor', formality: 'casual', color: 'amber' };
  }
  if (/học|tiếng|ngôn ngữ|đọc sách|ôn thi|khóa học/.test(lower)) {
    return { category: 'deep_work', locationMode: 'indoor', formality: 'casual', color: 'plum' };
  }
  if (/họp|phỏng vấn|gặp khách|meeting|review|báo cáo/.test(lower)) {
    return { category: 'work_meeting', locationMode: 'indoor', formality: 'smart_casual', color: 'cobalt' };
  }
  if (/code|làm việc|tập trung/.test(lower)) {
    return { category: 'deep_work', locationMode: 'indoor', formality: 'casual', color: 'cobalt' };
  }
  if (/gấp|hạn chót|deadline/.test(lower)) {
    return { category: 'general', locationMode: 'indoor', formality: 'casual', color: 'terracotta' };
  }
  if (/cà phê|cafe|ăn tối|đi chơi|grab|ra ngoài|mua|chạy xe/.test(lower)) {
    return { category: 'outdoor_errand', locationMode: 'outdoor', formality: 'casual', color: 'amber' };
  }
  return { category: 'general', locationMode: 'indoor', formality: 'casual', color: 'cobalt' };
}

export function EventDialog({ open, onOpenChange, draft }: EventDialogProps) {
  const createEvent = useCreateEvent();
  const updateEvent = useUpdateEvent();
  const deleteEvent = useDeleteEvent();

  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [dateVn, setDateVn] = useState('');
  const [allDayEndDateVn, setAllDayEndDateVn] = useState('');
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('10:00');
  const [allDay, setAllDay] = useState(false);
  const [color, setColor] = useState<EventColor>('cobalt');
  const [category, setCategory] = useState<CalendarCategory>('general');
  const [locationMode, setLocationMode] = useState<LocationMode>('indoor');
  const [formality, setFormality] = useState<FormalityLevel>('casual');
  const [repeatWeekly, setRepeatWeekly] = useState(false);
  const [recurrenceDays, setRecurrenceDays] = useState<number[]>([]);
  const [recurrenceUntil, setRecurrenceUntil] = useState('');
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [manualStyleTouched, setManualStyleTouched] = useState(false);

  useEffect(() => {
    if (!draft) return;
    setTitle(draft.title);
    setNotes(draft.notes);
    setDateVn(draft.dateVn);
    setAllDayEndDateVn(draft.endDateVn && draft.endDateVn >= draft.dateVn ? draft.endDateVn : draft.dateVn);
    setStartTime(draft.startTime);
    setEndTime(draft.endTime);
    setAllDay(draft.allDay);
    setColor(draft.color);
    setCategory(draft.category);
    setLocationMode(draft.locationMode);
    setFormality(draft.formality);
    const normalized = normalizeRecurrenceDays(draft.recurrenceDays);
    setRepeatWeekly(normalized.length > 0);
    setRecurrenceDays(normalized);
    setRecurrenceUntil(draft.recurrenceUntil ?? '');
    setShowAdvanced(Boolean(draft.id && draft.notes.trim()));
    setManualStyleTouched(
      Boolean(draft.id || draft.preserveStyle || (draft.title.trim().length > 0 && draft.color))
    );
  }, [draft]);

  const isEdit = Boolean(draft?.id);
  const isEditingRecurringOccurrence = Boolean(isEdit && draft?.occurrenceDateVn);
  const busy = createEvent.isPending || updateEvent.isPending || deleteEvent.isPending;

  const isValidDate = /^\d{4}-\d{2}-\d{2}$/.test(dateVn);
  const isZeroDuration = !allDay && Boolean(startTime && endTime && startTime === endTime);
  const crossesMidnight = !allDay && Boolean(startTime && endTime && endTime < startTime);
  const missingRepeatDays = repeatWeekly && recurrenceDays.length === 0;
  const invalidUntil =
    repeatWeekly &&
    Boolean(recurrenceUntil) &&
    (!/^\d{4}-\d{2}-\d{2}$/.test(recurrenceUntil) || (isValidDate && recurrenceUntil < dateVn));

  const handleToggleRepeat = (checked: boolean) => {
    setRepeatWeekly(checked);
    if (checked && recurrenceDays.length === 0 && isValidDate) {
      setRecurrenceDays([dayOfWeekVn(dateVn)]);
    }
  };

  const toggleRepeatDay = (dow: number) => {
    setRecurrenceDays((prev) =>
      prev.includes(dow)
        ? prev.filter((d) => d !== dow)
        : normalizeRecurrenceDays([...prev, dow])
    );
  };

  const handleStartTimeChange = (nextStart: string) => {
    const shiftedEnd = shiftEndTimePreservingDuration(startTime, endTime, nextStart);
    setStartTime(nextStart);
    setEndTime(shiftedEnd);
  };

  const applyQuickDuration = (mins: number) => {
    const refDate = isValidDate ? dateVn : '2026-01-01';
    const nextEnd = addMinutesVnDateTime(`${refDate}T${startTime}`, mins).slice(11, 16);
    setEndTime(nextEnd);
  };

  const currentDurationMin = (() => {
    const s = parseLocalTimeMinutes(startTime);
    const e = parseLocalTimeMinutes(endTime);
    if (s === null || e === null) return 60;
    return e > s ? e - s : 1440 - s + e;
  })();

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !isValidDate || isZeroDuration || missingRepeatDays || invalidUntil) return;

    const endDateVn = crossesMidnight ? addDaysVn(dateVn, 1) : dateVn;
    const effectiveAllDayEnd =
      allDayEndDateVn && /^\d{4}-\d{2}-\d{2}$/.test(allDayEndDateVn) && allDayEndDateVn >= dateVn
        ? allDayEndDateVn
        : dateVn;
    const activeRepeatDays = repeatWeekly ? normalizeRecurrenceDays(recurrenceDays) : null;
    const autoStyle = !manualStyleTouched ? inferEventDefaultsFromTitle(title) : null;
    const payload = {
      title: title.trim(),
      notes: notes.trim(),
      startAt: allDay ? `${dateVn}T00:00` : `${dateVn}T${startTime}`,
      endAt: allDay ? `${effectiveAllDayEnd}T23:59` : `${endDateVn}T${endTime}`,
      allDay,
      color: autoStyle ? autoStyle.color : color,
      category: autoStyle ? autoStyle.category : category,
      locationMode: autoStyle ? autoStyle.locationMode : locationMode,
      formality: autoStyle ? autoStyle.formality : formality,
      recurrenceDays: activeRepeatDays && activeRepeatDays.length > 0 ? activeRepeatDays : null,
      recurrenceUntil:
        activeRepeatDays && activeRepeatDays.length > 0 && recurrenceUntil
          ? recurrenceUntil
          : null
    };

    if (isEdit && draft?.id) {
      updateEvent.mutate(
        { id: draft.id, payload },
        { onSuccess: () => onOpenChange(false) }
      );
    } else {
      createEvent.mutate(payload, { onSuccess: () => onOpenChange(false) });
    }
  };

  const handleDeleteSeries = () => {
    if (!draft?.id) return;
    deleteEvent.mutate({ id: draft.id }, { onSuccess: () => onOpenChange(false) });
  };

  const handleSkipOccurrence = () => {
    if (!draft?.id || !draft?.occurrenceDateVn) return;
    deleteEvent.mutate(
      { id: draft.id, occurrenceDate: draft.occurrenceDateVn },
      { onSuccess: () => onOpenChange(false) }
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-display text-xl">
            {isEdit ? 'Chỉnh sửa sự kiện' : 'Tạo sự kiện mới'}
          </DialogTitle>
          <DialogDescription>
            Sự kiện lịch tự đồng bộ với trang Hôm nay &amp; gợi ý phối đồ theo thời tiết (tiêu đề không gửi cho AI).
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          {isEditingRecurringOccurrence && draft?.occurrenceDateVn && (
            <div className="rounded-lg border border-accent/30 bg-accent-soft/40 px-3 py-2 text-xs text-ink flex items-center gap-2">
              <Repeat className="size-3.5 text-accent shrink-0" aria-hidden="true" />
              <span>
                Chuỗi lặp hằng tuần (đang mở buổi{' '}
                <strong className="font-mono">{formatDdMmVn(draft.occurrenceDateVn)}</strong>). Cập nhật sẽ áp dụng cho cả chuỗi.
              </span>
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="ev-dlg-title">Tiêu đề</Label>
            <Input
              id="ev-dlg-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ví dụ: Tập gym, Stream tối, Họp dự án…"
              autoFocus
            />
          </div>

          <div className="grid grid-cols-2 gap-3 items-end">
            <div className="space-y-1.5">
              <Label htmlFor="ev-dlg-date">{repeatWeekly ? 'Bắt đầu từ ngày' : allDay ? 'Từ ngày' : 'Ngày'}</Label>
              <Input
                id="ev-dlg-date"
                type="date"
                value={dateVn}
                onChange={(e) => {
                  const next = e.target.value;
                  setDateVn(next);
                  if (allDayEndDateVn && next && allDayEndDateVn < next) {
                    setAllDayEndDateVn(next);
                  }
                }}
                className="font-mono"
              />
            </div>
            <label className="flex items-center justify-between gap-2 h-9 rounded-md border border-border bg-surface-2 px-3 cursor-pointer">
              <span className="text-xs font-medium text-ink">Cả ngày</span>
              <Switch checked={allDay} onCheckedChange={(v) => setAllDay(Boolean(v))} />
            </label>
          </div>

          {allDay && !repeatWeekly && (
            <div className="space-y-1.5">
              <Label htmlFor="ev-dlg-allday-end">Đến hết ngày (nhiều ngày)</Label>
              <Input
                id="ev-dlg-allday-end"
                type="date"
                min={isValidDate ? dateVn : undefined}
                value={allDayEndDateVn || dateVn}
                onChange={(e) => setAllDayEndDateVn(e.target.value)}
                className="font-mono"
              />
            </div>
          )}

          {!allDay && (
            <div className="space-y-1.5">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="ev-dlg-start">Bắt đầu</Label>
                  <Input
                    id="ev-dlg-start"
                    type="time"
                    step={900}
                    value={startTime}
                    onChange={(e) => handleStartTimeChange(e.target.value)}
                    className="font-mono"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="ev-dlg-end">Kết thúc</Label>
                  <Input
                    id="ev-dlg-end"
                    type="time"
                    step={900}
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                    className="font-mono"
                  />
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5" role="group" aria-label="Chọn nhanh thời lượng">
                <span className="text-xs text-ink-muted mr-0.5">Thời lượng:</span>
                {QUICK_DURATIONS_MIN.map((d) => {
                  const active = currentDurationMin === d.mins;
                  return (
                    <button
                      key={d.mins}
                      type="button"
                      aria-pressed={active}
                      onClick={() => applyQuickDuration(d.mins)}
                      className={cn(
                        'min-h-7 px-2 rounded-md border text-xs font-mono font-medium cursor-pointer transition-colors',
                        active
                          ? 'border-accent bg-accent-soft text-accent-soft-fg'
                          : 'border-border bg-surface text-ink-secondary hover:text-ink'
                      )}
                    >
                      {d.label}
                    </button>
                  );
                })}
              </div>
              {crossesMidnight && isValidDate && (
                <p className="text-xs font-medium text-accent">
                  Kết thúc ngày hôm sau ({formatDdMmVn(addDaysVn(dateVn, 1))})
                </p>
              )}
              {isZeroDuration && (
                <p role="alert" className="text-xs font-medium text-status-danger-fg">
                  Giờ kết thúc phải khác giờ bắt đầu.
                </p>
              )}
            </div>
          )}

          {/* Weekly Recurrence Controls */}
          <div className="rounded-lg border border-border bg-bg/60 p-3 space-y-2.5">
            <label className="flex items-center justify-between gap-2 cursor-pointer">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-ink">
                <Repeat className="size-3.5 text-accent" aria-hidden="true" />
                <span>Lặp lại hằng tuần</span>
              </span>
              <Switch
                checked={repeatWeekly}
                onCheckedChange={(v) => handleToggleRepeat(Boolean(v))}
                aria-label="Bật lặp lại hằng tuần"
              />
            </label>

            {repeatWeekly && (
              <div className="space-y-2.5 pt-1 border-t border-border">
                <div
                  role="group"
                  aria-label="Chọn các thứ lặp lại trong tuần"
                  className="grid grid-cols-7 gap-1"
                >
                  {WEEKDAY_ORDER_MON_FIRST.map((dow) => {
                    const active = recurrenceDays.includes(dow);
                    return (
                      <button
                        key={dow}
                        type="button"
                        aria-pressed={active}
                        onClick={() => toggleRepeatDay(dow)}
                        className={cn(
                          'min-h-9 rounded-md border text-xs font-mono font-medium transition-colors cursor-pointer',
                          active
                            ? 'border-accent bg-accent text-accent-fg font-semibold'
                            : 'border-border bg-surface text-ink-secondary hover:bg-surface-2'
                        )}
                      >
                        {WEEKDAY_SHORT_VN[dow]}
                      </button>
                    );
                  })}
                </div>

                {missingRepeatDays ? (
                  <p role="alert" className="text-xs font-medium text-status-danger-fg">
                    Chọn ít nhất 1 thứ trong tuần để lặp lại.
                  </p>
                ) : (
                  <p className="text-xs text-ink-secondary">
                    {formatRecurrenceSummary(recurrenceDays, recurrenceUntil || null)}
                  </p>
                )}

                <div className="space-y-1">
                  <Label htmlFor="ev-dlg-until" className="text-xs text-ink-muted">
                    Kết thúc lặp (để trống = lặp mãi)
                  </Label>
                  <Input
                    id="ev-dlg-until"
                    type="date"
                    min={isValidDate ? dateVn : undefined}
                    value={recurrenceUntil}
                    onChange={(e) => setRecurrenceUntil(e.target.value)}
                    className="font-mono h-8 text-xs bg-surface"
                  />
                  {invalidUntil && (
                    <p role="alert" className="text-xs font-medium text-status-danger-fg">
                      Ngày kết thúc lặp phải từ ngày bắt đầu trở đi.
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Tuỳ chọn thêm (thu gọn mặc định để tạo lịch gọn nhẹ trong 2 giây) */}
          <div className="rounded-lg border border-border bg-bg/40">
            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              aria-expanded={showAdvanced}
              className="flex w-full items-center justify-between gap-2 px-3 py-2 text-xs font-medium text-ink-secondary hover:text-ink cursor-pointer"
            >
              <span>Tuỳ chọn thêm (Màu sắc, ngữ cảnh phối đồ, ghi chú)</span>
              {showAdvanced ? (
                <ChevronUp className="size-3.5 text-ink-muted" aria-hidden="true" />
              ) : (
                <ChevronDown className="size-3.5 text-ink-muted" aria-hidden="true" />
              )}
            </button>

            {showAdvanced && (
              <div className="space-y-3 border-t border-border p-3">
                <div className="space-y-1.5">
                  <span className="text-xs font-medium text-ink">Màu sự kiện</span>
                  <div className="flex flex-wrap gap-1.5">
                    {EVENT_COLOR_LIST.map((c) => {
                      const meta = EVENT_COLOR_META[c];
                      const active = color === c;
                      return (
                        <button
                          key={c}
                          type="button"
                          onClick={() => {
                            setManualStyleTouched(true);
                            setColor(c);
                          }}
                          aria-pressed={active}
                          className={cn(
                            'inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs font-medium transition-colors cursor-pointer',
                            active
                              ? `${meta.bg} ${meta.fg} ${meta.border}`
                              : 'border-border bg-surface text-ink-secondary hover:bg-surface-2'
                          )}
                        >
                          <span className={cn('size-2.5 rounded-full', meta.dot)} aria-hidden="true" />
                          <span>{meta.label.split(' · ')[0]}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div className="space-y-1">
                    <Label htmlFor="ev-dlg-cat" className="text-xs">Nhóm</Label>
                    <Select
                      id="ev-dlg-cat"
                      selectSize="sm"
                      value={category}
                      onChange={(e) => {
                        setManualStyleTouched(true);
                        setCategory(e.target.value as CalendarCategory);
                      }}
                    >
                      <option value="work_meeting">Họp</option>
                      <option value="deep_work">Tập trung sâu</option>
                      <option value="outdoor_errand">Ngoài trời</option>
                      <option value="social">Gặp gỡ</option>
                      <option value="workout">Thể thao</option>
                      <option value="general">Chung</option>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="ev-dlg-loc" className="text-xs">Không gian</Label>
                    <Select
                      id="ev-dlg-loc"
                      selectSize="sm"
                      value={locationMode}
                      onChange={(e) => {
                        setManualStyleTouched(true);
                        setLocationMode(e.target.value as LocationMode);
                      }}
                    >
                      <option value="indoor">Trong nhà</option>
                      <option value="outdoor">Ngoài trời</option>
                      <option value="transit">Di chuyển</option>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="ev-dlg-form" className="text-xs">Trang phục</Label>
                    <Select
                      id="ev-dlg-form"
                      selectSize="sm"
                      value={formality}
                      onChange={(e) => {
                        setManualStyleTouched(true);
                        setFormality(e.target.value as FormalityLevel);
                      }}
                    >
                      <option value="casual">Thoải mái</option>
                      <option value="smart_casual">Lịch sự gọn</option>
                      <option value="formal">Trang trọng</option>
                      <option value="sporty">Thể thao</option>
                    </Select>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="ev-dlg-notes">Ghi chú</Label>
                  <Textarea
                    id="ev-dlg-notes"
                    rows={2}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Địa điểm, tài liệu chuẩn bị…"
                  />
                </div>
              </div>
            )}
          </div>

          <DialogFooter className="flex flex-wrap items-center justify-between gap-2 sm:justify-between">
            {isEdit ? (
              <div className="flex flex-wrap items-center gap-1.5">
                {isEditingRecurringOccurrence && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleSkipOccurrence}
                    disabled={busy}
                  >
                    <span>Bỏ buổi này</span>
                  </Button>
                )}
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  onClick={handleDeleteSeries}
                  disabled={busy}
                >
                  <Trash2 className="size-3.5" />
                  <span>{isEditingRecurringOccurrence ? 'Xoá cả chuỗi' : 'Xoá'}</span>
                </Button>
              </div>
            ) : (
              <span />
            )}
            <div className="flex items-center gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)}>
                Huỷ
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={
                  busy ||
                  !title.trim() ||
                  !isValidDate ||
                  isZeroDuration ||
                  missingRepeatDays ||
                  invalidUntil
                }
              >
                {busy ? 'Đang lưu…' : isEdit ? 'Cập nhật' : 'Tạo sự kiện'}
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
