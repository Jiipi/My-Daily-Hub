import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  ArrowUpRight,
  BarChart3,
  ExternalLink,
  Flame,
  Link2,
  Loader2,
  Plus,
  RefreshCw,
  Trash2,
  X
} from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { api } from '@/lib/api';

export interface RetroPrefill {
  ideaId: string;
  title: string;
}

export const CONTENT_PHASE3_KEYS = {
  trends: () => ['content', 'trends-vn'] as const,
  retro: () => ['content', 'retro'] as const
};

function isUnauthorizedError(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { status?: number }).status === 401;
}

export function TrendsAndRetroSection({
  cityName = 'Đà Nẵng',
  onPrefillBridge,
  retroPrefill,
  onConsumeRetroPrefill
}: {
  cityName?: string;
  onPrefillBridge: (text: string) => void;
  retroPrefill?: RetroPrefill | null;
  onConsumeRetroPrefill?: () => void;
}) {
  const queryClient = useQueryClient();

  const trendsQuery = useQuery({
    queryKey: CONTENT_PHASE3_KEYS.trends(),
    queryFn: () => api.getGoogleTrendsVn()
  });

  const retroQuery = useQuery({
    queryKey: CONTENT_PHASE3_KEYS.retro(),
    queryFn: () => api.getContentRetroSummary()
  });

  const [linkedIdeaId, setLinkedIdeaId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [platform, setPlatform] = useState<'youtube' | 'tiktok' | 'reels'>('youtube');
  const [ctrPct, setCtrPct] = useState('');
  const [retention30sPct, setRetention30sPct] = useState('');
  const [lessonLearned, setLessonLearned] = useState('');
  const retroTitleRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (retroPrefill) {
      setLinkedIdeaId(retroPrefill.ideaId);
      setTitle(retroPrefill.title);
      onConsumeRetroPrefill?.();
      window.setTimeout(() => {
        retroTitleRef.current?.focus();
      }, 80);
    }
  }, [retroPrefill, onConsumeRetroPrefill]);

  const refreshTrendsMutation = useMutation({
    mutationFn: () => api.refreshGoogleTrendsVn(),
    onSuccess: (res) => {
      toast.success(`Đã quét Google Trends VN (${res.trends.length}/2 xu hướng khớp trụ cột).`);
      void queryClient.invalidateQueries({ queryKey: CONTENT_PHASE3_KEYS.trends() });
    },
    onError: (err) => {
      if (!isUnauthorizedError(err)) {
        toast.error(err instanceof Error ? err.message : 'Không thể quét Google Trends VN.');
      }
    }
  });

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
      toast.success('Đã lưu Nhật ký 48h — bài học sẽ tự tổng hợp vào bộ nhớ cá nhân vào Chủ nhật!');
      void queryClient.invalidateQueries({ queryKey: CONTENT_PHASE3_KEYS.retro() });
      void queryClient.invalidateQueries({ queryKey: ['memory'] });
      void queryClient.invalidateQueries({ queryKey: ['briefing'] });
    },
    onError: (err) => {
      if (!isUnauthorizedError(err)) {
        toast.error(err instanceof Error ? err.message : 'Không thể lưu Nhật ký 48h.');
      }
    }
  });

  const deleteRetroMutation = useMutation({
    mutationFn: (id: string) => api.deleteContentRetroLog(id),
    onSuccess: () => {
      toast.success('Đã xoá bản ghi Nhật ký 48h.');
      void queryClient.invalidateQueries({ queryKey: CONTENT_PHASE3_KEYS.retro() });
      void queryClient.invalidateQueries({ queryKey: ['briefing'] });
    },
    onError: (err) => {
      if (!isUnauthorizedError(err)) {
        toast.error(err instanceof Error ? err.message : 'Không thể xoá bản ghi Nhật ký 48h.');
      }
    }
  });

  const handleRetroSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (ctrPct.trim() === '' || retention30sPct.trim() === '') {
      toast.error('Nhập đầy đủ chỉ số CTR (%) và Giữ chân 30s (%).');
      return;
    }
    const ctr = Number(ctrPct);
    const ret = Number(retention30sPct);
    if (title.trim().length < 2 || lessonLearned.trim().length < 3) {
      toast.error('Nhập tiêu đề video/bài và 1 bài học ngắn rút ra sau 48h.');
      return;
    }
    if (!Number.isFinite(ctr) || ctr < 0 || ctr > 100 || !Number.isFinite(ret) || ret < 0 || ret > 100) {
      toast.error('Chỉ số CTR và Giữ chân 30s cần nằm trong khoảng 0 đến 100%.');
      return;
    }
    createRetroMutation.mutate();
  };

  const trendsData = trendsQuery.data;
  const retroData = retroQuery.data;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* Left 5 cols: Google Trends VN Niche Radar (Max 2 items) */}
      <Card className="min-w-0 lg:col-span-5">
        <CardHeader className="flex flex-row items-start justify-between gap-2">
          <div className="space-y-1 min-w-0">
            <CardTitle className="flex items-center gap-2 text-base">
              <Flame className="size-4 text-accent" aria-hidden="true" />
              <span>Radar Google Trends VN (≤ 2 ngách)</span>
            </CardTitle>
            <CardDescription>
              Đọc nguồn RSS chuẩn VN và lọc chặt theo 3 trụ cột DNA — chỉ hiện tối đa 2 xu hướng thật sự liên quan.
            </CardDescription>
          </div>
          <Button
            type="button"
            size="xs"
            variant="outline"
            disabled={refreshTrendsMutation.isPending}
            onClick={() => refreshTrendsMutation.mutate()}
            className="shrink-0"
          >
            {refreshTrendsMutation.isPending ? (
              <Loader2 className="size-3 animate-spin" aria-hidden="true" />
            ) : (
              <RefreshCw className="size-3" aria-hidden="true" />
            )}
            <span>Quét VN</span>
          </Button>
        </CardHeader>

        <CardContent className="space-y-3">
          <div className="flex items-center justify-between text-[11px] text-ink-muted">
            <span>Ngày {trendsData?.dateVn ?? 'hôm nay'}</span>
            <Badge
              variant="outline"
              className={
                trendsData?.source === 'google_trends_rss'
                  ? 'text-[10px]'
                  : 'text-[10px] text-status-warning-fg bg-status-warning-soft border-status-warning/30'
              }
            >
              {trendsData?.source === 'google_trends_rss' ? 'Google Trends VN' : 'Mẫu · dự phòng cục bộ'}
            </Badge>
          </div>

          {trendsQuery.isError ? (
            <div className="rounded-lg border border-status-danger/35 bg-status-danger-soft/30 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs text-status-danger-fg">
                <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
                <span>Không tải được Radar Google Trends VN.</span>
              </div>
              <Button
                type="button"
                size="xs"
                variant="outline"
                onClick={() => void trendsQuery.refetch()}
              >
                <RefreshCw className="size-3" aria-hidden="true" />
                <span>Thử lại</span>
              </Button>
            </div>
          ) : (trendsData?.trends ?? []).length === 0 ? (
            <div className="rounded-lg border border-dashed border-border p-4 text-xs text-ink-muted text-center">
              Hôm nay chưa có xu hướng Google Trends VN nào khớp 3 trụ cột nội dung của bạn — bỏ qua tin đại chúng để tập trung chất liệu đời thật!
            </div>
          ) : (
            <div className="space-y-3">
              {trendsData!.trends.map((trend) => (
                <div
                  key={trend.id}
                  className="rounded-lg border border-border bg-bg p-3 space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <Badge className="bg-accent-soft text-accent-soft-fg border border-accent/25 text-[10px]">
                      {trend.matchedPillar}
                    </Badge>
                    {trendsData?.source === 'google_trends_rss' && trend.approxTraffic && (
                      <span className="font-mono text-[11px] text-ink-muted">
                        {trend.approxTraffic}
                      </span>
                    )}
                  </div>

                  <h3 className="text-sm font-semibold text-ink">{trend.title}</h3>
                  {trend.newsTitle && (
                    <p className="text-xs text-ink-secondary line-clamp-2">{trend.newsTitle}</p>
                  )}
                  <p className="text-[11px] text-ink-muted leading-relaxed">
                    {trend.suggestedAngle}
                  </p>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <Button
                      type="button"
                      size="xs"
                      onClick={() =>
                        onPrefillBridge(
                          `Góc nhìn thực tế tại ${cityName} về xu hướng "${trend.title}" (${trend.matchedPillar})`
                        )
                      }
                    >
                      <ArrowUpRight className="size-3" aria-hidden="true" />
                      <span>Tạo góc video</span>
                    </Button>
                    {trend.newsUrl && (
                      <a
                        href={trend.newsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] text-accent hover:underline"
                      >
                        <span>Nguồn tin</span>
                        <ExternalLink className="size-3" aria-hidden="true" />
                      </a>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Right 7 cols: 48h Post-Publish Retro Log */}
      <Card className="min-w-0 lg:col-span-7">
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <BarChart3 className="size-4 text-accent" aria-hidden="true" />
                <span>Nhật ký Phản hồi 48 giờ sau đăng</span>
              </CardTitle>
              <CardDescription>
                Khép kín vòng học thực tế: ghi đúng 3 con số sau 48h để rút kinh nghiệm kiểu mở bài nào giữ chân khán giả tốt nhất.
              </CardDescription>
            </div>
            <div className="flex items-center gap-2">
              <Badge variant="secondary" className="font-mono text-[11px] tabular-nums">
                CTR TB: {retroData?.avgCtrPct ?? 0}%
              </Badge>
              <Badge variant="secondary" className="font-mono text-[11px] tabular-nums">
                Giữ chân 30s TB: {retroData?.avgRetention30sPct ?? 0}%
              </Badge>
            </div>
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          <form
            onSubmit={handleRetroSubmit}
            className="rounded-lg border border-border bg-bg p-3.5 space-y-3"
          >
            {linkedIdeaId && (
              <div className="flex items-center justify-between gap-2 rounded-md border border-accent/25 bg-accent-soft/50 px-2.5 py-1.5 text-[11px] text-accent-soft-fg">
                <span className="inline-flex items-center gap-1.5 font-medium truncate">
                  <Link2 className="size-3 shrink-0" aria-hidden="true" />
                  Đang gắn kết quả 48h với dàn ý đã xuất sang Gemini Notebook
                </span>
                <button
                  type="button"
                  onClick={() => setLinkedIdeaId(null)}
                  aria-label="Gỡ liên kết dàn ý"
                  className="text-ink-muted hover:text-ink cursor-pointer shrink-0"
                >
                  <X className="size-3.5" aria-hidden="true" />
                </button>
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
              <div className="sm:col-span-6 space-y-1">
                <Label htmlFor="retro-title" className="text-xs">
                  Tiêu đề video / bài đã đăng
                </Label>
                <Input
                  ref={retroTitleRef}
                  id="retro-title"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={`VD: Setup chống ẩm mùa mưa tại ${cityName}...`}
                  maxLength={180}
                  className="h-9 text-xs"
                />
              </div>
              <div className="sm:col-span-2 space-y-1">
                <Label htmlFor="retro-platform" className="text-xs">
                  Nền tảng
                </Label>
                <select
                  id="retro-platform"
                  value={platform}
                  onChange={(e) =>
                    setPlatform(e.target.value as 'youtube' | 'tiktok' | 'reels')
                  }
                  className="h-9 w-full rounded-md border border-input bg-surface px-2 text-xs text-ink"
                >
                  <option value="youtube">YouTube</option>
                  <option value="tiktok">TikTok</option>
                  <option value="reels">Reels</option>
                </select>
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
                  placeholder="VD: 6.5"
                  value={ctrPct}
                  onChange={(e) => setCtrPct(e.target.value)}
                  className="h-9 text-xs font-mono tabular-nums"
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
                  placeholder="VD: 62"
                  value={retention30sPct}
                  onChange={(e) => setRetention30sPct(e.target.value)}
                  className="h-9 text-xs font-mono tabular-nums"
                />
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <Input
                id="retro-lesson"
                aria-label="1 bài học cốt lõi sau 48 giờ"
                value={lessonLearned}
                onChange={(e) => setLessonLearned(e.target.value)}
                placeholder="1 bài học rút ra sau 48h (VD: Đưa cảnh kết quả lên 3 giây đầu giúp giữ chân tăng từ 48% lên 65%)..."
                maxLength={360}
                className="h-9 text-xs flex-1"
              />
              <Button
                type="submit"
                size="sm"
                disabled={createRetroMutation.isPending}
                className="h-9 shrink-0"
              >
                {createRetroMutation.isPending ? (
                  <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Plus className="size-3.5" aria-hidden="true" />
                )}
                <span>Lưu nhật ký 48h</span>
              </Button>
            </div>
          </form>

          {retroQuery.isError ? (
            <div className="rounded-lg border border-status-danger/35 bg-status-danger-soft/30 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs text-status-danger-fg">
                <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
                <span>Không tải được Nhật ký Phản hồi 48h.</span>
              </div>
              <Button
                type="button"
                size="xs"
                variant="outline"
                onClick={() => void retroQuery.refetch()}
              >
                <RefreshCw className="size-3" aria-hidden="true" />
                <span>Thử lại</span>
              </Button>
            </div>
          ) : (retroData?.logs ?? []).length === 0 ? (
            <p className="text-xs text-ink-muted text-center py-3">
              Chưa có nhật ký 48h nào. Sau mỗi lần đăng 2 ngày, ghi lại 1 dòng ở trên để khép kín vòng học cho kênh.
            </p>
          ) : (
            <ul className="space-y-2">
              {retroData!.logs.slice(0, 8).map((log) => (
                <li
                  key={log.id}
                  className="rounded-lg border border-border bg-surface p-3 flex items-start justify-between gap-3"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge variant="outline" className="text-[10px] uppercase">
                        {log.platform}
                      </Badge>
                      <span className="text-xs font-semibold text-ink">{log.title}</span>
                      <span className="text-[11px] font-mono text-ink-muted">
                        · {log.publishedDateVn}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono tabular-nums">
                      <span className="text-accent font-medium">CTR {log.ctrPct}%</span>
                      <span className="text-ink-muted">·</span>
                      <span className="text-status-success-fg font-medium">
                        Giữ chân 30s: {log.retention30sPct}%
                      </span>
                    </div>
                    <p className="text-xs text-ink-secondary">{log.lessonLearned}</p>
                  </div>
                  <Button
                    type="button"
                    size="icon-xs"
                    variant="ghost"
                    aria-label={`Xoá nhật ký ${log.title}`}
                    className="text-ink-muted hover:text-status-danger-fg shrink-0"
                    onClick={() => deleteRetroMutation.mutate(log.id)}
                  >
                    <Trash2 className="size-3.5" aria-hidden="true" />
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
