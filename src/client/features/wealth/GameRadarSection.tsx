import React, { startTransition, useState } from 'react';
import { useNavigate } from 'react-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Dices,
  ExternalLink,
  Gamepad2,
  Loader2,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  Zap
} from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
import { Skeleton } from '@/components/ui/skeleton';
import type { GameWatchItem } from '../../../shared/types';
import { sanitizeHttpUrl } from '../../../shared/url-safety';
import {
  formatVnd,
  useAddGameWatch,
  useCheckGameDeals,
  useCreateContentFromWealthItem,
  useDeleteGameWatch,
  useSeedGamesDemo
} from './queries';

interface GameRadarSectionProps {
  games: GameWatchItem[];
  isLoading: boolean;
  backlogQueuedCount?: number;
}

export function GameRadarSection({
  games,
  isLoading,
  backlogQueuedCount = 0
}: GameRadarSectionProps) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const addMutation = useAddGameWatch();
  const checkDealsMutation = useCheckGameDeals();
  const deleteMutation = useDeleteGameWatch();
  const seedMutation = useSeedGamesDemo();
  const contentMutation = useCreateContentFromWealthItem();

  const pushToBacklogMutation = useMutation({
    mutationFn: (game: GameWatchItem) =>
      api.addEntertainmentItem({
        title: game.title,
        mediaType: 'game',
        durationBucket: '60m',
        moodTag: 'engaging',
        notes: 'Mua từ Steam Game Radar'
      }),
    onSuccess: (_res, game) => {
      void queryClient.invalidateQueries({ queryKey: ['entertainment'] });
      toast.success(`Đã đẩy "${game.title}" sang Backlog Giải trí!`, {
        action: {
          label: 'Mở Giải trí',
          onClick: () => startTransition(() => navigate('/wealth?tab=entertainment'))
        }
      });
    },
    onError: (err) => {
      if ((err as { status?: number })?.status !== 401) {
        toast.error(err instanceof Error ? err.message : 'Không thể đẩy game sang Backlog Giải trí.');
      }
    }
  });

  const [title, setTitle] = useState('');
  const [steamAppId, setSteamAppId] = useState('');
  const [targetDiscountPct, setTargetDiscountPct] = useState(50);

  const atLimit = games.length >= 40;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = title.trim();
    const cleanAppId = steamAppId.trim();
    if (!trimmed) {
      toast.error('Vui lòng nhập tên tựa game muốn theo dõi.');
      return;
    }
    if (cleanAppId && !/^\d{1,10}$/.test(cleanAppId)) {
      toast.error('Steam App ID chỉ gồm chữ số (VD: 1245620).');
      return;
    }

    addMutation.mutate(
      {
        title: trimmed,
        steamAppId: cleanAppId || null,
        targetDiscountPct
      },
      {
        onSuccess: () => {
          setTitle('');
          setSteamAppId('');
        }
      }
    );
  };

  return (
    <section aria-labelledby="game-radar-heading" className="min-w-0">
      <Card>
        <CardHeader>
          <div className="flex items-start justify-between gap-2 flex-wrap">
            <div className="min-w-0 space-y-1">
              <CardTitle className="flex items-center gap-2">
                <Gamepad2 className="size-4 text-accent shrink-0" aria-hidden="true" />
                <h2 id="game-radar-heading" className="font-display text-xl font-semibold text-ink">
                  Radar săn đáy giá Game Steam VND
                </h2>
              </CardTitle>
              <CardDescription className="text-ink-secondary">
                Đối chiếu giá trợ giá Việt Nam (Steam cc=vn + ITAD v3). Chỉ báo lên Bản tin Sáng khi chạm đáy lịch sử hoặc đạt ngưỡng giảm.
              </CardDescription>
            </div>
            <Badge variant="outline" className="font-mono tabular-nums">
              {games.length}/40 tựa
            </Badge>
          </div>
        </CardHeader>

        <CardContent className="space-y-5">
          {backlogQueuedCount >= 15 && (
            <div className="rounded-[var(--radius-md)] border border-status-warning/35 bg-status-warning-soft/55 px-3 py-2 flex items-start gap-2 text-xs text-status-warning-fg">
              <AlertTriangle className="size-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                Backlog Giải trí hiện có <strong>{backlogQueuedCount}/20</strong> tựa chưa chơi — cân nhắc dọn bớt trước khi chốt thêm deal Steam!
              </span>
            </div>
          )}

          {/* Deal Scan Controls */}
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              disabled={checkDealsMutation.isPending || games.length === 0}
              onClick={() => checkDealsMutation.mutate(false)}
              className="min-h-9"
            >
              {checkDealsMutation.isPending ? (
                <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <RefreshCw className="size-3.5" aria-hidden="true" />
              )}
              <span>Quét giá Live Steam/ITAD</span>
            </Button>

            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={checkDealsMutation.isPending || games.length === 0}
              onClick={() => checkDealsMutation.mutate(true)}
              className="min-h-9"
            >
              <Zap className="size-3.5 text-accent" aria-hidden="true" />
              <span>Giả lập Flash Sale (-75%)</span>
            </Button>

            {!isLoading && games.length === 0 && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={seedMutation.isPending}
                onClick={() => seedMutation.mutate()}
                className="min-h-9"
              >
                {seedMutation.isPending ? (
                  <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Sparkles className="size-3.5 text-accent" aria-hidden="true" />
                )}
                <span>Nạp game mẫu</span>
              </Button>
            )}
          </div>

          {/* Add Game Form */}
          <form
            onSubmit={handleSubmit}
            className="rounded-[var(--radius-lg)] border border-border bg-surface-2/50 p-4 space-y-3"
          >
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
              <div className="sm:col-span-8 space-y-1.5 min-w-0">
                <Label htmlFor="game-watch-title">Tên tựa game</Label>
                <Input
                  id="game-watch-title"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  maxLength={140}
                  disabled={atLimit}
                  placeholder="VD: Hades II, Cyberpunk 2077, Elden Ring…"
                  className="bg-surface"
                />
              </div>

              <div className="sm:col-span-4 space-y-1.5 min-w-0">
                <Label htmlFor="game-steam-id">Steam App ID (tùy chọn)</Label>
                <Input
                  id="game-steam-id"
                  inputMode="numeric"
                  value={steamAppId}
                  onChange={(e) => setSteamAppId(e.target.value)}
                  disabled={atLimit}
                  placeholder="1245620"
                  className="bg-surface font-mono tabular-nums"
                />
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex-1 min-w-0 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="game-target-discount" className="text-xs text-ink-secondary">
                    Báo khi giảm tối thiểu
                  </Label>
                  <span className="font-mono text-xs font-semibold tabular-nums text-accent">
                    -{targetDiscountPct}%
                  </span>
                </div>
                <input
                  id="game-target-discount"
                  type="range"
                  min={10}
                  max={95}
                  step={5}
                  disabled={atLimit}
                  value={targetDiscountPct}
                  onChange={(e) => setTargetDiscountPct(Number(e.target.value))}
                  className="w-full accent-[var(--accent)] cursor-pointer"
                />
              </div>

              <Button
                type="submit"
                variant="outline"
                disabled={atLimit || addMutation.isPending || !title.trim()}
                className="min-h-10 shrink-0 bg-surface"
              >
                {addMutation.isPending ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Plus className="size-4" aria-hidden="true" />
                )}
                <span>Theo dõi</span>
              </Button>
            </div>
          </form>

          <Separator />

          {/* Watchlist */}
          {isLoading ? (
            <div className="space-y-2.5">
              <Skeleton className="h-24 w-full rounded-lg" />
              <Skeleton className="h-24 w-full rounded-lg" />
            </div>
          ) : games.length === 0 ? (
            <div className="rounded-[var(--radius-lg)] border border-dashed border-border bg-surface-2/50 p-6 text-center space-y-1.5">
              <p className="text-sm font-medium text-ink">Chưa có game nào đang theo dõi</p>
              <p className="text-xs text-ink-secondary">
                Thêm những tựa game thực sự muốn chơi hoặc nạp danh sách mẫu để thử quét giá VND.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {games.map((g) => {
                const safeStoreUrl = sanitizeHttpUrl(g.storeUrl);
                const highlightDeal = g.isHistoricalLow || g.meetsTargetAlert;

                return (
                  <article
                    key={g.id}
                    className={`rounded-[var(--radius-lg)] border p-3.5 space-y-2.5 min-w-0 ${
                      g.isHistoricalLow
                        ? 'border-accent/45 bg-accent-soft/45'
                        : g.meetsTargetAlert
                          ? 'border-status-success/40 bg-status-success-soft/35'
                          : 'border-border bg-bg'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 space-y-1">
                        <h3 className="text-sm font-semibold text-ink break-words">
                          {g.title}
                        </h3>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {g.isHistoricalLow && (
                            <Badge className="bg-accent text-accent-fg text-[10px] font-semibold">
                              Đáy lịch sử VND
                            </Badge>
                          )}
                          {g.meetsTargetAlert && (
                            <Badge className="bg-status-success-soft text-status-success-fg border border-status-success/25 text-[10px] font-mono tabular-nums">
                              Đạt ngưỡng -{g.targetDiscountPct}%
                            </Badge>
                          )}
                          {!highlightDeal && (
                            <Badge variant="outline" className="text-[10px] font-mono tabular-nums">
                              Mục tiêu -{g.targetDiscountPct}%
                            </Badge>
                          )}
                        </div>
                      </div>

                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Xóa ${g.title} khỏi danh sách theo dõi`}
                        disabled={deleteMutation.isPending}
                        onClick={() => deleteMutation.mutate(g.id)}
                        className="text-ink-muted hover:text-status-danger-fg hover:bg-status-danger-soft shrink-0"
                      >
                        <Trash2 className="size-3.5" aria-hidden="true" />
                      </Button>
                    </div>

                    {/* Price grid */}
                    <div className="grid grid-cols-2 gap-2 rounded-[var(--radius-md)] border border-border bg-surface px-3 py-2 text-xs">
                      <div className="min-w-0">
                        <span className="block text-[11px] text-ink-muted">Giá hiện tại</span>
                        <div className="flex flex-wrap items-baseline gap-1.5 font-mono tabular-nums">
                          <strong className="text-ink">{formatVnd(g.currentPriceVnd)}</strong>
                          {g.discountPct > 0 && (
                            <span className="font-semibold text-status-success-fg">
                              -{g.discountPct}%
                            </span>
                          )}
                          {g.regularPriceVnd !== null &&
                            g.currentPriceVnd !== null &&
                            g.regularPriceVnd > g.currentPriceVnd && (
                              <span className="text-[11px] text-ink-muted line-through">
                                {formatVnd(g.regularPriceVnd)}
                              </span>
                            )}
                        </div>
                      </div>

                      <div className="min-w-0">
                        <span className="block text-[11px] text-ink-muted">Đáy lịch sử VND</span>
                        <span className="font-mono font-medium tabular-nums text-ink-secondary">
                          {formatVnd(g.historicalLowVnd)}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                      {safeStoreUrl ? (
                        <a
                          href={safeStoreUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline"
                        >
                          <span>Mở trang Store</span>
                          <ExternalLink className="size-3.5" aria-hidden="true" />
                        </a>
                      ) : (
                        <span className="text-xs text-ink-muted font-mono">
                          {g.steamAppId ? `AppID ${g.steamAppId}` : 'Chưa gắn link Store'}
                        </span>
                      )}

                      <div className="flex flex-wrap items-center gap-1">
                        <Button
                          type="button"
                          variant="outline"
                          size="xs"
                          disabled={pushToBacklogMutation.isPending}
                          onClick={() => pushToBacklogMutation.mutate(g)}
                          className="bg-surface text-ink"
                        >
                          <Dices className="size-3" aria-hidden="true" />
                          <span>Đã mua → Backlog</span>
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="xs"
                          disabled={contentMutation.isPending}
                          onClick={() =>
                            contentMutation.mutate({
                              sourceType: 'game',
                              sourceRefId: g.id,
                              sourceSummary: `${g.title} giảm ${g.discountPct}% còn ${formatVnd(g.currentPriceVnd)}`
                            })
                          }
                          className="text-ink-secondary hover:text-ink"
                        >
                          <Sparkles className="size-3" aria-hidden="true" />
                          <span>Tạo góc Video</span>
                        </Button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </section>
  );
}
