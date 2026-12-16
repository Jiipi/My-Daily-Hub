import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import {
  Check,
  Clapperboard,
  Clock,
  Eye,
  Filter,
  Loader2,
  Plus,
  Search,
  Shuffle,
  Sparkles,
  Star,
  Tv,
  X
} from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';
import { normalizeVietnameseSearch } from '@/lib/platform';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Select } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/ui/state-blocks';
import {
  buildMovieCanonicalKey,
  MOVIE_KIND_LABELS,
  MOVIE_REGION_LIST,
  MOVIE_REGION_META,
  MOVIE_WATCH_STATUS_LABELS
} from '../../../shared/movie-catalog';
import type {
  EntertainmentBacklogItem,
  EntertainmentDurationBucket,
  EntertainmentMoodTag,
  MovieKind,
  MovieRegion,
  MovieSearchCandidate,
  MovieWatchStatus,
  SavedMovie
} from '../../../shared/types';
import { MOVIE_REGION_TONE, MovieCard, type MovieEditSection } from './MovieCard';
import { MovieEditDialog, type MovieDialogTarget } from './MovieEditDialog';
import {
  useCreateSavedMovie,
  useDeleteSavedMovie,
  useMovieCatalogSearch,
  useSavedMovies,
  useUpdateSavedMovie
} from './queries';

type RegionFilter = 'all' | MovieRegion;
type KindFilter = 'all' | MovieKind;
type WatchFilter = 'all' | MovieWatchStatus;
type MovieSort = 'watching_first' | 'newest' | 'year_desc' | 'title_asc';

type QuickPickState =
  | { source: 'library'; movieId: string; reason?: string }
  | { source: 'backlog'; item: EntertainmentBacklogItem; reason: string };

const CHIP =
  'inline-flex min-h-10 sm:min-h-8 cursor-pointer items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition-colors';
const CHIP_ON = 'border-accent bg-accent-soft text-accent-soft-fg';
const CHIP_OFF = 'border-border bg-surface text-ink-muted hover:text-ink';

const QUICK_SEARCH_EXAMPLES = [
  'Mùa hè năm ấy',
  'Khó dỗ dành',
  'Nữ hoàng nước mắt',
  'Interstellar'
] as const;

const DURATION_PRESETS: Array<{ value: EntertainmentDurationBucket; label: string }> = [
  { value: '30m', label: '30p' },
  { value: '60m', label: '60p' },
  { value: '2h_plus', label: '2h+' }
];

const MOOD_PRESETS: Array<{ value: EntertainmentMoodTag; label: string }> = [
  { value: 'chill', label: 'Thư giãn' },
  { value: 'engaging', label: 'Muốn cuốn' }
];

const WATCH_STATUS_RANK: Record<MovieWatchStatus, number> = {
  watching: 0,
  want: 1,
  watched: 2
};

