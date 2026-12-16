import { useEffect, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  BarChart3,
  ExternalLink,
  Flame,
  Link2,
  Loader2,
  Plus,
  RefreshCw,
  Trash2,
  TrendingUp,
  Trophy,
  X
} from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { StatTile } from '@/components/ui/stat-tile';
import { EmptyState, ErrorState } from '@/components/ui/state-blocks';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';
import { formatDdMmVn } from '../../../shared/date-vn';
import type { GoogleTrendNicheItem } from '../../../shared/types';
import { sanitizeHttpUrl } from '../../../shared/url-safety';
import {
  CONTENT_KEYS,
  useContentRetroSummary,
  useGenerateContentBridge,
  useGoogleTrendsVn,
  useRefreshGoogleTrendsVn
} from './queries';

export interface RetroPrefill {
  ideaId: string;
  title: string;
}

export const CONTENT_PHASE3_KEYS = {
  retro: () => CONTENT_KEYS.retro()
};

function isUnauthorizedError(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { status?: number }).status === 401;
}

function getCtrTone(ctr: number): string {
  if (ctr >= 6) return 'bg-status-success-soft text-status-success-fg border-status-success/30';
  if (ctr >= 4) return 'bg-status-warning-soft text-status-warning-fg border-status-warning/35';
  return 'bg-status-danger-soft text-status-danger-fg border-status-danger/30';
}

function getRetentionTone(ret: number): string {
  if (ret >= 60) return 'bg-status-success-soft text-status-success-fg border-status-success/30';
  if (ret >= 45) return 'bg-status-warning-soft text-status-warning-fg border-status-warning/35';
  return 'bg-status-danger-soft text-status-danger-fg border-status-danger/30';
}

