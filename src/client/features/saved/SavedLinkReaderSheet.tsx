import { startTransition, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import {
  Check,
  CheckSquare,
  ExternalLink,
  Loader2,
  Save,
  Sparkles
} from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';
import { useTodayVn } from '@/lib/use-today-vn';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle
} from '@/components/ui/sheet';
import { Textarea } from '@/components/ui/textarea';
import { formatDdMmVn, isoToDateVn } from '../../../shared/date-vn';
import {
  SAVED_LINK_PLATFORM_LABEL,
  savedLinkHostLabel
} from '../../../shared/link-parse';
import { sanitizeHttpUrl } from '../../../shared/url-safety';
import type { SavedLink } from '../../../shared/types';
import { PLATFORM_TONE } from './SavedLinkCard';
import { useUpdateSavedLink } from './queries';

function extractYouTubeVideoId(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.replace(/^www\./, '').toLowerCase();
    let candidate: string | null = null;
    if (host === 'youtu.be') {
      candidate = parsed.pathname.split('/').filter(Boolean)[0] ?? null;
    } else if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'music.youtube.com') {
      if (parsed.pathname === '/watch') {
        candidate = parsed.searchParams.get('v');
      } else {
        const parts = parsed.pathname.split('/').filter(Boolean);
        if (parts[0] === 'shorts' || parts[0] === 'embed' || parts[0] === 'live') {
          candidate = parts[1] ?? null;
        }
      }
    }
    if (candidate && /^[A-Za-z0-9_-]{11}$/.test(candidate)) {
      return candidate;
    }
    return null;
  } catch {
    return null;
  }
}

