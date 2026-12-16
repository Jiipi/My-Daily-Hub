import { useEffect, useMemo, useRef, useState, type ClipboardEvent, type FormEvent } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import {
  ClipboardPaste,
  HelpCircle,
  Link2,
  Loader2,
  Pencil,
  Plus,
  Search,
  Star,
  Tag,
  Trash2,
  X
} from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/cn';
import { normalizeVietnameseSearch } from '@/lib/platform';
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
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/ui/state-blocks';
import { parseSocialLink } from '../../../shared/link-parse';
import type { SavedLink, SavedLinkList, SavedLinkPlatform } from '../../../shared/types';
import { BookmarkletCard } from './BookmarkletCard';
import { getUnusedSuggestedCategories } from './categories';
import { announceSavedLink } from './feedback';
import { SavedLinkCard, type SavedLinkEditSection } from './SavedLinkCard';
import { SavedLinkEditDialog } from './SavedLinkEditDialog';
import {
  useCreateSavedLink,
  useCreateSavedLinkList,
  useDeleteSavedLink,
  useDeleteSavedLinkList,
  useMarkSavedLinkOpened,
  useRenameSavedLinkList,
  useSavedLinks,
  useUpdateSavedLink
} from './queries';

type PlatformFilter = 'all' | SavedLinkPlatform;

const UNCATEGORIZED_FILTER = '__uncategorized__';

const BASE_PLATFORM_FILTERS: Array<{ id: PlatformFilter; label: string }> = [
  { id: 'all', label: 'Tất cả' },
  { id: 'youtube', label: 'YouTube' },
  { id: 'facebook', label: 'Facebook' },
  { id: 'tiktok', label: 'TikTok' }
];

const CHIP =
  'min-h-10 sm:min-h-8 cursor-pointer rounded-md border px-2.5 text-xs font-medium transition-colors';
const CHIP_ON = 'border-accent bg-accent-soft text-accent-soft-fg';
const CHIP_OFF = 'border-border bg-surface text-ink-muted hover:text-ink';