export function TrendsAndRetroSection({
  cityName = 'Đà Nẵng',
  formOpen: controlledOpen,
  onFormOpenChange,
  retroPrefill,
  onConsumeRetroPrefill,
  onGoToIdeas
}: {
  cityName?: string;
  formOpen?: boolean;
  onFormOpenChange?: (open: boolean) => void;
  retroPrefill?: RetroPrefill | null;
  onConsumeRetroPrefill?: () => void;
  onGoToIdeas?: () => void;
}) {
  const queryClient = useQueryClient();

  const retroQuery = useContentRetroSummary();
  const trendsQuery = useGoogleTrendsVn();
  const refreshTrendsMutation = useRefreshGoogleTrendsVn();
  const generateBridgeMutation = useGenerateContentBridge();

  const [internalOpen, setInternalOpen] = useState(false);
  const [showAllLogs, setShowAllLogs] = useState(false);
  const formOpen = controlledOpen ?? internalOpen;
  const setFormOpen = (next: boolean | ((prev: boolean) => boolean)) => {
    const resolved = typeof next === 'function' ? next(formOpen) : next;
    if (onFormOpenChange) onFormOpenChange(resolved);
    else setInternalOpen(resolved);
  };

  const [linkedIdeaId, setLinkedIdeaId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [platform, setPlatform] = useState<'youtube' | 'tiktok' | 'reels'>('youtube');
  const [ctrPct, setCtrPct] = useState('');
  const [retention30sPct, setRetention30sPct] = useState('');
  const [lessonLearned, setLessonLearned] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [convertingTrendId, setConvertingTrendId] = useState<string | null>(null);
  const retroTitleRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!confirmDeleteId) return;
    const timer = window.setTimeout(() => setConfirmDeleteId(null), 4500);
    return () => window.clearTimeout(timer);
  }, [confirmDeleteId]);

  useEffect(() => {
    if (retroPrefill) {
      setFormOpen(true);
      setLinkedIdeaId(retroPrefill.ideaId);
      setTitle(retroPrefill.title);
      onConsumeRetroPrefill?.();
      window.setTimeout(() => {
        retroTitleRef.current?.focus();
      }, 80);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [retroPrefill, onConsumeRetroPrefill]);

  const createRetroMutation = useMutation({
    mutationFn: () =>
      api.createContentRetroLog({
        ideaId: linkedIdeaId,
        title: title.trim(),
        platform,
        ctrPct: Number(ctrPct),
        retention30sPct: Number(retention30sPct),
        lessonLearned: lessonLearned.trim()
      }),
    onSuccess: () => {
      setLinkedIdeaId(null);
      setTitle('');
      setCtrPct('');
      setRetention30sPct('');
      setLessonLearned('');
      setFormOpen(false);
      toast.success('Đã lưu kết quả 48h.');
      void queryClient.invalidateQueries({ queryKey: CONTENT_PHASE3_KEYS.retro() });
      void queryClient.invalidateQueries({ queryKey: ['memory'] });
      void queryClient.invalidateQueries({ queryKey: ['briefing'] });
    },
    onError: (err) => {
      if (!isUnauthorizedError(err)) {
        toast.error(err instanceof Error ? err.message : 'Không thể lưu kết quả 48h.');
      }
    }
  });

  const deleteRetroMutation = useMutation({
    mutationFn: (id: string) => api.deleteContentRetroLog(id),
    onSuccess: () => {
      toast.success('Đã xoá.');
      void queryClient.invalidateQueries({ queryKey: CONTENT_PHASE3_KEYS.retro() });
      void queryClient.invalidateQueries({ queryKey: ['briefing'] });
    },
    onError: (err) => {
      if (!isUnauthorizedError(err)) {
        toast.error(err instanceof Error ? err.message : 'Không thể xoá bản ghi.');
      }
    }
  });

  const handleRetroSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (ctrPct.trim() === '' || retention30sPct.trim() === '') {
      toast.error('Nhập đủ CTR (%) và Giữ chân 30s (%).');
      return;
    }
    const ctr = Number(ctrPct);
    const ret = Number(retention30sPct);
    if (title.trim().length < 2 || lessonLearned.trim().length < 3) {
      toast.error('Nhập tiêu đề và 1 ghi chú ngắn.');
      return;
    }
    if (
      !Number.isFinite(ctr) ||
      ctr < 0 ||
      ctr > 100 ||
      !Number.isFinite(ret) ||
      ret < 0 ||
      ret > 100
    ) {
      toast.error('CTR và Giữ chân 30s phải từ 0 đến 100%.');
      return;
    }
    createRetroMutation.mutate();
  };

  const handleTwoStepDelete = (id: string) => {
    if (confirmDeleteId === id) {
      setConfirmDeleteId(null);
      deleteRetroMutation.mutate(id);
    } else {
      setConfirmDeleteId(id);
    }
  };

  const handleCreateIdeaFromTrend = (trend: GoogleTrendNicheItem) => {
    setConvertingTrendId(trend.id);
    const summary = `Trend VN "${trend.title}": ${trend.suggestedAngle}`.slice(0, 390);
    generateBridgeMutation.mutate(
      {
        sourceType: 'custom',
        sourceSummary: summary,
        suppressDefaultToast: true
      },
      {
        onSuccess: () => {
          toast.success(`Đã tạo dàn ý từ trend "${trend.title}".`, {
            duration: 7000,
            action: onGoToIdeas
              ? {
                  label: 'Xem dàn ý →',
                  onClick: onGoToIdeas
                }
              : undefined
          });
        },
        onSettled: () => {
          setConvertingTrendId((cur) => (cur === trend.id ? null : cur));
        }
      }
    );
  };

  const retroData = retroQuery.data;
  const logs = retroData?.logs ?? [];
  const trendsData = trendsQuery.data;
  const trends = trendsData?.trends ?? [];

  return (
    <div className="space-y-5">
      {/* 48h Content Retro Card */}
      <Card className="min-w-0">
        <CardHeader className="flex flex-wrap flex-row items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <BarChart3 className="size-4 text-accent shrink-0" aria-hidden="true" />
            <CardTitle>
              <h2 className="font-display text-xl font-semibold text-ink">Kết quả 48h</h2>
            </CardTitle>
          </div>

          {formOpen && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setFormOpen(false)}
              className="min-h-10 sm:min-h-8 shrink-0"
            >
              <X className="size-4" aria-hidden="true" />
              <span>Đóng</span>
            </Button>
          )}
        </CardHeader>

        <CardContent className="space-y-4">
          {formOpen && (
            <form
              onSubmit={handleRetroSubmit}
              className="rounded-[var(--radius-lg)] border border-border bg-surface-2/50 p-3.5 space-y-3"
            >
              {linkedIdeaId && (
                <div className="flex items-center justify-between gap-2 rounded-md border border-accent/25 bg-accent-soft/50 px-2.5 py-1.5 text-[11px] text-accent-soft-fg">
                  <span className="inline-flex items-center gap-1.5 font-medium truncate">
                    <Link2 className="size-3 shrink-0" aria-hidden="true" />
                    Đang gắn với dàn ý đã chọn
                  </span>
                  <button
                    type="button"
                    onClick={() => setLinkedIdeaId(null)}
                    aria-label="Gỡ liên kết dàn ý"
                    className="min-h-10 min-w-10 sm:min-h-7 sm:min-w-7 inline-flex items-center justify-center rounded-md text-ink-muted hover:text-ink cursor-pointer shrink-0"
                  >
                    <X className="size-3.5" aria-hidden="true" />
                  </button>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                <div className="sm:col-span-6 space-y-1">
                  <Label htmlFor="retro-title" className="text-xs">
                    Tiêu đề video
                  </Label>
                  <Input
                    ref={retroTitleRef}
                    id="retro-title"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder={`VD: Setup góc làm việc tại ${cityName}…`}
                    maxLength={180}
                    className="min-h-10 sm:min-h-9 text-sm sm:text-xs bg-surface"
                  />
                </div>
                <div className="sm:col-span-2 space-y-1">
                  <Label htmlFor="retro-platform" className="text-xs">
                    Nền tảng
                  </Label>
                  <Select
                    id="retro-platform"
                    selectSize="sm"
                    value={platform}
                    onChange={(e) =>
                      setPlatform(e.target.value as 'youtube' | 'tiktok' | 'reels')
                    }
                  >
                    <option value="youtube">YouTube</option>
                    <option value="tiktok">TikTok</option>
                    <option value="reels">Reels</option>
                  </Select>
                </div>
                <div className="sm:col-span-2 space-y-1">
                  <Label htmlFor="retro-ctr" className="text-xs">
                    CTR (%)
                  </Label>
                  <Input
                    id="retro-ctr"
                    type="number"
                    step="0.1"
                    min={0}
                    max={100}
                    required
                    placeholder="6.5"
                    value={ctrPct}
                    onChange={(e) => setCtrPct(e.target.value)}
                    className="min-h-10 sm:min-h-8 text-sm sm:text-xs font-mono tabular-nums bg-surface"
                  />
                </div>
                <div className="sm:col-span-2 space-y-1">
                  <Label htmlFor="retro-ret" className="text-xs">
                    30s (%)
                  </Label>
                  <Input
                    id="retro-ret"
                    type="number"
                    step="0.1"
                    min={0}
                    max={100}
                    required
                    placeholder="62"
                    value={retention30sPct}
                    onChange={(e) => setRetention30sPct(e.target.value)}
                    className="min-h-10 sm:min-h-8 text-sm sm:text-xs font-mono tabular-nums bg-surface"
                  />
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-2">
                <Input
                  id="retro-lesson"
                  aria-label="Bài học sau 48 giờ"
                  value={lessonLearned}
                  onChange={(e) => setLessonLearned(e.target.value)}
                  placeholder="Bài học rút ra sau 48h…"
                  maxLength={360}
                  className="min-h-10 sm:min-h-9 text-sm sm:text-xs flex-1 bg-surface"
                />
                <Button
                  type="submit"
                  size="sm"
                  disabled={createRetroMutation.isPending}
                  className="min-h-10 sm:min-h-9 shrink-0"
                >
                  {createRetroMutation.isPending ? (
                    <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Plus className="size-3.5" aria-hidden="true" />
                  )}
                  <span>Lưu</span>
                </Button>
              </div>
            </form>
          )}

          {retroQuery.isLoading ? (
            <div role="status" className="space-y-4" aria-label="Đang tải kết quả 48 giờ">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <Skeleton className="h-24 w-full rounded-xl" />
                <Skeleton className="h-24 w-full rounded-xl" />
                <Skeleton className="h-24 w-full rounded-xl" />
              </div>
              <div className="space-y-2">
                <Skeleton className="h-20 w-full rounded-lg" />
                <Skeleton className="h-20 w-full rounded-lg" />
              </div>
            </div>
          ) : retroQuery.isError ? (
            <ErrorState
              compact
              title="Không tải được dữ liệu kết quả 48h"
              onRetry={() => void retroQuery.refetch()}
            />
          ) : logs.length === 0 ? (
            <EmptyState
              compact
              icon={<BarChart3 className="size-5" />}
              title="Chưa có bản ghi 48h nào"
              description="Sau khi đăng video 48 giờ, ghi lại CTR và tỷ lệ giữ chân 30 giây đầu để rút kinh nghiệm."
              action={
                !formOpen ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setFormOpen(true)}
                    className="min-h-10 sm:min-h-8"
                  >
                    <Plus className="size-4" aria-hidden="true" />
                    <span>Ghi kết quả đầu tiên</span>
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <div className="space-y-4">
              {/* 3 KPI StatTile Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <StatTile
                  label="CTR trung bình"
                  value={`${retroData?.avgCtrPct ?? 0}%`}
                  hint="Chuẩn tốt ≥ 6%"
                  icon={<TrendingUp className="size-3.5" />}
                  tone={
                    (retroData?.avgCtrPct ?? 0) >= 6
                      ? 'success'
                      : (retroData?.avgCtrPct ?? 0) >= 4
                        ? 'warning'
                        : 'danger'
                  }
                />
                <StatTile
                  label="Giữ chân 30s TB"
                  value={`${retroData?.avgRetention30sPct ?? 0}%`}
                  hint="Chuẩn tốt ≥ 60%"
                  icon={<BarChart3 className="size-3.5" />}
                  tone={
                    (retroData?.avgRetention30sPct ?? 0) >= 60
                      ? 'success'
                      : (retroData?.avgRetention30sPct ?? 0) >= 45
                        ? 'warning'
                        : 'danger'
                  }
                />
                <StatTile
                  label="Video giữ chân tốt nhất"
                  value={
                    <span className="block font-sans text-sm sm:text-base font-semibold leading-snug line-clamp-2">
                      {retroData?.bestRetentionTitle ?? '—'}
                    </span>
                  }
                  hint={`${retroData?.totalLogs ?? logs.length} bản ghi 48h`}
                  icon={<Trophy className="size-3.5" />}
                  tone="accent"
                />
              </div>

              <ul className="space-y-2.5">
                {(showAllLogs ? logs : logs.slice(0, 12)).map((log) => {
                  const confirming = confirmDeleteId === log.id;
                  return (
                    <li
                      key={log.id}
                      className="rounded-[var(--radius-lg)] border border-border bg-bg p-3.5 flex items-start justify-between gap-3"
                    >
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge variant="outline" className="text-[10px] uppercase">
                            {log.platform}
                          </Badge>
                          <span className="text-sm font-semibold text-ink break-words">
                            {log.title}
                          </span>
                          <span className="text-[11px] font-mono tabular-nums text-ink-muted">
                            · {formatDdMmVn(log.publishedDateVn)}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono tabular-nums">
                          <span
                            className={cn(
                              'inline-flex items-center rounded-[var(--radius-sm)] border px-2 py-0.5 font-semibold',
                              getCtrTone(log.ctrPct)
                            )}
                          >
                            CTR {log.ctrPct}%
                          </span>
                          <span
                            className={cn(
                              'inline-flex items-center rounded-[var(--radius-sm)] border px-2 py-0.5 font-semibold',
                              getRetentionTone(log.retention30sPct)
                            )}
                          >
                            30s {log.retention30sPct}%
                          </span>
                        </div>

                        <p className="text-xs text-ink-secondary leading-relaxed break-words">
                          {log.lessonLearned}
                        </p>
                      </div>

                      <Button
                        type="button"
                        size={confirming ? 'xs' : 'icon-xs'}
                        variant={confirming ? 'destructive' : 'ghost'}
                        aria-label={confirming ? `Xác nhận xoá ${log.title}` : `Xoá ${log.title}`}
                        className={cn(
                          'min-h-10 sm:min-h-8 shrink-0',
                          confirming
                            ? 'px-2.5 bg-status-danger-soft text-status-danger-fg border border-status-danger/40'
                            : 'min-w-10 sm:min-w-8 text-ink-muted hover:text-status-danger-fg hover:bg-status-danger-soft'
                        )}
                        onClick={() => handleTwoStepDelete(log.id)}
                      >
                        <Trash2 className="size-3.5" aria-hidden="true" />
                        {confirming && <span>Xoá thật?</span>}
                      </Button>
                    </li>
                  );
                })}
              </ul>
              {logs.length > 12 && (
                <div className="flex justify-center pt-1">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setShowAllLogs((v) => !v)}
                    className="min-h-10 sm:min-h-8 text-xs"
                  >
                    {showAllLogs
                      ? 'Thu gọn danh sách'
                      : `Xem thêm ${logs.length - 12} bản ghi`}
                  </Button>
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Google Trends VN Card */}
      <Card className="min-w-0">
        <CardHeader className="flex flex-wrap flex-row items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Flame className="size-4 text-accent shrink-0" aria-hidden="true" />
            <CardTitle>
              <h2 className="font-display text-xl font-semibold text-ink">Google Trends VN</h2>
            </CardTitle>
            {trendsData?.dateVn && (
              <span className="font-mono text-xs tabular-nums text-ink-muted">
                {formatDdMmVn(trendsData.dateVn)}
              </span>
            )}
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={refreshTrendsMutation.isPending}
            onClick={() => refreshTrendsMutation.mutate()}
            className="min-h-10 sm:min-h-8 bg-surface shrink-0"
          >
            <RefreshCw
              className={cn('size-3.5', refreshTrendsMutation.isPending && 'animate-spin')}
              aria-hidden="true"
            />
            <span>Làm mới trend</span>
          </Button>
        </CardHeader>

        <CardContent>
          {trendsQuery.isLoading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <Skeleton className="h-32 w-full rounded-lg" />
              <Skeleton className="h-32 w-full rounded-lg" />
            </div>
          ) : trendsQuery.isError ? (
            <ErrorState
              compact
              title="Không tải được Google Trends VN"
              onRetry={() => void trendsQuery.refetch()}
            />
          ) : trends.length === 0 ? (
            <EmptyState
              compact
              icon={<Flame className="size-5" />}
              title="Chưa có xu hướng nổi bật hôm nay"
              action={
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={refreshTrendsMutation.isPending}
                  onClick={() => refreshTrendsMutation.mutate()}
                  className="min-h-10 sm:min-h-8"
                >
                  <RefreshCw className="size-3.5" aria-hidden="true" />
                  <span>Tải Google Trends VN</span>
                </Button>
              }
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {trends.map((trend) => {
                const safeNewsUrl = sanitizeHttpUrl(trend.newsUrl);
                const isConverting =
                  convertingTrendId === trend.id && generateBridgeMutation.isPending;

                return (
                  <article
                    key={trend.id}
                    className="rounded-[var(--radius-lg)] border border-border bg-bg p-3.5 flex flex-col justify-between gap-3 min-w-0"
                  >
                    <div className="space-y-2 min-w-0">
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <Badge className="bg-accent-soft text-accent-soft-fg border border-accent/20 text-[10px]">
                          {trend.matchedPillar}
                        </Badge>
                        {trend.approxTraffic && (
                          <span className="font-mono text-[11px] font-semibold tabular-nums text-status-warning-fg">
                            {trend.approxTraffic}
                          </span>
                        )}
                      </div>

                      <h3 className="text-sm font-semibold text-ink leading-snug break-words">
                        {trend.title}
                      </h3>

                      <p className="text-xs text-ink-secondary leading-relaxed break-words">
                        {trend.suggestedAngle}
                      </p>

                      {trend.newsTitle && safeNewsUrl && (
                        <a
                          href={safeNewsUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] text-accent hover:underline max-w-full"
                        >
                          <span className="truncate">{trend.newsTitle}</span>
                          <ExternalLink className="size-3 shrink-0" aria-hidden="true" />
                        </a>
                      )}
                    </div>

                    <div className="pt-2 border-t border-border/70 flex items-center justify-end">
                      <Button
                        type="button"
                        size="xs"
                        variant="outline"
                        disabled={isConverting}
                        onClick={() => handleCreateIdeaFromTrend(trend)}
                        className="min-h-10 sm:min-h-8 bg-surface"
                      >
                        {isConverting ? (
                          <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                          <Plus className="size-3.5" aria-hidden="true" />
                        )}
                        <span>Tạo dàn ý từ trend</span>
                      </Button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
