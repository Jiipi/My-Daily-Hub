import React, { useEffect, useMemo, useState } from 'react';
import {
  CalendarPlus,
  Check,
  Clock,
  Copy,
  ExternalLink,
  Hash,
  ListChecks,
  Plus,
  Send,
  Trash2,
  X
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/cn';
import type { api } from '@/lib/api';
import {
  SOCIAL_PLATFORM_LIST,
  SOCIAL_PLATFORMS,
  SOCIAL_POST_FORMAT_LABELS,
  SOCIAL_POST_STATUS_LABELS
} from '../../../shared/social-platforms';
import { sanitizeHttpUrl } from '../../../shared/url-safety';
import type {
  SocialAccountView,
  SocialPlatformId,
  SocialPostChecklistItem,
  SocialPostFormat,
  SocialPostItem,
  SocialPostStatus
} from '../../../shared/types';
import { PlatformPill } from './PlatformBadge';

const PLATFORM_CAPTION_LIMITS: Record<SocialPlatformId, number> = {
  threads: 500,
  pinterest: 500,
  discord: 2000,
  tiktok: 2200,
  instagram: 2200,
  linkedin: 3000,
  github: 4000,
  youtube: 5000,
  facebook: 5000,
  reddit: 5000
};

export function computeEngagementRatePct(
  post: Pick<SocialPostItem, 'views' | 'likes' | 'comments' | 'shares'>
): number | null {
  if (!post.views || post.views <= 0) return null;
  const interactions = (post.likes || 0) + (post.comments || 0) + (post.shares || 0);
  return (interactions / post.views) * 100;
}

interface SocialPostDetailSheetProps {
  post: SocialPostItem | null;
  accounts: SocialAccountView[];
  hasDiscordWebhook: boolean;
  saving: boolean;
  pushingCalendar: boolean;
  notifyingDiscord: boolean;
  onClose: () => void;
  onSave: (id: string, payload: Parameters<typeof api.updateSocialPost>[1]) => void;
  onDelete: (id: string) => void;
  onPushCalendar: (id: string) => void;
  onNotifyDiscord: (id: string) => void;
}

export function SocialPostDetailSheet({
  post,
  accounts,
  hasDiscordWebhook,
  saving,
  pushingCalendar,
  notifyingDiscord,
  onClose,
  onSave,
  onDelete,
  onPushCalendar,
  onNotifyDiscord
}: SocialPostDetailSheetProps) {
  const [title, setTitle] = useState('');
  const [platform, setPlatform] = useState<SocialPlatformId>('youtube');
  const [accountId, setAccountId] = useState('');
  const [format, setFormat] = useState<SocialPostFormat>('video');
  const [status, setStatus] = useState<SocialPostStatus>('idea');
  const [scheduledDateVn, setScheduledDateVn] = useState('');
  const [scheduledTime, setScheduledTime] = useState('');
  const [postUrl, setPostUrl] = useState('');
  const [referenceUrl, setReferenceUrl] = useState('');
  const [hook, setHook] = useState('');
  const [scriptOutline, setScriptOutline] = useState('');
  const [captionDraft, setCaptionDraft] = useState('');
  const [tagsText, setTagsText] = useState('');
  const [notes, setNotes] = useState('');
  const [checklist, setChecklist] = useState<SocialPostChecklistItem[]>([]);
  const [newStepLabel, setNewStepLabel] = useState('');
  const [views, setViews] = useState('0');
  const [likes, setLikes] = useState('0');
  const [comments, setComments] = useState('0');
  const [shares, setShares] = useState('0');
  const [armedDelete, setArmedDelete] = useState(false);

  useEffect(() => {
    if (!post) return;
    setTitle(post.title);
    setPlatform(post.platform);
    setAccountId(post.accountId ?? '');
    setFormat(post.format);
    setStatus(post.status);
    setScheduledDateVn(post.scheduledDateVn ?? '');
    setScheduledTime(post.scheduledTime ?? '');
    setPostUrl(post.postUrl ?? '');
    setReferenceUrl(post.details?.referenceUrl ?? '');
    setHook(post.details?.hook ?? '');
    setScriptOutline(post.details?.scriptOutline ?? '');
    setCaptionDraft(post.captionDraft ?? '');
    setTagsText(post.tags.join(', '));
    setNotes(post.details?.notes ?? '');
    setChecklist(post.details?.checklist ?? []);
    setNewStepLabel('');
    setViews(String(post.views ?? 0));
    setLikes(String(post.likes ?? 0));
    setComments(String(post.comments ?? 0));
    setShares(String(post.shares ?? 0));
    setArmedDelete(false);
  }, [post]);

  const linkedAccount = useMemo(() => {
    if (accountId) {
      const exact = accounts.find((a) => a.id === accountId);
      if (exact) return exact;
    }
    return accounts.find((a) => a.platform === platform && a.status !== 'archived') ?? null;
  }, [accounts, accountId, platform]);

  const matchingAccounts = useMemo(
    () => accounts.filter((a) => a.platform === platform && a.status !== 'archived'),
    [accounts, platform]
  );

  if (!post) return null;

  const charLimit = PLATFORM_CAPTION_LIMITS[platform] ?? 2200;
  const captionLen = captionDraft.length;
  const captionOver = captionLen > charLimit;
  const bestTimes = linkedAccount?.extra.bestPostTimes ?? [];
  const hashtagSets = linkedAccount?.extra.hashtagSets ?? [];
  const ctaTemplate = linkedAccount?.extra.ctaTemplate ?? '';

  const toInt = (raw: string) => Math.max(0, Math.floor(Number(raw.replace(/[^\d]/g, '')) || 0));
  const liveEr = computeEngagementRatePct({
    views: toInt(views),
    likes: toInt(likes),
    comments: toInt(comments),
    shares: toInt(shares)
  });

  const doneCount = checklist.filter((c) => c.done).length;
  const safePostHref = sanitizeHttpUrl(postUrl);
  const safeRefHref = sanitizeHttpUrl(referenceUrl);

  const handleToggleChecklist = (stepId: string) => {
    setChecklist((prev) =>
      prev.map((item) => (item.id === stepId ? { ...item, done: !item.done } : item))
    );
  };

  const handleAddChecklistItem = () => {
    const label = newStepLabel.trim();
    if (!label) return;
    if (checklist.length >= 20) {
      toast.info('Tối đa 20 bước checklist cho mỗi bài.');
      return;
    }
    setChecklist((prev) => [
      ...prev,
      { id: `step-${Date.now().toString(36)}`, label: label.slice(0, 140), done: false }
    ]);
    setNewStepLabel('');
  };

  const handleRemoveChecklistItem = (stepId: string) => {
    setChecklist((prev) => prev.filter((item) => item.id !== stepId));
  };

  const appendToCaption = (snippet: string, label: string) => {
    const clean = snippet.trim();
    if (!clean) return;
    setCaptionDraft((prev) => (prev.trim() ? `${prev.trim()}\n\n${clean}` : clean));
    toast.success(`Đã chèn ${label} vào Caption.`);
  };

  const handleCopyCaption = async () => {
    if (!captionDraft.trim()) {
      toast.info('Caption đang trống.');
      return;
    }
    try {
      await navigator.clipboard.writeText(captionDraft.trim());
      toast.success('Đã sao chép Caption.');
    } catch {
      toast.error('Trình duyệt chặn copy tự động.');
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      toast.error('Tiêu đề bài đăng không được để trống.');
      return;
    }
    const cleanTags = tagsText
      .split(',')
      .map((t) => t.trim().replace(/^#/, '').slice(0, 32))
      .filter(Boolean)
      .slice(0, 15);

    onSave(post.id, {
      title: cleanTitle,
      platform,
      accountId: accountId || null,
      format,
      status,
      scheduledDateVn: scheduledDateVn || null,
      scheduledTime: scheduledTime.trim() || null,
      postUrl: postUrl.trim() || null,
      captionDraft: captionDraft.trim(),
      tags: cleanTags,
      details: {
        hook: hook.trim(),
        scriptOutline: scriptOutline.trim(),
        checklist,
        referenceUrl: referenceUrl.trim() || null,
        notes: notes.trim()
      },
      views: toInt(views),
      likes: toInt(likes),
      comments: toInt(comments),
      shares: toInt(shares)
    });
  };

  return (
    <Sheet open={Boolean(post)} onOpenChange={(o) => !o && onClose()}>
      <SheetContent
        side="right"
        className="w-full data-[side=right]:w-full data-[side=right]:sm:max-w-xl overflow-y-auto bg-surface p-5 space-y-5"
      >
        <SheetHeader className="p-0 pb-3 border-b border-border text-left space-y-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <PlatformPill platform={platform} size="xs" />
            <span className="rounded-[4px] border border-border bg-bg px-1.5 py-0.5 text-[11px] font-medium text-ink-secondary">
              {SOCIAL_POST_FORMAT_LABELS[format]}
            </span>
            {checklist.length > 0 && (
              <span className="inline-flex items-center gap-1 rounded-[4px] border border-border bg-bg px-1.5 py-0.5 font-mono text-[11px] tabular-nums text-ink-secondary">
                <ListChecks className="size-3" aria-hidden="true" />
                {doneCount}/{checklist.length}
              </span>
            )}
            {liveEr !== null && (
              <span className="rounded-[4px] border border-accent/35 bg-accent-soft px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-accent-soft-fg">
                ER {liveEr.toFixed(2)}%
              </span>
            )}
          </div>
          <SheetTitle className="font-display text-lg font-semibold leading-snug text-ink">
            Biên tập &amp; Sản xuất bài đăng
          </SheetTitle>
        </SheetHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Core Metadata */}
          <div className="space-y-1.5">
            <Label htmlFor="post-detail-title" className="text-xs">
              Tiêu đề bài đăng *
            </Label>
            <Input
              id="post-detail-title"
              required
              maxLength={180}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <Label htmlFor="post-detail-platform" className="text-xs">
                Nền tảng
              </Label>
              <Select
                id="post-detail-platform"
                value={platform}
                onChange={(e) => {
                  const nextPlat = e.target.value as SocialPlatformId;
                  setPlatform(nextPlat);
                  setFormat(SOCIAL_PLATFORMS[nextPlat].defaultFormat);
                  const firstMatch = accounts.find(
                    (a) => a.platform === nextPlat && a.status !== 'archived'
                  );
                  setAccountId(firstMatch?.id ?? '');
                }}
              >
                {SOCIAL_PLATFORM_LIST.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </Select>
            </div>

            <div className="space-y-1">
              <Label htmlFor="post-detail-account" className="text-xs">
                Kênh phát hành
              </Label>
              <Select
                id="post-detail-account"
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
              >
                <option value="">Tự động theo nền tảng</option>
                {matchingAccounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.displayName} {a.handle ? `(${a.handle})` : ''}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="space-y-1">
              <Label htmlFor="post-detail-format" className="text-xs">
                Định dạng
              </Label>
              <Select
                id="post-detail-format"
                selectSize="sm"
                value={format}
                onChange={(e) => setFormat(e.target.value as SocialPostFormat)}
              >
                {Object.entries(SOCIAL_POST_FORMAT_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </Select>
            </div>

            <div className="space-y-1">
              <Label htmlFor="post-detail-status" className="text-xs">
                Trạng thái
              </Label>
              <Select
                id="post-detail-status"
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
              <Label htmlFor="post-detail-date" className="text-xs">
                Ngày đăng
              </Label>
              <Input
                id="post-detail-date"
                type="date"
                value={scheduledDateVn}
                onChange={(e) => setScheduledDateVn(e.target.value)}
                className="h-8 font-mono text-xs"
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="post-detail-time" className="text-xs">
                Giờ đăng
              </Label>
              <Input
                id="post-detail-time"
                type="time"
                value={scheduledTime}
                onChange={(e) => setScheduledTime(e.target.value)}
                className="h-8 font-mono text-xs"
              />
            </div>
          </div>

          {bestTimes.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="inline-flex items-center gap-1 text-ink-muted">
                <Clock className="size-3" aria-hidden="true" />
                Giờ vàng kênh:
              </span>
              {bestTimes.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setScheduledTime(t)}
                  className={cn(
                    'rounded-[4px] border px-2 py-0.5 font-mono text-xs transition-colors cursor-pointer',
                    scheduledTime === t
                      ? 'border-accent bg-accent-soft text-accent-soft-fg font-semibold'
                      : 'border-border bg-bg text-ink-secondary hover:text-ink'
                  )}
                >
                  {t}
                </button>
              ))}
            </div>
          )}

          {/* Hook 3s & Script Outline */}
          <div className="rounded-[8px] border border-border bg-bg/50 p-3.5 space-y-3">
            <div className="space-y-1">
              <Label htmlFor="post-detail-hook" className="text-xs">
                Hook 3 giây đầu / Câu mở màn
              </Label>
              <Input
                id="post-detail-hook"
                maxLength={400}
                value={hook}
                onChange={(e) => setHook(e.target.value)}
                placeholder="VD: Sai lầm khiến 80% người mới mất 3 tháng mà chưa xong sản phẩm..."
                className="bg-surface text-xs"
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="post-detail-script" className="text-xs">
                Dàn ý / Kịch bản chi tiết
              </Label>
              <Textarea
                id="post-detail-script"
                rows={4}
                maxLength={4000}
                value={scriptOutline}
                onChange={(e) => setScriptOutline(e.target.value)}
                placeholder={'1. Vấn đề thực tế...\n2. Giải pháp từng bước...\n3. Kết quả & CTA...'}
                className="bg-surface text-xs leading-relaxed"
              />
            </div>
          </div>

          {/* Caption + Character Limit + 1-tap Kit Insert */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="post-detail-caption" className="text-xs">
                Caption phát hành
              </Label>
              <div className="flex items-center gap-2">
                <span
                  className={cn(
                    'font-mono text-xs tabular-nums',
                    captionOver
                      ? 'text-status-danger-fg font-semibold'
                      : captionLen > charLimit * 0.85
                        ? 'text-status-warning-fg'
                        : 'text-ink-muted'
                  )}
                >
                  {captionLen}/{charLimit}
                </span>
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  onClick={() => void handleCopyCaption()}
                >
                  <Copy className="size-3" aria-hidden="true" />
                  <span>Copy</span>
                </Button>
              </div>
            </div>
            <Textarea
              id="post-detail-caption"
              rows={4}
              maxLength={5000}
              value={captionDraft}
              onChange={(e) => setCaptionDraft(e.target.value)}
              placeholder="Nội dung caption hoàn chỉnh kèm hashtag & CTA…"
              className="text-xs leading-relaxed"
            />

            {(hashtagSets.length > 0 || ctaTemplate) && (
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                {hashtagSets.map((hs) => (
                  <button
                    key={hs.id}
                    type="button"
                    onClick={() => appendToCaption(hs.tags, `bộ #${hs.name}`)}
                    className="inline-flex items-center gap-1 rounded-[4px] border border-border bg-bg px-2 py-1 text-xs text-ink-secondary hover:text-ink hover:border-border-strong cursor-pointer transition-colors"
                  >
                    <Hash className="size-3 text-ink-muted" aria-hidden="true" />
                    <span>+ {hs.name}</span>
                  </button>
                ))}
                {ctaTemplate && (
                  <button
                    type="button"
                    onClick={() => appendToCaption(ctaTemplate, 'mẫu CTA')}
                    className="inline-flex items-center gap-1 rounded-[4px] border border-border bg-bg px-2 py-1 text-xs text-ink-secondary hover:text-ink hover:border-border-strong cursor-pointer transition-colors"
                  >
                    <Plus className="size-3 text-ink-muted" aria-hidden="true" />
                    <span>+ Chèn CTA kênh</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Production Checklist */}
          <div className="rounded-[8px] border border-border bg-bg/50 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-ink inline-flex items-center gap-1.5">
                <ListChecks className="size-3.5 text-ink-secondary" aria-hidden="true" />
                <span>Checklist sản xuất</span>
              </span>
              <span className="font-mono text-xs tabular-nums text-ink-muted">
                {doneCount}/{checklist.length} hoàn thành
              </span>
            </div>

            {checklist.length > 0 && (
              <div className="divide-y divide-border rounded-[6px] border border-border bg-surface">
                {checklist.map((step) => (
                  <div key={step.id} className="flex items-center justify-between gap-2 px-2.5 py-2">
                    <label className="flex items-center gap-2 min-w-0 flex-1 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={step.done}
                        onChange={() => handleToggleChecklist(step.id)}
                        className="size-4 rounded border-border-strong accent-[var(--accent)] cursor-pointer shrink-0"
                      />
                      <span
                        className={cn(
                          'text-xs leading-snug',
                          step.done ? 'line-through text-ink-muted' : 'text-ink'
                        )}
                      >
                        {step.label}
                      </span>
                    </label>
                    <button
                      type="button"
                      aria-label={`Xoá bước ${step.label}`}
                      onClick={() => handleRemoveChecklistItem(step.id)}
                      className="inline-flex size-6 items-center justify-center rounded-[4px] text-ink-muted hover:text-status-danger-fg hover:bg-status-danger-soft cursor-pointer shrink-0"
                    >
                      <X className="size-3.5" aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="flex items-center gap-2">
              <Input
                aria-label="Thêm bước checklist"
                value={newStepLabel}
                onChange={(e) => setNewStepLabel(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddChecklistItem();
                  }
                }}
                placeholder="VD: Thiết kế thumbnail, chèn phụ đề…"
                className="h-8 text-xs bg-surface"
              />
              <Button
                type="button"
                size="xs"
                variant="outline"
                disabled={!newStepLabel.trim()}
                onClick={handleAddChecklistItem}
                className="h-8 shrink-0"
              >
                <Plus className="size-3.5" aria-hidden="true" />
                <span>Thêm</span>
              </Button>
            </div>
          </div>

          {/* Links & Tags */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <Label htmlFor="post-detail-url" className="text-xs">
                  Link bài đã đăng (tự kéo ảnh bìa)
                </Label>
                {safePostHref && (
                  <a
                    href={safePostHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs text-accent hover:underline inline-flex items-center gap-0.5"
                  >
                    Mở <ExternalLink className="size-3" aria-hidden="true" />
                  </a>
                )}
              </div>
              <Input
                id="post-detail-url"
                value={postUrl}
                onChange={(e) => setPostUrl(e.target.value)}
                placeholder="https://youtube.com/..., tiktok.com/..."
                className="h-8 text-xs"
              />
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <Label htmlFor="post-detail-ref" className="text-xs">
                  Link tham khảo / Nguồn gốc
                </Label>
                {safeRefHref && (
                  <a
                    href={safeRefHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs text-accent hover:underline inline-flex items-center gap-0.5"
                  >
                    Mở <ExternalLink className="size-3" aria-hidden="true" />
                  </a>
                )}
              </div>
              <Input
                id="post-detail-ref"
                value={referenceUrl}
                onChange={(e) => setReferenceUrl(e.target.value)}
                placeholder="https://..."
                className="h-8 text-xs"
              />
            </div>
          </div>

          <div className="space-y-1">
            <Label htmlFor="post-detail-tags" className="text-xs">
              Thẻ phân loại (cách nhau bằng dấu phẩy)
            </Label>
            <Input
              id="post-detail-tags"
              value={tagsText}
              onChange={(e) => setTagsText(e.target.value)}
              placeholder="VD: coding, tutorial, danang"
              className="h-8 text-xs"
            />
          </div>

          {/* 4 Engagement Metrics + Live ER% */}
          <div className="rounded-[8px] border border-border bg-bg/50 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-ink">Hiệu quả sau khi đăng</span>
              <span className="font-mono text-xs font-semibold tabular-nums text-ink-secondary">
                Tỷ lệ tương tác (ER):{' '}
                <strong className="text-accent">
                  {liveEr !== null ? `${liveEr.toFixed(2)}%` : '—'}
                </strong>
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <div className="space-y-1">
                <Label htmlFor="post-detail-views" className="text-[11px] text-ink-muted">
                  Lượt xem
                </Label>
                <Input
                  id="post-detail-views"
                  inputMode="numeric"
                  value={views}
                  onChange={(e) => setViews(e.target.value)}
                  className="h-8 font-mono text-xs bg-surface tabular-nums"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="post-detail-likes" className="text-[11px] text-ink-muted">
                  Lượt thích
                </Label>
                <Input
                  id="post-detail-likes"
                  inputMode="numeric"
                  value={likes}
                  onChange={(e) => setLikes(e.target.value)}
                  className="h-8 font-mono text-xs bg-surface tabular-nums"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="post-detail-comments" className="text-[11px] text-ink-muted">
                  Bình luận
                </Label>
                <Input
                  id="post-detail-comments"
                  inputMode="numeric"
                  value={comments}
                  onChange={(e) => setComments(e.target.value)}
                  className="h-8 font-mono text-xs bg-surface tabular-nums"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="post-detail-shares" className="text-[11px] text-ink-muted">
                  Chia sẻ / Lưu
                </Label>
                <Input
                  id="post-detail-shares"
                  inputMode="numeric"
                  value={shares}
                  onChange={(e) => setShares(e.target.value)}
                  className="h-8 font-mono text-xs bg-surface tabular-nums"
                />
              </div>
            </div>

            <div className="space-y-1 pt-1">
              <Label htmlFor="post-detail-notes" className="text-xs">
                Ghi chú rút kinh nghiệm (Post-mortem)
              </Label>
              <Textarea
                id="post-detail-notes"
                rows={2}
                maxLength={2000}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="VD: Hook câu hỏi giữ chân tốt 68%, lần sau rút gọn đoạn intro…"
                className="bg-surface text-xs"
              />
            </div>
          </div>

          {/* Quick Distribution & Footer Actions */}
          <div className="pt-2 border-t border-border flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {!post.calendarEventId && (
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  disabled={pushingCalendar}
                  onClick={() => onPushCalendar(post.id)}
                >
                  <CalendarPlus className="size-3.5" aria-hidden="true" />
                  <span>Đẩy Lịch</span>
                </Button>
              )}
              {hasDiscordWebhook && (
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  disabled={notifyingDiscord}
                  onClick={() => onNotifyDiscord(post.id)}
                >
                  <Send className="size-3.5 text-accent" aria-hidden="true" />
                  <span>Bắn Discord</span>
                </Button>
              )}
              <Button
                type="button"
                size="xs"
                variant={armedDelete ? 'destructive' : 'ghost'}
                onClick={() => {
                  if (armedDelete) {
                    onDelete(post.id);
                    onClose();
                  } else {
                    setArmedDelete(true);
                  }
                }}
                className={!armedDelete ? 'text-status-danger-fg hover:bg-status-danger-soft' : undefined}
              >
                <Trash2 className="size-3.5" aria-hidden="true" />
                <span>{armedDelete ? 'Xác nhận xoá?' : 'Xoá bài'}</span>
              </Button>
            </div>

            <div className="flex items-center gap-2">
              <Button type="button" size="sm" variant="outline" onClick={onClose}>
                Đóng
              </Button>
              <Button type="submit" size="sm" disabled={saving || !title.trim()}>
                <Check className="size-3.5" aria-hidden="true" />
                <span>{saving ? 'Đang lưu…' : 'Lưu thay đổi'}</span>
              </Button>
            </div>
          </div>
        </form>
      </SheetContent>
    </Sheet>
  );
}
