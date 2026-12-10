import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  CheckCircle2,
  Clapperboard,
  Clock,
  Dices,
  Film,
  Gamepad2,
  Loader2,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  Tv
} from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { api } from '@/lib/api';
import type {
  BacklogPickResult,
  EntertainmentBacklogStatus,
  EntertainmentDurationBucket,
  EntertainmentMediaType,
  EntertainmentMoodTag,
  MediaSearchCandidate
} from '../../../shared/types';

export const ENTERTAINMENT_KEYS = {
  all: ['entertainment'] as const,
  backlog: () => ['entertainment', 'backlog'] as const
};

const DURATION_OPTIONS: Array<{ value: EntertainmentDurationBucket; label: string }> = [
  { value: '30m', label: '30 phút' },
  { value: '60m', label: '60 phút' },
  { value: '2h_plus', label: '2 giờ+' }
];

const MOOD_OPTIONS: Array<{ value: EntertainmentMoodTag; label: string }> = [
  { value: 'chill', label: 'Nhẹ đầu / Chill' },
  { value: 'engaging', label: 'Cuốn hút / Tập trung' }
];

const MEDIA_LABELS: Record<EntertainmentMediaType, string> = {
  movie: 'Phim',
  anime: 'Anime',
  game: 'Game'
};

function isUnauthorizedError(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { status?: number }).status === 401;
}