export function MoviesPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { movies, isLoading, isError, error, refetch } = useSavedMovies();
  const createMovie = useCreateSavedMovie();
  const updateMovie = useUpdateSavedMovie();
  const deleteMovie = useDeleteSavedMovie();

  // Ô tìm phim tự động (lấy thông tin & poster)
  const [lookupInput, setLookupInput] = useState('');
  const [debouncedLookup, setDebouncedLookup] = useState('');
  const [savingCandidateKey, setSavingCandidateKey] = useState<string | null>(null);

  // Bộ lọc & sắp xếp trong tủ phim
  const [regionFilter, setRegionFilter] = useState<RegionFilter>('all');
  const [networkFilter, setNetworkFilter] = useState<string | null>(null);
  const [kindFilter, setKindFilter] = useState<KindFilter>('all');
  const [watchFilter, setWatchFilter] = useState<WatchFilter>('all');
  const [favoriteOnly, setFavoriteOnly] = useState(false);
  const [vaultQuery, setVaultQuery] = useState('');
  const [sortBy, setSortBy] = useState<MovieSort>('watching_first');
  const [filterOpen, setFilterOpen] = useState(false);

  // Chọn nhanh "Tối nay xem gì?"
  const [tonightDuration, setTonightDuration] = useState<EntertainmentDurationBucket | null>(null);
  const [tonightMood, setTonightMood] = useState<EntertainmentMoodTag | null>(null);
  const [pickingTonight, setPickingTonight] = useState(false);
  const [quickPickState, setQuickPickState] = useState<QuickPickState | null>(null);

  const quickPickMovie = useMemo(
    () =>
      quickPickState?.source === 'library'
        ? (movies.find((m) => m.id === quickPickState.movieId) ?? null)
        : null,
    [movies, quickPickState]
  );

  // Dialog thêm/chỉnh & làm nổi thẻ vừa lưu (tự tắt sau 2600ms)
  const [dialogTarget, setDialogTarget] = useState<MovieDialogTarget | null>(null);
  const [highlightId, setHighlightId] = useState<string | null>(null);

  useEffect(() => {
    if (!highlightId) return;
    const timer = window.setTimeout(() => setHighlightId(null), 2600);
    return () => window.clearTimeout(timer);
  }, [highlightId]);

  useEffect(() => {
    const trimmed = lookupInput.trim();
    if (trimmed.length < 2) {
      setDebouncedLookup('');
      return;
    }
    const timer = window.setTimeout(() => {
      setDebouncedLookup(trimmed);
    }, 320);
    return () => window.clearTimeout(timer);
  }, [lookupInput]);

  useEffect(() => {
    const onMobileFab = (e: Event) => {
      e.preventDefault();
      const input = document.getElementById('movie-auto-lookup-input') as HTMLInputElement | null;
      if (input) {
        input.scrollIntoView({ behavior: 'smooth', block: 'center' });
        input.focus();
      } else {
        setDialogTarget({ mode: 'create', candidate: null });
      }
    };
    window.addEventListener('nhip:mobile-fab', onMobileFab);
    return () => window.removeEventListener('nhip:mobile-fab', onMobileFab);
  }, []);

  const catalogSearch = useMovieCatalogSearch(debouncedLookup);
  const searchResults = catalogSearch.data?.results ?? [];

  const focusMovieCard = (id: string) => {
    setHighlightId(id);
    window.setTimeout(() => {
      document.getElementById(`movie-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 90);
  };

  useEffect(() => {
    const id = searchParams.get('highlight');
    if (!id || isLoading) return;
    setRegionFilter('all');
    setNetworkFilter(null);
    setKindFilter('all');
    setWatchFilter('all');
    setFavoriteOnly(false);
    setVaultQuery('');
    focusMovieCard(id);
    const next = new URLSearchParams(searchParams);
    next.delete('highlight');
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams, isLoading]);

  const savedByCanonicalKey = useMemo(() => {
    const map = new Map<string, SavedMovie>();
    for (const m of movies) {
      map.set(m.canonicalKey, m);
    }
    return map;
  }, [movies]);

  const findSavedMatch = (cand: MovieSearchCandidate): SavedMovie | null => {
    const key = buildMovieCanonicalKey({
      externalSource: cand.externalSource,
      externalId: cand.externalId,
      title: cand.title,
      year: cand.year
    });
    return savedByCanonicalKey.get(key) ?? null;
  };

  const stats = useMemo(() => {
    let want = 0;
    let watching = 0;
    let watched = 0;
    let favorites = 0;
    const byRegion: Record<MovieRegion, number> = {
      han_quoc: 0,
      trung_quoc: 0,
      viet_nam: 0,
      au_my: 0,
      nhat_ban: 0,
      thai_lan: 0,
      khac: 0
    };
    for (const m of movies) {
      if (m.watchStatus === 'want') want++;
      else if (m.watchStatus === 'watching') watching++;
      else if (m.watchStatus === 'watched') watched++;
      if (m.isFavorite) favorites++;
      byRegion[m.region] = (byRegion[m.region] ?? 0) + 1;
    }
    return { want, watching, watched, favorites, byRegion };
  }, [movies]);

  const activeRegions = useMemo(
    () => MOVIE_REGION_LIST.filter((r) => (stats.byRegion[r.id] ?? 0) > 0),
    [stats.byRegion]
  );

  const availableNetworks = useMemo(() => {
    const scopedMovies =
      regionFilter === 'all' ? movies : movies.filter((m) => m.region === regionFilter);

    const counts = new Map<string, number>();
    for (const m of scopedMovies) {
      const net = m.network.trim();
      if (!net || net.toLowerCase() === 'chưa rõ đài') continue;
      counts.set(net, (counts.get(net) ?? 0) + 1);
    }

    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'vi'))
      .map(([name, count]) => ({ name, count }))
      .slice(0, 14);
  }, [movies, regionFilter]);

  const selectRegionFilter = (nextRegion: RegionFilter) => {
    setRegionFilter(nextRegion);
    if (nextRegion !== 'all' && networkFilter) {
      const inSaved = movies.some(
        (m) =>
          m.region === nextRegion &&
          m.network.trim().toLowerCase() === networkFilter.toLowerCase()
      );
      if (!inSaved) {
        setNetworkFilter(null);
      }
    }
  };

  const clearFilters = () => {
    setRegionFilter('all');
    setNetworkFilter(null);
    setKindFilter('all');
    setWatchFilter('all');
    setFavoriteOnly(false);
    setVaultQuery('');
  };

  const popoverFilterCount =
    (regionFilter !== 'all' ? 1 : 0) +
    (networkFilter !== null ? 1 : 0) +
    (kindFilter !== 'all' ? 1 : 0);

  const hasActiveFilter =
    popoverFilterCount > 0 ||
    watchFilter !== 'all' ||
    favoriteOnly ||
    vaultQuery.trim().length > 0;

  const filteredMovies = useMemo(() => {
    const q = normalizeVietnameseSearch(vaultQuery);
    const list = movies.filter((m) => {
      if (regionFilter !== 'all' && m.region !== regionFilter) return false;
      if (
        networkFilter &&
        m.network.trim().toLowerCase() !== networkFilter.trim().toLowerCase()
      ) {
        return false;
      }
      if (kindFilter !== 'all' && m.kind !== kindFilter) return false;
      if (watchFilter !== 'all' && m.watchStatus !== watchFilter) return false;
      if (favoriteOnly && !m.isFavorite) return false;
      if (q) {
        const regionLabel = MOVIE_REGION_META[m.region]?.label ?? '';
        const haystack = normalizeVietnameseSearch(
          `${m.title} ${m.originalTitle ?? ''} ${m.network} ${regionLabel} ${m.year ?? ''} ${m.note ?? ''}`
        );
        if (!haystack.includes(q)) return false;
      }
      return true;
    });

    const sorted = [...list];
    if (sortBy === 'watching_first') {
      sorted.sort(
        (a, b) =>
          WATCH_STATUS_RANK[a.watchStatus] - WATCH_STATUS_RANK[b.watchStatus] ||
          b.createdAt.localeCompare(a.createdAt)
      );
    } else if (sortBy === 'newest') {
      sorted.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    } else if (sortBy === 'year_desc') {
      sorted.sort(
        (a, b) => (b.year ?? 0) - (a.year ?? 0) || a.title.localeCompare(b.title, 'vi')
      );
    } else {
      sorted.sort((a, b) => a.title.localeCompare(b.title, 'vi'));
    }
    return sorted;
  }, [movies, regionFilter, networkFilter, kindFilter, watchFilter, favoriteOnly, vaultQuery, sortBy]);

  const pickLocalFilteredMovie = (reason?: string) => {
    const basePool = filteredMovies.length > 0 ? filteredMovies : movies;
    if (basePool.length === 0) return;
    const preferred = basePool.filter(
      (m) => m.watchStatus === 'want' || m.watchStatus === 'watching'
    );
    const pool = preferred.length > 0 ? preferred : basePool;
    const currentId = quickPickState?.source === 'library' ? quickPickState.movieId : null;
    const candidates =
      currentId && pool.length > 1 ? pool.filter((m) => m.id !== currentId) : pool;
    const picked = candidates[Math.floor(Math.random() * candidates.length)] ?? pool[0];
    if (picked) {
      setQuickPickState({ source: 'library', movieId: picked.id, reason });
    }
  };

  const handleQuickPick = async () => {
    if (movies.length === 0) return;

    // Nếu người dùng chọn preset thời lượng / tâm trạng -> gọi AI/backlog picker rồi fallback về tủ phim hiện tại
    if (tonightDuration !== null || tonightMood !== null) {
      setPickingTonight(true);
      try {
        const excludeIds =
          quickPickState?.source === 'backlog' ? [quickPickState.item.id] : undefined;
        const res = await api.pickEntertainmentItem({
          durationBucket: tonightDuration ?? '60m',
          moodTag: tonightMood ?? 'chill',
          excludeIds
        });
        if (res.item) {
          const matchingLocal = movies.find(
            (m) =>
              normalizeVietnameseSearch(m.title) === normalizeVietnameseSearch(res.item!.title)
          );
          if (matchingLocal) {
            setQuickPickState({
              source: 'library',
              movieId: matchingLocal.id,
              reason: res.reason
            });
          } else {
            setQuickPickState({
              source: 'backlog',
              item: res.item,
              reason: res.reason
            });
          }
          return;
        }
      } catch {
        // Fallback mượt về chọn ngẫu nhiên từ tủ phim đang lọc
      } finally {
        setPickingTonight(false);
      }
      pickLocalFilteredMovie('Chọn ngẫu nhiên từ tủ phim đang hiển thị.');
      return;
    }

    pickLocalFilteredMovie();
  };

  const handleQuickSaveCandidate = async (cand: MovieSearchCandidate) => {
    const candKey = `${cand.externalSource}:${cand.externalId}`;
    setSavingCandidateKey(candKey);
    try {
      const res = await createMovie.mutateAsync({
        externalSource: cand.externalSource,
        externalId: cand.externalId,
        title: cand.title,
        originalTitle: cand.originalTitle,
        year: cand.year,
        kind: cand.kind,
        region: cand.region,
        network: cand.network,
        posterUrl: cand.posterUrl,
        watchStatus: 'want',
        isFavorite: false
      });

      if (res.duplicate) {
        toast.info(`"${res.movie.title}" đã có trong tủ phim.`);
      } else {
        toast.success(`Đã lưu "${res.movie.title}".`);
      }
      setLookupInput('');
      setDebouncedLookup('');
      clearFilters();
      focusMovieCard(res.movie.id);
    } finally {
      setSavingCandidateKey(null);
    }
  };

  const showQuickPickBanner =
    (quickPickState?.source === 'library' && quickPickMovie !== null) ||
    quickPickState?.source === 'backlog';

  return (
    <div className="space-y-6">
      {/* Hero Bento Cinema Banner */}
      <header className="bento-hero-surface rounded-[var(--radius-xl)] border border-accent/25 p-5 sm:p-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0 space-y-2">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-surface/80 dark:bg-surface-2/70 border border-border/80 px-2.5 py-0.5 text-[11px] font-medium text-ink-secondary">
            <Clapperboard className="size-3.5 text-accent" aria-hidden="true" />
            <span>Tủ phim &amp; Chọn nhanh tối nay</span>
          </div>
          <h1 className="font-display text-3xl font-semibold tracking-tight text-ink sm:text-4xl leading-none">
            Tủ Phim
          </h1>
          {movies.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 text-xs font-mono tabular-nums pt-0.5">
              <span className="rounded-full bg-surface/85 dark:bg-surface-2/70 border border-border/80 px-2.5 py-0.5 text-ink font-medium">
                {movies.length} phim
              </span>
              <span className="rounded-full bg-accent-soft/90 text-accent-soft-fg border border-accent/25 px-2.5 py-0.5 font-medium">
                {stats.watching} đang xem
              </span>
              <span className="rounded-full bg-surface/80 dark:bg-surface-2/60 border border-border/70 px-2.5 py-0.5 text-ink-secondary">
                {stats.want} muốn xem
              </span>
              <span className="rounded-full bg-status-success-soft/80 text-status-success-fg border border-status-success/25 px-2.5 py-0.5">
                {stats.watched} đã xem
              </span>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Button
            type="button"
            onClick={() => setDialogTarget({ mode: 'create', candidate: null })}
            className="min-h-10"
          >
            <Plus className="size-4" aria-hidden="true" />
            <span>Thêm thủ công</span>
          </Button>
        </div>
      </header>

      {/* Thanh chọn nhanh "Tối nay xem gì?" */}
      {movies.length > 0 && (
        <section
          aria-label="Tối nay xem gì"
          className="bento-card rounded-[var(--radius-lg)] border border-border/90 p-3.5 sm:p-4 space-y-3"
        >
          <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap items-center gap-1.5 min-w-0">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink mr-1">
                <Sparkles className="size-3.5 text-accent shrink-0" aria-hidden="true" />
                <span>Tối nay xem gì?</span>
              </span>

              <div className="inline-flex items-center gap-1" role="group" aria-label="Thời lượng xem">
                <Clock className="size-3 text-ink-muted mr-0.5 hidden sm:inline" aria-hidden="true" />
                {DURATION_PRESETS.map((d) => {
                  const active = tonightDuration === d.value;
                  return (
                    <button
                      key={d.value}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setTonightDuration(active ? null : d.value)}
                      className={cn(
                        'min-h-9 sm:min-h-7 px-2 rounded-md border text-[11px] font-mono tabular-nums font-medium cursor-pointer transition-colors',
                        active ? CHIP_ON : CHIP_OFF
                      )}
                    >
                      {d.label}
                    </button>
                  );
                })}
              </div>

              <span className="text-border-strong hidden sm:inline" aria-hidden="true">
                ·
              </span>

              <div className="inline-flex items-center gap-1" role="group" aria-label="Tâm trạng xem">
                {MOOD_PRESETS.map((m) => {
                  const active = tonightMood === m.value;
                  return (
                    <button
                      key={m.value}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setTonightMood(active ? null : m.value)}
                      className={cn(
                        'min-h-9 sm:min-h-7 px-2.5 rounded-md border text-[11px] font-medium cursor-pointer transition-colors',
                        active ? CHIP_ON : CHIP_OFF
                      )}
                    >
                      {m.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={pickingTonight}
              onClick={() => void handleQuickPick()}
              className="min-h-10 sm:min-h-8 shrink-0 bg-surface self-start lg:self-auto"
            >
              {pickingTonight ? (
                <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Shuffle className="size-3.5" aria-hidden="true" />
              )}
              <span>Chọn nhanh</span>
            </Button>
          </div>

          {showQuickPickBanner && (
            <div
              role="region"
              aria-label="Phim chọn nhanh"
              className="flex flex-col gap-3 rounded-lg border border-accent/40 bg-accent-soft/30 p-3 sm:flex-row sm:items-center sm:justify-between"
            >
              {quickPickState?.source === 'library' && quickPickMovie ? (
                <>
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="aspect-[2/3] w-11 shrink-0 overflow-hidden rounded-md border border-border bg-surface">
                      {quickPickMovie.posterUrl ? (
                        <img
                          src={quickPickMovie.posterUrl}
                          alt={quickPickMovie.title}
                          referrerPolicy="no-referrer"
                          className="size-full object-cover"
                        />
                      ) : (
                        <div className="flex size-full items-center justify-center text-ink-muted">
                          <Clapperboard className="size-4" aria-hidden="true" />
                        </div>
                      )}
                    </div>
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-[11px] font-medium uppercase tracking-wide text-accent">
                        Gợi ý xem ngay
                      </p>
                      <p className="truncate text-sm font-semibold text-ink">
                        {quickPickMovie.title}
                      </p>
                      <p className="text-xs text-ink-secondary">
                        {MOVIE_REGION_META[quickPickMovie.region].shortLabel} ·{' '}
                        {quickPickMovie.network} · {MOVIE_KIND_LABELS[quickPickMovie.kind]}
                        {quickPickMovie.year ? ` · ${quickPickMovie.year}` : ''}
                      </p>
                      {quickPickState.reason && (
                        <p className="text-[11px] text-ink-muted">{quickPickState.reason}</p>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {quickPickMovie.watchStatus !== 'watching' && (
                      <Button
                        type="button"
                        size="sm"
                        disabled={updateMovie.isPending}
                        onClick={() => {
                          const title = quickPickMovie.title;
                          updateMovie.mutate(
                            {
                              id: quickPickMovie.id,
                              patch: { watchStatus: 'watching' }
                            },
                            {
                              onSuccess: () => {
                                toast.success(`Đã chuyển "${title}" sang Đang xem.`);
                              }
                            }
                          );
                        }}
                        className="min-h-9 sm:min-h-8"
                      >
                        <Eye className="size-3.5" aria-hidden="true" />
                        <span>Đang xem</span>
                      </Button>
                    )}
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => void handleQuickPick()}
                      className="min-h-9 sm:min-h-8 bg-surface"
                    >
                      <Shuffle className="size-3.5" aria-hidden="true" />
                      <span>Chọn lại</span>
                    </Button>
                    <Button
                      type="button"
                      size="icon-sm"
                      variant="ghost"
                      aria-label="Đóng gợi ý chọn nhanh"
                      className="min-h-10 min-w-10 sm:min-h-8 sm:min-w-8"
                      onClick={() => setQuickPickState(null)}
                    >
                      <X className="size-4" aria-hidden="true" />
                    </Button>
                  </div>
                </>
              ) : quickPickState?.source === 'backlog' ? (
                <>
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="aspect-[2/3] w-11 shrink-0 overflow-hidden rounded-md border border-border bg-surface">
                      {quickPickState.item.posterUrl ? (
                        <img
                          src={quickPickState.item.posterUrl}
                          alt={quickPickState.item.title}
                          referrerPolicy="no-referrer"
                          className="size-full object-cover"
                        />
                      ) : (
                        <div className="flex size-full items-center justify-center text-ink-muted">
                          <Clapperboard className="size-4" aria-hidden="true" />
                        </div>
                      )}
                    </div>
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-[11px] font-medium uppercase tracking-wide text-accent">
                        Gợi ý xem ngay
                      </p>
                      <p className="truncate text-sm font-semibold text-ink">
                        {quickPickState.item.title}
                      </p>
                      <p className="text-xs text-ink-secondary">{quickPickState.reason}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => void handleQuickPick()}
                      className="min-h-9 sm:min-h-8 bg-surface"
                    >
                      <Shuffle className="size-3.5" aria-hidden="true" />
                      <span>Chọn lại</span>
                    </Button>
                    <Button
                      type="button"
                      size="icon-sm"
                      variant="ghost"
                      aria-label="Đóng gợi ý chọn nhanh"
                      className="min-h-10 min-w-10 sm:min-h-8 sm:min-w-8"
                      onClick={() => setQuickPickState(null)}
                    >
                      <X className="size-4" aria-hidden="true" />
                    </Button>
                  </div>
                </>
              ) : null}
            </div>
          )}
        </section>
      )}

      {/* Tìm & Thêm phim */}
      <section
        aria-label="Tìm và thêm phim"
        className="bento-card space-y-2.5 rounded-[var(--radius-lg)] border border-border/90 p-3.5 sm:p-4"
      >
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor="movie-auto-lookup-input" className="text-xs font-semibold text-ink">
              Thêm phim
            </Label>
            <span className="text-[11px] text-ink-muted hidden sm:inline">
              Hỗ trợ cả phim VTV, Hàn, Trung, Âu Mỹ &amp; Anime
            </span>
          </div>
          <div className="relative">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-muted"
              aria-hidden="true"
            />
            <Input
              id="movie-auto-lookup-input"
              value={lookupInput}
              maxLength={120}
              placeholder="Gõ tên phim để tìm & lưu…"
              onChange={(e) => setLookupInput(e.target.value)}
              className="min-h-11 sm:min-h-9 pr-11 sm:pr-9 pl-9"
            />
            {lookupInput && (
              <button
                type="button"
                onClick={() => {
                  setLookupInput('');
                  setDebouncedLookup('');
                }}
                aria-label="Xoá từ khoá tìm phim"
                className="absolute top-1/2 right-0 sm:right-2 flex min-h-11 min-w-11 sm:min-h-7 sm:min-w-7 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-ink-muted hover:bg-surface-2 hover:text-ink"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        {lookupInput.trim().length >= 2 && (
          <div className="space-y-2 pt-1">
            {catalogSearch.isFetching && searchResults.length === 0 ? (
              <div className="flex items-center gap-2 rounded-lg border border-border bg-surface-2/60 px-3 py-3 text-xs text-ink-muted">
                <Loader2 className="size-4 animate-spin text-accent" aria-hidden="true" />
                <span>Đang tìm phim…</span>
              </div>
            ) : catalogSearch.isError ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-surface-2 px-3 py-3 text-xs text-ink-secondary">
                <span>Không kết nối được nguồn tra cứu.</span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    setDialogTarget({
                      mode: 'create',
                      candidate: {
                        externalSource: 'manual',
                        externalId: '',
                        title: lookupInput.trim(),
                        originalTitle: null,
                        year: null,
                        kind: 'series',
                        region: 'han_quoc',
                        network: 'Netflix',
                        posterUrl: null,
                        subtitle: null
                      }
                    })
                  }
                >
                  Thêm thủ công &ldquo;{lookupInput.trim().slice(0, 32)}&rdquo;
                </Button>
              </div>
            ) : debouncedLookup && searchResults.length === 0 && !catalogSearch.isFetching ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-dashed border-border bg-surface-2/50 px-3 py-3 text-xs text-ink-secondary">
                <span>Không tìm thấy &ldquo;{debouncedLookup}&rdquo;.</span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    setDialogTarget({
                      mode: 'create',
                      candidate: {
                        externalSource: 'manual',
                        externalId: '',
                        title: debouncedLookup,
                        originalTitle: null,
                        year: null,
                        kind: 'series',
                        region: 'han_quoc',
                        network: 'Netflix',
                        posterUrl: null,
                        subtitle: null
                      }
                    })
                  }
                >
                  <Plus className="size-3.5" aria-hidden="true" />
                  Thêm thủ công
                </Button>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                {searchResults.map((cand) => {
                  const candKey = `${cand.externalSource}:${cand.externalId}`;
                  const existingSaved = findSavedMatch(cand);
                  const isSavingThis = savingCandidateKey === candKey;
                  const regionMeta = MOVIE_REGION_META[cand.region] ?? MOVIE_REGION_META.khac;
                  const showOrig =
                    Boolean(cand.originalTitle) &&
                    cand.originalTitle!.trim().toLowerCase() !== cand.title.trim().toLowerCase();

                  return (
                    <div
                      key={candKey}
                      className="flex min-w-0 gap-3 rounded-xl border border-border bg-surface-2/50 p-2.5 transition-colors hover:border-accent/60"
                    >
                      <div className="relative aspect-[2/3] w-16 shrink-0 overflow-hidden rounded-lg border border-border bg-surface sm:w-[72px]">
                        {cand.posterUrl ? (
                          <img
                            src={cand.posterUrl}
                            alt={`Poster ${cand.title}`}
                            loading="lazy"
                            referrerPolicy="no-referrer"
                            className="size-full object-cover"
                          />
                        ) : (
                          <div className="flex size-full items-center justify-center text-ink-muted">
                            <Clapperboard className="size-5" aria-hidden="true" />
                          </div>
                        )}
                      </div>

                      <div className="flex min-w-0 flex-1 flex-col justify-between gap-2">
                        <div className="min-w-0 space-y-1">
                          <p className="line-clamp-1 text-sm font-semibold text-ink">
                            {cand.title}
                          </p>
                          {showOrig && (
                            <p className="truncate text-xs text-ink-muted">{cand.originalTitle}</p>
                          )}

                          <div className="flex flex-wrap items-center gap-1">
                            <span
                              className={cn(
                                'inline-flex items-center rounded px-1.5 py-0.5 text-[11px] font-medium',
                                MOVIE_REGION_TONE[cand.region]
                              )}
                            >
                              {regionMeta.shortLabel}
                            </span>
                            <span className="inline-flex items-center gap-1 rounded border border-border bg-surface px-1.5 py-0.5 text-[11px] font-medium text-ink-secondary">
                              <Tv className="size-2.5 shrink-0" aria-hidden="true" />
                              <span className="max-w-36 truncate">{cand.network}</span>
                            </span>
                            <span className="rounded bg-surface px-1.5 py-0.5 text-[11px] text-ink-muted">
                              {MOVIE_KIND_LABELS[cand.kind]}
                              {cand.year ? ` · ${cand.year}` : ''}
                            </span>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          {existingSaved ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                setLookupInput('');
                                setDebouncedLookup('');
                                clearFilters();
                                focusMovieCard(existingSaved.id);
                              }}
                              className="min-h-9 sm:min-h-8 px-2.5 text-xs"
                            >
                              <Check className="size-3.5 text-accent" aria-hidden="true" />
                              Đã có trong tủ
                            </Button>
                          ) : (
                            <Button
                              type="button"
                              size="sm"
                              disabled={createMovie.isPending}
                              onClick={() => void handleQuickSaveCandidate(cand)}
                              className="min-h-9 sm:min-h-8 px-2.5 text-xs"
                            >
                              {isSavingThis ? (
                                <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                              ) : (
                                <Plus className="size-3.5" aria-hidden="true" />
                              )}
                              Lưu ngay
                            </Button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Thanh lọc + Sắp xếp gọn nhẹ */}
      {movies.length > 0 && (
        <section aria-label="Bộ lọc tủ phim" className="space-y-2.5">
          <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                aria-pressed={watchFilter === 'all' && !favoriteOnly}
                onClick={() => {
                  setWatchFilter('all');
                  setFavoriteOnly(false);
                }}
                className={cn(CHIP, watchFilter === 'all' && !favoriteOnly ? CHIP_ON : CHIP_OFF)}
              >
                <span>Tất cả</span>
                <span className="font-mono text-[11px]">{movies.length}</span>
              </button>

              {(['want', 'watching', 'watched'] as const).map((st) => {
                const active = watchFilter === st;
                return (
                  <button
                    key={st}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setWatchFilter(active ? 'all' : st)}
                    className={cn(CHIP, active ? CHIP_ON : CHIP_OFF)}
                  >
                    {MOVIE_WATCH_STATUS_LABELS[st]}
                  </button>
                );
              })}

              <button
                type="button"
                aria-pressed={favoriteOnly}
                onClick={() => setFavoriteOnly((prev) => !prev)}
                className={cn(CHIP, favoriteOnly ? CHIP_ON : CHIP_OFF)}
              >
                <Star
                  className={cn('size-3.5', favoriteOnly && 'fill-current text-status-warning')}
                  aria-hidden="true"
                />
                <span>Yêu thích</span>
                {stats.favorites > 0 && (
                  <span className="font-mono text-[11px]">{stats.favorites}</span>
                )}
              </button>

              {/* Popover lọc nâng cao: Khu vực, Đài, Định dạng */}
              <Popover open={filterOpen} onOpenChange={setFilterOpen}>
                <PopoverTrigger
                  render={
                    <button
                      type="button"
                      aria-expanded={filterOpen}
                      className={cn(CHIP, popoverFilterCount > 0 ? CHIP_ON : CHIP_OFF)}
                    >
                      <Filter className="size-3.5" aria-hidden="true" />
                      <span>Lọc</span>
                      {popoverFilterCount > 0 && (
                        <span className="font-mono text-[11px]">{popoverFilterCount}</span>
                      )}
                    </button>
                  }
                />
                <PopoverContent align="start" className="w-80 space-y-3 p-3.5">
                  {activeRegions.length > 0 && (
                    <div className="space-y-1.5">
                      <p className="text-xs font-medium text-ink-secondary">Khu vực</p>
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          aria-pressed={regionFilter === 'all'}
                          onClick={() => selectRegionFilter('all')}
                          className={cn(CHIP, regionFilter === 'all' ? CHIP_ON : CHIP_OFF)}
                        >
                          Tất cả
                        </button>
                        {activeRegions.map((r) => {
                          const active = regionFilter === r.id;
                          return (
                            <button
                              key={r.id}
                              type="button"
                              aria-pressed={active}
                              onClick={() => selectRegionFilter(active ? 'all' : r.id)}
                              className={cn(CHIP, active ? CHIP_ON : CHIP_OFF)}
                            >
                              <span>{r.shortLabel}</span>
                              <span className="font-mono text-[11px]">{stats.byRegion[r.id]}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {availableNetworks.length > 0 && (
                    <div className="space-y-1.5 border-t border-border pt-2.5">
                      <p className="text-xs font-medium text-ink-secondary">Đài / Nền tảng</p>
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          aria-pressed={networkFilter === null}
                          onClick={() => setNetworkFilter(null)}
                          className={cn(CHIP, networkFilter === null ? CHIP_ON : CHIP_OFF)}
                        >
                          Tất cả
                        </button>
                        {availableNetworks.map((net) => {
                          const active =
                            networkFilter !== null &&
                            networkFilter.toLowerCase() === net.name.toLowerCase();
                          return (
                            <button
                              key={net.name}
                              type="button"
                              aria-pressed={active}
                              onClick={() => setNetworkFilter(active ? null : net.name)}
                              className={cn(CHIP, active ? CHIP_ON : CHIP_OFF)}
                            >
                              <span>{net.name}</span>
                              <span className="font-mono text-[11px]">{net.count}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div className="space-y-1.5 border-t border-border pt-2.5">
                    <p className="text-xs font-medium text-ink-secondary">Định dạng</p>
                    <div className="flex flex-wrap gap-1.5">
                      {(['all', 'series', 'movie', 'anime'] as const).map((k) => {
                        const active = kindFilter === k;
                        const label = k === 'all' ? 'Tất cả' : MOVIE_KIND_LABELS[k];
                        return (
                          <button
                            key={k}
                            type="button"
                            aria-pressed={active}
                            onClick={() => setKindFilter(k)}
                            className={cn(CHIP, active ? CHIP_ON : CHIP_OFF)}
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </PopoverContent>
              </Popover>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full lg:w-auto">
              <div className="relative flex-1 lg:w-56">
                <Label htmlFor="movie-vault-filter-input" className="sr-only">
                  Tìm trong tủ phim
                </Label>
                <Search
                  className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-ink-muted"
                  aria-hidden="true"
                />
                <Input
                  id="movie-vault-filter-input"
                  value={vaultQuery}
                  placeholder="Lọc theo tên, đài, ghi chú…"
                  onChange={(e) => setVaultQuery(e.target.value)}
                  className="h-10 pr-10 pl-8 text-sm sm:h-8 sm:pr-8 sm:text-xs"
                />
                {vaultQuery && (
                  <button
                    type="button"
                    onClick={() => setVaultQuery('')}
                    aria-label="Xoá chữ lọc tủ phim"
                    className="absolute top-1/2 right-0 sm:right-1.5 flex min-h-10 min-w-10 sm:min-h-6 sm:min-w-6 -translate-y-1/2 cursor-pointer items-center justify-center rounded text-ink-muted hover:text-ink"
                  >
                    <X className="size-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>

              <div className="sm:w-40 shrink-0">
                <Label htmlFor="movie-vault-sort" className="sr-only">
                  Sắp xếp tủ phim
                </Label>
                <Select
                  id="movie-vault-sort"
                  selectSize="sm"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as MovieSort)}
                >
                  <option value="watching_first">Đang xem trước</option>
                  <option value="newest">Mới lưu</option>
                  <option value="year_desc">Năm mới nhất</option>
                  <option value="title_asc">A–Z</option>
                </Select>
              </div>
            </div>
          </div>

          {hasActiveFilter && (
            <div className="flex flex-wrap items-center gap-1.5 text-xs text-ink-muted">
              <span>
                Hiển thị <strong className="font-semibold text-ink">{filteredMovies.length}</strong>{' '}
                / {movies.length}
              </span>
              {regionFilter !== 'all' && (
                <button
                  type="button"
                  onClick={() => selectRegionFilter('all')}
                  className="inline-flex min-h-8 sm:min-h-6 items-center gap-1 rounded bg-accent-soft px-2 py-0.5 text-accent-soft-fg cursor-pointer"
                >
                  {MOVIE_REGION_META[regionFilter].shortLabel}
                  <X className="size-3" aria-hidden="true" />
                </button>
              )}
              {networkFilter && (
                <button
                  type="button"
                  onClick={() => setNetworkFilter(null)}
                  className="inline-flex min-h-8 sm:min-h-6 items-center gap-1 rounded bg-accent-soft px-2 py-0.5 text-accent-soft-fg cursor-pointer"
                >
                  {networkFilter}
                  <X className="size-3" aria-hidden="true" />
                </button>
              )}
              {kindFilter !== 'all' && (
                <button
                  type="button"
                  onClick={() => setKindFilter('all')}
                  className="inline-flex min-h-8 sm:min-h-6 items-center gap-1 rounded bg-accent-soft px-2 py-0.5 text-accent-soft-fg cursor-pointer"
                >
                  {MOVIE_KIND_LABELS[kindFilter]}
                  <X className="size-3" aria-hidden="true" />
                </button>
              )}
              <button
                type="button"
                onClick={clearFilters}
                className="ml-auto cursor-pointer font-medium text-accent hover:underline min-h-8 px-1"
              >
                Xoá lọc
              </button>
            </div>
          )}
        </section>
      )}

      {/* Lưới Poster 2:3 */}
      {isLoading ? (
        <div
          role="status"
          className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5"
          aria-label="Đang tải tủ phim"
        >
          {Array.from({ length: 5 }).map((_, idx) => (
            <div
              key={idx}
              className="space-y-2.5 overflow-hidden rounded-xl border border-border bg-surface p-2.5"
            >
              <Skeleton className="aspect-[2/3] w-full rounded-lg" />
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-3 w-1/2" />
            </div>
          ))}
        </div>
      ) : isError ? (
        <ErrorState
          title="Chưa tải được danh sách tủ phim"
          description={
            error instanceof Error ? error.message : 'Kết nối tạm gián đoạn. Vui lòng thử lại.'
          }
          onRetry={() => void refetch()}
        />
      ) : movies.length === 0 ? (
        <EmptyState
          icon={<Clapperboard className="size-6" />}
          title="Chưa có phim nào"
          description="Gõ tên phim ở ô trên để tìm và lưu poster theo Quốc gia & Đài."
        >
          <div className="flex flex-wrap justify-center gap-1.5 pt-1">
            {QUICK_SEARCH_EXAMPLES.map((sample) => (
              <button
                key={sample}
                type="button"
                onClick={() => setLookupInput(sample)}
                className="min-h-10 sm:min-h-8 cursor-pointer rounded-md border border-border bg-surface-2 px-3 text-xs font-medium text-ink-secondary transition-colors hover:border-accent hover:text-ink"
              >
                {sample}
              </button>
            ))}
          </div>
        </EmptyState>
      ) : filteredMovies.length === 0 ? (
        <EmptyState
          compact
          icon={<Clapperboard className="size-5" />}
          title="Không có phim nào khớp bộ lọc"
          action={
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={clearFilters}
              className="min-h-10 sm:min-h-8"
            >
              Xoá bộ lọc
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5">
          {filteredMovies.map((movie) => (
            <MovieCard
              key={movie.id}
              movie={movie}
              highlighted={highlightId === movie.id}
              onFilterRegion={(reg) => selectRegionFilter(reg)}
              onFilterNetwork={(net) => setNetworkFilter(net)}
              onChangeWatchStatus={(m, nextStatus) =>
                updateMovie.mutate({ id: m.id, patch: { watchStatus: nextStatus } })
              }
              onToggleFavorite={(m) =>
                updateMovie.mutate({ id: m.id, patch: { isFavorite: !m.isFavorite } })
              }
              onEdit={(m, section: MovieEditSection) =>
                setDialogTarget({ mode: 'edit', movie: m, section })
              }
              onDelete={(m) => deleteMovie.mutate(m)}
            />
          ))}
        </div>
      )}

      <MovieEditDialog
        target={dialogTarget}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setDialogTarget(null);
        }}
        onSaved={(saved) => {
          setLookupInput('');
          setDebouncedLookup('');
          focusMovieCard(saved.id);
        }}
      />
    </div>
  );
}
