import { useEffect, useState } from 'react';
import {
  Check,
  Clapperboard,
  ImagePlus,
  MoreHorizontal,
  Pencil,
  Star,
  Trash2
} from 'lucide-react';
import { cn } from '@/lib/cn';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  MOVIE_KIND_LABELS,
  MOVIE_REGION_META,
  MOVIE_WATCH_STATUS_LABELS
} from '../../../shared/movie-catalog';
import type { MovieRegion, MovieWatchStatus, SavedMovie } from '../../../shared/types';

export type MovieEditSection = 'details' | 'poster';

export const MOVIE_REGION_TONE: Record<MovieRegion, string> = {
  han_quoc: 'bg-ev-cobalt-bg text-ev-cobalt-fg',
  trung_quoc: 'bg-ev-terracotta-bg text-ev-terracotta-fg',
  viet_nam: 'bg-ev-sage-bg text-ev-sage-fg',
  au_my: 'bg-ev-slate-bg text-ev-slate-fg',
  nhat_ban: 'bg-ev-plum-bg text-ev-plum-fg',
  thai_lan: 'bg-ev-amber-bg text-ev-amber-fg',
  khac: 'bg-surface-2 text-ink-secondary'
};

const WATCH_STATUS_ORDER: readonly MovieWatchStatus[] = ['want', 'watching', 'watched'];

const MENU_ITEM =
  'w-full min-h-10 sm:min-h-8 px-2.5 rounded-md flex items-center gap-2 text-xs font-medium text-ink hover:bg-surface-2 cursor-pointer text-left';

interface MovieCardProps {
  movie: SavedMovie;
  highlighted?: boolean;
  onFilterRegion: (region: MovieRegion) => void;
  onFilterNetwork: (network: string) => void;
  onChangeWatchStatus: (movie: SavedMovie, nextStatus: MovieWatchStatus) => void;
  onToggleFavorite: (movie: SavedMovie) => void;
  onEdit: (movie: SavedMovie, section: MovieEditSection) => void;
  onDelete: (movie: SavedMovie) => void;
}

