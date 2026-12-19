import { startTransition, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import {
  AtSign,
  BookOpen,
  Camera,
  Clapperboard,
  Copy,
  Download,
  EyeOff,
  Film,
  Globe,
  ImagePlus,
  Link2,
  Loader2,
  MessageSquare,
  MoreHorizontal,
  Pencil,
  Pin,
  Play,
  Plus,
  Share2,
  Sparkles,
  Star,
  Tag,
  Trash2
} from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { triggerPreparedVideoDownload } from '@/lib/android-bridge';
import { cn } from '@/lib/cn';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { formatDdMmVn, getVnDateParts } from '../../../shared/date-vn';
import {
  SAVED_LINK_PLATFORM_LABEL,
  isDownloadableVideoLink,
  parseSocialLink,
  savedLinkHostLabel
} from '../../../shared/link-parse';
import { sanitizeHttpUrl } from '../../../shared/url-safety';
import type { SavedLink, SavedLinkList, SavedLinkPlatform } from '../../../shared/types';
import { CategoryPicker } from './CategoryPicker';

export type SavedLinkEditSection = 'details' | 'cover' | 'lists';

export const PLATFORM_TONE: Record<SavedLinkPlatform, string> = {
  youtube: 'bg-ev-terracotta-bg text-ev-terracotta-fg',
  facebook: 'bg-ev-cobalt-bg text-ev-cobalt-fg',
  tiktok: 'bg-ev-slate-bg text-ev-slate-fg',
  instagram: 'bg-ev-plum-bg text-ev-plum-fg',
  threads: 'bg-ev-slate-bg text-ev-slate-fg',
  x: 'bg-ev-slate-bg text-ev-slate-fg',
  reddit: 'bg-ev-amber-bg text-ev-amber-fg',
  pinterest: 'bg-ev-terracotta-bg text-ev-terracotta-fg',
  other: 'bg-ev-sage-bg text-ev-sage-fg'
};

const PLATFORM_BORDER_TONE: Record<SavedLinkPlatform, string> = {
  youtube: 'border-ev-terracotta-border/60',
  facebook: 'border-ev-cobalt-border/60',
  tiktok: 'border-ev-slate-border/60',
  instagram: 'border-ev-plum-border/60',
  threads: 'border-ev-slate-border/60',
  x: 'border-ev-slate-border/60',
  reddit: 'border-ev-amber-border/60',
  pinterest: 'border-ev-terracotta-border/60',
  other: 'border-ev-sage-border/60'
};

interface SavedLinkCardProps {
  link: SavedLink;
  lists: SavedLinkList[];
  highlighted: boolean;
  creatingCategory?: boolean;
  onOpened: (id: string) => void;
  onSelectCategory: (listId: string) => void;
  onToggleCategory: (link: SavedLink, listId: string) => void;
  onCreateAndAttachCategory: (link: SavedLink, name: string) => void;
  onToggleFavorite: (link: SavedLink) => void;
  onMarkUnread?: (link: SavedLink) => void;
  onOpenReader?: (link: SavedLink) => void;
  onEdit: (link: SavedLink, section: SavedLinkEditSection) => void;
  onDelete: (link: SavedLink) => void;
}

const MENU_ITEM =
  'w-full min-h-10 sm:min-h-8 px-2.5 rounded-md flex items-center gap-2 text-xs font-medium text-ink hover:bg-surface-2 cursor-pointer text-left';

function PlatformIcon({ platform, className }: { platform: SavedLinkPlatform; className?: string }) {
  if (platform === 'youtube') return <Play className={className} aria-hidden="true" />;
  if (platform === 'tiktok') return <Clapperboard className={className} aria-hidden="true" />;
  if (platform === 'facebook') return <Share2 className={className} aria-hidden="true" />;
  if (platform === 'instagram') return <Camera className={className} aria-hidden="true" />;
  if (platform === 'threads') return <AtSign className={className} aria-hidden="true" />;
  if (platform === 'x') return <MessageSquare className={className} aria-hidden="true" />;
  if (platform === 'reddit') return <MessageSquare className={className} aria-hidden="true" />;
  if (platform === 'pinterest') return <Pin className={className} aria-hidden="true" />;
  return <Globe className={className} aria-hidden="true" />;
}

function isAuthorDuplicateOfTitle(title: string, authorName: string | null): boolean {
  if (!authorName) return true;
  const clean = (s: string) =>
    s
      .trim()
      .toLowerCase()
      .replace(/\s+/g, ' ')
      .replace(/[….\s]+$/g, '');
  const t = clean(title);
  const a = clean(authorName);
  if (!a || a === t) return true;
  if (a.length >= 12 && (t.startsWith(a) || a.startsWith(t))) return true;
  if (t.length >= 20 && a.length >= 20 && t.slice(0, 20) === a.slice(0, 20)) return true;
  return false;
}

export function SavedLinkCard({
  link,
  lists,
  highlighted,
  creatingCategory = false,
  onOpened,
  onSelectCategory,
  onToggleCategory,
  onCreateAndAttachCategory,
  onToggleFavorite,
  onMarkUnread,
  onOpenReader,
  onEdit,
  onDelete
}: SavedLinkCardProps) {
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const [tagOpen, setTagOpen] = useState(false);
  const [imageBroken, setImageBroken] = useState(false);
  const [downloadingVideo, setDownloadingVideo] = useState(false);

  useEffect(() => {
    setImageBroken(false);
  }, [link.thumbnailUrl]);

  const platformLabel = SAVED_LINK_PLATFORM_LABEL[link.platform];
  const hostLabel = savedLinkHostLabel(link.url);
  const safeHref = sanitizeHttpUrl(link.url) ?? '#';
  const savedDate = formatDdMmVn(getVnDateParts(new Date(link.createdAt)).dateVn);
  const showImage = Boolean(link.thumbnailUrl) && !imageBroken;
  const isUnread = !link.lastOpenedAt;
  const isPortraitTiktok = link.platform === 'tiktok' && link.thumbnailSource !== 'manual';
  const canDownloadVideo = useMemo(
    () => isDownloadableVideoLink(parseSocialLink(link.url)),
    [link.url]
  );

  const handleDownloadVideo = async () => {
    if (downloadingVideo) return;
    setMenuOpen(false);
    setDownloadingVideo(true);
    try {
      const prepared = await api.prepareVideoDownload({
        url: link.url,
        savedLinkId: link.id,
        titleHint: link.title
      });
      triggerPreparedVideoDownload(prepared);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Chưa tải được video (.mp4) từ link này.');
    } finally {
      setDownloadingVideo(false);
    }
  };

  const assignedLists = useMemo(
    () => lists.filter((list) => link.listIds.includes(list.id)),
    [lists, link.listIds]
  );

  const copyLink = async () => {
    setMenuOpen(false);
    try {
      await navigator.clipboard.writeText(link.url);
      toast.success('Đã chép link.');
    } catch {
      toast.error('Trình duyệt không cho chép link.');
    }
  };

  const openEditor = (section: SavedLinkEditSection) => {
    setMenuOpen(false);
    onEdit(link, section);
  };

  const analyzeOnContent = () => {
    setMenuOpen(false);
    startTransition(() => {
      if (link.platform === 'youtube') {
        navigate(`/content?tab=youtube&analyzeUrl=${encodeURIComponent(link.url)}`);
      } else {
        const seed = `${link.title} (${link.url})`.slice(0, 360);
        navigate(`/content?tab=ideas&sourceText=${encodeURIComponent(seed)}`);
      }
    });
  };

  const searchOnMovies = () => {
    setMenuOpen(false);
    startTransition(() => {
      navigate(`/movies?lookup=${encodeURIComponent(link.title.slice(0, 120))}`);
    });
  };

  return (
    <article
      id={`saved-${link.id}`}
      className={cn(
        'flex w-full min-w-0 flex-col gap-2 rounded-xl transition-opacity',
        highlighted && 'ring-2 ring-accent ring-offset-4 ring-offset-bg'
      )}
    >
      {/* Stretched-link clickable upper block (strictly ONE <a href={link.url}> per card, zero nested buttons!) */}
      <div className="group relative flex flex-1 flex-col rounded-xl focus-within:ring-2 focus-within:ring-ring">
        <div className="relative aspect-video overflow-hidden rounded-xl bg-surface-2 shadow-[var(--shadow-card)] ring-1 ring-inset ring-black/10 dark:ring-white/12 transition-shadow duration-180 [@media(hover:hover)]:group-hover:shadow-[var(--shadow-card-hover)]">
          {showImage ? (
            isPortraitTiktok ? (
              <div className="relative size-full bg-surface-2 flex items-center justify-center overflow-hidden">
                <img
                  src={link.thumbnailUrl ?? undefined}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  referrerPolicy="no-referrer"
                  onError={() => setImageBroken(true)}
                  className="relative z-[1] h-full w-auto max-w-full object-contain transition-transform duration-180 group-hover:scale-[1.02] motion-reduce:transition-none motion-reduce:group-hover:scale-100"
                />
              </div>
            ) : (
              <img
                src={link.thumbnailUrl ?? undefined}
                alt=""
                loading="lazy"
                decoding="async"
                referrerPolicy="no-referrer"
                onError={() => setImageBroken(true)}
                className={cn(
                  'size-full object-cover transition-transform duration-180 group-hover:scale-[1.02] motion-reduce:transition-none motion-reduce:group-hover:scale-100',
                  link.platform === 'tiktok' ? 'object-top' : 'object-center'
                )}
              />
            )
          ) : (
            /* Editorial typographic cover for missing-thumbnail cards */
            <div
              className={cn(
                'relative flex size-full flex-col justify-between p-3 text-left',
                PLATFORM_TONE[link.platform]
              )}
              aria-hidden="true"
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-md border bg-surface/80 px-2 py-0.5 text-xs font-semibold text-ink',
                    PLATFORM_BORDER_TONE[link.platform]
                  )}
                >
                  <PlatformIcon platform={link.platform} className="size-3 shrink-0" />
                  <span>{platformLabel}</span>
                </span>
              </div>

              <div className="min-w-0 pr-20 space-y-0.5">
                <p className="font-display text-sm font-normal leading-snug line-clamp-2">
                  {link.authorName || platformLabel}
                </p>
                <p className="inline-flex items-center gap-1 font-mono text-xs opacity-80 truncate max-w-full">
                  <Link2 className="size-2.5 shrink-0" />
                  <span className="truncate">{hostLabel}</span>
                </p>
              </div>
            </div>
          )}

          {showImage && (
            <span className="pointer-events-none absolute bottom-2 left-2 z-[2] inline-flex items-center gap-1 rounded-md bg-black/72 px-2 py-0.5 text-xs font-medium leading-none text-white backdrop-blur-xs ring-1 ring-white/15">
              <PlatformIcon platform={link.platform} className="size-2.5 shrink-0" />
              <span>{platformLabel}</span>
            </span>
          )}

          {/* Quick cover paste button — z-20 sits above stretched link without nesting */}
          {!showImage && (
            <button
              type="button"
              onClick={() => onEdit(link, 'cover')}
              aria-label={`Dán ảnh bìa cho: ${link.title}`}
              className="absolute bottom-2 right-2 z-20 inline-flex min-h-9 sm:min-h-7 cursor-pointer items-center gap-1 rounded-md border border-border bg-surface/92 px-2 text-xs font-medium text-ink shadow-xs transition-colors hover:border-accent hover:text-accent"
            >
              <ImagePlus className="size-3 shrink-0" aria-hidden="true" />
              <span>Dán ảnh bìa</span>
            </button>
          )}
        </div>

        <div className="flex-1 space-y-0.5 px-0.5 pt-2">
          <h3 className="line-clamp-2 text-sm font-semibold tracking-[-0.015em] leading-snug text-ink [@media(hover:hover)]:group-hover:text-accent transition-colors">
            <a
              href={safeHref}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => onOpened(link.id)}
              aria-label={`Mở trên ${platformLabel}: ${link.title}`}
              className="after:absolute after:inset-0 after:z-10 outline-none focus-visible:underline"
            >
              {link.title}
            </a>
          </h3>
          {link.authorName && !isAuthorDuplicateOfTitle(link.title, link.authorName) && (
            <p className="truncate text-xs text-ink-muted">{link.authorName}</p>
          )}
          {link.note && <p className="line-clamp-1 text-xs text-ink-secondary">{link.note}</p>}
        </div>
      </div>

      {/* Category tags + Footer actions on clean unboxed plane */}
      <div className="flex flex-wrap items-center gap-1 px-0.5">
        {assignedLists.map((list) => (
          <button
            key={list.id}
            type="button"
            onClick={() => onSelectCategory(list.id)}
            title={`Lọc theo thể loại ${list.name}`}
            className="inline-flex max-w-full min-h-10 sm:min-h-8 cursor-pointer items-center rounded-md border border-border bg-surface-2 px-2 text-xs font-medium text-ink-secondary transition-colors hover:border-accent hover:bg-accent-soft hover:text-accent-soft-fg"
          >
            <span className="truncate">{list.name}</span>
          </button>
        ))}

        <Popover open={tagOpen} onOpenChange={setTagOpen}>
          <PopoverTrigger
            render={
              <button
                type="button"
                aria-label={
                  assignedLists.length > 0
                    ? `Chỉnh thể loại cho: ${link.title}`
                    : `Gắn thể loại cho: ${link.title}`
                }
                title="Gắn thể loại"
                className="inline-flex min-h-10 sm:min-h-8 cursor-pointer items-center gap-1 rounded-md border border-dashed border-border px-2 text-xs font-medium text-ink-muted transition-colors hover:border-accent hover:text-ink"
              >
                {assignedLists.length === 0 ? (
                  <>
                    <Tag className="size-3 shrink-0" aria-hidden="true" />
                    <span>Thể loại</span>
                  </>
                ) : (
                  <Plus className="size-3 shrink-0" aria-hidden="true" />
                )}
              </button>
            }
          />
          <PopoverContent
            className="w-64 space-y-2.5 p-3"
            align="start"
            role="group"
            aria-label="Gắn thể loại nhanh"
          >
            <p className="text-xs font-medium text-ink">Chọn thể loại</p>
            <CategoryPicker
              inputId={`saved-quick-cat-${link.id}`}
              lists={lists}
              selectedIds={link.listIds}
              creating={creatingCategory}
              compact
              onToggle={(listId) => onToggleCategory(link, listId)}
              onCreateAndSelect={(name) => onCreateAndAttachCategory(link, name)}
            />
          </PopoverContent>
        </Popover>
      </div>

      {/* Footer: Date + Unread dot + Favorite + Menu */}
      <div className="flex items-center justify-between gap-1 px-0.5">
        <span className="inline-flex items-center gap-1.5 font-mono text-xs tabular-nums text-ink-muted">
          {isUnread && (
            <>
              <span
                className="size-2 rounded-full bg-accent shrink-0"
                title="Chưa xem"
                aria-hidden="true"
              />
              <span className="sr-only">Chưa xem · </span>
            </>
          )}
          <span title="Ngày lưu">{savedDate}</span>
        </span>
        <div className="-mr-1.5 flex items-center">
          {onOpenReader && (
            <button
              type="button"
              onClick={() => onOpenReader(link)}
              aria-label={`Xem và ghi chú: ${link.title}`}
              title="Đọc nhanh & ghi chú tại chỗ"
              className="flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-md text-ink-muted hover:bg-surface-2 hover:text-accent sm:min-h-8 sm:min-w-8"
            >
              <BookOpen className="size-4" aria-hidden="true" />
            </button>
          )}
          {canDownloadVideo && (
            <button
              type="button"
              disabled={downloadingVideo}
              onClick={() => void handleDownloadVideo()}
              aria-label={`Tải video (.mp4): ${link.title}`}
              title="Tải video (.mp4)"
              className="flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-md text-ink-muted hover:bg-surface-2 hover:text-accent disabled:opacity-50 sm:min-h-8 sm:min-w-8"
            >
              {downloadingVideo ? (
                <Loader2 className="size-4 animate-spin text-accent" aria-hidden="true" />
              ) : (
                <Download className="size-4" aria-hidden="true" />
              )}
            </button>
          )}
          <button
            type="button"
            onClick={() => onToggleFavorite(link)}
            aria-pressed={link.isFavorite}
            aria-label={
              link.isFavorite ? `Bỏ yêu thích: ${link.title}` : `Yêu thích: ${link.title}`
            }
            title={link.isFavorite ? 'Bỏ yêu thích' : 'Yêu thích'}
            className={cn(
              'flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-md hover:bg-surface-2 sm:min-h-8 sm:min-w-8',
              link.isFavorite ? 'text-status-warning' : 'text-ink-muted hover:text-ink'
            )}
          >
            <Star className={cn('size-4', link.isFavorite && 'fill-current')} aria-hidden="true" />
          </button>
          <Popover open={menuOpen} onOpenChange={setMenuOpen}>
            <PopoverTrigger
              render={
                <button
                  type="button"
                  aria-label={`Tuỳ chọn: ${link.title}`}
                  title="Tuỳ chọn"
                  className="flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-md text-ink-muted hover:bg-surface-2 hover:text-ink sm:min-h-8 sm:min-w-8"
                >
                  <MoreHorizontal className="size-4" aria-hidden="true" />
                </button>
              }
            />
            <PopoverContent className="w-52 space-y-1 p-1.5" align="end">
              {onOpenReader && (
                <button
                  type="button"
                  className={MENU_ITEM}
                  onClick={() => {
                    setMenuOpen(false);
                    onOpenReader(link);
                  }}
                >
                  <BookOpen className="size-3.5 shrink-0 text-accent" aria-hidden="true" />
                  <span>Xem &amp; ghi chú tại chỗ</span>
                </button>
              )}
              {canDownloadVideo && (
                <button
                  type="button"
                  disabled={downloadingVideo}
                  className={MENU_ITEM}
                  onClick={() => void handleDownloadVideo()}
                >
                  {downloadingVideo ? (
                    <Loader2 className="size-3.5 shrink-0 animate-spin text-accent" aria-hidden="true" />
                  ) : (
                    <Download className="size-3.5 shrink-0 text-accent" aria-hidden="true" />
                  )}
                  <span>{downloadingVideo ? 'Đang chuẩn bị .mp4…' : 'Tải video (.mp4)'}</span>
                </button>
              )}
              <button type="button" className={MENU_ITEM} onClick={analyzeOnContent}>
                <Sparkles className="size-3.5 shrink-0 text-accent" aria-hidden="true" />
                <span>
                  {link.platform === 'youtube' ? 'Phân tích trên Nội dung' : 'Tạo dàn ý trên Nội dung'}
                </span>
              </button>
              <button type="button" className={MENU_ITEM} onClick={searchOnMovies}>
                <Film className="size-3.5 shrink-0 text-accent" aria-hidden="true" />
                <span>Thêm vào Tủ Phim</span>
              </button>
              {!isUnread && onMarkUnread && (
                <button
                  type="button"
                  className={MENU_ITEM}
                  onClick={() => {
                    setMenuOpen(false);
                    onMarkUnread(link);
                  }}
                >
                  <EyeOff className="size-3.5 shrink-0 text-ink-muted" aria-hidden="true" />
                  <span>Đánh dấu chưa xem</span>
                </button>
              )}
              <button type="button" className={MENU_ITEM} onClick={() => openEditor('details')}>
                <Pencil className="size-3.5 shrink-0 text-ink-muted" aria-hidden="true" />
                <span>Sửa tên, ghi chú</span>
              </button>
              <button type="button" className={MENU_ITEM} onClick={() => openEditor('cover')}>
                <ImagePlus className="size-3.5 shrink-0 text-ink-muted" aria-hidden="true" />
                <span>Đổi ảnh bìa</span>
              </button>
              <button type="button" className={MENU_ITEM} onClick={() => void copyLink()}>
                <Copy className="size-3.5 shrink-0 text-ink-muted" aria-hidden="true" />
                <span>Chép link</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onDelete(link);
                }}
                className="flex min-h-10 w-full cursor-pointer items-center gap-2 rounded-md px-2.5 text-left text-xs font-medium text-status-danger-fg hover:bg-status-danger-soft sm:min-h-8"
              >
                <Trash2 className="size-3.5 shrink-0" aria-hidden="true" />
                <span>Xoá</span>
              </button>
            </PopoverContent>
          </Popover>
        </div>
      </div>
    </article>
  );
}
