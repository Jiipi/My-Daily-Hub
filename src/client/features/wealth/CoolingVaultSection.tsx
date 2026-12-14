import React, { startTransition, useState } from 'react';
import { useNavigate } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Check,
  Clock,
  ExternalLink,
  Loader2,
  PiggyBank,
  Plus,
  ShieldAlert,
  Shirt,
  Trash2,
  X
} from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { TRACKER_DOCS_KEY } from '@/features/tracker/queries';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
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
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import type {
  CoolingCategory,
  CoolingVaultItem,
  CoolingVaultSummary,
  ProfileDna
} from '../../../shared/types';
import { sanitizeHttpUrl } from '../../../shared/url-safety';
import {
  formatVnd,
  PROTECTION_KEYS,
  useCreateCoolingItem,
  useDeleteCoolingItem,
  useResolveCoolingItem
} from './queries';

interface CoolingVaultSectionProps {
  cooling: CoolingVaultSummary | null;
  isLoading: boolean;
  onSwitchToMaintenance?: (assetName: string) => void;
}

const CATEGORY_LABELS: Record<CoolingCategory, string> = {
  clothing: 'Quần áo',
  figure_hobby: 'Sở thích',
  tech: 'Công nghệ',
  game: 'Game'
};

const SELECT_CLS =
  'h-9 w-full min-w-0 rounded-md border border-input bg-surface px-2.5 text-sm text-ink transition-colors outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50';

function previewCoolingTierLabel(
  priceRaw: string,
  isPlannedNeed: boolean,
  tiers?: ProfileDna['boundaries']['coolingTiersVnd']
): string {
  if (isPlannedNeed) return 'Có kế hoạch · Không chờ';
  const h48 = tiers?.hours48Max ?? 500_000;
  const d7 = tiers?.days7Max ?? 2_000_000;
  const d30 = tiers?.days30Max ?? 10_000_000;
  const price = Number(priceRaw.replace(/[^\d]/g, '')) || 0;
  if (price <= h48) return 'Chờ 48 giờ';
  if (price <= d7) return 'Chờ 7 ngày';
  if (price <= d30) return 'Chờ 30 ngày';
  return 'Chờ 60 ngày';
}