interface SavedLinkReaderSheetProps {
  link: SavedLink | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function SavedLinkReaderSheet({ link, open, onOpenChange }: SavedLinkReaderSheetProps) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const todayVn = useTodayVn();
  const updateLink = useUpdateSavedLink();

  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(max-width: 639px)').matches : false
  );
  const [noteDraft, setNoteDraft] = useState('');
  const [savedNotice, setSavedNotice] = useState(false);
  const [creatingTask, setCreatingTask] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(max-width: 639px)');
    const sync = () => setIsMobile(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  useEffect(() => {
    if (!link || !open) return;
    setNoteDraft(link.note ?? '');
    setSavedNotice(false);
  }, [link, open]);

  const youtubeId = useMemo(
    () => (link && link.platform === 'youtube' ? extractYouTubeVideoId(link.url) : null),
    [link]
  );

  if (!link) return null;

  const safeHref = sanitizeHttpUrl(link.url) ?? '#';
  const hostLabel = savedLinkHostLabel(link.url);
  const savedDate = formatDdMmVn(isoToDateVn(link.createdAt));
  const noteChanged = noteDraft.trim() !== (link.note ?? '').trim();

  const handleSaveNote = () => {
    const trimmed = noteDraft.trim();
    updateLink.mutate(
      { id: link.id, patch: { note: trimmed ? trimmed.slice(0, 2000) : null } },
      {
        onSuccess: () => {
          setSavedNotice(true);
          toast.success('Đã lưu ghi chú.');
          window.setTimeout(() => setSavedNotice(false), 2200);
        }
      }
    );
  };

  const handleBridgeToContent = () => {
    onOpenChange(false);
    startTransition(() => {
      if (link.platform === 'youtube') {
        navigate(`/content?tab=youtube&analyzeUrl=${encodeURIComponent(link.url)}`);
      } else {
        const notePart = noteDraft.trim() ? ` — Ghi chú: ${noteDraft.trim()}` : '';
        const seed = `${link.title}${notePart} (${link.url})`.slice(0, 380);
        navigate(`/content?tab=ideas&sourceText=${encodeURIComponent(seed)}`);
      }
    });
  };

  const handleCreateActionTask = async () => {
    if (creatingTask) return;
    setCreatingTask(true);
    try {
      const title = `Áp dụng: ${link.title}`.slice(0, 200);
      const notes = [link.url, noteDraft.trim()].filter(Boolean).join('\n\n').slice(0, 4000);
      await api.createTask({
        title,
        notes,
        dueDateVn: todayVn,
        priority: 1
      });
      void queryClient.invalidateQueries({ queryKey: ['tasks'] });
      void queryClient.invalidateQueries({ queryKey: ['briefing'] });
      toast.success(`Đã tạo việc "${title}" cho hôm nay`, {
        action: {
          label: 'Mở Việc',
          onClick: () => startTransition(() => navigate('/tasks'))
        }
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể tạo việc từ bài đã lưu.');
    } finally {
      setCreatingTask(false);
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side={isMobile ? 'bottom' : 'right'}
        className={cn(
          'bg-surface text-ink border-border p-0 flex flex-col overflow-hidden',
          isMobile ? 'max-h-[90dvh] rounded-t-xl' : 'w-[min(560px,95vw)] sm:max-w-[560px]'
        )}
      >
        <SheetHeader className="border-b border-border px-5 py-4 space-y-1.5 shrink-0">
          <div className="flex flex-wrap items-center gap-1.5 pr-7">
            <Badge
              className={cn(
                'border-transparent text-xs font-medium',
                PLATFORM_TONE[link.platform]
              )}
            >
              {SAVED_LINK_PLATFORM_LABEL[link.platform]}
            </Badge>
            <span className="font-mono text-xs text-ink-muted tabular-nums">
              {hostLabel} · Lưu {savedDate}
            </span>
          </div>
          <SheetTitle className="font-display text-xl font-normal text-ink leading-snug text-balance pr-6">
            {link.title}
          </SheetTitle>
          {link.authorName && (
            <SheetDescription className="text-xs text-ink-secondary">
              Tác giả: {link.authorName}
            </SheetDescription>
          )}
        </SheetHeader>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
          {/* Media preview / Inline YouTube player */}
          {youtubeId ? (
            <div className="relative aspect-video w-full overflow-hidden rounded-lg bg-surface-2 ring-1 ring-inset ring-black/8 dark:ring-white/10">
              <iframe
                src={`https://www.youtube-nocookie.com/embed/${youtubeId}?rel=0`}
                title={link.title}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
                className="size-full border-0"
              />
            </div>
          ) : (
            <div className="rounded-lg border border-border surface-editorial overflow-hidden">
              {link.thumbnailUrl && (
                <div className="relative aspect-video w-full bg-surface-2 overflow-hidden ring-1 ring-inset ring-black/8 dark:ring-white/10">
                  <img
                    src={link.thumbnailUrl}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="size-full object-cover"
                  />
                </div>
              )}
              <div className="p-3.5 flex items-center justify-between gap-3">
                <p className="text-xs text-ink-secondary line-clamp-2 min-w-0 flex-1 break-all font-mono">
                  {link.url}
                </p>
                <a
                  href={safeHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-border bg-surface px-3 text-xs font-medium text-ink hover:border-accent hover:text-accent transition-colors shrink-0"
                >
                  <ExternalLink className="size-3.5" aria-hidden="true" />
                  <span>Mở bản gốc</span>
                </a>
              </div>
            </div>
          )}

          {/* Scratchpad Notes */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="saved-reader-note" className="text-xs font-semibold text-ink">
                Ghi chú &amp; Ý rút ra (Scratchpad)
              </Label>
              <span className="font-mono text-xs tabular-nums text-ink-muted">
                {noteDraft.length}/2000
              </span>
            </div>
            <Textarea
              id="saved-reader-note"
              rows={5}
              maxLength={2000}
              value={noteDraft}
              onChange={(e) => {
                setNoteDraft(e.target.value);
                setSavedNotice(false);
              }}
              placeholder="Ghi nhanh hook hay, timestamp quan trọng, hoặc bước cần thử lại…"
              className="bg-bg text-sm leading-relaxed"
            />
            <div className="flex items-center justify-between gap-2">
              <a
                href={safeHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs font-medium text-ink-secondary hover:text-accent transition-colors"
              >
                <ExternalLink className="size-3.5" aria-hidden="true" />
                <span>Mở trên {SAVED_LINK_PLATFORM_LABEL[link.platform]}</span>
              </a>
              <Button
                type="button"
                size="sm"
                variant={noteChanged ? 'default' : 'outline'}
                disabled={!noteChanged || updateLink.isPending}
                onClick={handleSaveNote}
                className="min-h-9"
              >
                {updateLink.isPending ? (
                  <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                ) : savedNotice ? (
                  <Check className="size-3.5 text-status-success" aria-hidden="true" />
                ) : (
                  <Save className="size-3.5" aria-hidden="true" />
                )}
                <span>{savedNotice ? 'Đã lưu' : 'Lưu ghi chú'}</span>
              </Button>
            </div>
          </div>

          {/* Cross-module Action Bridges */}
          <div className="rounded-lg border border-border bg-surface-2/45 p-3.5 space-y-2.5">
            <p className="text-xs font-semibold uppercase tracking-[0.06em] text-ink-muted">
              Biến nội dung thành hành động
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleBridgeToContent}
                className="min-h-10 bg-surface justify-start"
              >
                <Sparkles className="size-4 text-accent shrink-0" aria-hidden="true" />
                <span>
                  {link.platform === 'youtube' ? 'Phân tích Hook (/content)' : 'Tạo dàn ý Video'}
                </span>
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={creatingTask}
                onClick={() => void handleCreateActionTask()}
                className="min-h-10 bg-surface justify-start"
              >
                {creatingTask ? (
                  <Loader2 className="size-4 animate-spin shrink-0" aria-hidden="true" />
                ) : (
                  <CheckSquare className="size-4 text-accent shrink-0" aria-hidden="true" />
                )}
                <span>Tạo Việc hành động</span>
              </Button>
            </div>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