export function SavedLinksPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const autoSaveHandled = useRef(false);
  const { links, lists, isLoading, isError, error, refetch } = useSavedLinks();
  const createLink = useCreateSavedLink();
  const updateLink = useUpdateSavedLink();
  const deleteLink = useDeleteSavedLink();
  const createList = useCreateSavedLinkList();
  const renameList = useRenameSavedLinkList();
  const deleteList = useDeleteSavedLinkList();
  const markOpened = useMarkSavedLinkOpened();

  const [urlInput, setUrlInput] = useState('');
  const [platform, setPlatform] = useState<PlatformFilter>('all');
  const [favoriteOnly, setFavoriteOnly] = useState(false);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [listFilter, setListFilter] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [highlightId, setHighlightId] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ id: string; section: SavedLinkEditSection } | null>(null);
  const [guideOpen, setGuideOpen] = useState(false);
  const [newListOpen, setNewListOpen] = useState(false);
  const [newListName, setNewListName] = useState('');
  const [renameOpen, setRenameOpen] = useState(false);
  const [renameValue, setRenameValue] = useState('');
  const [pendingDeleteList, setPendingDeleteList] = useState<SavedLinkList | null>(null);

  const favoriteCount = useMemo(() => links.filter((l) => l.isFavorite).length, [links]);
  const unreadCount = useMemo(() => links.filter((l) => !l.lastOpenedAt).length, [links]);
  const hasOtherPlatform = useMemo(
    () => links.some((l) => l.platform === 'other'),
    [links]
  );
  const platformFilters = useMemo(
    () =>
      hasOtherPlatform || platform === 'other'
        ? [...BASE_PLATFORM_FILTERS, { id: 'other' as const, label: 'Khác' }]
        : BASE_PLATFORM_FILTERS,
    [hasOtherPlatform, platform]
  );
  const uncategorizedCount = useMemo(
    () => links.filter((l) => l.listIds.length === 0).length,
    [links]
  );
  const activeList =
    listFilter && listFilter !== UNCATEGORIZED_FILTER
      ? (lists.find((l) => l.id === listFilter) ?? null)
      : null;
  const unusedSuggestions = useMemo(() => getUnusedSuggestedCategories(lists), [lists]);
  const editingLink = editing ? (links.find((l) => l.id === editing.id) ?? null) : null;

  const matchesFilters = (link: SavedLink): boolean => {
    if (platform !== 'all' && link.platform !== platform) return false;
    if (favoriteOnly && !link.isFavorite) return false;
    if (unreadOnly && link.lastOpenedAt !== null) return false;
    if (listFilter === UNCATEGORIZED_FILTER && link.listIds.length > 0) return false;
    if (listFilter && listFilter !== UNCATEGORIZED_FILTER && !link.listIds.includes(listFilter))
      return false;
    const q = normalizeVietnameseSearch(query);
    if (q) {
      const categoryNames = lists
        .filter((l) => link.listIds.includes(l.id))
        .map((l) => l.name)
        .join(' ');
      const haystack = normalizeVietnameseSearch(
        `${link.title} ${link.authorName ?? ''} ${link.note ?? ''} ${categoryNames}`
      );
      if (!haystack.includes(q)) return false;
    }
    return true;
  };

  const filtered = useMemo(
    () => links.filter((link) => matchesFilters(link)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [links, lists, platform, favoriteOnly, unreadOnly, listFilter, query]
  );

  const clearFilters = () => {
    setPlatform('all');
    setFavoriteOnly(false);
    setUnreadOnly(false);
    setListFilter(null);
    setQuery('');
  };

  const focusCard = (id: string) => {
    setHighlightId(id);
    window.setTimeout(() => {
      document.getElementById(`saved-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 80);
  };

  useEffect(() => {
    const id = searchParams.get('highlight');
    if (!id || isLoading) return;
    clearFilters();
    focusCard(id);
    const next = new URLSearchParams(searchParams);
    next.delete('highlight');
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams, isLoading]);

  useEffect(() => {
    if (!highlightId) return;
    const timer = window.setTimeout(() => setHighlightId(null), 2600);
    return () => window.clearTimeout(timer);
  }, [highlightId]);

  const saveUrl = (raw: string, titleHint?: string) => {
    const value = raw.trim();
    if (!value || createLink.isPending) return;
    const targetListId = listFilter && listFilter !== UNCATEGORIZED_FILTER ? listFilter : null;
    createLink.mutate(
      { url: value, titleHint, listIds: targetListId ? [targetListId] : undefined },
      {
        onSuccess: (res) => {
          setUrlInput('');
          announceSavedLink(res);
          if (!matchesFilters(res.link)) clearFilters();
          focusCard(res.link.id);
        }
      }
    );
  };

  useEffect(() => {
    const pending = (
      location.state as { autoSaveLink?: { url: string; titleHint?: string } } | null
    )?.autoSaveLink;
    if (!pending || autoSaveHandled.current) return;
    autoSaveHandled.current = true;
    navigate(`${location.pathname}${location.search}`, { replace: true, state: null });
    setUrlInput(pending.url);
    saveUrl(pending.url, pending.titleHint);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.state]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    saveUrl(urlInput);
  };

  const handlePaste = (e: ClipboardEvent<HTMLInputElement>) => {
    if (urlInput.trim()) return;
    const text = e.clipboardData.getData('text');
    if (!parseSocialLink(text)) return;
    e.preventDefault();
    setUrlInput(text.trim());
    saveUrl(text);
  };

  const handleClipboardPasteClick = async () => {
    try {
      const text = (await navigator.clipboard.readText()).trim();
      if (!text) {
        toast.info('Bộ nhớ tạm đang trống.');
        return;
      }
      setUrlInput(text);
      if (parseSocialLink(text)) {
        saveUrl(text);
      } else {
        toast.info('Đã dán vào ô nhập — kiểm tra link rồi bấm Lưu.');
      }
    } catch {
      toast.info('Không đọc được bộ nhớ tạm — nhấn giữ ô nhập hoặc Ctrl+V để dán.');
    }
  };

  const createCategory = (rawName: string, closePopover = false) => {
    const name = rawName.trim();
    if (!name || createList.isPending) return;
    createList.mutate(name, {
      onSuccess: () => {
        setNewListName('');
        if (closePopover) setNewListOpen(false);
      }
    });
  };

  const submitNewList = () => createCategory(newListName, true);

  const submitRename = () => {
    const name = renameValue.trim();
    if (!activeList || !name) return;
    renameList.mutate({ id: activeList.id, name }, { onSuccess: () => setRenameOpen(false) });
  };

  const confirmDeleteCategory = () => {
    if (!pendingDeleteList) return;
    deleteList.mutate(pendingDeleteList.id);
    if (listFilter === pendingDeleteList.id) setListFilter(null);
    setPendingDeleteList(null);
  };

  const toggleFavorite = (link: SavedLink) => {
    updateLink.mutate({ id: link.id, patch: { isFavorite: !link.isFavorite } });
  };

  const toggleCategoryOnLink = (link: SavedLink, listId: string) => {
    const next = link.listIds.includes(listId)
      ? link.listIds.filter((id) => id !== listId)
      : [...link.listIds, listId];
    updateLink.mutate({ id: link.id, patch: { listIds: next } });
  };

  const createAndAttachCategory = (link: SavedLink, name: string) => {
    createList.mutate(name, {
      onSuccess: (res) => {
        const next = link.listIds.includes(res.list.id)
          ? link.listIds
          : [...link.listIds, res.list.id];
        updateLink.mutate({ id: link.id, patch: { listIds: next } });
      }
    });
  };

  const isEmpty = !isLoading && !isError && links.length === 0;
  const showUncategorizedChip =
    (lists.length > 0 && uncategorizedCount > 0) || listFilter === UNCATEGORIZED_FILTER;

  return (
    <div className="space-y-6">
      <section className="bento-hero-surface rounded-[var(--radius-xl)] border border-accent/25 p-5 sm:p-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0 space-y-1.5">
          <h1 className="font-display text-3xl font-semibold tracking-tight text-ink sm:text-4xl">
            Đã lưu
          </h1>
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink-secondary font-mono tabular-nums">
            <span className="font-medium text-ink">{links.length} mục</span>
            {unreadCount > 0 && (
              <>
                <span className="text-ink-muted">·</span>
                <span className="text-accent font-medium">{unreadCount} chưa xem</span>
              </>
            )}
            <span className="text-ink-muted">·</span>
            <span>{favoriteCount} yêu thích</span>
          </p>
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setGuideOpen(true)}
          className="min-h-10 sm:min-h-9 self-start sm:self-auto shrink-0 bg-surface"
        >
          <HelpCircle className="size-4 text-ink-muted" aria-hidden="true" />
          <span>Lưu nhanh</span>
        </Button>
      </section>

      <form onSubmit={handleSubmit} className="space-y-1.5">
        <Label htmlFor="saved-url-input" className="sr-only">
          Dán link YouTube, Facebook hoặc TikTok
        </Label>
        <div className="flex gap-2">
          <div className="relative min-w-0 flex-1">
            <Link2
              className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-muted"
              aria-hidden="true"
            />
            <Input
              id="saved-url-input"
              type="url"
              inputMode="url"
              autoComplete="off"
              value={urlInput}
              placeholder="Dán link YouTube, Facebook hoặc TikTok…"
              onChange={(e) => setUrlInput(e.target.value)}
              onPaste={handlePaste}
              className="h-11 pl-9 pr-20 text-base sm:h-10 sm:text-sm"
            />
            <button
              type="button"
              onClick={() => void handleClipboardPasteClick()}
              aria-label="Dán link từ bộ nhớ tạm"
              className="absolute right-1.5 top-1/2 -translate-y-1/2 inline-flex min-h-9 sm:min-h-7 items-center gap-1 rounded-md border border-border bg-surface-2 px-2.5 text-xs font-medium text-ink-secondary hover:border-accent hover:text-ink cursor-pointer transition-colors"
            >
              <ClipboardPaste className="size-3.5 shrink-0" aria-hidden="true" />
              <span>Dán</span>
            </button>
          </div>
          <Button
            type="submit"
            size="lg"
            className="h-11 min-w-20 sm:h-10"
            disabled={!urlInput.trim() || createLink.isPending}
          >
            {createLink.isPending ? (
              <Loader2 className="animate-spin" aria-hidden="true" />
            ) : (
              <Plus aria-hidden="true" />
            )}
            {createLink.isPending ? 'Đang lưu' : 'Lưu'}
          </Button>
        </div>
        {activeList && (
          <p className="text-xs text-ink-muted">
            Link mới sẽ tự gắn vào thể loại &ldquo;{activeList.name}&rdquo;.
          </p>
        )}
      </form>

      {isError && (
        <ErrorState
          compact
          title={error instanceof Error ? error.message : 'Không tải được danh sách đã lưu.'}
          description=""
          onRetry={() => void refetch()}
        />
      )}

      {!isEmpty && !isError && (
        <section className="space-y-3" aria-label="Bộ lọc">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Lọc theo nền tảng">
              {platformFilters.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  aria-pressed={platform === f.id}
                  onClick={() => setPlatform(f.id)}
                  className={cn(CHIP, platform === f.id ? CHIP_ON : CHIP_OFF)}
                >
                  {f.label}
                </button>
              ))}
              <button
                type="button"
                aria-pressed={unreadOnly}
                onClick={() => setUnreadOnly((v) => !v)}
                className={cn(
                  CHIP,
                  'inline-flex items-center gap-1.5',
                  unreadOnly ? CHIP_ON : CHIP_OFF
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    'size-2 rounded-full',
                    unreadOnly ? 'bg-accent' : 'bg-accent/70'
                  )}
                />
                <span>Chưa xem</span>
                {unreadCount > 0 && (
                  <span className="font-mono text-[11px] tabular-nums opacity-75">
                    {unreadCount}
                  </span>
                )}
              </button>
              <button
                type="button"
                aria-pressed={favoriteOnly}
                onClick={() => setFavoriteOnly((v) => !v)}
                className={cn(
                  CHIP,
                  'inline-flex items-center gap-1',
                  favoriteOnly ? CHIP_ON : CHIP_OFF
                )}
              >
                <Star className={cn('size-3.5', favoriteOnly && 'fill-current')} aria-hidden="true" />
                Yêu thích
              </button>
            </div>
            <div className="relative w-full lg:w-72">
              <Label htmlFor="saved-search" className="sr-only">
                Tìm trong đã lưu
              </Label>
              <Search
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-muted"
                aria-hidden="true"
              />
              <Input
                id="saved-search"
                type="search"
                value={query}
                placeholder="Tìm theo tên, kênh, ghi chú…"
                onChange={(e) => setQuery(e.target.value)}
                className="h-10 pl-9 sm:h-9"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Lọc theo thể loại">
            <span className="mr-0.5 inline-flex items-center gap-1 text-xs font-medium text-ink-muted">
              <Tag className="size-3.5" aria-hidden="true" />
              Thể loại:
            </span>

            {lists.map((list) => (
              <button
                key={list.id}
                type="button"
                aria-pressed={listFilter === list.id}
                onClick={() => setListFilter((cur) => (cur === list.id ? null : list.id))}
                className={cn(
                  CHIP,
                  'inline-flex items-center gap-1.5',
                  listFilter === list.id ? CHIP_ON : CHIP_OFF
                )}
              >
                {list.name}
                <span className="font-mono text-[11px] tabular-nums opacity-70">
                  {list.linkCount}
                </span>
              </button>
            ))}

            {showUncategorizedChip && (
              <button
                type="button"
                aria-pressed={listFilter === UNCATEGORIZED_FILTER}
                onClick={() =>
                  setListFilter((cur) =>
                    cur === UNCATEGORIZED_FILTER ? null : UNCATEGORIZED_FILTER
                  )
                }
                className={cn(
                  CHIP,
                  'inline-flex items-center gap-1.5',
                  listFilter === UNCATEGORIZED_FILTER ? CHIP_ON : CHIP_OFF
                )}
              >
                Chưa phân loại
                <span className="font-mono text-[11px] tabular-nums opacity-70">
                  {uncategorizedCount}
                </span>
              </button>
            )}

            <Popover open={newListOpen} onOpenChange={setNewListOpen}>
              <PopoverTrigger
                render={
                  <button
                    type="button"
                    className={cn(CHIP, CHIP_OFF, 'inline-flex items-center gap-1 border-dashed')}
                  >
                    <Plus className="size-3.5" aria-hidden="true" />
                    Thể loại
                  </button>
                }
              />
              <PopoverContent className="w-68 space-y-2.5 p-3" align="start">
                <Label htmlFor="saved-new-list">Tên thể loại mới</Label>
                <div className="flex gap-2">
                  <Input
                    id="saved-new-list"
                    value={newListName}
                    maxLength={40}
                    placeholder="VD: Nhạc, Phim, Review…"
                    autoFocus
                    onChange={(e) => setNewListName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        submitNewList();
                      }
                    }}
                  />
                  <Button
                    type="button"
                    disabled={!newListName.trim() || createList.isPending}
                    onClick={submitNewList}
                  >
                    Tạo
                  </Button>
                </div>
                {unusedSuggestions.length > 0 && (
                  <div className="space-y-1.5 border-t border-border pt-2">
                    <p className="text-[11px] text-ink-muted">Gợi ý nhanh</p>
                    <div className="flex flex-wrap gap-1">
                      {unusedSuggestions.map((name) => (
                        <button
                          key={name}
                          type="button"
                          disabled={createList.isPending}
                          onClick={() => createCategory(name, true)}
                          className="inline-flex min-h-9 sm:min-h-8 cursor-pointer items-center gap-0.5 rounded-md border border-dashed border-border bg-surface px-2 text-[11px] font-medium text-ink-secondary hover:border-accent hover:text-ink disabled:opacity-50"
                        >
                          <Plus className="size-3" aria-hidden="true" />
                          {name}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </PopoverContent>
            </Popover>

            {activeList && (
              <div className="ml-auto flex items-center gap-1">
                <Popover
                  open={renameOpen}
                  onOpenChange={(o) => {
                    setRenameOpen(o);
                    if (o) setRenameValue(activeList.name);
                  }}
                >
                  <PopoverTrigger
                    render={
                      <button
                        type="button"
                        className="inline-flex min-h-10 cursor-pointer items-center gap-1 rounded-md px-2 text-xs font-medium text-ink-muted hover:bg-surface-2 hover:text-ink sm:min-h-8"
                      >
                        <Pencil className="size-3.5" aria-hidden="true" />
                        Đổi tên
                      </button>
                    }
                  />
                  <PopoverContent className="w-64 space-y-2 p-3" align="end">
                    <Label htmlFor="saved-rename-list">Tên thể loại</Label>
                    <div className="flex gap-2">
                      <Input
                        id="saved-rename-list"
                        value={renameValue}
                        maxLength={40}
                        autoFocus
                        onChange={(e) => setRenameValue(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            submitRename();
                          }
                        }}
                      />
                      <Button
                        type="button"
                        disabled={!renameValue.trim() || renameList.isPending}
                        onClick={submitRename}
                      >
                        Lưu
                      </Button>
                    </div>
                  </PopoverContent>
                </Popover>
                <button
                  type="button"
                  onClick={() => setPendingDeleteList(activeList)}
                  className="inline-flex min-h-10 cursor-pointer items-center gap-1 rounded-md px-2 text-xs font-medium text-status-danger-fg hover:bg-status-danger-soft sm:min-h-8"
                >
                  <Trash2 className="size-3.5" aria-hidden="true" />
                  Xoá thể loại
                </button>
              </div>
            )}
          </div>
        </section>
      )}

      {isLoading && (
        <div
          className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4"
          role="status"
          aria-label="Đang tải mục đã lưu"
        >
          {Array.from({ length: 8 }, (_, i) => (
            <div key={i} className="space-y-2">
              <Skeleton className="aspect-video w-full rounded-xl" />
              <Skeleton className="h-4 w-4/5" />
              <Skeleton className="h-3 w-1/2" />
            </div>
          ))}
        </div>
      )}

      {isEmpty && (
        <div className="rounded-xl border border-dashed border-border bg-surface px-4 py-10 text-center space-y-1.5">
          <h2 className="font-display text-lg font-semibold text-ink">Chưa lưu bài nào</h2>
          <p className="text-sm text-ink-secondary">
            Dán link YouTube, Facebook hoặc TikTok ở ô trên.
          </p>
        </div>
      )}

      {!isLoading && !isEmpty && filtered.length === 0 && (
        <div className="space-y-3 rounded-xl border border-dashed border-border px-4 py-10 text-center">
          <p className="text-sm text-ink-secondary">Không có mục nào khớp bộ lọc.</p>
          <Button type="button" variant="outline" onClick={clearFilters} className="min-h-10 sm:min-h-8">
            <X aria-hidden="true" />
            Bỏ lọc
          </Button>
        </div>
      )}

      {filtered.length > 0 && (
        <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4" aria-label="Mục đã lưu">
          {filtered.map((link) => (
            <li key={link.id} className="flex min-w-0">
              <SavedLinkCard
                link={link}
                lists={lists}
                highlighted={highlightId === link.id}
                creatingCategory={createList.isPending}
                onOpened={markOpened}
                onSelectCategory={(id) => setListFilter((cur) => (cur === id ? null : id))}
                onToggleCategory={toggleCategoryOnLink}
                onCreateAndAttachCategory={createAndAttachCategory}
                onToggleFavorite={toggleFavorite}
                onEdit={(l, section) => setEditing({ id: l.id, section })}
                onDelete={(l) => deleteLink.mutate(l)}
              />
            </li>
          ))}
        </ul>
      )}

      {/* Quick Save Guide Dialog (replaces bottom strip) */}
      <Dialog open={guideOpen} onOpenChange={setGuideOpen}>
        <DialogContent className="bg-surface border border-border sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="font-display text-xl text-ink">Cách lưu nhanh hơn</DialogTitle>
            <DialogDescription className="text-ink-secondary">
              Lưu bài chỉ với 1 chạm khi đang lướt trên máy tính hoặc điện thoại.
            </DialogDescription>
          </DialogHeader>
          <BookmarkletCard />
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setGuideOpen(false)}
              className="min-h-10 sm:min-h-9"
            >
              Đóng
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <SavedLinkEditDialog
        link={editingLink}
        section={editing?.section ?? 'details'}
        lists={lists}
        onOpenChange={(o) => {
          if (!o) setEditing(null);
        }}
      />

      <Dialog
        open={pendingDeleteList !== null}
        onOpenChange={(open) => {
          if (!open) setPendingDeleteList(null);
        }}
      >
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle className="font-display text-lg text-ink">Xoá thể loại?</DialogTitle>
            <DialogDescription className="text-ink-secondary">
              Xoá thể loại <strong className="text-ink">{pendingDeleteList?.name}</strong>? Các bài
              đã lưu bên trong vẫn được giữ nguyên.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setPendingDeleteList(null)}>
              Huỷ
            </Button>
            <Button type="button" variant="destructive" onClick={confirmDeleteCategory}>
              Xoá thể loại
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