export function CoolingVaultSection({
  cooling,
  isLoading,
  onSwitchToMaintenance
}: CoolingVaultSectionProps) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [formOpen, setFormOpen] = useState(false);
  const [pendingDeleteItem, setPendingDeleteItem] = useState<CoolingVaultItem | null>(null);
  const dnaQuery = useQuery({
    queryKey: ['profile-dna'],
    queryFn: () => api.getProfileDna(),
    staleTime: 5 * 60_000
  });

  const createMutation = useCreateCoolingItem();
  const resolveMutation = useResolveCoolingItem();
  const deleteMutation = useDeleteCoolingItem();

  const creditFundMutation = useMutation({
    mutationFn: (item: CoolingVaultItem) => api.creditCoolingItemToFund(item.id),
    onSuccess: (res) => {
      void queryClient.invalidateQueries({ queryKey: PROTECTION_KEYS.all });
      void queryClient.invalidateQueries({ queryKey: TRACKER_DOCS_KEY });
      void queryClient.invalidateQueries({ queryKey: ['briefing'] });
      toast.success(`Đã cộng +${formatVnd(res.creditedAmountVnd)} vào Quỹ hôm nay`, {
        action: {
          label: 'Xem Quỹ',
          onClick: () => startTransition(() => navigate('/goals'))
        }
      });
    },
    onError: (err) => {
      const status = (err as { status?: number })?.status;
      if (status === 401) return;
      if (status === 409) {
        void queryClient.invalidateQueries({ queryKey: PROTECTION_KEYS.all });
        toast.info('Khoản này đã được cộng vào Quỹ.');
        return;
      }
      toast.error(err instanceof Error ? err.message : 'Không thể cộng vào Quỹ.');
    }
  });

  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<CoolingCategory>('tech');
  const [priceStr, setPriceStr] = useState('');
  const [sourceUrl, setSourceUrl] = useState('');
  const [notes, setNotes] = useState('');
  const [isPlannedNeed, setIsPlannedNeed] = useState(false);

  const numericPricePreview = Number(priceStr.replace(/[^\d]/g, '')) || 0;

  const handleAddSavedToTodayFund = (item: CoolingVaultItem) => {
    if (item.creditedToFundAt) {
      toast.info('Khoản này đã được cộng vào Quỹ.');
      return;
    }
    creditFundMutation.mutate(item);
  };

  const handleDropSaveMoney = (item: CoolingVaultItem, autoCreditFund = false) => {
    resolveMutation.mutate(
      { id: item.id, action: 'drop_save_money', skipDefaultToast: true },
      {
        onSuccess: () => {
          if (autoCreditFund) {
            handleAddSavedToTodayFund(item);
            return;
          }
          toast.success(`Đã giữ ví +${formatVnd(item.priceVnd)}`, {
            duration: 7000,
            action: {
              label: `Cộng quỹ (+${Math.round(item.priceVnd / 1000)}k)`,
              onClick: () => handleAddSavedToTodayFund(item)
            }
          });
        }
      }
    );
  };

  const handleMarkPurchased = (item: CoolingVaultItem) => {
    resolveMutation.mutate(
      { id: item.id, action: 'mark_purchased', skipDefaultToast: true },
      {
        onSuccess: () => {
          if (item.category === 'tech' || item.category === 'figure_hobby') {
            toast.success(`Đã mua "${item.title}"`, {
              duration: 7000,
              action: {
                label: 'Thêm Bảo dưỡng',
                onClick: () => onSwitchToMaintenance?.(item.title.slice(0, 120))
              }
            });
          } else if (item.category === 'clothing') {
            toast.success(`Đã mua "${item.title}"`, {
              duration: 7000,
              action: {
                label: 'Mở Tủ đồ',
                onClick: () => startTransition(() => navigate('/wardrobe'))
              }
            });
          } else {
            toast.success(`Đã ghi nhận mua "${item.title}"`);
          }
        }
      }
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const numericPrice = Number(priceStr.replace(/[^\d]/g, ''));
    if (!title.trim()) {
      toast.error('Nhập tên món muốn mua.');
      return;
    }
    if (!Number.isFinite(numericPrice) || numericPrice < 1000) {
      toast.error('Nhập giá từ 1.000₫.');
      return;
    }

    createMutation.mutate(
      {
        title: title.trim(),
        category,
        priceVnd: numericPrice,
        sourceUrl: sourceUrl.trim() || null,
        isPlannedNeed,
        notes: notes.trim()
      },
      {
        onSuccess: () => {
          setTitle('');
          setPriceStr('');
          setSourceUrl('');
          setNotes('');
          setIsPlannedNeed(false);
          setFormOpen(false);
        }
      }
    );
  };

  const items = cooling?.items ?? [];
  const activeItems = items.filter((i) => i.status === 'cooling' || i.status === 'ready_to_decide');
  const resolvedItems = items.filter((i) => i.status === 'dropped_saved' || i.status === 'purchased');

  return (
    <section aria-labelledby="cooling-vault-heading" className="min-w-0">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-3">
          <CardTitle className="flex items-center gap-2 min-w-0">
            <ShieldAlert className="size-4 text-accent shrink-0" aria-hidden="true" />
            <h2 id="cooling-vault-heading" className="font-display text-xl font-semibold text-ink">
              Chờ mua
            </h2>
          </CardTitle>

          <Button
            type="button"
            size="sm"
            variant={formOpen ? 'outline' : 'default'}
            onClick={() => setFormOpen((o) => !o)}
            className="min-h-9 shrink-0"
          >
            {formOpen ? <X className="size-4" aria-hidden="true" /> : <Plus className="size-4" aria-hidden="true" />}
            <span>{formOpen ? 'Đóng' : 'Thêm món'}</span>
          </Button>
        </CardHeader>

        <CardContent className="space-y-4">
          {formOpen && (
            <form
              onSubmit={handleSubmit}
              className="rounded-[var(--radius-lg)] border border-border bg-surface-2/50 p-4 space-y-3.5"
            >
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <div className="sm:col-span-6 space-y-1.5 min-w-0">
                  <Label htmlFor="cooling-title">Tên món</Label>
                  <Input
                    id="cooling-title"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    maxLength={160}
                    placeholder="VD: Bàn phím cơ, Áo khoác…"
                    className="bg-surface"
                    autoFocus
                  />
                </div>

                <div className="sm:col-span-3 space-y-1.5 min-w-0">
                  <Label htmlFor="cooling-category">Nhóm</Label>
                  <select
                    id="cooling-category"
                    value={category}
                    onChange={(e) => setCategory(e.target.value as CoolingCategory)}
                    className={SELECT_CLS}
                  >
                    <option value="tech">Công nghệ</option>
                    <option value="clothing">Quần áo</option>
                    <option value="game">Game</option>
                    <option value="figure_hobby">Sở thích</option>
                  </select>
                </div>

                <div className="sm:col-span-3 space-y-1.5 min-w-0">
                  <Label htmlFor="cooling-price">Giá (VND)</Label>
                  <Input
                    id="cooling-price"
                    inputMode="numeric"
                    value={priceStr}
                    onChange={(e) => setPriceStr(e.target.value)}
                    placeholder="850000"
                    className="bg-surface font-mono tabular-nums"
                  />
                  {numericPricePreview > 0 && (
                    <p className="text-[11px] font-mono tabular-nums text-accent">
                      = {formatVnd(numericPricePreview)}
                    </p>
                  )}
                </div>
              </div>

              {category === 'clothing' && title.trim().length >= 2 && (
                <div className="rounded-[var(--radius-md)] border border-accent/25 bg-accent-soft/45 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-ink-secondary">Kiểm tra xem tủ đồ đã có món tương tự chưa?</span>
                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    className="bg-surface"
                    onClick={() =>
                      startTransition(() =>
                        navigate(`/wardrobe?view=gaps&checkName=${encodeURIComponent(title.trim())}`)
                      )
                    }
                  >
                    <Shirt className="size-3" aria-hidden="true" />
                    <span>Kiểm tra Tủ đồ</span>
                  </Button>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5 min-w-0">
                  <Label htmlFor="cooling-url">Link sản phẩm</Label>
                  <Input
                    id="cooling-url"
                    type="url"
                    value={sourceUrl}
                    onChange={(e) => setSourceUrl(e.target.value)}
                    placeholder="https://..."
                    className="bg-surface"
                  />
                </div>

                <div className="space-y-1.5 min-w-0">
                  <Label htmlFor="cooling-notes">Ghi chú</Label>
                  <Input
                    id="cooling-notes"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    maxLength={300}
                    placeholder="Lý do mua…"
                    className="bg-surface"
                  />
                </div>
              </div>

              <label
                htmlFor="cooling-planned-need"
                className="flex items-center justify-between gap-3 rounded-[var(--radius-md)] border border-border bg-surface px-3 py-2.5 cursor-pointer min-h-10"
              >
                <span className="text-xs sm:text-sm text-ink-secondary">
                  Đã lên kế hoạch trước (không cần chờ)
                </span>
                <Switch
                  id="cooling-planned-need"
                  checked={isPlannedNeed}
                  onCheckedChange={(v) => setIsPlannedNeed(Boolean(v))}
                />
              </label>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="inline-flex items-center gap-1.5 text-xs font-mono text-ink-muted">
                  <Clock className="size-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    {previewCoolingTierLabel(
                      priceStr,
                      isPlannedNeed,
                      dnaQuery.data?.boundaries.coolingTiersVnd
                    )}
                  </span>
                </span>

                <Button
                  type="submit"
                  disabled={createMutation.isPending || !title.trim() || !priceStr.trim()}
                  className="min-h-10 shrink-0"
                >
                  {createMutation.isPending ? (
                    <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Plus className="size-4" aria-hidden="true" />
                  )}
                  <span>Lưu</span>
                </Button>
              </div>
            </form>
          )}

          {isLoading ? (
            <div className="space-y-3">
              <Skeleton className="h-24 w-full rounded-lg" />
              <Skeleton className="h-24 w-full rounded-lg" />
            </div>
          ) : items.length === 0 ? (
            <div className="rounded-[var(--radius-lg)] border border-dashed border-border bg-surface-2/50 p-6 text-center space-y-2.5">
              <p className="text-sm font-medium text-ink">Chưa có món nào đang chờ mua.</p>
              {!formOpen && (
                <Button type="button" size="sm" variant="outline" onClick={() => setFormOpen(true)}>
                  <Plus className="size-4" aria-hidden="true" />
                  <span>Thêm món đầu tiên</span>
                </Button>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              {activeItems.length === 0 ? (
                <p className="text-xs text-ink-muted">Không có món nào đang chờ.</p>
              ) : (
                <div className="space-y-2.5">
                  {activeItems.map((item) => {
                    const safeUrl = sanitizeHttpUrl(item.sourceUrl);
                    const isReady = item.status === 'ready_to_decide';

                    return (
                      <article
                        key={item.id}
                        className={`rounded-[var(--radius-lg)] border p-3.5 space-y-2.5 min-w-0 ${
                          isReady
                            ? 'border-status-warning/45 bg-status-warning-soft/35'
                            : 'border-border bg-bg'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <h3 className="text-sm font-semibold text-ink break-words">
                                {item.title}
                              </h3>
                              <span className="font-mono text-sm font-semibold tabular-nums text-ink">
                                {formatVnd(item.priceVnd)}
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5 text-xs">
                              <Badge variant="outline" className="text-[11px]">
                                {CATEGORY_LABELS[item.category]}
                              </Badge>
                              {isReady ? (
                                <Badge className="bg-status-warning-soft text-status-warning-fg border border-status-warning/30 text-[11px]">
                                  Hết hạn chờ
                                </Badge>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-xs font-mono text-ink-muted">
                                  <Clock className="size-3" aria-hidden="true" />
                                  <span>{item.remainingLabel}</span>
                                </span>
                              )}
                            </div>

                            {item.notes && (
                              <p className="text-xs text-ink-secondary break-words">{item.notes}</p>
                            )}
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            {safeUrl && (
                              <a
                                href={safeUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                aria-label={`Mở link ${item.title}`}
                                className="size-9 sm:size-8 inline-flex items-center justify-center rounded-md text-ink-muted hover:text-ink hover:bg-surface-2 transition-colors"
                              >
                                <ExternalLink className="size-4" aria-hidden="true" />
                              </a>
                            )}
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-sm"
                              aria-label={`Xoá ${item.title}`}
                              disabled={deleteMutation.isPending}
                              onClick={() => setPendingDeleteItem(item)}
                              className="min-h-9 min-w-9 sm:min-h-8 sm:min-w-8 text-ink-muted hover:text-status-danger-fg hover:bg-status-danger-soft"
                            >
                              <Trash2 className="size-3.5" aria-hidden="true" />
                            </Button>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 pt-0.5">
                          <Button
                            type="button"
                            size="sm"
                            disabled={resolveMutation.isPending}
                            onClick={() => handleDropSaveMoney(item)}
                            className="bg-status-success text-accent-fg hover:bg-status-success/90 min-h-9"
                          >
                            <Check className="size-3.5" aria-hidden="true" />
                            <span>Bỏ mua (+giữ ví)</span>
                          </Button>

                          {(item.isExpiredNow || item.isPlannedNeed) && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={resolveMutation.isPending}
                              onClick={() => handleMarkPurchased(item)}
                              className="min-h-9 bg-surface"
                            >
                              Đã mua
                            </Button>
                          )}

                          {item.category === 'clothing' && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() =>
                                startTransition(() =>
                                  navigate(
                                    `/wardrobe?view=gaps&checkName=${encodeURIComponent(item.title)}`
                                  )
                                )
                              }
                              className="min-h-9 bg-surface"
                            >
                              <Shirt className="size-3.5" aria-hidden="true" />
                              <span>So Tủ đồ</span>
                            </Button>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}

              {resolvedItems.length > 0 && (
                <details className="rounded-[var(--radius-lg)] border border-border bg-bg/50 overflow-hidden">
                  <summary className="px-3.5 py-2.5 text-xs font-medium text-ink-secondary cursor-pointer select-none hover:bg-surface-2/60">
                    Đã xử lý ({resolvedItems.length})
                  </summary>
                  <div className="border-t border-border divide-y divide-border">
                    {resolvedItems.map((item) => {
                      const isSaved = item.status === 'dropped_saved';
                      return (
                        <div
                          key={item.id}
                          className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0 flex items-center gap-2 flex-wrap">
                            <span className="font-medium text-ink break-words">{item.title}</span>
                            <span className="font-mono tabular-nums text-ink-muted">
                              {formatVnd(item.priceVnd)}
                            </span>
                            <Badge
                              variant={isSaved ? 'default' : 'secondary'}
                              className={
                                isSaved
                                  ? 'bg-status-success-soft text-status-success-fg border-transparent text-[10px]'
                                  : 'text-[10px]'
                              }
                            >
                              {isSaved ? 'Đã giữ ví' : 'Đã mua'}
                            </Badge>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {isSaved && (
                              <Button
                                type="button"
                                size="xs"
                                variant="outline"
                                disabled={
                                  Boolean(item.creditedToFundAt) ||
                                  (creditFundMutation.isPending && creditFundMutation.variables?.id === item.id)
                                }
                                onClick={() => handleAddSavedToTodayFund(item)}
                                className="bg-surface text-ink min-h-8"
                              >
                                <PiggyBank className="size-3 text-accent" aria-hidden="true" />
                                <span>
                                  {item.creditedToFundAt
                                    ? 'Đã cộng quỹ'
                                    : `+Quỹ (${Math.round(item.priceVnd / 1000)}k)`}
                                </span>
                              </Button>
                            )}
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-xs"
                              aria-label={`Xoá ${item.title}`}
                              disabled={deleteMutation.isPending}
                              onClick={() => deleteMutation.mutate(item.id)}
                              className="min-h-11 min-w-11 sm:min-h-8 sm:min-w-8 text-ink-muted hover:text-status-danger-fg"
                            >
                              <Trash2 className="size-3.5" aria-hidden="true" />
                            </Button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </details>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog
        open={pendingDeleteItem !== null}
        onOpenChange={(open) => {
          if (!open) setPendingDeleteItem(null);
        }}
      >
        <DialogContent className="bg-surface border border-border sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-display text-lg text-ink">
              Xoá &ldquo;{pendingDeleteItem?.title}&rdquo;?
            </DialogTitle>
            <DialogDescription className="text-ink-secondary">
              Chọn &ldquo;Bỏ mua &amp; cộng quỹ&rdquo; nếu bạn quyết định không mua món này nữa.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="flex-col sm:flex-row gap-2">
            <Button type="button" variant="outline" onClick={() => setPendingDeleteItem(null)}>
              Huỷ
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={deleteMutation.isPending}
              onClick={() => {
                if (!pendingDeleteItem) return;
                const id = pendingDeleteItem.id;
                setPendingDeleteItem(null);
                deleteMutation.mutate(id);
              }}
            >
              Xoá hẳn
            </Button>
            <Button
              type="button"
              disabled={resolveMutation.isPending}
              onClick={() => {
                if (!pendingDeleteItem) return;
                const target = pendingDeleteItem;
                setPendingDeleteItem(null);
                handleDropSaveMoney(target, true);
              }}
              className="bg-status-success text-accent-fg hover:bg-status-success/90"
            >
              Bỏ mua &amp; cộng quỹ
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
