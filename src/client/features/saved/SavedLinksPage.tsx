import { useEffect, useMemo, useRef, useState, type ClipboardEvent, type FormEvent } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import { AlertCircle, Link2, Loader2, Pencil, Plus, Search, Star, Trash2, X } from 'lucide-react';
import { cn } from '@/lib/cn';
import { normalizeVietnameseSearch } from '@/lib/platform';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Skeleton } from '@/components/ui/skeleton';
import { parseSocialLink } from '../../../shared/link-parse';
import type { SavedLink, SavedLinkPlatform } from '../../../shared/types';
import { BookmarkletCard } from './BookmarkletCard';
import { announceSavedLink } from './feedback';
import { SavedLinkCard, type SavedLinkEditSection } from './SavedLinkCard';
import { SavedLinkEditDialog } from './SavedLinkEditDialog';
import {
  useCreateSavedLink,
  useCreateSavedLinkList,
  useDeleteSavedLink,
  useDeleteSavedLinkList,
  useRenameSavedLinkList,
  useSavedLinks,
  useUpdateSavedLink
} from './queries';

type PlatformFilter = 'all' | Exclude<SavedLinkPlatform, 'other'>;

const PLATFORM_FILTERS: Array<{ id: PlatformFilter; label: string }> = [
  { id: 'all', label: 'Tất cả' },
  { id: 'youtube', label: 'YouTube' },
  { id: 'facebook', label: 'Facebook' },
  { id: 'tiktok', label: 'TikTok' }
];

