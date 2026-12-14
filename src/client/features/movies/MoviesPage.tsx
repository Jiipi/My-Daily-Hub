import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  Clapperboard,
  Globe2,
  Loader2,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Star,
  Tv,
  X
} from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/cn';
import { normalizeVietnameseSearch } from '@/lib/platform';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import {
  buildMovieCanonicalKey,
  MOVIE_KIND_LABELS,
  MOVIE_REGION_LIST,
  MOVIE_REGION_META,
  MOVIE_WATCH_STATUS_LABELS
} from '../../../shared/movie-catalog';
import type {
  MovieKind,
  MovieRegion,
  MovieSearchCandidate,
  MovieWatchStatus,
  SavedMovie
} from '../../../shared/types';
import {
  MOVIE_REGION_TONE,
  MovieCard,
  type MovieEditSection
} from './MovieCard';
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

const CHIP =
  'inline-flex min-h-9 sm:min-h-8 cursor-pointer items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition-colors';
const CHIP_ON = 'border-accent bg-accent-soft text-accent-soft-fg';
const CHIP_OFF = 'border-border bg-surface text-ink-muted hover:text-ink';

const QUICK_SEARCH_EXAMPLES = [
  'Nữ hoàng nước mắt',
  'Khi cuộc đời cho bạn quả quýt',
  'Khánh dư niên',
  'Mai',
  'Interstellar',
  'Frieren'
] as const;

