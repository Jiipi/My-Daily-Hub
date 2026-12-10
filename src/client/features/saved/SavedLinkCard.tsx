import { useState } from 'react';
import { Copy, ImagePlus, ListPlus, MoreHorizontal, Pencil, Star, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/cn';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { formatDdMmVn, getVnDateParts } from '../../../shared/date-vn';
import { SAVED_LINK_PLATFORM_LABEL } from '../../../shared/link-parse';
import type { SavedLink, SavedLinkPlatform } from '../../../shared/types';
import { markSavedLinkOpened } from './queries';

export type SavedLinkEditSection = 'details' | 'cover' | 'lists';

export const PLATFORM_TONE: Record<SavedLinkPlatform, string> = {
  youtube: 'bg-ev-terracotta-bg text-ev-terracotta-fg',
  facebook: 'bg-ev-cobalt-bg text-ev-cobalt-fg',
  tiktok: 'bg-ev-slate-bg text-ev-slate-fg',
  other: 'bg-ev-sage-bg text-ev-sage-fg'
};

interface SavedLinkCardProps {
  link: SavedLink;
  highlighted: boolean;
  onToggleFavorite: (link: SavedLink) => void;
  onEdit: (link: SavedLink, section: SavedLinkEditSection) => void;
  onDelete: (link: SavedLink) => void;
}

const MENU_ITEM =
  'w-full min-h-10 sm:min-h-8 px-2.5 rounded-md flex items-center gap-2 text-xs font-medium text-ink hover:bg-surface-2 cursor-pointer text-left';

export function SavedLinkCard({ link, highlighted, onToggleFavorite, onEdit, onDelete }: SavedLinkCardProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [imageBroken, setImageBroken] = useState(false);
  const platformLabel = SAVED_LINK_PLATFORM_LABEL[link.platform];
  const savedDate = formatDdMmVn(getVnDateParts(new Date(link.createdAt)).dateVn);
  const showImage = Boolean(link.thumbnailUrl) && !imageBroken;

  const copyLink = async () => {
    setMenuOpen(false);
    try {
      await navigator.clipboard.writeText(link.url);
      toast.success('Đã chép link.');
    } catch {
      toast.error('Trình duyệt không cho chép. Hãy mở bài rồi chép từ thanh địa chỉ.');
    }
  };

  const openEditor = (section: SavedLinkEditSection) => {
    setMenuOpen(false);
    onEdit(link, section);
  };

  return (
    <article
      id={`saved-${link.id}`}
      className={cn(
        'flex w-full flex-col overflow-hidden rounded-xl border border-border bg-surface transition-shadow duration-200',
        highlighted && 'ring-2 ring-accent ring-offset-2 ring-offset-bg'
      )}
    >
      <a
        href={link.url}
        target="_blank"
        rel="noopener noreferrer"
        onClick={() => markSavedLinkOpened(link.id)}
        className="group flex flex-1 flex-col rounded-t-xl outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
        aria-label={`Mở trên ${platformLabel}: ${link.title}`}
      >
        <div className="relative aspect-video overflow-hidden bg-surface-2">
          {showImage ? (
            <img
              src={link.thumbnailUrl ?? undefined}
              alt=""
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer"
              onError={() => setImageBroken(true)}
              className={cn(
                'size-full object-cover transition-transform duration-200 group-hover:scale-[1.02] motion-reduce:transition-none motion-reduce:group-hover:scale-100',
                link.platform === 'tiktok' ? 'object-top' : 'object-center'
              )}
            />
          ) : (
            <div
              className={cn('flex size-full items-center justify-center px-3 text-center', PLATFORM_TONE[link.platform])}
              aria-hidden="true"
            >
              <span className="font-display text-lg font-semibold leading-tight">{platformLabel}</span>
            </div>
          )}
          {showImage && (
            <span
              className={cn(
                'absolute bottom-1.5 left-1.5 rounded px-1.5 py-0.5 text-[11px] font-medium leading-none',
                PLATFORM_TONE[link.platform]
              )}
            >
              {platformLabel}
            </span>
          )}
        </div>
        <div className="flex-1 space-y-1 px-2.5 pt-2.5 sm:px-3 sm:pt-3">
          <h3 className="line-clamp-2 text-sm font-medium leading-snug text-ink group-hover:text-accent">
            {link.title}
          </h3>
          {link.authorName && <p className="truncate text-xs text-ink-muted">{link.authorName}</p>}
          {link.note && <p className="line-clamp-1 text-xs text-ink-secondary">{link.note}</p>}
        </div>
      </a>

      <div className="flex items-center justify-between gap-1 px-2.5 pb-1 sm:px-3">
        <span className="font-mono text-[11px] tabular-nums text-ink-muted" title="Ngày lưu">
          {savedDate}
        </span>
        <div className="-mr-1.5 flex items-center">
          <button
            type="button"
            onClick={() => onToggleFavorite(link)}
            aria-pressed={link.isFavorite}
            aria-label={link.isFavorite ? `Bỏ yêu thích: ${link.title}` : `Yêu thích: ${link.title}`}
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
            <PopoverContent className="w-48 space-y-1 p-1.5" align="end">
              <button type="button" className={MENU_ITEM} onClick={() => openEditor('details')}>
                <Pencil className="size-3.5 shrink-0 text-ink-muted" aria-hidden="true" />
                <span>Sửa tên, ghi chú</span>
              </button>
              <button type="button" className={MENU_ITEM} onClick={() => openEditor('cover')}>
                <ImagePlus className="size-3.5 shrink-0 text-ink-muted" aria-hidden="true" />
                <span>Đổi ảnh bìa</span>
              </button>
              <button type="button" className={MENU_ITEM} onClick={() => openEditor('lists')}>
                <ListPlus className="size-3.5 shrink-0 text-ink-muted" aria-hidden="true" />
                <span>Thêm vào danh sách</span>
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
