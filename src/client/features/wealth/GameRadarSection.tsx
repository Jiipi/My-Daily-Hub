import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  ExternalLink,
  Gamepad2,
  Loader2,
  Pencil,
  PiggyBank,
  Plus,
  RefreshCw,
  Trash2,
  X
} from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState } from '@/components/ui/state-blocks';
import { cn } from '@/lib/cn';
import { formatDdMmVn, getVnDateParts } from '../../../shared/date-vn';
import { useQueryClient } from '@tanstack/react-query';
import type { CoolingVaultSummary, GameWatchItem } from '../../../shared/types';
import { sanitizeHttpUrl } from '../../../shared/url-safety';
import {
  formatVnd,
  useAddGameWatch,
  useCheckGameDeals,
  useCreateCoolingItem,
  useDeleteGameWatch,
  useUpdateGameWatch
} from './queries';

interface GameRadarSectionProps {
  games: GameWatchItem[];
  isLoading: boolean;
  formOpen?: boolean;
  onFormOpenChange?: (open: boolean) => void;
  onJumpToCooling?: () => void;
}

function extractSteamAppId(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^\d{1,10}$/.test(trimmed)) return trimmed;
  const match =
    /store\.steampowered\.com\/app\/(\d{1,10})/i.exec(trimmed) ??
    /steamdb\.info\/app\/(\d{1,10})/i.exec(trimmed) ??
    /\/app\/(\d{1,10})(?:[/?#]|$)/i.exec(trimmed);
  return match?.[1] ?? null;
}

function formatCheckedAtVn(iso: string | null): string {
  if (!iso) return 'Chưa quét';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return 'Chưa quét';
  const vn = getVnDateParts(dt);
  const hh = String(vn.hour).padStart(2, '0');
  const mm = String(vn.minute).padStart(2, '0');
  return `Quét ${formatDdMmVn(vn.dateVn)} ${hh}:${mm}`;
}

export function GameRadarSection({
  games,
  isLoading,
  formOpen: controlledOpen,
  onFormOpenChange,
  onJumpToCooling
}: GameRadarSectionProps) {
  const addMutation = useAddGameWatch();
  const updateMutation = useUpdateGameWatch();
  const checkDealsMutation = useCheckGameDeals();
  const deleteMutation = useDeleteGameWatch();
  const createCoolingMutation = useCreateCoolingItem();
  const queryClient = useQueryClient();

  const [internalOpen, setInternalOpen] = useState(false);
  const formOpen = controlledOpen ?? internalOpen;
  const setFormOpen = (next: boolean | ((prev: boolean) => boolean)) => {
    const resolved = typeof next === 'function' ? next(formOpen) : next;
    if (onFormOpenChange) onFormOpenChange(resolved);
    else setInternalOpen(resolved);
  };

  const [title, setTitle] = useState('');
  const [steamAppId, setSteamAppId] = useState('');
  const [targetDiscountPct, setTargetDiscountPct] = useState(50);
  const [brokenImages, setBrokenImages] = useState<Set<string>>(() => new Set());
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [pushingGameId, setPushingGameId] = useState<string | null>(null);

  const [editingGame, setEditingGame] = useState<GameWatchItem | null>(null);
  const [editDraft, setEditDraft] = useState<{
    title: string;
    steamAppId: string;
    targetDiscountPct: number;
  }>({ title: '', steamAppId: '', targetDiscountPct: 50 });

  const openEditGame = (g: GameWatchItem) => {
    setEditingGame(g);
    setEditDraft({
      title: g.title,
      steamAppId: g.steamAppId ?? '',
      targetDiscountPct: g.targetDiscountPct
    });
  };

  const handleEditGameSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingGame) return;
    const trimmed = editDraft.title.trim();
    const rawId = editDraft.steamAppId.trim();
    const extracted = extractSteamAppId(rawId);
    if (!trimmed) {
      toast.error('Nhập tên game.');
      return;
    }
    if (rawId && !extracted) {
      toast.error('Dán link Steam (store.steampowered.com/app/…) hoặc App ID dạng số.');
      return;
    }
    updateMutation.mutate(
      {
        id: editingGame.id,
        payload: {
          title: trimmed,
          steamAppId: extracted || null,
          targetDiscountPct: editDraft.targetDiscountPct
        }
      },
      {
        onSuccess: () => {
          setBrokenImages((prev) => {
            const next = new Set(prev);
            next.delete(editingGame.id);
            return next;
          });
          setEditingGame(null);
        }
      }
    );
  };

  useEffect(() => {
    if (!confirmDeleteId) return;
    const timer = window.setTimeout(() => setConfirmDeleteId(null), 4500);
    return () => window.clearTimeout(timer);
  }, [confirmDeleteId]);

  const atLimit = games.length >= 40;

  const sortedGames = useMemo(() => {
    return [...games].sort((a, b) => {
      const scoreA = (a.isHistoricalLow ? 4 : 0) + (a.meetsTargetAlert ? 2 : 0);
      const scoreB = (b.isHistoricalLow ? 4 : 0) + (b.meetsTargetAlert ? 2 : 0);
      if (scoreB !== scoreA) return scoreB - scoreA;
      return b.discountPct - a.discountPct;
    });
  }, [games]);

  const handleSteamInputChange = (raw: string) => {
    const extracted = extractSteamAppId(raw);
    if (extracted && raw.includes('http')) {
      setSteamAppId(extracted);
      toast.info(`Đã tách Steam App ID: ${extracted}`);
    } else {
      setSteamAppId(raw);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = title.trim();
    const rawId = steamAppId.trim();
    const extracted = extractSteamAppId(rawId);
    if (!trimmed) {
      toast.error('Nhập tên game.');
      return;
    }
    if (rawId && !extracted) {
      toast.error('Dán link Steam (store.steampowered.com/app/…) hoặc App ID dạng số.');
      return;
    }

    addMutation.mutate(
      {
        title: trimmed,
        steamAppId: extracted || null,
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

  const handlePushToCooling = (g: GameWatchItem) => {
    const cached = queryClient.getQueryData<{ cooling: CoolingVaultSummary }>(['protection', 'overview']);
    const normTitle = g.title.trim().toLowerCase();
    const alreadyWaiting = cached?.cooling?.items?.some(
      (it) =>
        (it.status === 'cooling' || it.status === 'ready_to_decide') &&
        (it.title.trim().toLowerCase() === normTitle ||
          (Boolean(g.storeUrl) && it.sourceUrl === g.storeUrl))
    );
    if (alreadyWaiting) {
      toast.info(`"${g.title}" đã nằm sẵn trong mục Chờ mua.`);
      onJumpToCooling?.();
      return;
    }
    const price = g.currentPriceVnd ?? g.regularPriceVnd ?? g.historicalLowVnd;
    if (!price || price < 1000) {
      toast.info('Chưa có giá VND — hãy bấm Quét giá trước.');
      return;
    }
    setPushingGameId(g.id);
    createCoolingMutation.mutate(
      {
        title: g.title,
        category: 'game',
        priceVnd: price,
        sourceUrl: g.storeUrl,
        notes: g.discountPct > 0 ? `Deal Steam -${g.discountPct}%` : 'Theo dõi từ Giá Steam'
      },
      {
        onSuccess: () => {
          if (onJumpToCooling) {
            toast.info(`Đã đẩy "${g.title}" vào Chờ mua.`, {
              action: {
                label: 'Xem Chờ mua',
                onClick: onJumpToCooling
              }
            });
          }
        },
        onSettled: () => {
          setPushingGameId((cur) => (cur === g.id ? null : cur));
        }
      }
    );
  };

  const handleTwoStepDelete = (id: string) => {
    if (confirmDeleteId === id) {
      setConfirmDeleteId(null);
      deleteMutation.mutate(id);
    } else {
      setConfirmDeleteId(id);
    }
  };

  return (
    <section aria-labelledby="game-radar-heading" className="min-w-0">
      <Card>
        <CardHeader className="flex flex-wrap flex-row items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Gamepad2 className="size-4 text-accent shrink-0" aria-hidden="true" />
            <CardTitle>
              <h2 id="game-radar-heading" className="font-display text-xl font-normal text-ink">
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
              className="min-h-10 sm:min-h-8 bg-surface"
            >
              {checkDealsMutation.isPending ? (
                <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <RefreshCw className="size-3.5" aria-hidden="true" />
              )}
              <span>Quét giá</span>
            </Button>

            {formOpen && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setFormOpen(false)}
                className="min-h-10 sm:min-h-8"
              >
                <X className="size-4" aria-hidden="true" />
                <span>Đóng</span>
              </Button>
            )}
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          {formOpen && (
            <form
              onSubmit={handleSubmit}
              className="rounded-[var(--radius-lg)] border border-border bg-surface-2/50 p-4 space-y-3"
            >
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <div className="sm:col-span-6 space-y-1.5 min-w-0">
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

                <div className="sm:col-span-6 space-y-1.5 min-w-0">
                  <Label htmlFor="game-steam-id">Link Steam hoặc App ID</Label>
                  <Input
                    id="game-steam-id"
                    value={steamAppId}
                    onChange={(e) => handleSteamInputChange(e.target.value)}
                    disabled={atLimit}
                    placeholder="Dán link store.steampowered.com/app/… hoặc 1245620"
                    className="bg-surface font-mono text-xs sm:text-sm"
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
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <Skeleton className="h-56 w-full rounded-xl" />
              <Skeleton className="h-56 w-full rounded-xl" />
            </div>
          ) : games.length === 0 ? (
            <EmptyState
              compact
              icon={<Gamepad2 className="size-5" />}
              title="Chưa theo dõi game nào"
              description="Thêm game kèm link Steam để theo dõi đáy lịch sử và báo khi đạt mức giảm."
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
                    <span>Thêm game đầu tiên</span>
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {sortedGames.map((g) => {
                const safeStoreUrl = sanitizeHttpUrl(g.storeUrl);
                const highlightDeal = g.isHistoricalLow || g.meetsTargetAlert;
                const cleanAppId = g.steamAppId ? extractSteamAppId(g.steamAppId) : null;
                const showBanner = Boolean(cleanAppId) && !brokenImages.has(g.id);
                const isConfirmingDelete = confirmDeleteId === g.id;
                const isPushing = pushingGameId === g.id && createCoolingMutation.isPending;

                return (
                  <article
                    key={g.id}
                    className={cn(
                      'rounded-xl border overflow-hidden flex flex-col min-w-0',
                      g.isHistoricalLow
                        ? 'border-accent/50 bg-accent-soft/25'
                        : g.meetsTargetAlert
                          ? 'border-status-success/45 bg-status-success-soft/25'
                          : 'border-border bg-surface-2/45'
                    )}
                  >
                    {/* Steam Header Artwork Banner */}
                    <div className="relative aspect-[460/215] w-full bg-surface-2 border-b border-border overflow-hidden">
                      {showBanner ? (
                        <img
                          src={`https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${cleanAppId}/header.jpg`}
                          alt={`Ảnh bìa Steam của ${g.title}`}
                          loading="lazy"
                          referrerPolicy="no-referrer"
                          onError={() =>
                            setBrokenImages((prev) => new Set(prev).add(g.id))
                          }
                          className="size-full object-cover"
                        />
                      ) : (
                        <div
                          aria-hidden="true"
                          className="size-full flex flex-col items-center justify-center gap-1.5 px-4 text-center bg-surface-2 text-ink-muted"
                        >
                          <Gamepad2 className="size-6 text-ink-secondary" />
                          <span className="font-display text-sm font-normal text-ink-secondary line-clamp-1">
                            {g.title}
                          </span>
                          <span className="font-mono text-xs uppercase tracking-wider text-ink-muted">
                            {cleanAppId ? `Steam · ${cleanAppId}` : 'Steam Watchlist'}
                          </span>
                        </div>
                      )}

                      {/* Status Badges over banner */}
                      <div className="absolute top-2 left-2 flex flex-wrap items-center gap-1">
                        {g.isHistoricalLow && (
                          <Badge className="bg-accent text-accent-fg text-xs font-semibold shadow-xs">
                            Đáy lịch sử
                          </Badge>
                        )}
                        {g.meetsTargetAlert && (
                          <Badge className="bg-status-success-soft text-status-success-fg border border-status-success/35 text-xs font-mono tabular-nums">
                            Đạt -{g.targetDiscountPct}%
                          </Badge>
                        )}
                        {!highlightDeal && (
                          <Badge className="bg-surface/90 text-ink border border-border text-xs font-mono tabular-nums">
                            Mục tiêu -{g.targetDiscountPct}%
                          </Badge>
                        )}
                      </div>

                      {g.discountPct > 0 && (
                        <span className="absolute bottom-2 right-2 rounded-[var(--radius-sm)] bg-status-success-soft text-status-success-fg border border-status-success/40 px-2 py-0.5 font-mono text-xs font-semibold tabular-nums">
                          -{g.discountPct}%
                        </span>
                      )}
                    </div>

                    <div className="p-3.5 flex-1 flex flex-col justify-between gap-3 min-w-0">
                      <div className="space-y-2.5 min-w-0">
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="text-sm font-semibold text-ink break-words leading-snug">
                            {g.title}
                          </h3>
                          <span className="inline-flex items-center gap-1 text-xs font-mono tabular-nums text-ink-muted shrink-0">
                            <Clock className="size-3" aria-hidden="true" />
                            <span>{formatCheckedAtVn(g.lastCheckedAt)}</span>
                          </span>
                        </div>

                        <div className="grid grid-cols-2 gap-2 rounded-md surface-editorial px-3 py-2 text-xs">
                          <div className="min-w-0">
                            <span className="block text-xs text-ink-muted">Hiện tại</span>
                            <div className="flex flex-wrap items-baseline gap-1.5 font-mono tabular-nums">
                              <strong className="text-ink">{formatVnd(g.currentPriceVnd)}</strong>
                              {g.regularPriceVnd !== null &&
                                g.currentPriceVnd !== null &&
                                g.regularPriceVnd > g.currentPriceVnd && (
                                  <span className="text-xs text-ink-muted line-through">
                                    {formatVnd(g.regularPriceVnd)}
                                  </span>
                                )}
                            </div>
                          </div>

                          <div className="min-w-0">
                            <span className="block text-xs text-ink-muted">Đáy lịch sử</span>
                            <span className="font-mono font-medium tabular-nums text-ink-secondary">
                              {formatVnd(g.historicalLowVnd)}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="pt-2 border-t border-border/70 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="flex flex-wrap items-center gap-2">
                          {highlightDeal && (
                            <Button
                              type="button"
                              size="xs"
                              variant="outline"
                              disabled={isPushing}
                              onClick={() => handlePushToCooling(g)}
                              className="min-h-10 sm:min-h-8 bg-surface text-ink border-accent/40 hover:border-accent"
                            >
                              {isPushing ? (
                                <Loader2 className="size-3 animate-spin" aria-hidden="true" />
                              ) : (
                                <PiggyBank className="size-3.5 text-accent" aria-hidden="true" />
                              )}
                              <span>Đẩy vào Chờ mua</span>
                            </Button>
                          )}

                          {safeStoreUrl ? (
                            <a
                              href={safeStoreUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex min-h-10 sm:min-h-8 items-center gap-1 rounded-[var(--radius-md)] px-2 font-medium text-accent hover:bg-accent-soft/50 transition-colors"
                            >
                              <span>Mở Steam</span>
                              <ExternalLink className="size-3.5" aria-hidden="true" />
                            </a>
                          ) : (
                            <span className="text-ink-muted font-mono">
                              {cleanAppId ? `AppID ${cleanAppId}` : 'Chưa có AppID'}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-1 shrink-0 ml-auto">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            aria-label={`Đánh dấu đã mua ${g.title}`}
                            title="Đánh dấu đã mua"
                            disabled={updateMutation.isPending}
                            onClick={() =>
                              updateMutation.mutate({
                                id: g.id,
                                payload: { status: 'purchased' }
                              })
                            }
                            className="min-h-10 min-w-10 sm:min-h-8 sm:min-w-8 text-ink-muted hover:text-status-success-fg hover:bg-status-success-soft"
                          >
                            <CheckCircle2 className="size-3.5" aria-hidden="true" />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            aria-label={`Sửa ${g.title}`}
                            onClick={() => openEditGame(g)}
                            className="min-h-10 min-w-10 sm:min-h-8 sm:min-w-8 text-ink-muted hover:text-ink hover:bg-surface-2"
                          >
                            <Pencil className="size-3.5" aria-hidden="true" />
                          </Button>
                          <Button
                            type="button"
                            variant={isConfirmingDelete ? 'destructive' : 'ghost'}
                            size={isConfirmingDelete ? 'xs' : 'icon-sm'}
                            aria-label={
                              isConfirmingDelete ? `Xác nhận xoá ${g.title}` : `Xoá ${g.title}`
                            }
                            disabled={deleteMutation.isPending}
                            onClick={() => handleTwoStepDelete(g.id)}
                            className={cn(
                              'min-h-10 sm:min-h-8 shrink-0',
                              isConfirmingDelete
                                ? 'px-2.5 bg-status-danger-soft text-status-danger-fg border border-status-danger/40'
                                : 'min-w-10 sm:min-w-8 text-ink-muted hover:text-status-danger-fg hover:bg-status-danger-soft'
                            )}
                          >
                            <Trash2 className="size-3.5" aria-hidden="true" />
                            {isConfirmingDelete && <span>Xoá thật?</span>}
                          </Button>
                        </div>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Edit Game Watch Dialog */}
      <Dialog
        open={editingGame !== null}
        onOpenChange={(open) => {
          if (!open) setEditingGame(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-display text-xl">Sửa game theo dõi</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleEditGameSubmit} className="space-y-3.5">
            <div className="space-y-1.5">
              <Label htmlFor="edit-game-title">Tên game</Label>
              <Input
                id="edit-game-title"
                value={editDraft.title}
                maxLength={140}
                onChange={(e) => setEditDraft((prev) => ({ ...prev, title: e.target.value }))}
                autoFocus
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="edit-game-appid">Link Steam hoặc App ID</Label>
              <Input
                id="edit-game-appid"
                value={editDraft.steamAppId}
                placeholder="Dán link store.steampowered.com/app/… hoặc 1245620"
                onChange={(e) => {
                  const raw = e.target.value;
                  const extracted = extractSteamAppId(raw);
                  if (extracted && raw.includes('http')) {
                    setEditDraft((prev) => ({ ...prev, steamAppId: extracted }));
                    toast.info(`Đã tách Steam App ID: ${extracted}`);
                  } else {
                    setEditDraft((prev) => ({ ...prev, steamAppId: raw }));
                  }
                }}
                className="font-mono text-xs sm:text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="edit-game-discount" className="text-xs text-ink-secondary">
                  Báo khi giảm từ
                </Label>
                <span className="font-mono text-xs font-semibold tabular-nums text-accent">
                  -{editDraft.targetDiscountPct}%
                </span>
              </div>
              <input
                id="edit-game-discount"
                type="range"
                min={10}
                max={95}
                step={5}
                value={editDraft.targetDiscountPct}
                onChange={(e) =>
                  setEditDraft((prev) => ({
                    ...prev,
                    targetDiscountPct: Number(e.target.value)
                  }))
                }
                className="w-full accent-[var(--accent)] cursor-pointer"
              />
            </div>

            <DialogFooter className="gap-2 pt-1">
              <Button type="button" variant="outline" onClick={() => setEditingGame(null)}>
                Huỷ
              </Button>
              <Button type="submit" disabled={updateMutation.isPending || !editDraft.title.trim()}>
                {updateMutation.isPending ? 'Đang lưu…' : 'Lưu thay đổi'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </section>
  );
}