export function MovieCard({
  movie,
  highlighted = false,
  onFilterRegion,
  onFilterNetwork,
  onChangeWatchStatus,
  onToggleFavorite,
  onEdit,
  onDelete
}: MovieCardProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [statusOpen, setStatusOpen] = useState(false);
  const [imageBroken, setImageBroken] = useState(false);

  useEffect(() => {
    setImageBroken(false);
  }, [movie.posterUrl]);

  const regionMeta = MOVIE_REGION_META[movie.region] ?? MOVIE_REGION_META.khac;
  const showPoster = Boolean(movie.posterUrl) && !imageBroken;
  const showOriginalTitle =
    Boolean(movie.originalTitle) &&
    movie.originalTitle!.trim().toLowerCase() !== movie.title.trim().toLowerCase();

  const openEditor = (section: MovieEditSection) => {
    setMenuOpen(false);
    onEdit(movie, section);
  };

  const statusDotClass =
    movie.watchStatus === 'watching'
      ? 'bg-accent'
      : movie.watchStatus === 'watched'
        ? 'bg-status-success'
        : 'bg-white/75';

  const hasValidNetwork =
    Boolean(movie.network.trim()) && movie.network.trim().toLowerCase() !== 'chưa rõ đài';

  return (
    <article
      id={`movie-${movie.id}`}
      className={cn(
        'group flex w-full min-w-0 flex-col gap-2 rounded-xl transition-opacity',
        highlighted && 'ring-2 ring-accent ring-offset-4 ring-offset-bg'
      )}
    >
      {/* Khung Poster 2:3 chuẩn Apple TV / Letterboxd — không bọc hộp CRUD thừa */}
      <div className="group/poster relative aspect-[2/3] w-full overflow-hidden rounded-xl bg-surface-2 shadow-[var(--shadow-card)] ring-1 ring-inset ring-black/10 dark:ring-white/12 transition-shadow duration-180 [@media(hover:hover)]:group-hover:shadow-[var(--shadow-card-hover)]">
        {showPoster ? (
          <img
            src={movie.posterUrl ?? undefined}
            alt={`Poster phim ${movie.title}`}
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            onError={() => setImageBroken(true)}
            className="size-full object-cover transition-transform duration-200 ease-[var(--ease-spring-out)] [@media(hover:hover)]:group-hover/poster:scale-[1.025] motion-reduce:transition-none motion-reduce:group-hover/poster:scale-100"
          />
        ) : (
          <button
            type="button"
            onClick={() => onEdit(movie, 'poster')}
            aria-label={`Thêm ảnh poster cho phim ${movie.title}`}
            className={cn(
              'flex size-full cursor-pointer flex-col items-center justify-center gap-2.5 px-3 py-10 text-center transition-opacity [@media(hover:hover)]:hover:opacity-95',
              MOVIE_REGION_TONE[movie.region]
            )}
          >
            <Clapperboard className="mx-auto size-6 shrink-0" aria-hidden="true" />
            <p className="line-clamp-3 font-display text-sm font-normal leading-snug">
              {movie.title}
            </p>
            <span className="inline-flex items-center gap-1 rounded-md border border-border bg-surface px-2 py-1 text-xs font-medium text-ink">
              <ImagePlus className="size-3" aria-hidden="true" />
              Thêm poster
            </span>
          </button>
        )}

        {/* Top-left: Huy hiệu trạng thái xem gọn trên góc poster (bấm để đổi nhanh) */}
        <div className="absolute top-2 left-2 z-10">
          <Popover open={statusOpen} onOpenChange={setStatusOpen}>
            <PopoverTrigger
              render={
                <button
                  type="button"
                  aria-label={`Đổi trạng thái xem cho ${movie.title} (hiện tại: ${MOVIE_WATCH_STATUS_LABELS[movie.watchStatus]})`}
                  className="inline-flex min-h-8 sm:min-h-6.5 cursor-pointer items-center gap-1.5 rounded-full bg-black/72 px-2.5 py-0.5 text-xs font-medium text-white backdrop-blur-xs ring-1 ring-white/16 transition-colors [@media(hover:hover)]:hover:bg-black/85"
                >
                  <span aria-hidden="true" className={cn('size-1.5 rounded-full shrink-0', statusDotClass)} />
                  <span>{MOVIE_WATCH_STATUS_LABELS[movie.watchStatus]}</span>
                </button>
              }
            />
            <PopoverContent className="w-40 space-y-1 p-1.5" align="start">
              {WATCH_STATUS_ORDER.map((st) => {
                const active = movie.watchStatus === st;
                return (
                  <button
                    key={st}
                    type="button"
                    onClick={() => {
                      setStatusOpen(false);
                      if (st !== movie.watchStatus) onChangeWatchStatus(movie, st);
                    }}
                    className={cn(
                      MENU_ITEM,
                      active && 'bg-accent-soft text-accent-soft-fg'
                    )}
                  >
                    <Check
                      className={cn('size-3.5 shrink-0', active ? 'opacity-100' : 'opacity-0')}
                      aria-hidden="true"
                    />
                    <span>{MOVIE_WATCH_STATUS_LABELS[st]}</span>
                  </button>
                );
              })}
            </PopoverContent>
          </Popover>
        </div>

        {/* Top-right: Yêu thích + Menu tuỳ chọn gọn gàng trên góc ảnh */}
        <div className="absolute top-2 right-2 z-10 flex items-center gap-1">
          <button
            type="button"
            onClick={() => onToggleFavorite(movie)}
            aria-pressed={movie.isFavorite}
            aria-label={
              movie.isFavorite ? `Bỏ yêu thích: ${movie.title}` : `Yêu thích: ${movie.title}`
            }
            title={movie.isFavorite ? 'Bỏ yêu thích' : 'Yêu thích'}
            className={cn(
              'flex size-8 sm:size-7 cursor-pointer items-center justify-center rounded-full bg-black/68 backdrop-blur-xs ring-1 ring-white/16 transition-colors [@media(hover:hover)]:hover:bg-black/85',
              movie.isFavorite ? 'text-status-warning' : 'text-white/90'
            )}
          >
            <Star className={cn('size-3.5', movie.isFavorite && 'fill-current')} aria-hidden="true" />
          </button>

          <Popover open={menuOpen} onOpenChange={setMenuOpen}>
            <PopoverTrigger
              render={
                <button
                  type="button"
                  aria-label={`Tuỳ chọn: ${movie.title}`}
                  title="Tuỳ chọn"
                  className="flex size-8 sm:size-7 cursor-pointer items-center justify-center rounded-full bg-black/68 text-white/90 backdrop-blur-xs ring-1 ring-white/16 transition-colors [@media(hover:hover)]:hover:bg-black/85 [@media(hover:hover)]:hover:text-white"
                >
                  <MoreHorizontal className="size-3.5" aria-hidden="true" />
                </button>
              }
            />
            <PopoverContent className="w-48 space-y-1 p-1.5" align="end">
              <button type="button" className={MENU_ITEM} onClick={() => openEditor('details')}>
                <Pencil className="size-3.5 shrink-0 text-ink-muted" aria-hidden="true" />
                <span>Sửa thông tin</span>
              </button>
              <button type="button" className={MENU_ITEM} onClick={() => openEditor('poster')}>
                <ImagePlus className="size-3.5 shrink-0 text-ink-muted" aria-hidden="true" />
                <span>Đổi ảnh poster</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onDelete(movie);
                }}
                className="flex min-h-10 w-full cursor-pointer items-center gap-2 rounded-md px-2.5 text-left text-xs font-medium text-status-danger-fg hover:bg-status-danger-soft sm:min-h-8"
              >
                <Trash2 className="size-3.5 shrink-0" aria-hidden="true" />
                <span>Xoá khỏi tủ</span>
              </button>
            </PopoverContent>
          </Popover>
        </div>

        {/* Bottom subtle vignette + định dạng & năm */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-black/75 via-black/25 to-transparent"
        />
        <span className="pointer-events-none absolute bottom-2 left-2.5 text-xs font-medium tracking-tight text-white/92 drop-shadow-xs">
          {MOVIE_KIND_LABELS[movie.kind]}
          {movie.year ? ` · ${movie.year}` : ''}
        </span>
      </div>

      {/* Typography tối giản chuẩn sản phẩm thương mại bên dưới Poster */}
      <div className="min-w-0 px-0.5 space-y-0.5">
        <h3
          className="line-clamp-1 text-sm font-semibold tracking-[-0.015em] leading-snug text-ink [@media(hover:hover)]:group-hover:text-accent transition-colors"
          title={movie.title}
        >
          {movie.title}
        </h3>

        <div className="flex items-center gap-1 text-xs text-ink-muted min-w-0">
          <button
            type="button"
            onClick={() => onFilterRegion(movie.region)}
            title={`Lọc phim ${regionMeta.label}`}
            className="truncate cursor-pointer [@media(hover:hover)]:hover:text-ink transition-colors"
          >
            {regionMeta.shortLabel}
          </button>

          {hasValidNetwork && (
            <>
              <span aria-hidden="true" className="text-ink-muted/45 shrink-0">
                ·
              </span>
              <button
                type="button"
                onClick={() => onFilterNetwork(movie.network)}
                title={`Lọc theo đài / nền tảng: ${movie.network}`}
                className="truncate cursor-pointer [@media(hover:hover)]:hover:text-ink transition-colors"
              >
                {movie.network}
              </button>
            </>
          )}
        </div>

        {movie.note ? (
          <p className="line-clamp-1 text-xs text-ink-secondary" title={movie.note}>
            {movie.note}
          </p>
        ) : showOriginalTitle ? (
          <p className="truncate text-xs text-ink-muted" title={movie.originalTitle ?? undefined}>
            {movie.originalTitle}
          </p>
        ) : null}
      </div>
    </article>
  );
}
