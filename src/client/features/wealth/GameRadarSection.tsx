import React, { useState } from 'react';
import {
  ExternalLink,
  Gamepad2,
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
import { Skeleton } from '@/components/ui/skeleton';
import type { GameWatchItem } from '../../../shared/types';
import { sanitizeHttpUrl } from '../../../shared/url-safety';
import {
  formatVnd,
  useAddGameWatch,
  useCheckGameDeals,
  useDeleteGameWatch
} from './queries';

interface GameRadarSectionProps {
  games: GameWatchItem[];
  isLoading: boolean;
}

export function GameRadarSection({ games, isLoading }: GameRadarSectionProps) {
  const addMutation = useAddGameWatch();
  const checkDealsMutation = useCheckGameDeals();
  const deleteMutation = useDeleteGameWatch();

  const [formOpen, setFormOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [steamAppId, setSteamAppId] = useState('');
  const [targetDiscountPct, setTargetDiscountPct] = useState(50);

  const atLimit = games.length >= 40;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = title.trim();
    const cleanAppId = steamAppId.trim();
    if (!trimmed) {
      toast.error('Nhập tên game.');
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
          setFormOpen(false);
        }
      }
    );
  };

  return (
    <section aria-labelledby="game-radar-heading" className="min-w-0">
      <Card>
        <CardHeader className="flex flex-wrap flex-row items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Gamepad2 className="size-4 text-accent shrink-0" aria-hidden="true" />
            <CardTitle>
              <h2 id="game-radar-heading" className="font-display text-xl font-semibold text-ink">
                Giá game Steam
              </h2>
            </CardTitle>
            <span className="font-mono text-xs tabular-nums text-ink-muted">
              {games.length}/40
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Button
              type="button"
              variant="outline"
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
              <span>Quét giá</span>
            </Button>

            <Button
              type="button"
              size="sm"
              variant={formOpen ? 'outline' : 'default'}
              disabled={atLimit}
              onClick={() => setFormOpen((o) => !o)}
              className="min-h-9"
            >
              {formOpen ? <X className="size-4" aria-hidden="true" /> : <Plus className="size-4" aria-hidden="true" />}
              <span>{formOpen ? 'Đóng' : 'Thêm game'}</span>
            </Button>
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          {formOpen && (
            <form
              onSubmit={handleSubmit}
              className="rounded-[var(--radius-lg)] border border-border bg-surface-2/50 p-4 space-y-3"
            >
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <div className="sm:col-span-8 space-y-1.5 min-w-0">
                  <Label htmlFor="game-watch-title">Tên game</Label>
                  <Input
                    id="game-watch-title"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    maxLength={140}
                    disabled={atLimit}
                    placeholder="VD: Hades II, Elden Ring…"
                    className="bg-surface"
                    autoFocus
                  />
                </div>

                <div className="sm:col-span-4 space-y-1.5 min-w-0">
                  <Label htmlFor="game-steam-id">Steam App ID</Label>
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
                      Báo khi giảm từ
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
                  disabled={atLimit || addMutation.isPending || !title.trim()}
                  className="min-h-10 shrink-0"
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
          )}

          {isLoading ? (
            <div className="space-y-2.5">
              <Skeleton className="h-24 w-full rounded-lg" />
              <Skeleton className="h-24 w-full rounded-lg" />
            </div>
          ) : games.length === 0 ? (
            <div className="rounded-[var(--radius-lg)] border border-dashed border-border bg-surface-2/50 p-6 text-center space-y-2.5">
              <p className="text-sm font-medium text-ink">Chưa theo dõi game nào.</p>
              {!formOpen && (
                <Button type="button" size="sm" variant="outline" onClick={() => setFormOpen(true)}>
                  <Plus className="size-4" aria-hidden="true" />
                  <span>Thêm game đầu tiên</span>
                </Button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {games.map((g) => {
                const safeStoreUrl = sanitizeHttpUrl(g.storeUrl);
                const highlightDeal = g.isHistoricalLow || g.meetsTargetAlert;

                return (
                  <article
                    key={g.id}
                    className={`rounded-[var(--radius-lg)] border p-3.5 space-y-2.5 min-w-0 ${
                      g.isHistoricalLow
                        ? 'border-accent/45 bg-accent-soft/40'
                        : g.meetsTargetAlert
                          ? 'border-status-success/40 bg-status-success-soft/30'
                          : 'border-border bg-bg'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 space-y-1">
                        <h3 className="text-sm font-semibold text-ink break-words">{g.title}</h3>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {g.isHistoricalLow && (
                            <Badge className="bg-accent text-accent-fg text-[10px] font-semibold">
                              Đáy lịch sử
                            </Badge>
                          )}
                          {g.meetsTargetAlert && (
                            <Badge className="bg-status-success-soft text-status-success-fg border border-status-success/25 text-[10px] font-mono tabular-nums">
                              Đạt -{g.targetDiscountPct}%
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
                        aria-label={`Xoá ${g.title}`}
                        disabled={deleteMutation.isPending}
                        onClick={() => deleteMutation.mutate(g.id)}
                        className="min-h-9 min-w-9 sm:min-h-8 sm:min-w-8 text-ink-muted hover:text-status-danger-fg hover:bg-status-danger-soft shrink-0"
                      >
                        <Trash2 className="size-3.5" aria-hidden="true" />
                      </Button>
                    </div>

                    <div className="grid grid-cols-2 gap-2 rounded-[var(--radius-md)] border border-border bg-surface px-3 py-2 text-xs">
                      <div className="min-w-0">
                        <span className="block text-[11px] text-ink-muted">Hiện tại</span>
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
                        <span className="block text-[11px] text-ink-muted">Đáy lịch sử</span>
                        <span className="font-mono font-medium tabular-nums text-ink-secondary">
                          {formatVnd(g.historicalLowVnd)}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 text-xs">
                      {safeStoreUrl ? (
                        <a
                          href={safeStoreUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-medium text-accent hover:underline"
                        >
                          <span>Mở Steam</span>
                          <ExternalLink className="size-3.5" aria-hidden="true" />
                        </a>
                      ) : (
                        <span className="text-ink-muted font-mono">
                          {g.steamAppId ? `AppID ${g.steamAppId}` : 'Chưa có AppID'}
                        </span>
                      )}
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
