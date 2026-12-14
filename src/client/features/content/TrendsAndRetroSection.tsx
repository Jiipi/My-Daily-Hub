import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  BarChart3,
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
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { api } from '@/lib/api';

export interface RetroPrefill {
  ideaId: string;
  title: string;
}

export const CONTENT_PHASE3_KEYS = {
  retro: () => ['content', 'retro'] as const
};

function isUnauthorizedError(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { status?: number }).status === 401;
}

export function TrendsAndRetroSection({
  cityName = 'Đà Nẵng',
  retroPrefill,
  onConsumeRetroPrefill
}: {
  cityName?: string;
  retroPrefill?: RetroPrefill | null;
  onConsumeRetroPrefill?: () => void;
}) {
  const queryClient = useQueryClient();

  const retroQuery = useQuery({
    queryKey: CONTENT_PHASE3_KEYS.retro(),
    queryFn: () => api.getContentRetroSummary()
  });

  const [formOpen, setFormOpen] = useState(false);
  const [linkedIdeaId, setLinkedIdeaId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [platform, setPlatform] = useState<'youtube' | 'tiktok' | 'reels'>('youtube');
  const [ctrPct, setCtrPct] = useState('');
  const [retention30sPct, setRetention30sPct] = useState('');
  const [lessonLearned, setLessonLearned] = useState('');
  const retroTitleRef = useRef<HTMLInputElement | null>(null);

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
    if (!Number.isFinite(ctr) || ctr < 0 || ctr > 100 || !Number.isFinite(ret) || ret < 0 || ret > 100) {
      toast.error('CTR và Giữ chân 30s phải từ 0 đến 100%.');
      return;
    }
    createRetroMutation.mutate();
  };

  const retroData = retroQuery.data;
  const logs = retroData?.logs ?? [];

  return (
    <Card className="min-w-0">
      <CardHeader className="flex flex-wrap flex-row items-center justify-between gap-2">
        <div className="flex items-center gap-2 flex-wrap min-w-0">
          <BarChart3 className="size-4 text-accent shrink-0" aria-hidden="true" />
          <CardTitle>
            <h2 className="font-display text-xl font-semibold text-ink">Kết quả 48h</h2>
          </CardTitle>
          {logs.length > 0 && (
            <div className="flex items-center gap-1.5 font-mono text-xs tabular-nums text-ink-muted">
              <span>CTR TB {retroData?.avgCtrPct ?? 0}%</span>
              <span>·</span>
              <span>30s TB {retroData?.avgRetention30sPct ?? 0}%</span>
            </div>
          )}
        </div>

        <Button
          type="button"
          size="sm"
          variant={formOpen ? 'outline' : 'default'}
          onClick={() => setFormOpen((o) => !o)}
          className="min-h-9 shrink-0"
        >
          {formOpen ? <X className="size-4" aria-hidden="true" /> : <Plus className="size-4" aria-hidden="true" />}
          <span>{formOpen ? 'Đóng' : 'Ghi kết quả'}</span>
        </Button>
      </CardHeader>

      <CardContent className="space-y-4">
        {formOpen && (
          <form
            onSubmit={handleRetroSubmit}
            className="rounded-lg border border-border bg-surface-2/50 p-3.5 space-y-3"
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
                  className="min-h-11 min-w-11 sm:min-h-7 sm:min-w-7 inline-flex items-center justify-center rounded-md text-ink-muted hover:text-ink cursor-pointer shrink-0"
                >
                  <X className="size-3.5" aria-hidden="true" />
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
              <div className="sm:col-span-6 space-y-1">
                <Label htmlFor="retro-title" className="text-xs">Tiêu đề video</Label>
                <Input
                  ref={retroTitleRef}
                  id="retro-title"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={`VD: Setup góc làm việc tại ${cityName}…`}
                  maxLength={180}
                  className="h-9 text-xs bg-surface"
                />
              </div>
              <div className="sm:col-span-2 space-y-1">
                <Label htmlFor="retro-platform" className="text-xs">Nền tảng</Label>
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
                <Label htmlFor="retro-ctr" className="text-xs">CTR (%)</Label>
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
                  className="h-9 text-xs font-mono tabular-nums bg-surface"
                />
              </div>
              <div className="sm:col-span-2 space-y-1">
                <Label htmlFor="retro-ret" className="text-xs">30s (%)</Label>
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
                  className="h-9 text-xs font-mono tabular-nums bg-surface"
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
                className="h-9 text-xs flex-1 bg-surface"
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
                <span>Lưu</span>
              </Button>
            </div>
          </form>
        )}

        {retroQuery.isError ? (
          <div className="rounded-lg border border-status-danger/35 bg-status-danger-soft/30 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs text-status-danger-fg">
              <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
              <span>Không tải được dữ liệu 48h.</span>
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
        ) : logs.length === 0 ? (
          <p className="text-xs text-ink-muted text-center py-6">
            Chưa có bản ghi nào.
          </p>
        ) : (
          <ul className="space-y-2">
            {logs.slice(0, 12).map((log) => (
              <li
                key={log.id}
                className="rounded-lg border border-border bg-bg p-3 flex items-start justify-between gap-3"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge variant="outline" className="text-[10px] uppercase">
                      {log.platform}
                    </Badge>
                    <span className="text-sm font-semibold text-ink">{log.title}</span>
                    <span className="text-[11px] font-mono text-ink-muted">
                      · {log.publishedDateVn}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono tabular-nums">
                    <span className="text-accent font-medium">CTR {log.ctrPct}%</span>
                    <span className="text-ink-muted">·</span>
                    <span className="text-status-success-fg font-medium">
                      30s: {log.retention30sPct}%
                    </span>
                  </div>
                  <p className="text-xs text-ink-secondary">{log.lessonLearned}</p>
                </div>
                <Button
                  type="button"
                  size="icon-xs"
                  variant="ghost"
                  aria-label={`Xoá ${log.title}`}
                  className="min-h-11 min-w-11 sm:min-h-8 sm:min-w-8 text-ink-muted hover:text-status-danger-fg shrink-0"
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
  );
}