const CHIP = 'min-h-9 sm:min-h-8 cursor-pointer rounded-md border px-2.5 text-xs font-medium transition-colors';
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

  const [urlInput, setUrlInput] = useState('');
  const [platform, setPlatform] = useState<PlatformFilter>('all');
  const [favoriteOnly, setFavoriteOnly] = useState(false);
  const [listFilter, setListFilter] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [highlightId, setHighlightId] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ id: string; section: SavedLinkEditSection } | null>(null);
  const [newListOpen, setNewListOpen] = useState(false);
  const [newListName, setNewListName] = useState('');
  const [renameOpen, setRenameOpen] = useState(false);
  const [renameValue, setRenameValue] = useState('');

  const favoriteCount = useMemo(() => links.filter((l) => l.isFavorite).length, [links]);
  const activeList = lists.find((l) => l.id === listFilter) ?? null;
  const editingLink = editing ? links.find((l) => l.id === editing.id) ?? null : null;

  const filtered = useMemo(() => {
    const q = normalizeVietnameseSearch(query);
    return links.filter((link) => {
      if (platform !== 'all' && link.platform !== platform) return false;
      if (favoriteOnly && !link.isFavorite) return false;
      if (listFilter && !link.listIds.includes(listFilter)) return false;
      if (q) {
        const haystack = normalizeVietnameseSearch(`${link.title} ${link.authorName ?? ''} ${link.note ?? ''}`);
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [links, platform, favoriteOnly, listFilter, query]);

  const clearFilters = () => {
    setPlatform('all');
    setFavoriteOnly(false);
    setListFilter(null);
    setQuery('');
  };

  // Làm nổi một thẻ (từ ?highlight=… hoặc sau khi lưu) rồi cuộn tới nó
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
    createLink.mutate(
      { url: value, titleHint, listIds: listFilter ? [listFilter] : undefined },
      {
        onSuccess: (res) => {
          setUrlInput('');
          announceSavedLink(res);
          if (res.duplicate || res.restored || !filtered.some((l) => l.id === res.link.id)) clearFilters();
          focusCard(res.link.id);
        }
      }
    );
  };

  // Nút dấu trang trên máy tính chuyển tới đây kèm link cần lưu (state.autoSaveLink)
  useEffect(() => {
    const pending = (location.state as { autoSaveLink?: { url: string; titleHint?: string } } | null)?.autoSaveLink;
    if (!pending || autoSaveHandled.current) return;
    autoSaveHandled.current = true;
    navigate(`${location.pathname}${location.search}`, { replace: true, state: null });
    setUrlInput(pending.url);
    saveUrl(pending.url, pending.titleHint);
  }, [location.state]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    saveUrl(urlInput);
  };

  // Dán link là lưu luôn, không cần bấm nút
  const handlePaste = (e: ClipboardEvent<HTMLInputElement>) => {
    if (urlInput.trim()) return;
    const text = e.clipboardData.getData('text');
    if (!parseSocialLink(text)) return;
    e.preventDefault();
    setUrlInput(text.trim());
    saveUrl(text);
  };

  const submitNewList = () => {
    const name = newListName.trim();
    if (!name) return;
    createList.mutate(name, {
      onSuccess: (res) => {
        setNewListName('');
        setNewListOpen(false);
        setListFilter(res.list.id);
      }
    });
  };

  const submitRename = () => {
    const name = renameValue.trim();
    if (!activeList || !name) return;
    renameList.mutate({ id: activeList.id, name }, { onSuccess: () => setRenameOpen(false) });
  };

  const toggleFavorite = (link: SavedLink) => {
    updateLink.mutate({ id: link.id, patch: { isFavorite: !link.isFavorite } });
  };

  const isEmpty = !isLoading && !isError && links.length === 0;

  return (
    <div className="space-y-6">
      <section className="space-y-1.5 border-b border-border pb-5">
        <h1 className="font-display text-3xl font-semibold tracking-tight text-ink sm:text-4xl">Đã lưu</h1>
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink-secondary">
          <span className="font-mono font-medium tabular-nums text-ink">{links.length} mục</span>
          <span className="text-ink-muted">·</span>
          <span className="font-mono tabular-nums">{favoriteCount} yêu thích</span>
          <span className="text-ink-muted">·</span>
          <span>Nhạc, video, bài hay từ YouTube, Facebook, TikTok</span>
        </p>
      </section>

      <form onSubmit={handleSubmit} className="space-y-1.5">
        <Label htmlFor="saved-url-input">Dán link YouTube, Facebook hoặc TikTok</Label>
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
              placeholder="https://youtu.be/…"
              onChange={(e) => setUrlInput(e.target.value)}
              onPaste={handlePaste}
              className="h-11 pl-9 text-base sm:h-10 sm:text-sm"
            />
          </div>
          <Button type="submit" size="lg" className="h-11 min-w-20 sm:h-10" disabled={!urlInput.trim() || createLink.isPending}>
            {createLink.isPending ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Plus aria-hidden="true" />}
            {createLink.isPending ? 'Đang lưu' : 'Lưu'}
          </Button>
        </div>
        <p className="text-xs text-ink-muted">
          Dán vào là tự lưu, kèm tên bài và ảnh bìa.{activeList ? ` Sẽ thêm vào danh sách "${activeList.name}".` : ''}
        </p>
      </form>

      {isError && (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-status-danger/40 bg-status-danger-soft px-4 py-3 text-sm text-status-danger-fg" role="alert">
          <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
          <span className="flex-1">{error instanceof Error ? error.message : 'Không tải được danh sách đã lưu.'}</span>
          <Button type="button" variant="outline" size="sm" onClick={() => void refetch()}>
            Thử lại
          </Button>
        </div>
      )}

      {!isEmpty && !isError && (
        <section className="space-y-3" aria-label="Bộ lọc">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Lọc theo nền tảng">
              {PLATFORM_FILTERS.map((f) => (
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
                aria-pressed={favoriteOnly}
                onClick={() => setFavoriteOnly((v) => !v)}
                className={cn(CHIP, 'inline-flex items-center gap-1', favoriteOnly ? CHIP_ON : CHIP_OFF)}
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
                placeholder="Tìm theo tên, kênh, ghi chú"
                onChange={(e) => setQuery(e.target.value)}
                className="h-10 pl-9 sm:h-9"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Lọc theo danh sách">
            {lists.map((list) => (
              <button
                key={list.id}
                type="button"
                aria-pressed={listFilter === list.id}
                onClick={() => setListFilter((cur) => (cur === list.id ? null : list.id))}
                className={cn(CHIP, 'inline-flex items-center gap-1.5', listFilter === list.id ? CHIP_ON : CHIP_OFF)}
              >
                {list.name}
                <span className="font-mono text-[11px] tabular-nums opacity-70">{list.linkCount}</span>
              </button>
            ))}
            <Popover open={newListOpen} onOpenChange={setNewListOpen}>
              <PopoverTrigger
                render={
                  <button type="button" className={cn(CHIP, CHIP_OFF, 'inline-flex items-center gap-1 border-dashed')}>
                    <Plus className="size-3.5" aria-hidden="true" />
                    Danh sách
                  </button>
                }
              />
              <PopoverContent className="w-64 space-y-2 p-3" align="start">
                <Label htmlFor="saved-new-list">Tên danh sách mới</Label>
                <div className="flex gap-2">
                  <Input
                    id="saved-new-list"
                    value={newListName}
                    maxLength={40}
                    placeholder="Nhạc chill"
                    autoFocus
                    onChange={(e) => setNewListName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        submitNewList();
                      }
                    }}
                  />
                  <Button type="button" disabled={!newListName.trim() || createList.isPending} onClick={submitNewList}>
                    Tạo
                  </Button>
                </div>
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
                        className="inline-flex min-h-9 cursor-pointer items-center gap-1 rounded-md px-2 text-xs font-medium text-ink-muted hover:bg-surface-2 hover:text-ink sm:min-h-8"
                      >
                        <Pencil className="size-3.5" aria-hidden="true" />
                        Đổi tên
                      </button>
                    }
                  />
                  <PopoverContent className="w-64 space-y-2 p-3" align="end">
                    <Label htmlFor="saved-rename-list">Tên danh sách</Label>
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
                      <Button type="button" disabled={!renameValue.trim() || renameList.isPending} onClick={submitRename}>
                        Lưu
                      </Button>
                    </div>
                  </PopoverContent>
                </Popover>
                <button
                  type="button"
                  onClick={() => {
                    deleteList.mutate(activeList.id);
                    setListFilter(null);
                  }}
                  className="inline-flex min-h-9 cursor-pointer items-center gap-1 rounded-md px-2 text-xs font-medium text-status-danger-fg hover:bg-status-danger-soft sm:min-h-8"
                >
                  <Trash2 className="size-3.5" aria-hidden="true" />
                  Xoá danh sách "{activeList.name}"
                </button>
              </div>
            )}
          </div>
        </section>
      )}

      {isLoading && (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4" role="status" aria-label="Đang tải mục đã lưu">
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
        <section className="space-y-4">
          <div className="space-y-1">
            <h2 className="font-display text-xl font-semibold text-ink">Chưa lưu bài nào</h2>
            <p className="text-sm text-ink-secondary">
              Lưu ở đây thay vì vào tài khoản YouTube, Facebook hay TikTok: không lo đổi tài khoản là mất. Có 3 cách:
              dán link vào ô phía trên, chia sẻ từ app trên điện thoại, hoặc dùng nút lưu trên máy tính.
            </p>
          </div>
          <BookmarkletCard />
        </section>
      )}

      {!isLoading && !isEmpty && filtered.length === 0 && (
        <div className="space-y-3 rounded-xl border border-dashed border-border px-4 py-10 text-center">
          <p className="text-sm text-ink-secondary">Không có mục nào khớp bộ lọc.</p>
          <Button type="button" variant="outline" onClick={clearFilters}>
            <X aria-hidden="true" />
            Bỏ lọc
          </Button>
        </div>
      )}

      {filtered.length > 0 && (
        <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4" aria-label="Mục đã lưu">
          {filtered.map((link) => (
            <li key={link.id} className="flex">
              <SavedLinkCard
                link={link}
                highlighted={highlightId === link.id}
                onToggleFavorite={toggleFavorite}
                onEdit={(l, section) => setEditing({ id: l.id, section })}
                onDelete={(l) => deleteLink.mutate(l)}
              />
            </li>
          ))}
        </ul>
      )}

      {!isEmpty && !isLoading && (
        <details className="group rounded-xl border border-border bg-surface-2/50 px-4 py-3">
          <summary className="flex min-h-9 cursor-pointer list-none items-center justify-between text-sm font-medium text-ink">
            Cách lưu nhanh hơn
            <span className="text-xs text-ink-muted group-open:hidden">Xem</span>
            <span className="hidden text-xs text-ink-muted group-open:inline">Ẩn</span>
          </summary>
          <BookmarkletCard className="mt-3" />
        </details>
      )}

      <SavedLinkEditDialog
        link={editingLink}
        section={editing?.section ?? 'details'}
        lists={lists}
        onOpenChange={(o) => {
          if (!o) setEditing(null);
        }}
      />
    </div>
  );
}
