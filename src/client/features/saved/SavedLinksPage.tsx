import { useEffect, useMemo, useRef, useState, type ClipboardEvent, type FormEvent } from 'react';
import { useLocation, useNavigate, useOutletContext, useSearchParams } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import {
  Bookmark,
  ClipboardPaste,
  HelpCircle,
  Link2,
  Loader2,
  Pencil,
  PiggyBank,
  Plus,
  Search,
  Star,
  Tag,
  Trash2,
  X
} from 'lucide-react';
import { toast } from 'sonner';
import type { QuickCapturePrefill, QuickCaptureTab } from '@/app/shell/QuickCaptureSheet';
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
import { PageHeader } from '@/components/ui/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/ui/state-blocks';
import {
  SAVED_LINK_PLATFORM_LABEL,
  detectShoppingPlatform,
  extractFirstUrl,
  parseSocialLink
} from '../../../shared/link-parse';
import type { SavedLink, SavedLinkList, SavedLinkPlatform } from '../../../shared/types';
import { BookmarkletCard } from './BookmarkletCard';
import { getUnusedSuggestedCategories } from './categories';
import { announceSavedLink } from './feedback';
import { SavedLinkCard, type SavedLinkEditSection } from './SavedLinkCard';
import { SavedLinkEditDialog } from './SavedLinkEditDialog';
import { SavedLinkReaderSheet } from './SavedLinkReaderSheet';
import {
  SAVED_LINK_KEYS,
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
  { id: 'tiktok', label: 'TikTok' },
  { id: 'facebook', label: 'Facebook' },
  { id: 'instagram', label: 'Instagram' }
];

const EXTRA_PLATFORM_FILTERS: Array<{ id: SavedLinkPlatform; label: string }> = [
  { id: 'threads', label: 'Threads' },
  { id: 'x', label: 'X' },
  { id: 'reddit', label: 'Reddit' },
  { id: 'pinterest', label: 'Pinterest' },
  { id: 'other', label: 'Khác' }
];

const CHIP =
  'min-h-10 sm:min-h-8 cursor-pointer rounded-md border px-2.5 text-xs font-medium transition-colors';
const CHIP_ON = 'border-accent bg-accent-soft text-accent-soft-fg';
const CHIP_OFF = 'border-border bg-surface text-ink-muted hover:text-ink';

interface SavedOutletContext {
  openQuickCapture?: (tab?: QuickCaptureTab, prefill?: QuickCapturePrefill) => void;
}

