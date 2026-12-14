import { useState } from 'react';
import {
  Check,
  Clapperboard,
  Eye,
  ImagePlus,
  MoreHorizontal,
  Pencil,
  Sparkles,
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
import type {
  MovieRegion,
  MovieWatchStatus,
  SavedMovie
} from '../../../shared/types';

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
        'group flex w-full min-w-0 flex-col overflow-hidden rounded-xl border border-border bg-surface transition-shadow duration-200 hover:shadow-[var(--shadow-sm)]',
        highlighted && 'ring-2 ring-accent ring-offset-2 ring-offset-bg'
      )}
    >
      {/* Khung Poster chuẩn tỷ lệ 2:3 */}
      <div className="relative aspect-[2/3] w-full overflow-hidden bg-surface-2">
        {showPoster ? (
          <img
            src={movie.posterUrl ?? undefined}
            alt={`Poster phim ${movie.title}`}
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            onError={() => setImageBroken(true)}
            className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.03] motion-reduce:transition-none motion-reduce:group-hover:scale-100"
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
            <span className="inline-flex items-center gap-1 rounded-md border border-border bg-surface px-2 py-1 text-[10px] font-medium text-ink shadow-xs">
              <ImagePlus className="size-3" aria-hidden="true" />
              Thêm poster
            </span>
          </button>
        )}

        {/* Huy hiệu Đài truyền hình / Nền tảng góc trên trái (nền đặc đảm bảo tương phản chuẩn WCAG AA) */}
        <span
          className="pointer-events-none absolute top-2 left-2 max-w-[calc(100%-1rem)] truncate rounded-md border border-border bg-surface px-1.5 py-0.5 text-[11px] font-semibold leading-tight text-ink shadow-xs"
          title={`Truyền hình / Nền tảng: ${movie.network}`}
        >
          {movie.network}
        </span>

        {/* Huy hiệu Định dạng + Năm góc dưới trái */}
        <span className="pointer-events-none absolute bottom-2 left-2 rounded-md border border-border bg-surface px-1.5 py-0.5 text-[10px] font-medium leading-tight text-ink-secondary shadow-xs">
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

        {/* Nhãn Khu vực Quốc gia & Truyền hình (bấm để lọc nhanh) */}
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

          <button
            type="button"
            onClick={() => onFilterNetwork(movie.network)}
            title={`Lọc theo đài / nền tảng: ${movie.network}`}
            className="inline-flex max-w-full cursor-pointer items-center gap-1 rounded-md border border-border bg-surface-2 px-1.5 py-0.5 text-[11px] font-medium text-ink-secondary transition-colors hover:border-accent hover:text-ink"
          >
            <Tv className="size-2.5 shrink-0" aria-hidden="true" />
            <span className="truncate">{movie.network}</span>
          </button>
        </div>
      </div>

      {/* Thanh trạng thái xem + Yêu thích + Tuỳ chọn */}
      <div className="mt-2 flex items-center justify-between gap-1 border-t border-border/60 px-2.5 py-1 sm:px-3">
        <Popover open={statusOpen} onOpenChange={setStatusOpen}>
          <PopoverTrigger
            render={
              <button
                type="button"
                aria-label={`Đổi trạng thái xem cho ${movie.title} (hiện tại: ${MOVIE_WATCH_STATUS_LABELS[movie.watchStatus]})`}
                className={cn(
                  'inline-flex min-h-8 max-w-[120px] cursor-pointer items-center gap-1 rounded-md border px-2 text-[11px] font-medium transition-colors sm:min-h-7',
                  WATCH_STATUS_TONE[movie.watchStatus]
                )}
              >
                {movie.watchStatus === 'watched' ? (
                  <Check className="size-3 shrink-0" aria-hidden="true" />
                ) : movie.watchStatus === 'watching' ? (
                  <Eye className="size-3 shrink-0" aria-hidden="true" />
                ) : (
                  <Sparkles className="size-3 shrink-0" aria-hidden="true" />
                )}
                <span className="truncate">{MOVIE_WATCH_STATUS_LABELS[movie.watchStatus]}</span>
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

        <div className="-mr-1.5 flex items-center">
          <button
            type="button"
            onClick={() => onToggleFavorite(movie)}
            aria-pressed={movie.isFavorite}
            aria-label={
              movie.isFavorite ? `Bỏ yêu thích: ${movie.title}` : `Yêu thích: ${movie.title}`
            }
            title={movie.isFavorite ? 'Bỏ yêu thích' : 'Đánh dấu yêu thích'}
            className={cn(
              'flex min-h-10 min-w-10 cursor-pointer items-center justify-center rounded-md hover:bg-surface-2 sm:min-h-8 sm:min-w-8',
              movie.isFavorite ? 'text-status-warning' : 'text-ink-muted hover:text-ink'
            )}
          >
            <Star className={cn('size-4', movie.isFavorite && 'fill-current')} aria-hidden="true" />
          </button>

          <Popover open={menuOpen} onOpenChange={setMenuOpen}>
            <PopoverTrigger
              render={
                <button
                  type="button"
                  aria-label={`Tuỳ chọn: ${movie.title}`}
                  title="Tuỳ chọn"
                  className="flex min-h-10 min-w-10 cursor-pointer items-center justify-center rounded-md text-ink-muted hover:bg-surface-2 hover:text-ink sm:min-h-8 sm:min-w-8"
                >
                  <MoreHorizontal className="size-4" aria-hidden="true" />
                </button>
              }
            />
            <PopoverContent className="w-48 space-y-1 p-1.5" align="end">
              <button type="button" className={MENU_ITEM} onClick={() => openEditor('details')}>
                <Pencil className="size-3.5 shrink-0 text-ink-muted" aria-hidden="true" />
                <span>Sửa quốc gia & đài</span>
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
      </div>
    </article>
  );
}
