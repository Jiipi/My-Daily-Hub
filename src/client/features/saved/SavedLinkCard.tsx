import { useMemo, useState } from 'react';
import { Check, Copy, ImagePlus, MoreHorizontal, Pencil, Plus, Star, Tag, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/cn';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { formatDdMmVn, getVnDateParts } from '../../../shared/date-vn';
import { SAVED_LINK_PLATFORM_LABEL } from '../../../shared/link-parse';
import type { SavedLink, SavedLinkList, SavedLinkPlatform } from '../../../shared/types';
import { getUnusedSuggestedCategories } from './categories';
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
  lists: SavedLinkList[];
  highlighted: boolean;
  creatingCategory?: boolean;
  onSelectCategory: (listId: string) => void;
  onToggleCategory: (link: SavedLink, listId: string) => void;
  onCreateAndAttachCategory: (link: SavedLink, name: string) => void;
  onToggleFavorite: (link: SavedLink) => void;
  onEdit: (link: SavedLink, section: SavedLinkEditSection) => void;
  onDelete: (link: SavedLink) => void;
}

const MENU_ITEM =
  'w-full min-h-10 sm:min-h-8 px-2.5 rounded-md flex items-center gap-2 text-xs font-medium text-ink hover:bg-surface-2 cursor-pointer text-left';

export function SavedLinkCard({
  link,
  lists,
  highlighted,
  creatingCategory = false,
  onSelectCategory,
  onToggleCategory,
  onCreateAndAttachCategory,
  onToggleFavorite,
  onEdit,
  onDelete
}: SavedLinkCardProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [tagOpen, setTagOpen] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [imageBroken, setImageBroken] = useState(false);
  const platformLabel = SAVED_LINK_PLATFORM_LABEL[link.platform];
  const savedDate = formatDdMmVn(getVnDateParts(new Date(link.createdAt)).dateVn);
  const showImage = Boolean(link.thumbnailUrl) && !imageBroken;

  const assignedLists = useMemo(
    () => lists.filter((list) => link.listIds.includes(list.id)),
    [lists, link.listIds]
  );
  const unusedSuggestions = useMemo(() => getUnusedSuggestedCategories(lists), [lists]);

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

  const submitQuickCategory = () => {
    const name = newCategoryName.trim();
    if (!name || creatingCategory) return;
    const existing = lists.find((l) => l.name.toLowerCase() === name.toLowerCase());
    if (existing) {
      if (!link.listIds.includes(existing.id)) onToggleCategory(link, existing.id);
      setNewCategoryName('');
      return;
    }
    onCreateAndAttachCategory(link, name);
    setNewCategoryName('');
  };

  return (
    <article
      id={`saved-${link.id}`}
      className={cn(
        'flex w-full min-w-0 flex-col overflow-hidden rounded-xl border border-border bg-surface transition-shadow duration-200',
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

      <div className="flex flex-wrap items-center gap-1 px-2.5 pt-2 sm:px-3">
        {assignedLists.map((list) => (
          <button
            key={list.id}
            type="button"
            onClick={() => onSelectCategory(list.id)}
            title={`Lọc theo thể loại ${list.name}`}
            className="inline-flex max-w-full cursor-pointer items-center rounded-md border border-border bg-surface-2 px-1.5 py-0.5 text-[11px] font-medium text-ink-secondary transition-colors hover:border-accent hover:bg-accent-soft hover:text-accent-soft-fg"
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
                className={cn(
                  'inline-flex cursor-pointer items-center gap-1 rounded-md border border-dashed border-border px-1.5 py-0.5 text-[11px] font-medium text-ink-muted transition-colors hover:border-accent hover:text-ink',
                  assignedLists.length === 0 ? 'min-h-6' : 'min-h-6 px-1.5'
                )}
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
          <PopoverContent className="w-64 space-y-2.5 p-3" align="start" role="group" aria-label="Gắn thể loại nhanh">
            <p className="text-xs font-medium text-ink">Chọn thể loại</p>
            {lists.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {lists.map((list) => {
                  const active = link.listIds.includes(list.id);
                  return (
                    <button
                      key={list.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => onToggleCategory(link, list.id)}
                      className={cn(
                        'inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-md border px-2 text-xs font-medium transition-colors',
                        active
                          ? 'border-accent bg-accent-soft text-accent-soft-fg'
                          : 'border-border bg-surface text-ink-secondary hover:text-ink'
                      )}
                    >
                      {active && <Check className="size-3 shrink-0" aria-hidden="true" />}
                      <span className="max-w-36 truncate">{list.name}</span>
                    </button>
                  );
                })}
              </div>
            )}

            {unusedSuggestions.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-[11px] text-ink-muted">Gợi ý tạo nhanh</p>
                <div className="flex flex-wrap gap-1">
                  {unusedSuggestions.map((name) => (
                    <button
                      key={name}
                      type="button"
                      disabled={creatingCategory}
                      onClick={() => onCreateAndAttachCategory(link, name)}
                      className="inline-flex min-h-7 cursor-pointer items-center gap-0.5 rounded-md border border-dashed border-border bg-surface px-2 text-[11px] font-medium text-ink-secondary hover:border-accent hover:text-ink disabled:opacity-50"
                    >
                      <Plus className="size-3 shrink-0" aria-hidden="true" />
                      {name}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="flex gap-1.5 pt-0.5">
              <Label htmlFor={`saved-quick-cat-${link.id}`} className="sr-only">
                Tạo thể loại mới
              </Label>
              <Input
                id={`saved-quick-cat-${link.id}`}
                value={newCategoryName}
                maxLength={40}
                placeholder="Thể loại khác…"
                onChange={(e) => setNewCategoryName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    submitQuickCategory();
                  }
                }}
                className="h-8 text-xs"
              />
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-8 shrink-0 px-2.5 text-xs"
                disabled={!newCategoryName.trim() || creatingCategory}
                onClick={submitQuickCategory}
              >
                Thêm
              </Button>
            </div>
          </PopoverContent>
        </Popover>
      </div>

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
                <Tag className="size-3.5 shrink-0 text-ink-muted" aria-hidden="true" />
                <span>Gắn thể loại</span>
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