export function EntertainmentBacklogSection() {
  const queryClient = useQueryClient();

  const [pickDuration, setPickDuration] = useState<EntertainmentDurationBucket>('30m');
  const [pickMood, setPickMood] = useState<EntertainmentMoodTag>('chill');
  const [excludedIds, setExcludedIds] = useState<string[]>([]);
  const [pickedResult, setPickedResult] = useState<BacklogPickResult | null>(null);

  // Add item form + debounced AniList/TMDB search
  const [title, setTitle] = useState('');
  const [mediaType, setMediaType] = useState<EntertainmentMediaType>('anime');
  const [durationBucket, setDurationBucket] = useState<EntertainmentDurationBucket>('30m');
  const [moodTag, setMoodTag] = useState<EntertainmentMoodTag>('chill');
  const [posterUrl, setPosterUrl] = useState<string | null>(null);
  const [externalMeta, setExternalMeta] = useState<{ source: string; id: string } | null>(null);
  const [notes, setNotes] = useState('');

  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');

  useEffect(() => {
    const t = window.setTimeout(() => {
      setDebouncedQuery(searchQuery.trim());
    }, 350);
    return () => window.clearTimeout(t);
  }, [searchQuery]);

  const backlogQuery = useQuery({
    queryKey: ENTERTAINMENT_KEYS.backlog(),
    queryFn: () => api.getEntertainmentBacklog()
  });

  const searchEnabled = debouncedQuery.length >= 2;
  const mediaSearchQuery = useQuery({
    queryKey: ['entertainment', 'search', mediaType, debouncedQuery],
    queryFn: () => api.searchExternalMedia(debouncedQuery, mediaType),
    enabled: searchEnabled,
    staleTime: 5 * 60 * 1000
  });

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ENTERTAINMENT_KEYS.all });
  };

  const seedMutation = useMutation({
    mutationFn: () => api.seedEntertainmentBacklog(),
    onSuccess: (res) => {
      toast.success(`Đã nạp ${res.seeded} tựa giải trí mẫu vào danh sách.`);
      invalidate();
    },
    onError: (err) => {
      if (!isUnauthorizedError(err)) {
        toast.error(err instanceof Error ? err.message : 'Không thể nạp tựa giải trí mẫu.');
      }
    }
  });

  const addMutation = useMutation({
    mutationFn: () =>
      api.addEntertainmentItem({
        title: title.trim(),
        mediaType,
        durationBucket,
        moodTag,
        posterUrl,
        externalSource: externalMeta?.source ?? null,
        externalId: externalMeta?.id ?? null,
        notes: notes.trim()
      }),
    onSuccess: (res) => {
      toast.success(`Đã thêm "${res.item.title}" vào danh sách giải trí.`);
      setTitle('');
      setNotes('');
      setPosterUrl(null);
      setExternalMeta(null);
      setSearchQuery('');
      invalidate();
    },
    onError: (err) => {
      if (!isUnauthorizedError(err)) {
        toast.error(err instanceof Error ? err.message : 'Không thể thêm vào danh sách giải trí.');
      }
    }
  });

  const statusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: EntertainmentBacklogStatus }) =>
      api.updateEntertainmentStatus(id, status),
    onSuccess: (_res, vars) => {
      toast.success(
        vars.status === 'completed'
          ? 'Đã đánh dấu xem/chơi xong — trống thêm 1 suất trong danh sách ≤ 20!'
          : 'Đã cập nhật trạng thái mục giải trí.'
      );
      if (pickedResult?.item?.id === vars.id && vars.status !== 'queued') {
        setPickedResult(null);
      }
      invalidate();
    },
    onError: (err) => {
      if (!isUnauthorizedError(err)) {
        toast.error(err instanceof Error ? err.message : 'Không thể cập nhật trạng thái.');
      }
    }
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.deleteEntertainmentItem(id),
    onSuccess: (_res, deletedId) => {
      toast.success('Đã xoá khỏi danh sách giải trí.');
      if (pickedResult?.item?.id === deletedId) {
        setPickedResult(null);
      }
      invalidate();
    },
    onError: (err) => {
      if (!isUnauthorizedError(err)) {
        toast.error(err instanceof Error ? err.message : 'Không thể xoá mục khỏi danh sách giải trí.');
      }
    }
  });

  const pickMutation = useMutation({
    mutationFn: (params: {
      durationBucket: EntertainmentDurationBucket;
      moodTag: EntertainmentMoodTag;
      excludeIds: string[];
    }) => api.pickEntertainmentItem(params),
    onSuccess: (res, vars) => {
      setPickedResult(res);
      if (res.item) {
        setExcludedIds(Array.from(new Set([...vars.excludeIds, res.item.id])));
      }
    },
    onError: (err) => {
      if (!isUnauthorizedError(err)) {
        toast.error(err instanceof Error ? err.message : 'Không thể chọn gợi ý lúc này.');
      }
    }
  });

  const feedbackMutation = useMutation({
    mutationFn: (payload: { targetRefId: string; vote: 1 | -1; reasonTag: 'used_now' | 'too_slow' }) =>
      api.sendFeedback({
        domain: 'entertainment',
        targetRefId: payload.targetRefId,
        vote: payload.vote,
        reasonTag: payload.reasonTag
      }),
    onSuccess: (_res, vars) => {
      void queryClient.invalidateQueries({ queryKey: ['memory'] });
      toast.success(
        vars.vote === 1
          ? 'Đã ghi nhận gu giải trí hợp buổi tối vào bộ nhớ cá nhân.'
          : 'Đã ghi nhận nhịp hơi chậm để tránh gợi ý lại.'
      );
    },
    onError: (err) => {
      if (!isUnauthorizedError(err)) {
        toast.error(err instanceof Error ? err.message : 'Không thể gửi phản hồi giải trí.');
      }
    }
  });

  const data = backlogQuery.data;
  const queuedItems = (data?.items ?? []).filter((i) => i.status === 'queued');
  const finishedItems = (data?.items ?? []).filter((i) => i.status !== 'queued');

  const handlePickFresh = () => {
    setExcludedIds([]);
    pickMutation.mutate({
      durationBucket: pickDuration,
      moodTag: pickMood,
      excludeIds: []
    });
  };

  const handlePickNext = () => {
    pickMutation.mutate({
      durationBucket: pickDuration,
      moodTag: pickMood,
      excludeIds: excludedIds
    });
  };

  const applyCandidate = (cand: MediaSearchCandidate) => {
    setTitle(cand.title);
    setMediaType(cand.mediaType);
    setDurationBucket(cand.suggestedDuration);
    setMoodTag(cand.suggestedMood);
    setPosterUrl(cand.posterUrl);
    setExternalMeta({ source: cand.externalSource, id: cand.externalId });
    setNotes(cand.subtitle);
    toast.success(`Đã điền sẵn metadata cho "${cand.title}".`);
  };

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      toast.error('Nhập tên phim, anime hoặc game muốn lưu.');
      return;
    }
    addMutation.mutate();
  };

  const MediaIcon = ({ type }: { type: EntertainmentMediaType }) =>
    type === 'movie' ? (
      <Film className="size-3.5" aria-hidden="true" />
    ) : type === 'anime' ? (
      <Tv className="size-3.5" aria-hidden="true" />
    ) : (
      <Gamepad2 className="size-3.5" aria-hidden="true" />
    );

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* Left 7 cols: 2-Button Evening Picker + Backlog Queue (<= 20) */}
      <div className="min-w-0 lg:col-span-7 space-y-5">
        <Card className="min-w-0 border-accent/30 bg-accent-soft/15">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Dices className="size-4 text-accent" aria-hidden="true" />
              <span>Tối nay xem / chơi gì? (Chốt đúng 1 lựa chọn)</span>
            </CardTitle>
            <CardDescription>
              Chống chứng lướt Netflix / Steam 40 phút rồi tắt máy đi ngủ: chọn quỹ thời gian + tâm trạng để hệ thống chốt 1 tựa duy nhất.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <p className="text-xs font-medium text-ink-secondary flex items-center gap-1.5">
                  <Clock className="size-3.5" aria-hidden="true" />
                  <span>1. Quỹ thời gian tối nay</span>
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {DURATION_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => {
                        setPickDuration(opt.value);
                        setExcludedIds([]);
                      }}
                      className={`px-3 h-9 rounded-md border text-xs font-medium cursor-pointer transition-colors ${
                        pickDuration === opt.value
                          ? 'border-accent bg-accent text-accent-fg'
                          : 'border-border bg-surface text-ink-secondary hover:bg-surface-2'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <p className="text-xs font-medium text-ink-secondary flex items-center gap-1.5">
                  <Clapperboard className="size-3.5" aria-hidden="true" />
                  <span>2. Trạng thái tinh thần</span>
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {MOOD_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => {
                        setPickMood(opt.value);
                        setExcludedIds([]);
                      }}
                      className={`px-3 h-9 rounded-md border text-xs font-medium cursor-pointer transition-colors ${
                        pickMood === opt.value
                          ? 'border-accent bg-accent text-accent-fg'
                          : 'border-border bg-surface text-ink-secondary hover:bg-surface-2'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                disabled={pickMutation.isPending}
                onClick={handlePickFresh}
              >
                {pickMutation.isPending ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Dices className="size-4" aria-hidden="true" />
                )}
                <span>Chốt 1 lựa chọn tối nay</span>
              </Button>
              {queuedItems.length === 0 && (
                <Button
                  type="button"
                  variant="outline"
                  disabled={seedMutation.isPending}
                  onClick={() => seedMutation.mutate()}
                >
                  <Sparkles className="size-4 text-accent" aria-hidden="true" />
                  <span>Nạp 6 tựa mẫu</span>
                </Button>
              )}
            </div>

            {pickedResult && (
              <div className="rounded-lg border border-border bg-surface p-4 space-y-3">
                {pickedResult.item ? (
                  <>
                    <div className="flex items-start gap-3">
                      {pickedResult.item.posterUrl && (
                        <img
                          src={pickedResult.item.posterUrl}
                          alt={pickedResult.item.title}
                          className="w-16 h-24 rounded-md object-cover border border-border shrink-0"
                        />
                      )}
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge className="bg-accent-soft text-accent-soft-fg border border-accent/25 text-[11px]">
                            <MediaIcon type={pickedResult.item.mediaType} />
                            <span>{MEDIA_LABELS[pickedResult.item.mediaType]}</span>
                          </Badge>
                          <Badge variant="outline" className="text-[11px]">
                            {DURATION_OPTIONS.find((d) => d.value === pickedResult.item!.durationBucket)?.label}
                          </Badge>
                          <Badge variant="secondary" className="text-[11px]">
                            {MOOD_OPTIONS.find((m) => m.value === pickedResult.item!.moodTag)?.label}
                          </Badge>
                        </div>
                        <h3 className="font-display text-lg font-semibold text-ink">
                          {pickedResult.item.title}
                        </h3>
                        {pickedResult.item.notes && (
                          <p className="text-xs text-ink-secondary">{pickedResult.item.notes}</p>
                        )}
                        <p className="text-xs text-accent-soft-fg bg-accent-soft/50 rounded px-2 py-1">
                          {pickedResult.reason}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          onClick={() =>
                            statusMutation.mutate({
                              id: pickedResult.item!.id,
                              status: 'completed'
                            })
                          }
                        >
                          <CheckCircle2 className="size-3.5" aria-hidden="true" />
                          <span>Đã xem / chơi xong</span>
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={pickMutation.isPending}
                          onClick={handlePickNext}
                        >
                          <RotateCcw className="size-3.5" aria-hidden="true" />
                          <span>Đổi 1 lựa chọn khác</span>
                        </Button>
                      </div>

                      <div className="flex items-center gap-1">
                        <Button
                          type="button"
                          size="icon-xs"
                          variant="ghost"
                          title="Rất hợp gu tối nay"
                          onClick={() =>
                            feedbackMutation.mutate({
                              targetRefId: pickedResult.item!.id,
                              vote: 1,
                              reasonTag: 'used_now'
                            })
                          }
                        >
                          <ThumbsUp className="size-3.5" aria-hidden="true" />
                        </Button>
                        <Button
                          type="button"
                          size="icon-xs"
                          variant="ghost"
                          title="Hơi chậm / chưa hợp"
                          onClick={() =>
                            feedbackMutation.mutate({
                              targetRefId: pickedResult.item!.id,
                              vote: -1,
                              reasonTag: 'too_slow'
                            })
                          }
                        >
                          <ThumbsDown className="size-3.5" aria-hidden="true" />
                        </Button>
                      </div>
                    </div>
                  </>
                ) : (
                  <p className="text-xs text-ink-secondary">{pickedResult.reason}</p>
                )}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Queue list */}
        <Card className="min-w-0">
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <div>
              <CardTitle className="text-base">
                Danh sách chờ giải trí ({data?.queuedCount ?? 0}/{data?.maxQueued ?? 20})
              </CardTitle>
              <CardDescription>
                Khóa trần cứng 20 tựa đang chờ — muốn thêm tựa mới khi đầy thì phải xem xong hoặc gạch bớt.
              </CardDescription>
            </div>
            {queuedItems.length === 0 && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={seedMutation.isPending}
                onClick={() => seedMutation.mutate()}
              >
                <Sparkles className="size-3.5 text-accent" aria-hidden="true" />
                <span>Nạp mẫu</span>
              </Button>
            )}
          </CardHeader>
          <CardContent className="space-y-3">
            {backlogQuery.isError ? (
              <div className="rounded-lg border border-status-danger/35 bg-status-danger-soft/30 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs text-status-danger-fg">
                  <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
                  <span>Không tải được danh sách giải trí.</span>
                </div>
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  onClick={() => void backlogQuery.refetch()}
                >
                  <RefreshCw className="size-3" aria-hidden="true" />
                  <span>Thử lại</span>
                </Button>
              </div>
            ) : queuedItems.length === 0 ? (
              <p className="text-xs text-ink-muted py-4 text-center">
                Chưa có tựa phim/anime/game nào trong hàng đợi.
              </p>
            ) : (
              <ul className="divide-y divide-border rounded-lg border border-border overflow-hidden">
                {queuedItems.map((item) => (
                  <li
                    key={item.id}
                    className="p-3 bg-surface flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <Badge variant="outline" className="text-[10px]">
                          <MediaIcon type={item.mediaType} />
                          <span>{MEDIA_LABELS[item.mediaType]}</span>
                        </Badge>
                        <span className="text-sm font-medium text-ink truncate">{item.title}</span>
                      </div>
                      <p className="text-[11px] text-ink-muted">
                        {DURATION_OPTIONS.find((d) => d.value === item.durationBucket)?.label} ·{' '}
                        {MOOD_OPTIONS.find((m) => m.value === item.moodTag)?.label}
                        {item.notes ? ` · ${item.notes}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <Button
                        type="button"
                        size="xs"
                        variant="outline"
                        disabled={statusMutation.isPending || deleteMutation.isPending}
                        onClick={() =>
                          statusMutation.mutate({ id: item.id, status: 'completed' })
                        }
                      >
                        <CheckCircle2 className="size-3" aria-hidden="true" />
                        <span>Xong</span>
                      </Button>
                      <Button
                        type="button"
                        size="icon-xs"
                        variant="ghost"
                        disabled={statusMutation.isPending || deleteMutation.isPending}
                        aria-label={`Xoá ${item.title}`}
                        className="text-ink-muted hover:text-status-danger-fg"
                        onClick={() => deleteMutation.mutate(item.id)}
                      >
                        <Trash2 className="size-3.5" aria-hidden="true" />
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            )}

            {finishedItems.length > 0 && (
              <details className="rounded-lg border border-border bg-bg px-3 py-2">
                <summary className="text-xs font-medium text-ink-secondary cursor-pointer">
                  Đã hoàn thành / bỏ qua ({finishedItems.length})
                </summary>
                <ul className="mt-2 space-y-1.5">
                  {finishedItems.slice(0, 10).map((item) => (
                    <li
                      key={item.id}
                      className="flex items-center justify-between gap-2 text-xs text-ink-muted"
                    >
                      <span className="truncate line-through">{item.title}</span>
                      <Button
                        type="button"
                        size="xs"
                        variant="ghost"
                        onClick={() => statusMutation.mutate({ id: item.id, status: 'queued' })}
                      >
                        Đưa lại hàng đợi
                      </Button>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Right 5 cols: Add to Backlog + AniList/TMDB Cached Lookup */}
      <div className="min-w-0 lg:col-span-5">
        <Card className="min-w-0">
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <Plus className="size-4 text-accent" aria-hidden="true" />
              <span>Thêm tựa mới (Tra cứu AniList / TMDB)</span>
            </CardTitle>
            <CardDescription>
              Gõ tên Anime hoặc Phim để tự điền poster &amp; thời lượng (cache 5 phút bảo vệ hạn mức AniList 30 req/phút).
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {/* Search helper */}
            <div className="space-y-2 rounded-lg border border-border bg-bg p-3">
              <Label htmlFor="media-lookup-input" className="text-xs flex items-center gap-1.5">
                <Search className="size-3.5 text-accent" aria-hidden="true" />
                <span>Tra nhanh metadata ({MEDIA_LABELS[mediaType]})</span>
              </Label>
              <Input
                id="media-lookup-input"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="VD: Frieren, Dandadan, Perfect Days..."
                className="h-9 text-xs"
              />
              {mediaSearchQuery.isFetching && (
                <p className="text-[11px] text-ink-muted flex items-center gap-1">
                  <Loader2 className="size-3 animate-spin" aria-hidden="true" />
                  <span>Đang tra cứu metadata...</span>
                </p>
              )}
              {mediaSearchQuery.data && mediaSearchQuery.data.results.length > 0 && (
                <div className="space-y-1.5 pt-1">
                  {mediaSearchQuery.data.results.map((cand) => (
                    <button
                      key={`${cand.externalSource}-${cand.externalId}`}
                      type="button"
                      onClick={() => applyCandidate(cand)}
                      className="w-full text-left rounded-md border border-border bg-surface hover:bg-surface-2 p-2 flex items-center gap-2.5 cursor-pointer transition-colors"
                    >
                      {cand.posterUrl && (
                        <img
                          src={cand.posterUrl}
                          alt={cand.title}
                          className="w-8 h-11 rounded object-cover shrink-0 border border-border"
                        />
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-medium text-ink truncate">{cand.title}</p>
                        <p className="text-[11px] text-ink-muted truncate">{cand.subtitle}</p>
                      </div>
                    </button>
                  ))}
                  {mediaSearchQuery.data.attribution && (
                    <p className="text-[10px] text-ink-muted">{mediaSearchQuery.data.attribution}</p>
                  )}
                </div>
              )}
            </div>

            <form onSubmit={handleAddSubmit} className="space-y-3">
              <div className="space-y-1">
                <Label htmlFor="ent-title" className="text-xs">
                  Tên phim / anime / game
                </Label>
                <Input
                  id="ent-title"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Nhập tên tác phẩm..."
                  maxLength={160}
                  className="h-9 text-sm"
                />
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="space-y-1">
                  <Label htmlFor="ent-type" className="text-xs">
                    Loại
                  </Label>
                  <select
                    id="ent-type"
                    value={mediaType}
                    onChange={(e) => setMediaType(e.target.value as EntertainmentMediaType)}
                    className="h-9 w-full rounded-md border border-input bg-surface px-2 text-xs text-ink"
                  >
                    <option value="anime">Anime</option>
                    <option value="movie">Phim</option>
                    <option value="game">Game</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <Label htmlFor="ent-dur" className="text-xs">
                    Thời lượng
                  </Label>
                  <select
                    id="ent-dur"
                    value={durationBucket}
                    onChange={(e) =>
                      setDurationBucket(e.target.value as EntertainmentDurationBucket)
                    }
                    className="h-9 w-full rounded-md border border-input bg-surface px-2 text-xs text-ink"
                  >
                    <option value="30m">30 phút</option>
                    <option value="60m">60 phút</option>
                    <option value="2h_plus">2 giờ+</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <Label htmlFor="ent-mood" className="text-xs">
                    Tâm trạng
                  </Label>
                  <select
                    id="ent-mood"
                    value={moodTag}
                    onChange={(e) => setMoodTag(e.target.value as EntertainmentMoodTag)}
                    className="h-9 w-full rounded-md border border-input bg-surface px-2 text-xs text-ink"
                  >
                    <option value="chill">Chill</option>
                    <option value="engaging">Cuốn hút</option>
                  </select>
                </div>
              </div>

              <div className="space-y-1">
                <Label htmlFor="ent-notes" className="text-xs">
                  Ghi chú ngắn (tùy chọn)
                </Label>
                <Input
                  id="ent-notes"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="VD: Tập 1–2 rất nhẹ đầu"
                  maxLength={300}
                  className="h-9 text-xs"
                />
              </div>

              <Button
                type="submit"
                className="w-full"
                disabled={addMutation.isPending || (data?.queuedCount ?? 0) >= 20}
              >
                {addMutation.isPending ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Plus className="size-4" aria-hidden="true" />
                )}
                <span>
                  {(data?.queuedCount ?? 0) >= 20
                    ? 'Đã đủ trần 20 tựa đang chờ'
                    : 'Lưu vào danh sách giải trí'}
                </span>
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
