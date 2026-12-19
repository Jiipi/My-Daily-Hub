import React, { useEffect, useMemo, useState } from 'react';
import { CalendarPlus, Check, ChevronDown, Hash, Layers } from 'lucide-react';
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
  SOCIAL_PLATFORMS,
  SOCIAL_POST_FORMAT_LABELS,
  SOCIAL_POST_STATUS_LABELS
} from '../../../shared/social-platforms';
import type {
  SocialAccountView,
  SocialPlatformId,
  SocialPostDetails,
  SocialPostFormat,
  SocialPostStatus
} from '../../../shared/types';
import { PlatformIcon } from './PlatformBadge';

interface SocialCampaignDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  accounts?: SocialAccountView[];
  defaultPlatforms?: SocialPlatformId[];
  initialTitle?: string;
  initialCaption?: string;
  initialHook?: string;
  initialDateVn?: string | null;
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
    details?: SocialPostDetails;
    perPlatformOverrides?: Partial<
      Record<SocialPlatformId, { captionDraft?: string; format?: SocialPostFormat }>
    >;
    sourceIdeaId?: string | null;
    pushToCalendar: boolean;
  }) => void;
}

export function SocialCampaignDialog({
  open,
  onOpenChange,
  accounts = [],
  defaultPlatforms,
  initialTitle = '',
  initialCaption = '',
  initialHook = '',
  initialDateVn = null,
  sourceIdeaId = null,
  submitting,
  onCreateCampaign
}: SocialCampaignDialogProps) {
  const todayVn = useTodayVn();
  const [title, setTitle] = useState(initialTitle);
  const [hook, setHook] = useState(initialHook);
  const [captionDraft, setCaptionDraft] = useState(initialCaption);
  const [selectedPlatforms, setSelectedPlatforms] = useState<SocialPlatformId[]>(
    defaultPlatforms && defaultPlatforms.length > 0 ? defaultPlatforms : ['youtube', 'tiktok', 'threads']
  );
  const [status, setStatus] = useState<SocialPostStatus>('scheduled');
  const [scheduledDateVn, setScheduledDateVn] = useState(initialDateVn || todayVn);
  const [scheduledTime, setScheduledTime] = useState('19:30');
  const [tagsRaw, setTagsRaw] = useState('');
  const [pushToCalendar, setPushToCalendar] = useState(true);
  const [overrides, setOverrides] = useState<
    Partial<Record<SocialPlatformId, { captionDraft: string; format: SocialPostFormat }>>
  >({});

  useEffect(() => {
    if (!open) return;
    setTitle(initialTitle);
    setHook(initialHook);
    setCaptionDraft(initialCaption);
    setSelectedPlatforms(
      defaultPlatforms && defaultPlatforms.length > 0
        ? defaultPlatforms
        : ['youtube', 'tiktok', 'threads']
    );
    setStatus('scheduled');
    setScheduledDateVn(initialDateVn || todayVn);
    setScheduledTime('19:30');
    setTagsRaw('');
    setPushToCalendar(true);
    setOverrides({});
  }, [open, initialTitle, initialCaption, initialHook, initialDateVn, defaultPlatforms, todayVn]);

  const availableHashtagSets = useMemo(() => {
    const sets: Array<{ id: string; name: string; tags: string; platformLabel: string }> = [];
    for (const acc of accounts) {
      if (!selectedPlatforms.includes(acc.platform)) continue;
      for (const hs of acc.extra.hashtagSets ?? []) {
        sets.push({
          id: `${acc.id}-${hs.id}`,
          name: hs.name,
          tags: hs.tags,
          platformLabel: SOCIAL_PLATFORMS[acc.platform].shortLabel
        });
      }
    }
    return sets.slice(0, 8);
  }, [accounts, selectedPlatforms]);

  const togglePlatform = (id: SocialPlatformId) => {
    setSelectedPlatforms((prev) =>
      prev.includes(id) ? prev.filter((p) => p !== id) : [...prev, id]
    );
  };

  const updateOverride = (
    plat: SocialPlatformId,
    patch: Partial<{ captionDraft: string; format: SocialPostFormat }>
  ) => {
    setOverrides((prev) => {
      const current = prev[plat] ?? {
        captionDraft: '',
        format: SOCIAL_PLATFORMS[plat].defaultFormat
      };
      return {
        ...prev,
        [plat]: { ...current, ...patch }
      };
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || selectedPlatforms.length === 0) return;
    const tags = tagsRaw
      .split(',')
      .map((s) => s.trim().replace(/^#/, ''))
      .filter(Boolean)
      .slice(0, 12);

    const perPlatformOverrides: Partial<
      Record<SocialPlatformId, { captionDraft?: string; format?: SocialPostFormat }>
    > = {};
    for (const plat of selectedPlatforms) {
      const ov = overrides[plat];
      if (!ov) continue;
      const customCaption = ov.captionDraft.trim();
      const customFormat =
        ov.format !== SOCIAL_PLATFORMS[plat].defaultFormat ? ov.format : undefined;
      if (customCaption || customFormat) {
        perPlatformOverrides[plat] = {
          ...(customCaption ? { captionDraft: customCaption } : {}),
          ...(customFormat ? { format: customFormat } : {})
        };
      }
    }

    onCreateCampaign({
      title: title.trim(),
      captionDraft: captionDraft.trim(),
      scheduledDateVn: scheduledDateVn || null,
      scheduledTime: scheduledTime || null,
      status,
      platforms: selectedPlatforms,
      tags,
      details: hook.trim() ? { hook: hook.trim() } : undefined,
      perPlatformOverrides:
        Object.keys(perPlatformOverrides).length > 0 ? perPlatformOverrides : undefined,
      sourceIdeaId,
      pushToCalendar: pushToCalendar && Boolean(scheduledDateVn)
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl max-h-[90dvh] overflow-y-auto bg-surface border border-border">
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

          <div className="space-y-1.5">
            <Label htmlFor="camp-hook" className="text-xs">
              Hook mở đầu 3 giây (tuỳ chọn)
            </Label>
            <Input
              id="camp-hook"
              maxLength={400}
              value={hook}
              onChange={(e) => setHook(e.target.value)}
              placeholder="VD: Đừng dùng 5 app rời rạc nữa — đây là 1 hub tự host của mình…"
              className="text-xs"
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <Label className="text-xs font-semibold">
                Chọn nền tảng phát hành ({selectedPlatforms.length}/10)
              </Label>
              <div className="flex items-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={() =>
                    setSelectedPlatforms(['youtube', 'tiktok', 'instagram', 'threads', 'facebook'])
                  }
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
                      'flex items-center justify-between gap-1.5 rounded-[6px] border px-2.5 min-h-10 sm:min-h-8 text-xs font-medium transition-colors cursor-pointer',
                      active
                        ? 'border-accent bg-accent-soft text-accent-soft-fg'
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
              <Label htmlFor="camp-status" className="text-xs">
                Trạng thái
              </Label>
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
              <Label htmlFor="camp-date" className="text-xs">
                Ngày dự kiến
              </Label>
              <Input
                id="camp-date"
                type="date"
                value={scheduledDateVn}
                onChange={(e) => setScheduledDateVn(e.target.value)}
                className="h-9 sm:h-8 font-mono text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="camp-time" className="text-xs">
                Giờ đăng
              </Label>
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
            <Label htmlFor="camp-caption" className="text-xs">
              Nháp Caption / Nội dung chung
            </Label>
            <Textarea
              id="camp-caption"
              rows={3}
              maxLength={5000}
              value={captionDraft}
              onChange={(e) => setCaptionDraft(e.target.value)}
              placeholder="Ghi nội dung chính, 3 ý cốt lõi hoặc link CTA…"
            />
            {availableHashtagSets.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                {availableHashtagSets.map((hs) => (
                  <button
                    key={hs.id}
                    type="button"
                    onClick={() =>
                      setCaptionDraft((prev) =>
                        prev.trim() ? `${prev.trim()}\n\n${hs.tags}` : hs.tags
                      )
                    }
                    className="inline-flex items-center gap-1 rounded-[4px] border border-border bg-bg px-2 py-0.5 text-[11px] text-ink-secondary hover:text-ink cursor-pointer"
                  >
                    <Hash className="size-3 text-ink-muted" aria-hidden="true" />
                    <span>
                      {hs.platformLabel}: {hs.name}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {selectedPlatforms.length > 1 && (
            <details className="group rounded-[8px] border border-border bg-bg/45">
              <summary className="flex items-center justify-between gap-2 px-3 py-2 text-xs font-medium text-ink-secondary hover:text-ink cursor-pointer list-none min-h-9">
                <span>
                  Tuỳ chỉnh Caption / Định dạng riêng từng nền tảng ({selectedPlatforms.length})
                </span>
                <ChevronDown
                  className="size-3.5 transition-transform duration-180 group-open:rotate-180"
                  aria-hidden="true"
                />
              </summary>
              <div className="border-t border-border divide-y divide-border">
                {selectedPlatforms.map((plat) => {
                  const meta = SOCIAL_PLATFORMS[plat];
                  const ov = overrides[plat] ?? {
                    captionDraft: '',
                    format: meta.defaultFormat
                  };
                  return (
                    <div key={plat} className="p-3 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink">
                          <PlatformIcon platform={plat} className="size-3.5" />
                          <span>{meta.label}</span>
                        </span>
                        <Select
                          aria-label={`Định dạng riêng cho ${meta.label}`}
                          selectSize="sm"
                          wrapperClassName="w-40"
                          value={ov.format}
                          onChange={(e) =>
                            updateOverride(plat, { format: e.target.value as SocialPostFormat })
                          }
                        >
                          {Object.entries(SOCIAL_POST_FORMAT_LABELS).map(([k, label]) => (
                            <option key={k} value={k}>
                              {label}
                            </option>
                          ))}
                        </Select>
                      </div>
                      <Textarea
                        aria-label={`Caption riêng cho ${meta.label}`}
                        rows={2}
                        maxLength={5000}
                        value={ov.captionDraft}
                        onChange={(e) => updateOverride(plat, { captionDraft: e.target.value })}
                        placeholder={`Để trống để dùng chung caption gốc cho ${meta.label}…`}
                        className="text-xs bg-surface"
                      />
                    </div>
                  );
                })}
              </div>
            </details>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="camp-tags" className="text-xs">
              Thẻ gắn nhanh (cách nhau bằng dấu phẩy)
            </Label>
            <Input
              id="camp-tags"
              value={tagsRaw}
              onChange={(e) => setTagsRaw(e.target.value)}
              placeholder="VD: dev, danang, lifeos"
            />
          </div>

          <label className="flex items-center justify-between gap-3 rounded-[8px] border border-border bg-bg/55 px-3 py-2.5 cursor-pointer">
            <span className="flex items-center gap-2 text-xs text-ink">
              <CalendarPlus className="size-4 text-accent shrink-0" aria-hidden="true" />
              <span>Tự tạo khung giờ đăng bài trên trang Lịch</span>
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
