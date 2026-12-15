import React, { useEffect, useState } from 'react';
import { CalendarPlus, Check, Layers } from 'lucide-react';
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
import { useTodayVn } from '@/lib/use-today-vn';
import {
  SOCIAL_PLATFORM_LIST,
  SOCIAL_POST_STATUS_LABELS
} from '../../../shared/social-platforms';
import type { SocialPlatformId, SocialPostStatus } from '../../../shared/types';
import { PlatformIcon } from './PlatformBadge';

interface SocialCampaignDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultPlatforms?: SocialPlatformId[];
  initialTitle?: string;
  initialCaption?: string;
  sourceIdeaId?: string | null;
  submitting: boolean;
  onCreateCampaign: (payload: {
    title: string;
    captionDraft: string;
    scheduledDateVn: string | null;
    scheduledTime: string | null;
    status: SocialPostStatus;
    platforms: SocialPlatformId[];
    tags: string[];
    sourceIdeaId?: string | null;
    pushToCalendar: boolean;
  }) => void;
}

export function SocialCampaignDialog({
  open,
  onOpenChange,
  defaultPlatforms,
  initialTitle = '',
  initialCaption = '',
  sourceIdeaId = null,
  submitting,
  onCreateCampaign
}: SocialCampaignDialogProps) {
  const todayVn = useTodayVn();
  const [title, setTitle] = useState(initialTitle);
  const [captionDraft, setCaptionDraft] = useState(initialCaption);
  const [selectedPlatforms, setSelectedPlatforms] = useState<SocialPlatformId[]>(
    defaultPlatforms && defaultPlatforms.length > 0 ? defaultPlatforms : ['youtube', 'tiktok', 'threads']
  );
  const [status, setStatus] = useState<SocialPostStatus>('scheduled');
  const [scheduledDateVn, setScheduledDateVn] = useState(todayVn);
  const [scheduledTime, setScheduledTime] = useState('19:30');
  const [tagsRaw, setTagsRaw] = useState('');
  const [pushToCalendar, setPushToCalendar] = useState(true);

  useEffect(() => {
    if (!open) return;
    setTitle(initialTitle);
    setCaptionDraft(initialCaption);
    setSelectedPlatforms(
      defaultPlatforms && defaultPlatforms.length > 0
        ? defaultPlatforms
        : ['youtube', 'tiktok', 'threads']
    );
    setStatus('scheduled');
    setScheduledDateVn(todayVn);
    setScheduledTime('19:30');
    setTagsRaw('');
    setPushToCalendar(true);
  }, [open, initialTitle, initialCaption, defaultPlatforms, todayVn]);

  const togglePlatform = (id: SocialPlatformId) => {
    setSelectedPlatforms((prev) =>
      prev.includes(id) ? prev.filter((p) => p !== id) : [...prev, id]
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || selectedPlatforms.length === 0) return;
    const tags = tagsRaw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 8);
    onCreateCampaign({
      title: title.trim(),
      captionDraft: captionDraft.trim(),
      scheduledDateVn: scheduledDateVn || null,
      scheduledTime: scheduledTime || null,
      status,
      platforms: selectedPlatforms,
      tags,
      sourceIdeaId,
      pushToCalendar: pushToCalendar && Boolean(scheduledDateVn)
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="font-display text-xl flex items-center gap-2">
            <Layers className="size-5 text-accent" aria-hidden="true" />
            <span>Tạo bài đăng / Chiến dịch 1 → 10 nền tảng</span>
          </DialogTitle>
          <DialogDescription>
            Chọn 1 nền tảng cho bài lẻ, hoặc tick nhiều nền tảng để tự tạo bộ bài tái chế theo đúng định dạng từng hãng.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="camp-title">Chủ đề / Tiêu đề gốc *</Label>
            <Input
              id="camp-title"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="VD: Cách mình tự xây trang điều phối cá nhân chạy trên VPS"
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <Label className="text-xs font-semibold">
                Chọn nền tảng phát hành ({selectedPlatforms.length}/10)
              </Label>
              <div className="flex items-center gap-2 text-[11px]">
                <button
                  type="button"
                  onClick={() => setSelectedPlatforms(['youtube', 'tiktok', 'instagram', 'threads', 'facebook'])}
                  className="text-accent hover:underline cursor-pointer"
                >
                  Bộ Video/Social
                </button>
                <span className="text-border-strong">·</span>
                <button
                  type="button"
                  onClick={() => setSelectedPlatforms(['github', 'linkedin', 'reddit', 'discord'])}
                  className="text-accent hover:underline cursor-pointer"
                >
                  Bộ Dev/IT
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
              {SOCIAL_PLATFORM_LIST.map((p) => {
                const active = selectedPlatforms.includes(p.id);
                return (
                  <button
                    key={p.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => togglePlatform(p.id)}
                    className={cn(
                      'flex items-center justify-between gap-1.5 rounded-xl border px-2.5 min-h-10 sm:min-h-9 text-xs font-medium transition-all cursor-pointer',
                      active
                        ? 'border-accent bg-accent-soft text-accent-soft-fg shadow-2xs'
                        : 'border-border bg-surface text-ink-secondary hover:bg-surface-2'
                    )}
                  >
                    <span className="inline-flex items-center gap-1.5 truncate">
                      <PlatformIcon platform={p.id} className="size-3.5 shrink-0" />
                      <span className="truncate">{p.label}</span>
                    </span>
                    {active && <Check className="size-3 shrink-0" aria-hidden="true" />}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div className="space-y-1">
              <Label htmlFor="camp-status" className="text-xs">Trạng thái</Label>
              <Select
                id="camp-status"
                selectSize="sm"
                value={status}
                onChange={(e) => setStatus(e.target.value as SocialPostStatus)}
              >
                {Object.entries(SOCIAL_POST_STATUS_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="camp-date" className="text-xs">Ngày dự kiến</Label>
              <Input
                id="camp-date"
                type="date"
                value={scheduledDateVn}
                onChange={(e) => setScheduledDateVn(e.target.value)}
                className="h-9 sm:h-8 font-mono text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="camp-time" className="text-xs">Giờ đăng</Label>
              <Input
                id="camp-time"
                type="time"
                value={scheduledTime}
                onChange={(e) => setScheduledTime(e.target.value)}
                className="h-9 sm:h-8 font-mono text-xs"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="camp-caption" className="text-xs">Nháp Caption / Hook / Nội dung chính</Label>
            <Textarea
              id="camp-caption"
              rows={3}
              value={captionDraft}
              onChange={(e) => setCaptionDraft(e.target.value)}
              placeholder="Ghi hook mở đầu, 3 ý chính hoặc link CTA…"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="camp-tags" className="text-xs">Thẻ gắn nhanh (cách nhau bằng dấu phẩy)</Label>
            <Input
              id="camp-tags"
              value={tagsRaw}
              onChange={(e) => setTagsRaw(e.target.value)}
              placeholder="VD: dev, danang, lifeos"
            />
          </div>

          <label className="flex items-center justify-between gap-3 rounded-2xl border border-border/80 bg-surface-2/55 px-3.5 py-2.5 cursor-pointer">
            <span className="flex items-center gap-2 text-xs text-ink">
              <CalendarPlus className="size-4 text-accent shrink-0" aria-hidden="true" />
              <span>Tự tạo khung giờ đăng bài trên trang Lịch (`/calendar`)</span>
            </span>
            <Switch checked={pushToCalendar} onCheckedChange={setPushToCalendar} />
          </label>

          <DialogFooter className="gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Huỷ
            </Button>
            <Button
              type="submit"
              disabled={submitting || !title.trim() || selectedPlatforms.length === 0}
            >
              {submitting
                ? 'Đang tạo…'
                : selectedPlatforms.length > 1
                  ? `Tạo ${selectedPlatforms.length} bài đa nền tảng`
                  : 'Tạo bài đăng'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