export function MoviesPage() {
  const { movies, isLoading, isError, error, refetch } = useSavedMovies();
  const createMovie = useCreateSavedMovie();
  const updateMovie = useUpdateSavedMovie();
  const deleteMovie = useDeleteSavedMovie();

  // Ô tìm phim tự động (lấy thông tin & poster)
  const [lookupInput, setLookupInput] = useState('');
  const [debouncedLookup, setDebouncedLookup] = useState('');
  const [savingCandidateKey, setSavingCandidateKey] = useState<string | null>(null);

  // Bộ lọc trong tủ phim
  const [regionFilter, setRegionFilter] = useState<RegionFilter>('all');
  const [networkFilter, setNetworkFilter] = useState<string | null>(null);
  const [kindFilter, setKindFilter] = useState<KindFilter>('all');
  const [watchFilter, setWatchFilter] = useState<WatchFilter>('all');
  const [favoriteOnly, setFavoriteOnly] = useState(false);
  const [vaultQuery, setVaultQuery] = useState('');

  // Dialog thêm/chỉnh & làm nổi thẻ vừa lưu
  const [dialogTarget, setDialogTarget] = useState<MovieDialogTarget | null>(null);
  const [highlightId, setHighlightId] = useState<string | null>(null);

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

  const catalogSearch = useMovieCatalogSearch(debouncedLookup);
  const searchResults = catalogSearch.data?.results ?? [];

  const focusMovieCard = (id: string) => {
    setHighlightId(id);
    window.setTimeout(() => {
      document.getElementById(`movie-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 90);
  };

  // Bản đồ kiểm tra phim đã nằm trong tủ hay chưa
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

  // Thống kê nhanh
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

  // Danh sách Đài truyền hình / Nền tảng tương ứng theo Khu vực đang chọn
  const availableNetworks = useMemo(() => {
    const scopedMovies =
      regionFilter === 'all' ? movies : movies.filter((m) => m.region === regionFilter);

    const counts = new Map<string, number>();
    for (const m of scopedMovies) {
      const net = m.network.trim();
      if (!net) continue;
      counts.set(net, (counts.get(net) ?? 0) + 1);
    }

    const sortedSaved = Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'vi'))
      .map(([name, count]) => ({ name, count }));

    // Khi người dùng chọn một Khu vực / Quốc gia cụ thể, hiển thị luôn các đài tiêu biểu của quốc gia đó
    if (regionFilter !== 'all') {
      const existingLower = new Set(sortedSaved.map((item) => item.name.toLowerCase()));
      const extraPresets = MOVIE_REGION_META[regionFilter].suggestedNetworks
        .filter((preset) => !existingLower.has(preset.toLowerCase()))
        .slice(0, Math.max(0, 9 - sortedSaved.length))
        .map((name) => ({ name, count: 0 }));
      return [...sortedSaved, ...extraPresets];
    }

    return sortedSaved.slice(0, 14);
  }, [movies, regionFilter]);

  const selectRegionFilter = (nextRegion: RegionFilter) => {
    setRegionFilter(nextRegion);
    if (nextRegion !== 'all' && networkFilter) {
      const inSaved = movies.some(
        (m) =>
          m.region === nextRegion &&
          m.network.trim().toLowerCase() === networkFilter.toLowerCase()
      );
      const inSuggested = MOVIE_REGION_META[nextRegion].suggestedNetworks.some(
        (n) => n.toLowerCase() === networkFilter.toLowerCase()
      );
      if (!inSaved && !inSuggested) {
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

  const hasActiveFilter =
    regionFilter !== 'all' ||
    networkFilter !== null ||
    kindFilter !== 'all' ||
    watchFilter !== 'all' ||
    favoriteOnly ||
    vaultQuery.trim().length > 0;

  const filteredMovies = useMemo(() => {
    const q = normalizeVietnameseSearch(vaultQuery);
    return movies.filter((m) => {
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
  }, [movies, regionFilter, networkFilter, kindFilter, watchFilter, favoriteOnly, vaultQuery]);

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
        toast.success(
          `Đã lưu "${res.movie.title}" (${MOVIE_REGION_META[res.movie.region].shortLabel} · ${res.movie.network})`
        );
      }
      setLookupInput('');
      setDebouncedLookup('');
      clearFilters();
      focusMovieCard(res.movie.id);
    } finally {
      setSavingCandidateKey(null);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-5 pb-10">
      {/* Đầu trang */}
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <h1 className="font-display text-xl font-semibold tracking-tight text-ink sm:text-2xl">
            Tủ Phim
          </h1>
          <p className="text-sm text-ink-muted">
            {movies.length > 0
              ? `${movies.length} bộ phim · ${stats.watching} đang xem · ${stats.want} muốn xem · ${stats.watched} đã xem`
              : 'Lưu poster phim chuẩn 2:3 theo khu vực quốc gia và đài truyền hình phát sóng'}
          </p>
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setDialogTarget({ mode: 'create', candidate: null })}
          className="shrink-0"
        >
          <Plus className="size-4" aria-hidden="true" />
          Tự thêm thủ công
        </Button>
      </header>

      {/* Hộp Tìm & Tự lấy Poster Phim */}
      <section
        aria-label="Tìm và lưu phim tự động"
        className="space-y-3 rounded-xl border border-border bg-surface p-3.5 sm:p-4"
      >
        <div className="space-y-1.5">
          <Label htmlFor="movie-auto-lookup-input" className="text-xs font-medium text-ink">
            Nhập tên phim để tự lấy đúng thông tin, ảnh poster, quốc gia & đài phát sóng
          </Label>
          <div className="relative">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-muted"
              aria-hidden="true"
            />
            <Input
              id="movie-auto-lookup-input"
              value={lookupInput}
              maxLength={120}
              placeholder="Gõ tên phim tiếng Việt hoặc tên gốc (VD: Nữ hoàng nước mắt, Khánh dư niên, Mai…)"
              onChange={(e) => setLookupInput(e.target.value)}
              className="pr-9 pl-9"
            />
            {lookupInput && (
              <button
                type="button"
                onClick={() => {
                  setLookupInput('');
                  setDebouncedLookup('');
                }}
                aria-label="Xoá từ khoá tìm phim"
                className="absolute top-1/2 right-2 flex size-7 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-ink-muted hover:bg-surface-2 hover:text-ink"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        {/* Trạng thái đang tìm hoặc danh sách kết quả gợi ý */}
        {lookupInput.trim().length >= 2 && (
          <div className="space-y-2 pt-1">
            {catalogSearch.isFetching && searchResults.length === 0 ? (
              <div className="flex items-center gap-2 rounded-lg border border-border bg-surface-2/60 px-3 py-4 text-xs text-ink-muted">
                <Loader2 className="size-4 animate-spin text-accent" aria-hidden="true" />
                <span>Đang dò tìm phim, ảnh poster chuẩn và đài phát sóng…</span>
              </div>
            ) : catalogSearch.isError ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-surface-2 px-3 py-3 text-xs text-ink-secondary">
                <span>Không kết nối được nguồn tra cứu phim lúc này.</span>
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
                  Thêm thủ công "{lookupInput.trim().slice(0, 32)}"
                </Button>
              </div>
            ) : debouncedLookup && searchResults.length === 0 && !catalogSearch.isFetching ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-dashed border-border bg-surface-2/50 px-3 py-3 text-xs text-ink-secondary">
                <span>
                  Chưa tìm thấy phim khớp với "{debouncedLookup}". Bạn có thể thử tên tiếng Anh hoặc tự thêm thủ công.
                </span>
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
                  Tự thêm phim này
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
                          <div className="min-w-0">
                            <p className="line-clamp-1 text-sm font-semibold text-ink">
                              {cand.title}
                            </p>
                            {showOrig && (
                              <p className="truncate text-xs text-ink-muted">{cand.originalTitle}</p>
                            )}
                          </div>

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
                              className="h-8 px-2.5 text-xs"
                            >
                              <Check className="size-3.5 text-accent" aria-hidden="true" />
                              Đã có trong tủ
                            </Button>
                          ) : (
                            <>
                              <Button
                                type="button"
                                size="sm"
                                disabled={createMovie.isPending}
                                onClick={() => void handleQuickSaveCandidate(cand)}
                                className="h-8 px-2.5 text-xs"
                              >
                                {isSavingThis ? (
                                  <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                                ) : (
                                  <Plus className="size-3.5" aria-hidden="true" />
                                )}
                                Lưu ngay
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={createMovie.isPending}
                                onClick={() =>
                                  setDialogTarget({ mode: 'create', candidate: cand })
                                }
                                className="h-8 px-2.5 text-xs"
                              >
                                <Pencil className="size-3" aria-hidden="true" />
                                Chỉnh đài & Lưu
                              </Button>
                            </>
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

      {/* Bộ lọc chuẩn mục: Quốc gia -> Đài truyền hình tương ứng -> Định dạng & Trạng thái */}
      {movies.length > 0 && (
        <section
          aria-label="Bộ lọc tủ phim"
          className="space-y-3 rounded-xl border border-border bg-surface p-3.5 sm:p-4"
        >
          {/* Hàng 1: Khu vực / Quốc gia */}
          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5 text-xs font-medium text-ink-secondary">
              <Globe2 className="size-3.5 text-ink-muted" aria-hidden="true" />
              <span>Khu vực / Quốc gia</span>
            </div>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Lọc theo khu vực quốc gia">
              <button
                type="button"
                aria-pressed={regionFilter === 'all'}
                onClick={() => selectRegionFilter('all')}
                className={cn(CHIP, regionFilter === 'all' ? CHIP_ON : CHIP_OFF)}
              >
                <span>Tất cả</span>
                <span className="font-mono text-[11px]">{movies.length}</span>
              </button>

              {MOVIE_REGION_LIST.map((r) => {
                const count = stats.byRegion[r.id] ?? 0;
                const active = regionFilter === r.id;
                return (
                  <button
                    key={r.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => selectRegionFilter(active ? 'all' : r.id)}
                    className={cn(CHIP, active ? CHIP_ON : CHIP_OFF)}
                  >
                    <span>{r.label}</span>
                    {count > 0 && (
                      <span className="font-mono text-[11px]">{count}</span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Hàng 2: Truyền hình / Nền tảng tương ứng */}
          {availableNetworks.length > 0 && (
            <div className="space-y-1.5 border-t border-border/60 pt-2.5">
              <div className="flex items-center gap-1.5 text-xs font-medium text-ink-secondary">
                <Tv className="size-3.5 text-ink-muted" aria-hidden="true" />
                <span>
                  {regionFilter === 'all'
                    ? 'Truyền hình / Nền tảng phát sóng'
                    : `Truyền hình / Nền tảng tương ứng (${MOVIE_REGION_META[regionFilter].label})`}
                </span>
              </div>
              <div
                className="flex flex-wrap gap-1.5"
                role="group"
                aria-label="Lọc theo đài truyền hình và nền tảng"
              >
                <button
                  type="button"
                  aria-pressed={networkFilter === null}
                  onClick={() => setNetworkFilter(null)}
                  className={cn(CHIP, networkFilter === null ? CHIP_ON : CHIP_OFF)}
                >
                  Tất cả đài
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
                      {net.count > 0 && (
                        <span className="font-mono text-[11px]">{net.count}</span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Hàng 3: Định dạng, Trạng thái xem, Yêu thích & Tìm trong tủ */}
          <div className="flex flex-col gap-2.5 border-t border-border/60 pt-2.5 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap items-center gap-1.5">
              {(['all', 'series', 'movie', 'anime'] as const).map((k) => {
                const active = kindFilter === k;
                const label = k === 'all' ? 'Mọi định dạng' : MOVIE_KIND_LABELS[k];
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

              <span className="mx-0.5 hidden h-4 w-px bg-border sm:inline-block" aria-hidden="true" />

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
            </div>

            <div className="relative w-full lg:w-64">
              <Label htmlFor="movie-vault-filter-input" className="sr-only">
                Tìm nhanh trong tủ phim
              </Label>
              <Search
                className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-ink-muted"
                aria-hidden="true"
              />
              <Input
                id="movie-vault-filter-input"
                value={vaultQuery}
                placeholder="Lọc nhanh tên phim, đài, ghi chú…"
                onChange={(e) => setVaultQuery(e.target.value)}
                className="h-9 pr-8 pl-8 text-xs sm:h-8"
              />
              {vaultQuery && (
                <button
                  type="button"
                  onClick={() => setVaultQuery('')}
                  aria-label="Xoá chữ lọc tủ phim"
                  className="absolute top-1/2 right-1.5 flex size-6 -translate-y-1/2 cursor-pointer items-center justify-center rounded text-ink-muted hover:text-ink"
                >
                  <X className="size-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Nội dung lưới Poster 2:3 */}
      {isLoading ? (
        <div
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
        <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-border bg-surface p-8 text-center">
          <AlertCircle className="size-6 text-status-danger-fg" aria-hidden="true" />
          <p className="text-sm text-ink">
            {error instanceof Error ? error.message : 'Chưa tải được danh sách tủ phim.'}
          </p>
          <Button type="button" size="sm" variant="outline" onClick={() => void refetch()}>
            Thử lại
          </Button>
        </div>
      ) : movies.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-4 rounded-xl border border-dashed border-border bg-surface px-4 py-10 text-center sm:px-8">
          <div className="flex size-12 items-center justify-center rounded-2xl bg-accent-soft text-accent-soft-fg">
            <Clapperboard className="size-6" aria-hidden="true" />
          </div>
          <div className="max-w-md space-y-1.5">
            <h2 className="font-display text-base font-semibold text-ink">
              Tủ poster phim của bạn còn trống
            </h2>
            <p className="text-xs leading-relaxed text-ink-muted">
              Chỉ cần gõ tên phim ở ô phía trên — hệ thống sẽ tự lấy đúng ảnh poster dọc chuẩn 2:3,
              lưu bản sao ảnh về máy chủ và tự chia sẵn Khu vực Quốc gia (Hàn, Trung, Việt, Âu Mỹ,
              Nhật, Thái) cùng Đài truyền hình / Nền tảng (tvN, Netflix, WeTV, iQIYI, VTV, HBO…).
            </p>
          </div>

          <div className="space-y-2">
            <p className="inline-flex items-center gap-1 text-xs font-medium text-ink-secondary">
              <Sparkles className="size-3.5 text-accent" aria-hidden="true" />
              <span>Bấm thử một tên phim mẫu để tìm ngay:</span>
            </p>
            <div className="flex flex-wrap justify-center gap-1.5">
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
        </div>
      ) : filteredMovies.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-border bg-surface p-8 text-center">
          <p className="text-sm font-medium text-ink">
            Chưa có bộ phim nào khớp với bộ lọc hiện tại
            {regionFilter !== 'all' ? ` (${MOVIE_REGION_META[regionFilter].label}` : ''}
            {networkFilter ? `${regionFilter !== 'all' ? ' · ' : ' ('}${networkFilter}` : ''}
            {regionFilter !== 'all' || networkFilter ? ')' : ''}.
          </p>
          <Button type="button" size="sm" variant="outline" onClick={clearFilters}>
            Xoá bộ lọc
          </Button>
        </div>
      ) : (
        <div className="space-y-2.5">
          {hasActiveFilter && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
              <span>
                Đang hiển thị <strong className="font-semibold text-ink">{filteredMovies.length}</strong> /{' '}
                {movies.length} bộ phim
              </span>
              <button
                type="button"
                onClick={clearFilters}
                className="cursor-pointer font-medium text-accent hover:underline"
              >
                Bỏ tất cả bộ lọc
              </button>
            </div>
          )}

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
