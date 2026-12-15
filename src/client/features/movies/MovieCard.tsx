import { useEffect, useState } from 'react';
import {
  Bookmark,
  Check,
  Clapperboard,
  Eye,
  ImagePlus,
  MoreHorizontal,
  Pencil,
  Star,
  Trash2,
  Tv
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

const WATCH_STATUS_TONE: Record<MovieWatchStatus, string> = {
  want: 'border-border bg-surface-2 text-ink-secondary hover:border-accent hover:text-ink',
  watching: 'border-accent bg-accent-soft text-accent-soft-fg',
  watched: 'border-border bg-ev-sage-bg text-ev-sage-fg'
};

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

  return (
    <article
      id={`movie-${movie.id}`}
      className={cn(
        'flex w-full min-w-0 flex-col overflow-hidden rounded-xl border border-border bg-surface transition-colors duration-180 hover:border-border-strong',
        highlighted && 'ring-2 ring-accent ring-offset-2 ring-offset-bg'
      )}
    >
      {/* Khung Poster 2:3 — hover zoom scoped strictly to group/poster */}
      <div className="group/poster relative aspect-[2/3] w-full overflow-hidden bg-surface-2">
        {showPoster ? (
          <img
            src={movie.posterUrl ?? undefined}
            alt={`Poster phim ${movie.title}`}
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            onError={() => setImageBroken(true)}
            className="size-full object-cover transition-transform duration-180 group-hover/poster:scale-[1.03] motion-reduce:transition-none motion-reduce:group-hover/poster:scale-100"
          />
        ) : (
          <button
            type="button"
            onClick={() => onEdit(movie, 'poster')}
            aria-label={`Thêm ảnh poster cho phim ${movie.title}`}
            className={cn(
              'flex size-full cursor-pointer flex-col items-center justify-center gap-2.5 px-3 py-10 text-center transition-opacity hover:opacity-95',
              MOVIE_REGION_TONE[movie.region]
            )}
          >
            <Clapperboard className="mx-auto size-6 shrink-0" aria-hidden="true" />
            <p className="line-clamp-3 font-display text-sm font-semibold leading-snug">
              {movie.title}
            </p>
            <span className="inline-flex items-center gap-1 rounded-md border border-border bg-surface px-2 py-1 text-[10px] font-medium text-ink">
              <ImagePlus className="size-3" aria-hidden="true" />
              Thêm poster
            </span>
          </button>
        )}

        {/* Nút Yêu thích góc trên phải poster — giải phóng chân thẻ cho mobile 2 cột */}
        <button
          type="button"
          onClick={() => onToggleFavorite(movie)}
          aria-pressed={movie.isFavorite}
          aria-label={
            movie.isFavorite ? `Bỏ yêu thích: ${movie.title}` : `Yêu thích: ${movie.title}`
          }
          title={movie.isFavorite ? 'Bỏ yêu thích' : 'Yêu thích'}
          className={cn(
            'absolute top-2 right-2 z-10 flex size-9 sm:size-8 cursor-pointer items-center justify-center rounded-full border border-border/75 bg-surface/85 backdrop-blur-xs transition-colors hover:bg-surface',
            movie.isFavorite ? 'text-status-warning' : 'text-ink-secondary hover:text-ink'
          )}
        >
          <Star className={cn('size-4', movie.isFavorite && 'fill-current')} aria-hidden="true" />
        </button>

        {/* Định dạng + Năm góc dưới trái */}
        <span className="pointer-events-none absolute bottom-2 left-2 rounded-md border border-border bg-surface/92 px-1.5 py-0.5 text-[10px] font-medium leading-tight text-ink-secondary">
          {MOVIE_KIND_LABELS[movie.kind]}
          {movie.year ? ` · ${movie.year}` : ''}
        </span>
      </div>

      {/* Nội dung thông tin phim */}
      <div className="flex flex-1 flex-col gap-1.5 px-2.5 pt-2.5 sm:px-3 sm:pt-3">
        <div className="min-w-0 space-y-0.5">
          <h3
            className="line-clamp-2 text-sm font-semibold leading-snug text-ink"
            title={movie.title}
          >
            {movie.title}
          </h3>
          {showOriginalTitle && (
            <p className="truncate text-xs text-ink-muted" title={movie.originalTitle ?? undefined}>
              {movie.originalTitle}
            </p>
          )}
          {movie.note && (
            <p className="line-clamp-1 text-xs text-ink-secondary" title={movie.note}>
              {movie.note}
            </p>
          )}
        </div>

        {/* Khu vực & Đài phát sóng */}
        <div className="mt-0.5 flex flex-wrap items-center gap-1">
          <button
            type="button"
            onClick={() => onFilterRegion(movie.region)}
            title={`Lọc phim ${regionMeta.label}`}
            className={cn(
              'inline-flex max-w-full cursor-pointer items-center rounded-md px-1.5 py-0.5 text-[11px] font-medium transition-opacity hover:opacity-85',
              MOVIE_REGION_TONE[movie.region]
            )}
          >
            <span className="truncate">{regionMeta.shortLabel}</span>
          </button>

          {movie.network.trim() &&
            movie.network.trim().toLowerCase() !== 'chưa rõ đài' && (
              <button
                type="button"
                onClick={() => onFilterNetwork(movie.network)}
                title={`Lọc theo đài / nền tảng: ${movie.network}`}
                className="inline-flex max-w-full cursor-pointer items-center gap-1 rounded-md border border-border bg-surface-2 px-1.5 py-0.5 text-[11px] font-medium text-ink-secondary transition-colors hover:border-accent hover:text-ink"
              >
                <Tv className="size-2.5 shrink-0" aria-hidden="true" />
                <span className="truncate">{movie.network}</span>
              </button>
            )}
        </div>
      </div>

      {/* Chân thẻ gọn: chỉ Trạng thái xem + Tuỳ chọn */}
      <div className="mt-2 flex items-center justify-between gap-1.5 border-t border-border/60 px-2.5 py-1.5 sm:px-3">
        <Popover open={statusOpen} onOpenChange={setStatusOpen}>
          <PopoverTrigger
            render={
              <button
                type="button"
                aria-label={`Đổi trạng thái xem cho ${movie.title} (hiện tại: ${MOVIE_WATCH_STATUS_LABELS[movie.watchStatus]})`}
                className={cn(
                  'inline-flex min-h-10 sm:min-h-8 min-w-0 cursor-pointer items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium whitespace-nowrap transition-colors',
                  WATCH_STATUS_TONE[movie.watchStatus]
                )}
              >
                {movie.watchStatus === 'watched' ? (
                  <Check className="size-3 shrink-0" aria-hidden="true" />
                ) : movie.watchStatus === 'watching' ? (
                  <Eye className="size-3 shrink-0" aria-hidden="true" />
                ) : (
                  <Bookmark className="size-3 shrink-0" aria-hidden="true" />
                )}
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
                    active && 'bg-accent-soft text-accent-soft-fg hover:bg-accent-soft'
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

        <Popover open={menuOpen} onOpenChange={setMenuOpen}>
          <PopoverTrigger
            render={
              <button
                type="button"
                aria-label={`Tuỳ chọn: ${movie.title}`}
                title="Tuỳ chọn"
                className="-mr-1 flex min-h-10 min-w-10 sm:min-h-8 sm:min-w-8 shrink-0 cursor-pointer items-center justify-center rounded-md text-ink-muted hover:bg-surface-2 hover:text-ink"
              >
                <MoreHorizontal className="size-4" aria-hidden="true" />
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
    </article>
  );
}
