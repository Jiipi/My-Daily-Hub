import { useEffect, useRef, useState, type ClipboardEvent, type FormEvent } from 'react';
import { Check, Clapperboard, ClipboardPaste, ImagePlus, Loader2, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/cn';
import { compressCoverImage } from '@/lib/image-pipeline';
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
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import {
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
import type { MovieEditSection } from './MovieCard';
import {
  useCreateSavedMovie,
  useRemoveSavedMoviePoster,
  useUpdateSavedMovie,
  useUploadSavedMoviePoster
} from './queries';

const NOTE_MAX = 400;
const MOVIE_KINDS: readonly MovieKind[] = ['series', 'movie', 'anime'];
const WATCH_STATUSES: readonly MovieWatchStatus[] = ['want', 'watching', 'watched'];

export type MovieDialogTarget =
  | { mode: 'edit'; movie: SavedMovie; section: MovieEditSection }
  | { mode: 'create'; candidate: MovieSearchCandidate | null };

interface MovieEditDialogProps {
  target: MovieDialogTarget | null;
  onOpenChange: (open: boolean) => void;
  onSaved?: (movie: SavedMovie) => void;
}

export function MovieEditDialog({ target, onOpenChange, onSaved }: MovieEditDialogProps) {
  const open = target !== null;

  const [title, setTitle] = useState('');
  const [originalTitle, setOriginalTitle] = useState('');
  const [yearInput, setYearInput] = useState('');
  const [kind, setKind] = useState<MovieKind>('series');
  const [region, setRegion] = useState<MovieRegion>('han_quoc');
  const [network, setNetwork] = useState('Netflix');
  const [watchStatus, setWatchStatus] = useState<MovieWatchStatus>('want');
  const [isFavorite, setIsFavorite] = useState(false);
  const [note, setNote] = useState('');

  const [pendingPosterBlob, setPendingPosterBlob] = useState<Blob | null>(null);
  const [pendingPreviewUrl, setPendingPreviewUrl] = useState<string | null>(null);
  const [processingPoster, setProcessingPoster] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const posterSectionRef = useRef<HTMLDivElement | null>(null);

  const createMovie = useCreateSavedMovie();
  const updateMovie = useUpdateSavedMovie();
  const uploadPoster = useUploadSavedMoviePoster();
  const removePoster = useRemoveSavedMoviePoster();

  const targetKey =
    target === null
      ? 'closed'
      : target.mode === 'edit'
        ? `edit:${target.movie.id}:${target.section}`
        : `create:${target.candidate?.externalSource ?? 'manual'}:${target.candidate?.externalId ?? ''}`;

  useEffect(() => {
    return () => {
      if (pendingPreviewUrl) URL.revokeObjectURL(pendingPreviewUrl);
    };
  }, [pendingPreviewUrl]);

  useEffect(() => {
    if (!target) return;

    if (pendingPreviewUrl) {
      URL.revokeObjectURL(pendingPreviewUrl);
      setPendingPreviewUrl(null);
    }
    setPendingPosterBlob(null);

    if (target.mode === 'edit') {
      const m = target.movie;
      setTitle(m.title);
      setOriginalTitle(m.originalTitle ?? '');
      setYearInput(m.year ? String(m.year) : '');
      setKind(m.kind);
      setRegion(m.region);
      setNetwork(m.network);
      setWatchStatus(m.watchStatus);
      setIsFavorite(m.isFavorite);
      setNote(m.note ?? '');
      if (target.section === 'poster') {
        window.setTimeout(() => {
          posterSectionRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
        }, 120);
      }
    } else if (target.candidate) {
      const c = target.candidate;
      setTitle(c.title);
      setOriginalTitle(c.originalTitle ?? '');
      setYearInput(c.year ? String(c.year) : '');
      setKind(c.kind);
      setRegion(c.region);
      setNetwork(c.network);
      setWatchStatus('want');
      setIsFavorite(false);
      setNote('');
    } else {
      setTitle('');
      setOriginalTitle('');
      setYearInput('');
      setKind('series');
      setRegion('han_quoc');
      setNetwork('Netflix');
      setWatchStatus('want');
      setIsFavorite(false);
      setNote('');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetKey]);

  if (!target) {
    return <Dialog open={false} onOpenChange={onOpenChange} />;
  }

  const editingMovie = target.mode === 'edit' ? target.movie : null;
  const candidate = target.mode === 'create' ? target.candidate : null;

  const suggestedNetworks = MOVIE_REGION_META[region].suggestedNetworks;
  const posterBusy = processingPoster || uploadPoster.isPending || removePoster.isPending;
  const formBusy = createMovie.isPending || updateMovie.isPending || posterBusy;

  const currentPosterPreview =
    pendingPreviewUrl ??
    (editingMovie ? editingMovie.posterUrl : candidate?.posterUrl ?? null);

  const handleSelectRegion = (nextRegion: MovieRegion) => {
    const prevSuggestions = MOVIE_REGION_META[region].suggestedNetworks;
    setRegion(nextRegion);
    const nextSuggestions = MOVIE_REGION_META[nextRegion].suggestedNetworks;
    if (
      !network.trim() ||
      network === 'Khác' ||
      (prevSuggestions.includes(network) && !nextSuggestions.includes(network))
    ) {
      setNetwork(nextSuggestions[0] ?? 'Netflix');
    }
  };

  const handleImageBlob = async (blob: Blob) => {
    if (!blob.type.startsWith('image/')) {
      toast.error('Hãy chọn một file ảnh (JPG, PNG hoặc WebP).');
      return;
    }
    setProcessingPoster(true);
    try {
      const webp = await compressCoverImage(blob);
      if (editingMovie) {
        uploadPoster.mutate({ id: editingMovie.id, image: webp });
      } else {
        if (pendingPreviewUrl) URL.revokeObjectURL(pendingPreviewUrl);
        setPendingPosterBlob(webp);
        setPendingPreviewUrl(URL.createObjectURL(webp));
        toast.success('Đã chọn ảnh poster.');
      }
    } catch {
      toast.error('Không đọc được ảnh này. Hãy thử một ảnh khác.');
    } finally {
      setProcessingPoster(false);
    }
  };

  const handlePasteEvent = (e: ClipboardEvent<HTMLDivElement>) => {
    const item = Array.from(e.clipboardData.items).find((it) => it.type.startsWith('image/'));
    const file = item?.getAsFile();
    if (!file) return;
    e.preventDefault();
    void handleImageBlob(file);
  };

  const pasteFromClipboard = async () => {
    try {
      const items = await navigator.clipboard.read();
      for (const item of items) {
        const type = item.types.find((t) => t.startsWith('image/'));
        if (type) {
          await handleImageBlob(await item.getType(type));
          return;
        }
      }
      toast.info('Bộ nhớ tạm chưa có ảnh. Hãy sao chép ảnh poster rồi bấm lại.');
    } catch {
      toast.info('Hãy bấm vào khung poster rồi nhấn Ctrl+V, hoặc chọn file ảnh từ máy.');
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      toast.error('Hãy nhập tên phim.');
      return;
    }

    const parsedYear = yearInput.trim() ? Number.parseInt(yearInput.trim(), 10) : null;
    if (
      parsedYear !== null &&
      (!Number.isInteger(parsedYear) || parsedYear < 1900 || parsedYear > 2100)
    ) {
      toast.error('Năm phát hành cần nằm trong khoảng 1900–2100.');
      return;
    }

    const cleanNetwork = network.trim() || (kind === 'movie' ? 'Chiếu rạp' : 'Khác');
    const cleanOrig = originalTitle.trim() || null;
    const cleanNote = note.trim() || null;

    if (editingMovie) {
      try {
        const res = await updateMovie.mutateAsync({
          id: editingMovie.id,
          patch: {
            title: cleanTitle,
            originalTitle: cleanOrig,
            year: parsedYear,
            kind,
            region,
            network: cleanNetwork,
            watchStatus,
            isFavorite,
            note: cleanNote
          }
        });
        toast.success('Đã lưu thông tin phim.');
        onSaved?.(res.movie);
        onOpenChange(false);
      } catch {
        // toast đã xử lý trong hook
      }
      return;
    }

    try {
      const created = await createMovie.mutateAsync({
        externalSource: candidate?.externalSource ?? 'manual',
        externalId: candidate?.externalId ?? null,
        title: cleanTitle,
        originalTitle: cleanOrig,
        year: parsedYear,
        kind,
        region,
        network: cleanNetwork,
        posterUrl: pendingPosterBlob ? null : (candidate?.posterUrl ?? null),
        watchStatus,
        isFavorite,
        note: cleanNote
      });

      let finalMovie = created.movie;
      if (pendingPosterBlob) {
        const uploaded = await uploadPoster.mutateAsync({
          id: created.movie.id,
          image: pendingPosterBlob
        });
        finalMovie = uploaded.movie;
      }

      if (created.duplicate) {
        toast.info(`"${finalMovie.title}" đã có sẵn trong tủ phim.`);
      } else {
        toast.success(`Đã lưu "${finalMovie.title}" vào mục ${MOVIE_REGION_META[region].label}.`);
      }
      onSaved?.(finalMovie);
      onOpenChange(false);
    } catch {
      // toast đã xử lý trong hook
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {editingMovie
              ? 'Chỉnh thông tin phim & đài phát sóng'
              : candidate
                ? 'Kiểm tra phân loại trước khi lưu'
                : 'Thêm phim thủ công'}
          </DialogTitle>
          <DialogDescription>
            Chọn đúng khu vực quốc gia và đài truyền hình / nền tảng tương ứng để lọc nhanh trong tủ phim.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          {/* Khu vực Ảnh Poster 2:3 + Tên phim */}
          <div
            ref={posterSectionRef}
            onPaste={handlePasteEvent}
            className="flex flex-col gap-3 rounded-xl border border-border bg-surface-2/60 p-3 sm:flex-row"
          >
            <div className="mx-auto flex w-28 shrink-0 flex-col gap-1.5 sm:mx-0">
              <div className="relative aspect-[2/3] w-full overflow-hidden rounded-lg border border-border bg-surface">
                {currentPosterPreview ? (
                  <img
                    src={currentPosterPreview}
                    alt={`Xem trước poster ${title || 'phim'}`}
                    referrerPolicy="no-referrer"
                    className="size-full object-cover"
                  />
                ) : (
                  <div className="flex size-full flex-col items-center justify-center gap-1 p-2 text-center text-ink-muted">
                    <Clapperboard className="size-5" aria-hidden="true" />
                    <span className="text-[11px]">Poster 2:3</span>
                  </div>
                )}
                {posterBusy && (
                  <div className="absolute inset-0 flex items-center justify-center bg-surface/80">
                    <Loader2 className="size-5 animate-spin text-accent" />
                  </div>
                )}
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="sr-only"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (f) void handleImageBlob(f);
                }}
              />

              <div className="flex flex-wrap gap-1">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={posterBusy}
                  onClick={() => fileInputRef.current?.click()}
                  className="h-7 flex-1 px-2 text-[11px]"
                >
                  <ImagePlus className="size-3" aria-hidden="true" />
                  Ảnh
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={posterBusy}
                  onClick={() => void pasteFromClipboard()}
                  title="Dán ảnh từ bộ nhớ tạm (Ctrl+V)"
                  className="h-7 px-2 text-[11px]"
                >
                  <ClipboardPaste className="size-3" aria-hidden="true" />
                  Dán
                </Button>
                {editingMovie?.posterUrl && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={posterBusy}
                    onClick={() => removePoster.mutate(editingMovie.id)}
                    aria-label="Gỡ ảnh poster hiện tại"
                    title="Gỡ ảnh poster"
                    className="h-7 px-1.5 text-status-danger-fg hover:bg-status-danger-soft"
                  >
                    <Trash2 className="size-3" aria-hidden="true" />
                  </Button>
                )}
              </div>
            </div>

            <div className="min-w-0 flex-1 space-y-2.5">
              <div className="space-y-1">
                <Label htmlFor="movie-title-input" className="text-xs font-medium">
                  Tên phim hiển thị
                </Label>
                <Input
                  id="movie-title-input"
                  value={title}
                  maxLength={200}
                  required
                  placeholder="VD: Nữ hoàng nước mắt"
                  onChange={(e) => setTitle(e.target.value)}
                />
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <div className="space-y-1 sm:col-span-2">
                  <Label htmlFor="movie-orig-title-input" className="text-xs font-medium">
                    Tên gốc / tiếng Anh
                  </Label>
                  <Input
                    id="movie-orig-title-input"
                    value={originalTitle}
                    maxLength={200}
                    placeholder="VD: Queen of Tears"
                    onChange={(e) => setOriginalTitle(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="movie-year-input" className="text-xs font-medium">
                    Năm
                  </Label>
                  <Input
                    id="movie-year-input"
                    inputMode="numeric"
                    value={yearInput}
                    maxLength={4}
                    placeholder="2024"
                    onChange={(e) => setYearInput(e.target.value.replace(/[^\d]/g, '').slice(0, 4))}
                  />
                </div>
              </div>

              <div className="space-y-1">
                <span className="block text-xs font-medium text-ink">Định dạng</span>
                <div className="flex flex-wrap gap-1.5" role="group" aria-label="Chọn định dạng phim">
                  {MOVIE_KINDS.map((k) => {
                    const active = kind === k;
                    return (
                      <button
                        key={k}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setKind(k)}
                        className={cn(
                          'min-h-8 cursor-pointer rounded-md border px-2.5 text-xs font-medium transition-colors',
                          active
                            ? 'border-accent bg-accent-soft text-accent-soft-fg'
                            : 'border-border bg-surface text-ink-secondary hover:text-ink'
                        )}
                      >
                        {MOVIE_KIND_LABELS[k]}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          {/* Khu vực / Quốc gia */}
          <fieldset className="space-y-1.5">
            <legend className="text-xs font-medium text-ink">Khu vực / Quốc gia</legend>
            <div className="flex flex-wrap gap-1.5">
              {MOVIE_REGION_LIST.map((r) => {
                const active = region === r.id;
                return (
                  <button
                    key={r.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => handleSelectRegion(r.id)}
                    className={cn(
                      'inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-md border px-2.5 text-xs font-medium transition-colors',
                      active
                        ? 'border-accent bg-accent-soft text-accent-soft-fg'
                        : 'border-border bg-surface text-ink-secondary hover:text-ink'
                    )}
                  >
                    {active && <Check className="size-3 shrink-0" aria-hidden="true" />}
                    <span>{r.label}</span>
                  </button>
                );
              })}
            </div>
          </fieldset>

          {/* Đài truyền hình / Nền tảng tương ứng theo Quốc gia */}
          <div className="space-y-2">
            <div className="flex items-baseline justify-between gap-2">
              <Label htmlFor="movie-network-input" className="text-xs font-medium">
                Truyền hình / Nền tảng phát sóng ({MOVIE_REGION_META[region].shortLabel})
              </Label>
            </div>
            <div
              className="flex flex-wrap gap-1.5"
              role="group"
              aria-label={`Gợi ý đài truyền hình cho ${MOVIE_REGION_META[region].label}`}
            >
              {suggestedNetworks.map((preset) => {
                const active = network.trim().toLowerCase() === preset.toLowerCase();
                return (
                  <button
                    key={preset}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setNetwork(preset)}
                    className={cn(
                      'min-h-7 cursor-pointer rounded-md border px-2 text-xs font-medium transition-colors',
                      active
                        ? 'border-accent bg-accent-soft text-accent-soft-fg'
                        : 'border-border bg-surface-2 text-ink-secondary hover:border-accent hover:text-ink'
                    )}
                  >
                    {preset}
                  </button>
                );
              })}
            </div>
            <Input
              id="movie-network-input"
              value={network}
              maxLength={80}
              placeholder="Hoặc tự nhập tên đài / kênh phát sóng…"
              onChange={(e) => setNetwork(e.target.value)}
            />
          </div>

          {/* Trạng thái xem & Yêu thích */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <span className="block text-xs font-medium text-ink">Trạng thái</span>
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Chọn trạng thái xem">
                {WATCH_STATUSES.map((st) => {
                  const active = watchStatus === st;
                  return (
                    <button
                      key={st}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setWatchStatus(st)}
                      className={cn(
                        'min-h-8 cursor-pointer rounded-md border px-2.5 text-xs font-medium transition-colors',
                        active
                          ? 'border-accent bg-accent-soft text-accent-soft-fg'
                          : 'border-border bg-surface text-ink-secondary hover:text-ink'
                      )}
                    >
                      {MOVIE_WATCH_STATUS_LABELS[st]}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center gap-2 pt-3 sm:pt-4">
              <Switch
                id="movie-favorite-switch"
                checked={isFavorite}
                onCheckedChange={setIsFavorite}
              />
              <Label htmlFor="movie-favorite-switch" className="cursor-pointer text-xs font-medium">
                Yêu thích
              </Label>
            </div>
          </div>

          {/* Ghi chú ngắn */}
          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <Label htmlFor="movie-note-input" className="text-xs font-medium">
                Ghi chú cá nhân (tuỳ chọn)
              </Label>
              <span className="font-mono text-[11px] text-ink-muted">
                {note.length}/{NOTE_MAX}
              </span>
            </div>
            <Textarea
              id="movie-note-input"
              rows={2}
              maxLength={NOTE_MAX}
              value={note}
              placeholder="VD: Đang xem tới tập 8, nhạc phim cực hay…"
              onChange={(e) => setNote(e.target.value)}
            />
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={formBusy}
              onClick={() => onOpenChange(false)}
            >
              Huỷ
            </Button>
            <Button type="submit" disabled={formBusy || !title.trim()}>
              {formBusy && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
              {editingMovie ? 'Lưu thay đổi' : 'Lưu vào tủ phim'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
