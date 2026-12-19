import { useEffect, useMemo, useRef, useState } from 'react';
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
import { PageHeader } from '@/components/ui/page-header';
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
import { MovieCard, type MovieEditSection } from './MovieCard';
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

  // Ô tìm phim tự động (Modal tìm & lưu tức thì kiểu Command/Spotlight)
  const [lookupOpen, setLookupOpen] = useState(false);
  const [tonightOpen, setTonightOpen] = useState(false);
  const [lookupInput, setLookupInput] = useState('');
  const [debouncedLookup, setDebouncedLookup] = useState('');
  const [savingCandidateKey, setSavingCandidateKey] = useState<string | null>(null);

  // Bộ lọc & sắp xếp trong tủ phim (đồng bộ hai chiều với URL query params)
  const [regionFilter, setRegionFilter] = useState<RegionFilter>(() => {
    const r = searchParams.get('region');
    return r && (r === 'all' || r in MOVIE_REGION_META) ? (r as RegionFilter) : 'all';
  });
  const [networkFilter, setNetworkFilter] = useState<string | null>(() => {
    const n = searchParams.get('network')?.trim();
    return n || null;
  });
  const [kindFilter, setKindFilter] = useState<KindFilter>(() => {
    const k = searchParams.get('kind');
    return k === 'movie' || k === 'series' || k === 'anime' ? k : 'all';
  });
  const [watchFilter, setWatchFilter] = useState<WatchFilter>(() => {
    const s = searchParams.get('status');
    return s === 'want' || s === 'watching' || s === 'watched' ? s : 'all';
  });
  const [favoriteOnly, setFavoriteOnly] = useState<boolean>(() => searchParams.get('fav') === '1');
  const [vaultQuery, setVaultQuery] = useState<string>(() => searchParams.get('q') ?? '');
  const [sortBy, setSortBy] = useState<MovieSort>(() => {
    const s = searchParams.get('sort');
    return s === 'watching_first' || s === 'newest' || s === 'year_desc' || s === 'title_asc'
      ? s
      : 'watching_first';
  });
  const [filterOpen, setFilterOpen] = useState(false);

  // Chọn nhanh "Tối nay xem gì?"
  const [tonightDuration, setTonightDuration] = useState<EntertainmentDurationBucket | null>(null);
  const [tonightMood, setTonightMood] = useState<EntertainmentMoodTag | null>(null);
  const [pickingTonight, setPickingTonight] = useState(false);
  const [quickPickState, setQuickPickState] = useState<QuickPickState | null>(null);
  const seenTonightIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    seenTonightIdsRef.current.clear();
  }, [
    tonightDuration,
    tonightMood,
    regionFilter,
    networkFilter,
    kindFilter,
    watchFilter,
    favoriteOnly,
    vaultQuery
  ]);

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
      setLookupOpen(true);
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
    const lookupParam = searchParams.get('lookup')?.trim();
    if (!lookupParam) return;
    setLookupInput(lookupParam);
    setDebouncedLookup(lookupParam);
    setLookupOpen(true);
    const next = new URLSearchParams(searchParams);
    next.delete('lookup');
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams]);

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
          setOrDel('region', regionFilter !== 'all' ? regionFilter : null);
          setOrDel('network', networkFilter);
          setOrDel('kind', kindFilter !== 'all' ? kindFilter : null);
          setOrDel('status', watchFilter !== 'all' ? watchFilter : null);
          setOrDel('fav', favoriteOnly ? '1' : null);
          setOrDel('q', vaultQuery.trim() || null);
          setOrDel('sort', sortBy !== 'watching_first' ? sortBy : null);
          return next.toString() === prev.toString() ? prev : next;
        },
        { replace: true }
      );
    }, 150);
    return () => window.clearTimeout(timer);
  }, [
    regionFilter,
    networkFilter,
    kindFilter,
    watchFilter,
    favoriteOnly,
    vaultQuery,
    sortBy,
    searchParams,
    setSearchParams
  ]);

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
    let candidates = pool.filter((m) => !seenTonightIdsRef.current.has(m.id));
    if (candidates.length === 0) {
      seenTonightIdsRef.current.clear();
      candidates = currentId && pool.length > 1 ? pool.filter((m) => m.id !== currentId) : pool;
    }

    let narrowed = candidates;
    if (tonightDuration) {
      const targetKind: MovieKind =
        tonightDuration === '30m' ? 'anime' : tonightDuration === '60m' ? 'series' : 'movie';
      const byKind = narrowed.filter((m) => m.kind === targetKind);
      if (byKind.length > 0) narrowed = byKind;
    }
    if (tonightMood) {
      const byMood = narrowed.filter((m) => {
        const note = (m.note ?? '').toLowerCase();
        if (tonightMood === 'chill') {
          return /chữa lành|nhẹ|chill|thư giãn|đời thường|hài|tình cảm/i.test(note) || m.kind !== 'movie';
        }
        return /cuốn|gay cấn|kịch tính|hành động|trinh thám/i.test(note) || m.isFavorite || m.kind === 'movie';
      });
      if (byMood.length > 0) narrowed = byMood;
    }

    const picked = narrowed[Math.floor(Math.random() * narrowed.length)] ?? pool[0];
    if (picked) {
      seenTonightIdsRef.current.add(picked.id);
      setQuickPickState({ source: 'library', movieId: picked.id, reason });
    }
  };

  const handleQuickPick = async () => {
    if (movies.length === 0) return;

    // Nếu người dùng chọn preset thời lượng / tâm trạng -> gọi AI/backlog picker (kết hợp saved_movies)
    if (tonightDuration !== null || tonightMood !== null) {
      setPickingTonight(true);
      try {
        const currentId =
          quickPickState?.source === 'backlog'
            ? quickPickState.item.id
            : quickPickState?.source === 'library'
              ? quickPickState.movieId
              : null;
        if (currentId) seenTonightIdsRef.current.add(currentId);

        const requestPick = (excludeList: string[]) =>
          api.pickEntertainmentItem({
            durationBucket: tonightDuration ?? '60m',
            moodTag: tonightMood ?? 'chill',
            excludeIds: excludeList.length > 0 ? excludeList : undefined,
            mediaTypes: ['movie', 'anime']
          });

        let res = await requestPick(Array.from(seenTonightIdsRef.current));
        if (!res.item && seenTonightIdsRef.current.size > 0) {
          seenTonightIdsRef.current.clear();
          res = await requestPick(currentId ? [currentId] : []);
        }

        if (res.item) {
          seenTonightIdsRef.current.add(res.item.id);
          const matchingLocal = movies.find(
            (m) =>
              m.id === res.item!.id ||
              normalizeVietnameseSearch(m.title) === normalizeVietnameseSearch(res.item!.title)
          );
          if (matchingLocal) {
            seenTonightIdsRef.current.add(matchingLocal.id);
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
      setLookupOpen(false);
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
    <div className="space-y-5">
      <PageHeader
        title="Tủ Phim"
        description={
          movies.length === 0
            ? 'Lưu poster phim yêu thích theo Quốc gia & Đài, chốt nhanh phim xem tối nay.'
            : undefined
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {movies.length > 0 && (
              <Popover open={tonightOpen} onOpenChange={setTonightOpen}>
                <PopoverTrigger
                  render={
                    <Button type="button" variant="outline" size="sm">
                      <Sparkles className="size-3.5 text-accent" aria-hidden="true" />
                      <span>Gợi ý tối nay</span>
                    </Button>
                  }
                />
                <PopoverContent align="end" className="w-80 space-y-3 p-3.5">
                  <div className="space-y-0.5">
                    <p className="text-xs font-semibold text-ink">Tối nay xem gì?</p>
                    <p className="text-xs text-ink-muted">
                      Chọn quỹ thời gian &amp; tâm trạng để bốc nhanh 1 phim trong tủ.
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-ink-secondary">
                      <Clock className="size-3 text-ink-muted" aria-hidden="true" />
                      <span>Thời lượng rảnh</span>
                    </span>
                    <div className="flex flex-wrap gap-1.5" role="group" aria-label="Thời lượng xem">
                      {DURATION_PRESETS.map((d) => {
                        const active = tonightDuration === d.value;
                        return (
                          <button
                            key={d.value}
                            type="button"
                            aria-pressed={active}
                            onClick={() => setTonightDuration(active ? null : d.value)}
                            className={cn(
                              'min-h-8 px-2.5 rounded-md border text-xs font-mono tabular-nums font-medium cursor-pointer transition-colors',
                              active ? CHIP_ON : CHIP_OFF
                            )}
                          >
                            {d.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <span className="text-xs font-medium text-ink-secondary">Tâm trạng</span>
                    <div className="flex flex-wrap gap-1.5" role="group" aria-label="Tâm trạng xem">
                      {MOOD_PRESETS.map((m) => {
                        const active = tonightMood === m.value;
                        return (
                          <button
                            key={m.value}
                            type="button"
                            aria-pressed={active}
                            onClick={() => setTonightMood(active ? null : m.value)}
                            className={cn(
                              'min-h-8 px-2.5 rounded-md border text-xs font-medium cursor-pointer transition-colors',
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
                    size="sm"
                    disabled={pickingTonight}
                    onClick={async () => {
                      await handleQuickPick();
                      setTonightOpen(false);
                    }}
                    className="w-full"
                  >
                    {pickingTonight ? (
                      <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Shuffle className="size-3.5" aria-hidden="true" />
                    )}
                    <span>Chọn nhanh</span>
                  </Button>
                </PopoverContent>
              </Popover>
            )}

            <Button type="button" size="sm" onClick={() => setLookupOpen(true)}>
              <Plus className="size-4" aria-hidden="true" />
              <span>Thêm phim</span>
            </Button>
          </div>
        }
      >
        {/* Thanh công cụ hợp nhất duy nhất: Trạng thái (kèm số đếm) + Lọc Popover + Tìm nhanh + Sắp xếp */}
        {movies.length > 0 && (
          <div aria-label="Bộ lọc tủ phim" className="space-y-2.5">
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
                  <span className="font-mono text-xs opacity-80">{movies.length}</span>
                </button>

                {(
                  [
                    ['watching', stats.watching],
                    ['want', stats.want],
                    ['watched', stats.watched]
                  ] as const
                ).map(([st, count]) => {
                  const active = watchFilter === st;
                  return (
                    <button
                      key={st}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setWatchFilter(active ? 'all' : st)}
                      className={cn(CHIP, active ? CHIP_ON : CHIP_OFF)}
                    >
                      <span>{MOVIE_WATCH_STATUS_LABELS[st]}</span>
                      {count > 0 && (
                        <span className="font-mono text-xs opacity-75">{count}</span>
                      )}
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
                    <span className="font-mono text-xs opacity-75">{stats.favorites}</span>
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
                          <span className="font-mono text-xs">{popoverFilterCount}</span>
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
                                <span className="font-mono text-xs">{stats.byRegion[r.id]}</span>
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
                                <span className="font-mono text-xs">{net.count}</span>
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
                    placeholder="Lọc tên, đài, ghi chú…"
                    onChange={(e) => setVaultQuery(e.target.value)}
                    className="h-10 pr-9 pl-8 text-sm sm:h-8 sm:pr-7 sm:text-xs"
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
                    className="inline-flex min-h-7 sm:min-h-6 items-center gap-1 rounded bg-accent-soft px-2 py-0.5 text-accent-soft-fg cursor-pointer"
                  >
                    {MOVIE_REGION_META[regionFilter].shortLabel}
                    <X className="size-3" aria-hidden="true" />
                  </button>
                )}
                {networkFilter && (
                  <button
                    type="button"
                    onClick={() => setNetworkFilter(null)}
                    className="inline-flex min-h-7 sm:min-h-6 items-center gap-1 rounded bg-accent-soft px-2 py-0.5 text-accent-soft-fg cursor-pointer"
                  >
                    {networkFilter}
                    <X className="size-3" aria-hidden="true" />
                  </button>
                )}
                {kindFilter !== 'all' && (
                  <button
                    type="button"
                    onClick={() => setKindFilter('all')}
                    className="inline-flex min-h-7 sm:min-h-6 items-center gap-1 rounded bg-accent-soft px-2 py-0.5 text-accent-soft-fg cursor-pointer"
                  >
                    {MOVIE_KIND_LABELS[kindFilter]}
                    <X className="size-3" aria-hidden="true" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={clearFilters}
                  className="ml-auto cursor-pointer font-medium text-accent hover:underline min-h-7 px-1"
                >
                  Xoá lọc
                </button>
              </div>
            )}
          </div>
        )}
      </PageHeader>

      {/* Spotlight kết quả Gợi ý tối nay (chỉ hiện khi người dùng bấm Chọn nhanh) */}
      {showQuickPickBanner && (
        <div
          role="region"
          aria-label="Phim chọn nhanh"
          className="flex flex-col gap-3 rounded-xl border border-accent/35 bg-surface/90 p-3.5 shadow-[var(--shadow-card)] sm:flex-row sm:items-center sm:justify-between"
        >
          {quickPickState?.source === 'library' && quickPickMovie ? (
            <>
              <div className="flex min-w-0 items-center gap-3">
                <div className="aspect-[2/3] w-11 shrink-0 overflow-hidden rounded-md border border-border bg-surface-2">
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
                  <p className="text-xs font-medium uppercase tracking-wide text-accent">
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
                    <p className="text-xs text-ink-muted">{quickPickState.reason}</p>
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
                >
                  <Shuffle className="size-3.5" aria-hidden="true" />
                  <span>Chọn lại</span>
                </Button>
                <Button
                  type="button"
                  size="icon-sm"
                  variant="ghost"
                  aria-label="Đóng gợi ý chọn nhanh"
                  onClick={() => setQuickPickState(null)}
                >
                  <X className="size-4" aria-hidden="true" />
                </Button>
              </div>
            </>
          ) : quickPickState?.source === 'backlog' ? (
            <>
              <div className="flex min-w-0 items-center gap-3">
                <div className="aspect-[2/3] w-11 shrink-0 overflow-hidden rounded-md border border-border bg-surface-2">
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
                  <p className="text-xs font-medium uppercase tracking-wide text-accent">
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
                >
                  <Shuffle className="size-3.5" aria-hidden="true" />
                  <span>Chọn lại</span>
                </Button>
                <Button
                  type="button"
                  size="icon-sm"
                  variant="ghost"
                  aria-label="Đóng gợi ý chọn nhanh"
                  onClick={() => setQuickPickState(null)}
                >
                  <X className="size-4" aria-hidden="true" />
                </Button>
              </div>
            </>
          ) : null}
        </div>
      )}

      {/* Lưới Poster 2:3 rộng thoáng chuẩn Apple TV / Letterboxd (6 cột trên màn hình lớn) */}
      {isLoading ? (
        <div
          role="status"
          className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6"
          aria-label="Đang tải tủ phim"
        >
          {Array.from({ length: 6 }).map((_, idx) => (
            <div key={idx} className="space-y-2">
              <Skeleton className="aspect-[2/3] w-full rounded-xl" />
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
          description="Tìm tự động poster từ TMDB, iTunes & Anime hoặc nhập thủ công để dựng tủ phim riêng."
          action={
            <Button type="button" size="sm" onClick={() => setLookupOpen(true)}>
              <Plus className="size-4" aria-hidden="true" />
              <span>Thêm phim đầu tiên</span>
            </Button>
          }
        >
          <div className="flex flex-wrap justify-center gap-1.5 pt-1">
            {QUICK_SEARCH_EXAMPLES.map((sample) => (
              <button
                key={sample}
                type="button"
                onClick={() => {
                  setLookupInput(sample);
                  setLookupOpen(true);
                }}
                className="min-h-9 sm:min-h-7.5 cursor-pointer rounded-md border border-border bg-surface-2 px-2.5 text-xs font-medium text-ink-secondary transition-colors hover:border-accent hover:text-ink"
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
        <div className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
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

      {/* Command-style Instant Lookup Modal (thay thế hộp form to chiếm chỗ đầu trang) */}
      <Dialog open={lookupOpen} onOpenChange={setLookupOpen}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Thêm phim vào tủ</DialogTitle>
            <DialogDescription>
              Gõ tên phim để tự động lấy ảnh poster, năm phát hành, quốc gia và nền tảng.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="movie-auto-lookup-input" className="sr-only">
                Thêm phim
              </Label>
              <div className="relative">
                <Search
                  className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-muted"
                  aria-hidden="true"
                />
                <Input
                  id="movie-auto-lookup-input"
                  autoFocus
                  value={lookupInput}
                  maxLength={120}
                  placeholder="Gõ tên phim (VTV, Hàn, Trung, Âu Mỹ, Anime)…"
                  onChange={(e) => setLookupInput(e.target.value)}
                  className="min-h-11 sm:min-h-10 pr-10 pl-9"
                />
                {lookupInput && (
                  <button
                    type="button"
                    onClick={() => {
                      setLookupInput('');
                      setDebouncedLookup('');
                    }}
                    aria-label="Xoá từ khoá tìm phim"
                    className="absolute top-1/2 right-1.5 flex size-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-ink-muted hover:bg-surface-2 hover:text-ink"
                  >
                    <X className="size-4" aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>

            {lookupInput.trim().length < 2 ? (
              <div className="space-y-1.5">
                <p className="text-xs font-medium text-ink-muted">Gợi ý tìm nhanh:</p>
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_SEARCH_EXAMPLES.map((sample) => (
                    <button
                      key={sample}
                      type="button"
                      onClick={() => setLookupInput(sample)}
                      className="min-h-8 cursor-pointer rounded-md border border-border bg-surface-2 px-2.5 text-xs font-medium text-ink-secondary transition-colors hover:border-accent hover:text-ink"
                    >
                      {sample}
                    </button>
                  ))}
                </div>
              </div>
            ) : catalogSearch.isFetching && searchResults.length === 0 ? (
              <div className="flex items-center gap-2 rounded-lg border border-border bg-surface-2/60 px-3 py-4 text-xs text-ink-muted">
                <Loader2 className="size-4 animate-spin text-accent" aria-hidden="true" />
                <span>Đang tra cứu danh mục phim…</span>
              </div>
            ) : catalogSearch.isError ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-surface-2 px-3 py-3 text-xs text-ink-secondary">
                <span>Không kết nối được nguồn tra cứu.</span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    const seedTitle = lookupInput.trim();
                    setLookupOpen(false);
                    setDialogTarget({
                      mode: 'create',
                      candidate: {
                        externalSource: 'manual',
                        externalId: '',
                        title: seedTitle,
                        originalTitle: null,
                        year: null,
                        kind: 'series',
                        region: 'han_quoc',
                        network: 'Netflix',
                        posterUrl: null,
                        subtitle: null
                      }
                    });
                  }}
                >
                  Nhập thủ công &ldquo;{lookupInput.trim().slice(0, 28)}&rdquo;
                </Button>
              </div>
            ) : debouncedLookup && searchResults.length === 0 && !catalogSearch.isFetching ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-dashed border-border bg-surface-2/50 px-3 py-3 text-xs text-ink-secondary">
                <span>Không tìm thấy &ldquo;{debouncedLookup}&rdquo;.</span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setLookupOpen(false);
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
                    });
                  }}
                >
                  <Plus className="size-3.5" aria-hidden="true" />
                  Nhập thủ công
                </Button>
              </div>
            ) : (
              <div className="max-h-[340px] space-y-2 overflow-y-auto pr-1">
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
                      className="flex min-w-0 items-center gap-3 rounded-lg border border-border bg-surface-2/45 p-2.5 transition-colors hover:border-border-strong"
                    >
                      <div className="relative aspect-[2/3] w-12 shrink-0 overflow-hidden rounded-md border border-border bg-surface">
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
                            <Clapperboard className="size-4" aria-hidden="true" />
                          </div>
                        )}
                      </div>

                      <div className="min-w-0 flex-1 space-y-0.5">
                        <p className="line-clamp-1 text-sm font-semibold text-ink">
                          {cand.title}
                        </p>
                        {showOrig && (
                          <p className="truncate text-xs text-ink-muted">{cand.originalTitle}</p>
                        )}
                        <p className="truncate text-xs text-ink-secondary">
                          {regionMeta.shortLabel}
                          {cand.network ? ` · ${cand.network}` : ''}
                          {` · ${MOVIE_KIND_LABELS[cand.kind]}`}
                          {cand.year ? ` · ${cand.year}` : ''}
                        </p>
                      </div>

                      <div className="shrink-0">
                        {existingSaved ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setLookupInput('');
                              setDebouncedLookup('');
                              setLookupOpen(false);
                              clearFilters();
                              focusMovieCard(existingSaved.id);
                            }}
                          >
                            <Check className="size-3.5 text-accent" aria-hidden="true" />
                            <span>Đã có</span>
                          </Button>
                        ) : (
                          <Button
                            type="button"
                            size="sm"
                            disabled={createMovie.isPending}
                            onClick={() => void handleQuickSaveCandidate(cand)}
                          >
                            {isSavingThis ? (
                              <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                            ) : (
                              <Plus className="size-3.5" aria-hidden="true" />
                            )}
                            <span>Lưu ngay</span>
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <DialogFooter className="sm:justify-between">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                const seed = lookupInput.trim();
                setLookupOpen(false);
                setDialogTarget({
                  mode: 'create',
                  candidate: seed
                    ? {
                        externalSource: 'manual',
                        externalId: '',
                        title: seed,
                        originalTitle: null,
                        year: null,
                        kind: 'series',
                        region: 'han_quoc',
                        network: 'Netflix',
                        posterUrl: null,
                        subtitle: null
                      }
                    : null
                });
              }}
            >
              <Tv className="size-3.5 text-ink-muted" aria-hidden="true" />
              <span>Nhập thủ công</span>
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={() => setLookupOpen(false)}>
              Đóng
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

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