export function SavedLinksPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const outletCtx = useOutletContext<SavedOutletContext | null>();
  const queryClient = useQueryClient();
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
  const [platform, setPlatform] = useState<PlatformFilter>(() => {
    const p = searchParams.get('platform');
    const valid = [
      ...BASE_PLATFORM_FILTERS.map((x) => x.id),
      ...EXTRA_PLATFORM_FILTERS.map((x) => x.id)
    ];
    return p && valid.includes(p as PlatformFilter) ? (p as PlatformFilter) : 'all';
  });
  const [favoriteOnly, setFavoriteOnly] = useState<boolean>(() => searchParams.get('fav') === '1');
  const [unreadOnly, setUnreadOnly] = useState<boolean>(() => searchParams.get('unread') === '1');
  const [listFilter, setListFilter] = useState<string | null>(() => {
    const l = searchParams.get('list')?.trim();
    return l || null;
  });
  const [query, setQuery] = useState<string>(() => searchParams.get('q') ?? '');
  const [highlightId, setHighlightId] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ id: string; section: SavedLinkEditSection } | null>(null);
  const [readerLinkId, setReaderLinkId] = useState<string | null>(null);
  const [guideOpen, setGuideOpen] = useState(false);
  const [newListOpen, setNewListOpen] = useState(false);
  const [newListName, setNewListName] = useState('');
  const [renameOpen, setRenameOpen] = useState(false);
  const [renameValue, setRenameValue] = useState('');
  const [pendingDeleteList, setPendingDeleteList] = useState<SavedLinkList | null>(null);

  const favoriteCount = useMemo(() => links.filter((l) => l.isFavorite).length, [links]);
  const unreadCount = useMemo(() => links.filter((l) => !l.lastOpenedAt).length, [links]);
  const platformFilters = useMemo(() => {
    const present = new Set(links.map((l) => l.platform));
    const extras = EXTRA_PLATFORM_FILTERS.filter(
      (item) => present.has(item.id) || platform === item.id
    );
    return [...BASE_PLATFORM_FILTERS, ...extras];
  }, [links, platform]);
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
  const readerLink = readerLinkId ? (links.find((l) => l.id === readerLinkId) ?? null) : null;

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
      const platformLabel = SAVED_LINK_PLATFORM_LABEL[link.platform] ?? '';
      const haystack = normalizeVietnameseSearch(
        `${link.title} ${link.authorName ?? ''} ${link.note ?? ''} ${link.url} ${platformLabel} ${categoryNames}`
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
    if (searchParams.has('highlight')) return;
    const timer = window.setTimeout(() => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          const setOrDel = (k: string, v: string | null) => {
            if (v) next.set(k, v);
            else next.delete(k);
          };
          setOrDel('platform', platform !== 'all' ? platform : null);
          setOrDel('fav', favoriteOnly ? '1' : null);
          setOrDel('unread', unreadOnly ? '1' : null);
          setOrDel('list', listFilter);
          setOrDel('q', query.trim() || null);
          return next.toString() === prev.toString() ? prev : next;
        },
        { replace: true }
      );
    }, 150);
    return () => window.clearTimeout(timer);
  }, [platform, favoriteOnly, unreadOnly, listFilter, query, searchParams, setSearchParams]);

  useEffect(() => {
    if (!highlightId) return;
    const timer = window.setTimeout(() => setHighlightId(null), 2600);
    return () => window.clearTimeout(timer);
  }, [highlightId]);

  const saveUrl = (raw: string, titleHint?: string) => {
    const value = extractFirstUrl(raw) ?? raw.trim();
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

  const markLinkUnread = (link: SavedLink) => {
    updateLink.mutate(
      { id: link.id, patch: { markUnread: true } },
      { onSuccess: () => toast.success('Đã đánh dấu chưa xem.') }
    );
  };

  const getFreshListIds = (link: SavedLink): string[] => {
    const cached = queryClient.getQueryData<{ links: SavedLink[] }>(SAVED_LINK_KEYS.all);
    return cached?.links.find((l) => l.id === link.id)?.listIds ?? link.listIds;
  };

  const toggleCategoryOnLink = (link: SavedLink, listId: string) => {
    const currentIds = getFreshListIds(link);
    const next = currentIds.includes(listId)
      ? currentIds.filter((id) => id !== listId)
      : [...currentIds, listId];
    updateLink.mutate({ id: link.id, patch: { listIds: next } });
  };

  const createAndAttachCategory = (link: SavedLink, name: string) => {
    createList.mutate(name, {
      onSuccess: (res) => {
        const currentIds = getFreshListIds(link);
        const next = currentIds.includes(res.list.id)
          ? currentIds
          : [...currentIds, res.list.id];
        updateLink.mutate({ id: link.id, patch: { listIds: next } });
      }
    });
  };

  useEffect(() => {
    const onMobileFab = (e: Event) => {
      e.preventDefault();
      const el = document.getElementById('saved-url-input');
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el?.focus();
    };
    window.addEventListener('nhip:mobile-fab', onMobileFab);
    return () => window.removeEventListener('nhip:mobile-fab', onMobileFab);
  }, []);

  const isEmpty = !isLoading && !isError && links.length === 0;
  const showUncategorizedChip =
    (lists.length > 0 && uncategorizedCount > 0) || listFilter === UNCATEGORIZED_FILTER;
  const detectedShoppingStore = urlInput.trim() ? detectShoppingPlatform(urlInput) : null;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Đã lưu"
        meta={
          links.length > 0 ? (
            <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-ink-muted font-mono tabular-nums">
              <span>{links.length} mục</span>
              {unreadCount > 0 && (
                <>
                  <span>·</span>
                  <span className="text-accent font-medium">{unreadCount} chưa xem</span>
                </>
              )}
              {favoriteCount > 0 && (
                <>
                  <span>·</span>
                  <span>{favoriteCount} yêu thích</span>
                </>
              )}
            </span>
          ) : undefined
        }
        actions={
          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <form onSubmit={handleSubmit} className="flex items-center gap-1.5 flex-1 sm:flex-initial">
              <Label htmlFor="saved-url-input" className="sr-only">
                Dán link YouTube, TikTok, Facebook, Instagram, Threads hoặc X
              </Label>
              <div className="relative min-w-0 flex-1 sm:w-72 lg:w-80">
                <Link2
                  className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-ink-muted"
                  aria-hidden="true"
                />
                <Input
                  id="saved-url-input"
                  type="text"
                  inputMode="url"
                  autoComplete="off"
                  value={urlInput}
                  placeholder={
                    activeList
                      ? `Dán link lưu vào "${activeList.name}"…`
                      : 'Dán link YouTube, TikTok, FB, IG, X…'
                  }
                  onChange={(e) => setUrlInput(e.target.value)}
                  onPaste={handlePaste}
                  className="h-10 sm:h-8.5 pl-8 pr-16 text-sm sm:text-xs"
                />
                <button
                  type="button"
                  onClick={() => void handleClipboardPasteClick()}
                  aria-label="Dán link từ bộ nhớ tạm"
                  className="absolute right-1 top-1/2 -translate-y-1/2 inline-flex min-h-7 sm:min-h-6 items-center gap-1 rounded px-2 text-xs font-medium text-ink-secondary [@media(hover:hover)]:hover:bg-surface-2 [@media(hover:hover)]:hover:text-ink cursor-pointer transition-colors"
                >
                  <ClipboardPaste className="size-3 shrink-0" aria-hidden="true" />
                  <span>Dán</span>
                </button>
              </div>
              <Button
                type="submit"
                size="sm"
                className="h-10 sm:h-8.5 shrink-0"
                disabled={!urlInput.trim() || createLink.isPending}
              >
                {createLink.isPending ? (
                  <Loader2 className="animate-spin" aria-hidden="true" />
                ) : (
                  <Plus aria-hidden="true" />
                )}
                <span>{createLink.isPending ? 'Đang lưu' : 'Lưu'}</span>
              </Button>
            </form>

            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              onClick={() => setGuideOpen(true)}
              aria-label="Hướng dẫn lưu nhanh 1 chạm"
              title="Cách lưu nhanh 1 chạm"
              className="h-10 w-10 sm:h-8.5 sm:w-8.5 shrink-0"
            >
              <HelpCircle className="size-4 text-ink-muted" aria-hidden="true" />
            </Button>
          </div>
        }
      >
        {detectedShoppingStore && (
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-accent/35 bg-accent-soft/45 px-3 py-2 text-xs">
            <span className="inline-flex items-center gap-1.5 text-ink">
              <PiggyBank className="size-3.5 text-accent shrink-0" aria-hidden="true" />
              <span>
                Nhận ra link mua sắm <strong>{detectedShoppingStore}</strong> — muốn đưa vào Kho Chờ mua để chống mua bốc đồng?
              </span>
            </span>
            <button
              type="button"
              onClick={() => {
                const targetUrl = extractFirstUrl(urlInput) ?? urlInput.trim();
                setUrlInput('');
                if (outletCtx?.openQuickCapture) {
                  outletCtx.openQuickCapture('cooling', { url: targetUrl });
                } else {
                  navigate('/wealth');
                }
              }}
              className="inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-md bg-accent px-2.5 text-xs font-medium text-accent-fg hover:bg-accent-hover transition-colors"
            >
              <span>→ Chờ mua</span>
            </button>
          </div>
        )}
        {!isEmpty && !isError && (
          <div className="space-y-2.5" aria-label="Bộ lọc">
            <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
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
                      'size-1.5 rounded-full',
                      unreadOnly ? 'bg-accent' : 'bg-accent/70'
                    )}
                  />
                  <span>Chưa xem</span>
                  {unreadCount > 0 && (
                    <span className="font-mono text-xs tabular-nums opacity-75">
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
              <div className="relative w-full lg:w-64">
                <Label htmlFor="saved-search" className="sr-only">
                  Tìm trong đã lưu
                </Label>
                <Search
                  className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-ink-muted"
                  aria-hidden="true"
                />
                <Input
                  id="saved-search"
                  type="search"
                  value={query}
                  placeholder="Tìm tên, kênh, ghi chú…"
                  onChange={(e) => setQuery(e.target.value)}
                  className="h-10 pl-8 text-sm sm:h-8 sm:text-xs"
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
                  <span className="font-mono text-xs tabular-nums opacity-70">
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
                  <span className="font-mono text-xs tabular-nums opacity-70">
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
                      <p className="text-xs text-ink-muted">Gợi ý nhanh</p>
                      <div className="flex flex-wrap gap-1">
                        {unusedSuggestions.map((name) => (
                          <button
                            key={name}
                            type="button"
                            disabled={createList.isPending}
                            onClick={() => createCategory(name, true)}
                            className="inline-flex min-h-9 sm:min-h-8 cursor-pointer items-center gap-0.5 rounded-md border border-dashed border-border bg-surface px-2 text-xs font-medium text-ink-secondary hover:border-accent hover:text-ink disabled:opacity-50"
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
          </div>
        )}
      </PageHeader>

      {isError && (
        <ErrorState
          compact
          title={error instanceof Error ? error.message : 'Không tải được danh sách đã lưu.'}
          description=""
          onRetry={() => void refetch()}
        />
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
        <EmptyState
          icon={<Bookmark className="size-5" />}
          title="Chưa lưu bài nào"
          description="Dán link YouTube, TikTok, Facebook, Instagram, Threads hoặc X ở ô trên để lưu kèm ảnh bìa và tải video (.mp4)."
        />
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
        <ul className="grid grid-cols-1 gap-x-5 gap-y-7 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4" aria-label="Mục đã lưu">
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
                onMarkUnread={markLinkUnread}
                onOpenReader={(l) => {
                  markOpened(l.id);
                  setReaderLinkId(l.id);
                }}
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

      <SavedLinkReaderSheet
        link={readerLink}
        open={Boolean(readerLink)}
        onOpenChange={(o) => {
          if (!o) setReaderLinkId(null);
        }}
      />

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
