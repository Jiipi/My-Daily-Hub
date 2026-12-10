import React, { useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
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
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/cn';
import { addDaysVn, formatDdMmVn } from '../../../shared/date-vn';
import { shiftEndTimePreservingDuration } from '../../../shared/event-layout';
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
  title: string;
  notes: string;
  dateVn: string;
  startTime: string;
  endTime: string;
  allDay: boolean;
  color: EventColor;
  category: CalendarCategory;
  locationMode: LocationMode;
  formality: FormalityLevel;
}

interface EventDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  draft: EventDialogDraft | null;
}

export function calendarItemToDraft(item: UnifiedCalendarItem): EventDialogDraft {
  return {
    id: item.id,
    title: item.title,
    notes: item.notes ?? '',
    dateVn: item.startAt.slice(0, 10),
    startTime: item.startAt.slice(11, 16) || '09:00',
    endTime: item.endAt.slice(11, 16) || '10:00',
    allDay: item.allDay,
    color: item.color,
    category: item.category ?? 'general',
    locationMode: item.locationMode ?? 'indoor',
    formality: item.formality ?? 'casual'
  };
}

export function EventDialog({ open, onOpenChange, draft }: EventDialogProps) {
  const createEvent = useCreateEvent();
  const updateEvent = useUpdateEvent();
  const deleteEvent = useDeleteEvent();

  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [dateVn, setDateVn] = useState('');
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('10:00');
  const [allDay, setAllDay] = useState(false);
  const [color, setColor] = useState<EventColor>('cobalt');
  const [category, setCategory] = useState<CalendarCategory>('general');
  const [locationMode, setLocationMode] = useState<LocationMode>('indoor');
  const [formality, setFormality] = useState<FormalityLevel>('casual');

  useEffect(() => {
    if (!draft) return;
    setTitle(draft.title);
    setNotes(draft.notes);
    setDateVn(draft.dateVn);
    setStartTime(draft.startTime);
    setEndTime(draft.endTime);
    setAllDay(draft.allDay);
    setColor(draft.color);
    setCategory(draft.category);
    setLocationMode(draft.locationMode);
    setFormality(draft.formality);
  }, [draft]);

  const isEdit = Boolean(draft?.id);
  const busy = createEvent.isPending || updateEvent.isPending || deleteEvent.isPending;

  const isValidDate = /^\d{4}-\d{2}-\d{2}$/.test(dateVn);
  const isZeroDuration = !allDay && Boolean(startTime && endTime && startTime === endTime);
  const crossesMidnight = !allDay && Boolean(startTime && endTime && endTime < startTime);

  const handleStartTimeChange = (nextStart: string) => {
    const shiftedEnd = shiftEndTimePreservingDuration(startTime, endTime, nextStart);
    setStartTime(nextStart);
    setEndTime(shiftedEnd);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !isValidDate || isZeroDuration) return;

    const endDateVn = crossesMidnight ? addDaysVn(dateVn, 1) : dateVn;
    const payload = {
      title: title.trim(),
      notes: notes.trim(),
      startAt: allDay ? `${dateVn}T00:00` : `${dateVn}T${startTime}`,
      endAt: allDay ? `${dateVn}T23:59` : `${endDateVn}T${endTime}`,
      allDay,
      color,
      category,
      locationMode,
      formality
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

  const handleDelete = () => {
    if (!draft?.id) return;
    deleteEvent.mutate(draft.id, { onSuccess: () => onOpenChange(false) });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-display text-xl">
            {isEdit ? 'Chỉnh sửa sự kiện' : 'Tạo sự kiện mới'}
          </DialogTitle>
          <DialogDescription>
            Sự kiện lịch tự đồng bộ với Bản tin Sáng &amp; gợi ý phối đồ theo thời tiết (tiêu đề không gửi cho AI).
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="ev-dlg-title">Tiêu đề</Label>
            <Input
              id="ev-dlg-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ví dụ: Họp đồng bộ dự án"
              autoFocus
            />
          </div>

          <div className="grid grid-cols-2 gap-3 items-end">
            <div className="space-y-1.5">
              <Label htmlFor="ev-dlg-date">Ngày</Label>
              <Input
                id="ev-dlg-date"
                type="date"
                value={dateVn}
                onChange={(e) => setDateVn(e.target.value)}
                className="font-mono"
              />
            </div>
            <label className="flex items-center justify-between gap-2 h-9 rounded-md border border-border bg-surface-2 px-3 cursor-pointer">
              <span className="text-xs font-medium text-ink">Cả ngày</span>
              <Switch checked={allDay} onCheckedChange={(v) => setAllDay(Boolean(v))} />
            </label>
          </div>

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

          <div className="space-y-1.5">
            <span className="text-xs font-medium text-ink">Màu sự kiện</span>
            <div className="flex flex-wrap gap-2">
              {EVENT_COLOR_LIST.map((c) => {
                const meta = EVENT_COLOR_META[c];
                const active = color === c;
                return (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setColor(c)}
                    aria-pressed={active}
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer',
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

          <div className="grid grid-cols-3 gap-2">
            <div className="space-y-1">
              <Label htmlFor="ev-dlg-cat" className="text-xs">Nhóm</Label>
              <select
                id="ev-dlg-cat"
                value={category}
                onChange={(e) => setCategory(e.target.value as CalendarCategory)}
                className="h-9 w-full rounded-md border border-input bg-surface px-2 text-xs text-ink"
              >
                <option value="work_meeting">Họp</option>
                <option value="deep_work">Tập trung sâu</option>
                <option value="outdoor_errand">Ngoài trời</option>
                <option value="social">Gặp gỡ</option>
                <option value="workout">Thể thao</option>
                <option value="general">Chung</option>
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="ev-dlg-loc" className="text-xs">Không gian</Label>
              <select
                id="ev-dlg-loc"
                value={locationMode}
                onChange={(e) => setLocationMode(e.target.value as LocationMode)}
                className="h-9 w-full rounded-md border border-input bg-surface px-2 text-xs text-ink"
              >
                <option value="indoor">Trong nhà</option>
                <option value="outdoor">Ngoài trời</option>
                <option value="transit">Di chuyển</option>
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="ev-dlg-form" className="text-xs">Trang phục</Label>
              <select
                id="ev-dlg-form"
                value={formality}
                onChange={(e) => setFormality(e.target.value as FormalityLevel)}
                className="h-9 w-full rounded-md border border-input bg-surface px-2 text-xs text-ink"
              >
                <option value="casual">Thoải mái</option>
                <option value="smart_casual">Lịch sự gọn</option>
                <option value="formal">Trang trọng</option>
                <option value="sporty">Thể thao</option>
              </select>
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

          <DialogFooter className="flex items-center justify-between gap-2 sm:justify-between">
            {isEdit ? (
              <Button
                type="button"
                variant="destructive"
                size="sm"
                onClick={handleDelete}
                disabled={busy}
              >
                <Trash2 className="size-3.5" />
                <span>Xoá</span>
              </Button>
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
                disabled={busy || !title.trim() || !isValidDate || isZeroDuration}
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
