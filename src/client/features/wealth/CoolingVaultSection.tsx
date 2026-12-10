import React, { startTransition, useRef, useState } from 'react';
import { useNavigate, useOutletContext } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Check,
  Clock,
  ExternalLink,
  Loader2,
  Plus,
  ShieldAlert,
  Shirt,
  Sparkles,
  Trash2
} from 'lucide-react';
import { toast } from 'sonner';
import type { QuickCapturePrefill, QuickCaptureTab } from '@/app/shell/QuickCaptureSheet';
import { api } from '@/lib/api';
import { useTodayVn } from '@/lib/use-today-vn';
import {
  TRACKER_DOCS_KEY,
  type TrackerDocsCacheData,
  usePutTrackerDoc,
  useTrackerDocs
} from '@/features/tracker/queries';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { buildTrackerStateFromDocs, getDayDoc } from '../../../shared/roadmap/logic';
import type {
  CoolingCategory,
  CoolingVaultItem,
  CoolingVaultSummary,
  ProfileDna
} from '../../../shared/types';
import { sanitizeHttpUrl } from '../../../shared/url-safety';
import {
  formatVnd,
  useCreateContentFromWealthItem,
  useCreateCoolingItem,
  useDeleteCoolingItem,
  useResolveCoolingItem,
  useSeedProtectionDemo
} from './queries';

interface CoolingVaultSectionProps {
  cooling: CoolingVaultSummary | null;
  isLoading: boolean;
  backlogQueuedCount?: number;
  onSwitchToMaintenance?: (assetName: string) => void;
}

interface ShellOutletContext {
  openQuickCapture?: (tab?: QuickCaptureTab, prefill?: QuickCapturePrefill) => void;
}

const CATEGORY_LABELS: Record<CoolingCategory, string> = {
  clothing: 'Quần áo / Giày dép',
  figure_hobby: 'Mô hình / Gunpla',
  tech: 'Công nghệ / Setup',
  game: 'Game'
};

const SELECT_CLS =
  'h-9 w-full min-w-0 rounded-md border border-input bg-surface px-2.5 text-sm text-ink transition-colors outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50';

function previewCoolingTierLabel(
  priceRaw: string,
  isPlannedNeed: boolean,
  tiers?: ProfileDna['boundaries']['coolingTiersVnd']
): string {
  if (isPlannedNeed) {
    return 'Nhu cầu đã lập kế hoạch trước → Sẵn sàng quyết định ngay khi đúng giá';
  }
  const h48 = tiers?.hours48Max ?? 500_000;
  const d7 = tiers?.days7Max ?? 2_000_000;
  const d30 = tiers?.days30Max ?? 10_000_000;
  const price = Number(priceRaw.replace(/[^\d]/g, '')) || 0;
  if (price <= h48) return `Bậc ≤ ${formatVnd(h48)} → Khóa làm nguội 48 giờ`;
  if (price <= d7) return `Bậc ${formatVnd(h48)}–${formatVnd(d7)} → Khóa làm nguội 7 ngày`;
  if (price <= d30) return `Bậc ${formatVnd(d7)}–${formatVnd(d30)} → Khóa làm nguội 30 ngày`;
  return `Bậc > ${formatVnd(d30)} → Khóa làm nguội 60 ngày`;
}

export function CoolingVaultSection({
  cooling,
  isLoading,
  backlogQueuedCount = 0,
  onSwitchToMaintenance
}: CoolingVaultSectionProps) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const outletCtx = useOutletContext<ShellOutletContext | null>();
  const todayVn = useTodayVn();
  // Giữ subscription TRACKER_DOCS_KEY luôn hydrated khi mở thẳng /wealth
  useTrackerDocs();
  const putTrackerDoc = usePutTrackerDoc();
  const creditedItemIdsRef = useRef<Set<string>>(new Set());
  const dnaQuery = useQuery({
    queryKey: ['profile-dna'],
    queryFn: () => api.getProfileDna(),
    staleTime: 5 * 60_000
  });

  const createMutation = useCreateCoolingItem();
  const resolveMutation = useResolveCoolingItem();
  const deleteMutation = useDeleteCoolingItem();
  const seedMutation = useSeedProtectionDemo();
  const contentMutation = useCreateContentFromWealthItem();

  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<CoolingCategory>('tech');
  const [priceStr, setPriceStr] = useState('');
  const [sourceUrl, setSourceUrl] = useState('');
  const [notes, setNotes] = useState('');
  const [isPlannedNeed, setIsPlannedNeed] = useState(false);

  const numericPricePreview = Number(priceStr.replace(/[^\d]/g, '')) || 0;

  const handleAddSavedToTodayFund = (item: CoolingVaultItem) => {
    if (creditedItemIdsRef.current.has(item.id)) {
      toast.info('Khoản tiền giữ ví này đã được cộng vào Quỹ hôm nay rồi.');
      return;
    }
    // Đọc trực tiếp cache mới nhất của React Query thay vì closure cũ để tránh ghi đè khi cộng nhiều món liên tiếp
    const queryState = queryClient.getQueryState<TrackerDocsCacheData>(TRACKER_DOCS_KEY);
    if (!queryState || queryState.status !== 'success' || !queryState.data) {
      toast.error('Dữ liệu Quỹ Lộ trình chưa tải xong — hãy thử lại sau giây lát.');
      return;
    }
    const freshState = buildTrackerStateFromDocs(queryState.data.docs);
    const existing = getDayDoc(freshState, todayVn);
    const nextMoney = Math.min(1_000_000_000, (existing.money ?? 0) + item.priceVnd);
    creditedItemIdsRef.current.add(item.id);
    putTrackerDoc.mutate(
      { id: `d-${todayVn}`, data: { ...existing, money: nextMoney } },
      {
        onSuccess: () => {
          toast.success(
            `Đã chuyển +${formatVnd(item.priceVnd)} vào Quỹ tích lũy hôm nay (Mục tiêu & Quỹ)!`,
            {
              action: {
                label: 'Xem Quỹ',
                onClick: () => startTransition(() => navigate('/goals'))
              }
            }
          );
        },
        onError: () => {
          creditedItemIdsRef.current.delete(item.id);
        }
      }
    );
  };

  const handleDropSaveMoney = (item: CoolingVaultItem) => {
    resolveMutation.mutate(
      { id: item.id, action: 'drop_save_money', skipDefaultToast: true },
      {
        onSuccess: () => {
          toast.success(`Đã giữ ví +${formatVnd(item.priceVnd)}! Cộng luôn vào Quỹ 90 ngày hôm nay?`, {
            duration: 7000,
            action: {
              label: `Cộng Quỹ (+${Math.round(item.priceVnd / 1000)}k)`,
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
          if (item.category === 'game') {
            toast.success(`Đã mua "${item.title}" — đẩy luôn vào Backlog Giải trí?`, {
              duration: 7000,
              action: {
                label: 'Đẩy vào Backlog',
                onClick: () => {
                  void api
                    .addEntertainmentItem({
                      title: item.title,
                      mediaType: 'game',
                      durationBucket: '60m',
                      moodTag: 'engaging',
                      notes: 'Mua sau khi qua Kho làm nguội'
                    })
                    .then(() => {
                      toast.success(`Đã thêm "${item.title}" vào Backlog Giải trí!`);
                      void queryClient.invalidateQueries({ queryKey: ['entertainment'] });
                    })
                    .catch((err) => {
                      toast.error(
                        err instanceof Error ? err.message : 'Không thể thêm vào Backlog Giải trí.'
                      );
                    });
                }
              }
            });
          } else if (item.category === 'tech' || item.category === 'figure_hobby') {
            toast.success(`Đã mua "${item.title}" — lập lịch bảo dưỡng cho món mới?`, {
              duration: 7000,
              action: {
                label: 'Thêm Bảo dưỡng',
                onClick: () => onSwitchToMaintenance?.(item.title.slice(0, 120))
              }
            });
          } else if (item.category === 'clothing') {
            toast.success(`Đã mua "${item.title}" — thêm vào Tủ đồ Đà Nẵng ngay?`, {
              duration: 7000,
              action: {
                label: 'Thêm Tủ đồ',
                onClick: () =>
                  outletCtx?.openQuickCapture?.('wardrobe', { wardrobeName: item.title })
              }
            });
          } else {
            toast.success('Đã ghi nhận mua món đồ sau khi cân nhắc kỹ.');
          }
        }
      }
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const numericPrice = Number(priceStr.replace(/[^\d]/g, ''));
    if (!title.trim()) {
      toast.error('Vui lòng nhập tên món đang muốn mua.');
      return;
    }
    if (!Number.isFinite(numericPrice) || numericPrice < 1000) {
      toast.error('Vui lòng nhập giá dự kiến hợp lệ (từ 1.000₫).');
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
        }
      }
    );
  };

  const items = cooling?.items ?? [];

  return (
    <section aria-labelledby="cooling-vault-heading" className="min-w-0">
      <Card>
        <CardHeader>
          <div className="flex items-start justify-between gap-3 flex-wrap">
            <div className="min-w-0 space-y-1">
              <CardTitle className="flex items-center gap-2">
                <ShieldAlert className="size-4 text-accent shrink-0" aria-hidden="true" />
                <h2 id="cooling-vault-heading" className="font-display text-xl font-semibold text-ink">
                  Kho Làm Nguội (48h / 7d / 30d / 60d)
                </h2>
              </CardTitle>
              <CardDescription className="text-ink-secondary">
                Chặn dopamine chốt đơn cảm tính cho quần áo, Gunpla, công nghệ và game. Hủy mua thành công sẽ cộng thẳng vào tiền đã giữ ví.
              </CardDescription>
            </div>

            {!isLoading && items.length === 0 && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={seedMutation.isPending}
                onClick={() => seedMutation.mutate()}
              >
                {seedMutation.isPending ? (
                  <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Sparkles className="size-3.5 text-accent" aria-hidden="true" />
                )}
                <span>Nạp mẫu</span>
              </Button>
            )}
          </div>
        </CardHeader>

        <CardContent className="space-y-5">
          {/* Add Cooling Item Form */}
          <form
            onSubmit={handleSubmit}
            className="rounded-[var(--radius-lg)] border border-border bg-surface-2/50 p-4 space-y-3.5"
          >
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
              <div className="sm:col-span-6 space-y-1.5 min-w-0">
                <Label htmlFor="cooling-title">Món đang muốn mua</Label>
                <Input
                  id="cooling-title"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  maxLength={160}
                  placeholder="VD: Bàn phím cơ, RG Gundam, Áo khoác…"
                  className="bg-surface"
                />
              </div>

              <div className="sm:col-span-3 space-y-1.5 min-w-0">
                <Label htmlFor="cooling-category">Nhóm hàng</Label>
                <select
                  id="cooling-category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as CoolingCategory)}
                  className={SELECT_CLS}
                >
                  <option value="clothing">Quần áo / Giày dép</option>
                  <option value="figure_hobby">Mô hình / Gunpla</option>
                  <option value="tech">Công nghệ / Setup</option>
                  <option value="game">Game</option>
                </select>
              </div>

              <div className="sm:col-span-3 space-y-1.5 min-w-0">
                <Label htmlFor="cooling-price">Giá dự kiến (VND)</Label>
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

            {category === 'game' && backlogQueuedCount >= 15 && (
              <div className="rounded-[var(--radius-md)] border border-status-warning/35 bg-status-warning-soft/55 px-3 py-2 flex items-start gap-2 text-xs text-status-warning-fg">
                <AlertTriangle className="size-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  Backlog Giải trí đang có <strong>{backlogQueuedCount}/20</strong> tựa chưa chơi — cân nhắc hoàn thành bớt trước khi mua thêm game mới!
                </span>
              </div>
            )}

            {category === 'clothing' && title.trim().length >= 2 && (
              <div className="rounded-[var(--radius-md)] border border-accent/25 bg-accent-soft/45 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-ink-secondary">
                  Đối chiếu trước với Tủ đồ Đà Nẵng để tránh mua trùng màu/chất liệu?
                </span>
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
                  <span>Kiểm tra trùng Tủ đồ</span>
                </Button>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5 min-w-0">
                <Label htmlFor="cooling-url">Đường dẫn sản phẩm (tùy chọn)</Label>
                <Input
                  id="cooling-url"
                  type="url"
                  value={sourceUrl}
                  onChange={(e) => setSourceUrl(e.target.value)}
                  placeholder="https://shopee.vn/..."
                  className="bg-surface"
                />
              </div>

              <div className="space-y-1.5 min-w-0">
                <Label htmlFor="cooling-notes">Lý do muốn mua (tùy chọn)</Label>
                <Input
                  id="cooling-notes"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  maxLength={300}
                  placeholder="Thay đồ cũ hỏng hay hứng lên khi lướt mạng?"
                  className="bg-surface"
                />
              </div>
            </div>

            <label
              htmlFor="cooling-planned-need"
              className="flex items-center justify-between gap-3 rounded-[var(--radius-md)] border border-border bg-surface px-3 py-2.5 cursor-pointer min-h-10"
            >
              <span className="text-xs sm:text-sm text-ink-secondary">
                Đây là <strong className="text-ink">nhu cầu đã lập kế hoạch trước</strong> (bỏ qua khóa làm nguội)
              </span>
              <Switch
                id="cooling-planned-need"
                checked={isPlannedNeed}
                onCheckedChange={(v) => setIsPlannedNeed(Boolean(v))}
              />
            </label>

            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div
                className={`inline-flex items-center gap-1.5 rounded-[var(--radius-md)] border px-3 py-1.5 text-xs font-medium ${
                  isPlannedNeed
                    ? 'bg-accent-soft text-accent-soft-fg border-accent/25'
                    : 'bg-status-warning-soft text-status-warning-fg border-status-warning/30'
                }`}
              >
                <Clock className="size-3.5 shrink-0" aria-hidden="true" />
                <span>
                  {previewCoolingTierLabel(
                    priceStr,
                    isPlannedNeed,
                    dnaQuery.data?.boundaries.coolingTiersVnd
                  )}
                </span>
              </div>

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
                <span>Đưa vào Kho làm nguội</span>
              </Button>
            </div>
          </form>

          <Separator />

          {/* Items List */}
          {isLoading ? (
            <div className="space-y-3">
              <Skeleton className="h-28 w-full rounded-lg" />
              <Skeleton className="h-28 w-full rounded-lg" />
            </div>
          ) : items.length === 0 ? (
            <div className="rounded-[var(--radius-lg)] border border-dashed border-border bg-surface-2/50 p-6 text-center space-y-2">
              <p className="text-sm font-medium text-ink">Kho Làm Nguội đang trống</p>
              <p className="text-xs text-ink-secondary max-w-md mx-auto leading-relaxed">
                Gặp món thích trên Shopee, nShop hay Steam? Dán vào biểu mẫu trên trong 5 giây thay vì bấm thanh toán ngay.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {items.map((item) => {
                const safeUrl = sanitizeHttpUrl(item.sourceUrl);
                const isReady = item.status === 'ready_to_decide';
                const isSaved = item.status === 'dropped_saved';
                const isPurchased = item.status === 'purchased';
                const isActive = item.status === 'cooling' || item.status === 'ready_to_decide';

                return (
                  <article
                    key={item.id}
                    className={`rounded-[var(--radius-lg)] border p-4 space-y-3 min-w-0 ${
                      isReady
                        ? 'border-status-warning/45 bg-status-warning-soft/45'
                        : isSaved
                          ? 'border-status-success/35 bg-status-success-soft/35'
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

                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge variant="outline" className="text-[11px]">
                            {CATEGORY_LABELS[item.category]}
                          </Badge>
                          {isReady && (
                            <Badge className="bg-status-warning-soft text-status-warning-fg border border-status-warning/30 text-[11px]">
                              Sẵn sàng chốt
                            </Badge>
                          )}
                          {item.status === 'cooling' && (
                            <Badge variant="secondary" className="text-[11px] font-mono tabular-nums">
                              Khóa {item.coolingDays} ngày
                            </Badge>
                          )}
                          {isSaved && (
                            <Badge className="bg-status-success-soft text-status-success-fg border border-status-success/25 text-[11px]">
                              Đã giữ ví
                            </Badge>
                          )}
                          {isPurchased && (
                            <Badge variant="secondary" className="text-[11px]">
                              Đã mua
                            </Badge>
                          )}
                        </div>

                        <p className="text-xs text-ink-secondary">{item.remainingLabel}</p>
                        {item.notes && (
                          <p className="text-xs text-ink-muted break-words">Ghi chú: {item.notes}</p>
                        )}
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        {safeUrl && (
                          <a
                            href={safeUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={`Mở liên kết sản phẩm ${item.title}`}
                            className="size-8 inline-flex items-center justify-center rounded-md text-ink-muted hover:text-ink hover:bg-surface-2 transition-colors"
                          >
                            <ExternalLink className="size-4" aria-hidden="true" />
                          </a>
                        )}
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Xóa ${item.title} khỏi Kho Làm Nguội`}
                          disabled={deleteMutation.isPending}
                          onClick={() => deleteMutation.mutate(item.id)}
                          className="text-ink-muted hover:text-status-danger-fg hover:bg-status-danger-soft"
                        >
                          <Trash2 className="size-3.5" aria-hidden="true" />
                        </Button>
                      </div>
                    </div>

                    {isActive && (
                      <>
                        <p className="rounded-[var(--radius-md)] border border-border bg-surface px-3 py-2 text-xs text-ink-secondary leading-relaxed">
                          {item.crossCheckHint}
                        </p>

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <Button
                              type="button"
                              size="sm"
                              disabled={resolveMutation.isPending}
                              onClick={() => handleDropSaveMoney(item)}
                              className="bg-status-success text-accent-fg hover:bg-status-success/90 min-h-9"
                            >
                              <Check className="size-3.5" aria-hidden="true" />
                              <span>Bỏ mua · Cộng tiền giữ ví</span>
                            </Button>

                            {(item.isExpiredNow || item.isPlannedNeed) && (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={resolveMutation.isPending}
                                onClick={() => handleMarkPurchased(item)}
                                className="min-h-9"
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
                                <span>Kiểm tra trùng Tủ đồ</span>
                              </Button>
                            )}
                          </div>

                          <Button
                            type="button"
                            variant="ghost"
                            size="xs"
                            disabled={contentMutation.isPending}
                            onClick={() =>
                              contentMutation.mutate({
                                sourceType: 'cooling_item',
                                sourceRefId: item.id,
                                sourceSummary: `${item.title} (${formatVnd(item.priceVnd)})`
                              })
                            }
                            className="text-ink-secondary hover:text-ink"
                          >
                            <Sparkles className="size-3" aria-hidden="true" />
                            <span>Rút bài học làm Video</span>
                          </Button>
                        </div>
                      </>
                    )}

                    {isSaved && (
                      <p className="text-xs font-medium text-status-success-fg flex items-center gap-1.5">
                        <Check className="size-3.5 shrink-0" aria-hidden="true" />
                        <span>
                          Đã bỏ mua cảm tính — giữ lại{' '}
                          <span className="font-mono tabular-nums font-semibold">
                            {formatVnd(item.priceVnd)}
                          </span>{' '}
                          trong ví.
                        </span>
                      </p>
                    )}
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
