import React, { startTransition, useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Check,
  Clock,
  ExternalLink,
  Info,
  Loader2,
  Pencil,
  PiggyBank,
  Plus,
  ShieldAlert,
  Shirt,
  Sparkles,
  Trash2,
  X
} from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';
import { TRACKER_DOCS_KEY } from '@/features/tracker/queries';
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
import { Select } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState } from '@/components/ui/state-blocks';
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
  useResolveCoolingItem,
  useUpdateCoolingItem
} from './queries';

interface CoolingVaultSectionProps {
  cooling: CoolingVaultSummary | null;
  isLoading: boolean;
  formOpen?: boolean;
  onFormOpenChange?: (open: boolean) => void;
  onSwitchToMaintenance?: (assetName: string) => void;
}

const CATEGORY_LABELS: Record<CoolingCategory, string> = {
  clothing: 'Quần áo',
  figure_hobby: 'Sở thích',
  tech: 'Công nghệ',
  game: 'Game'
};

const QUICK_PRICE_CHIPS: Array<{ label: string; value: number }> = [
  { label: '300k', value: 300_000 },
  { label: '500k', value: 500_000 },
  { label: '1tr', value: 1_000_000 },
  { label: '2tr', value: 2_000_000 },
  { label: '5tr', value: 5_000_000 }
];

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

function computeCoolingProgress(item: CoolingVaultItem): { pct: number; elapsedLabel: string } {
  if (item.isPlannedNeed || item.coolingDays <= 0 || item.isExpiredNow || item.status === 'ready_to_decide') {
    return {
      pct: 100,
      elapsedLabel: item.isPlannedNeed ? 'Có kế hoạch' : `Đã đủ ${item.coolingDays} ngày`
    };
  }
  const createdMs = Date.parse(item.createdAt);
  const unlockMs = Date.parse(item.unlockAt);
  const totalMs =
    Number.isFinite(createdMs) && Number.isFinite(unlockMs) && unlockMs > createdMs
      ? unlockMs - createdMs
      : item.coolingDays * 86_400_000;
  const elapsedMs = Number.isFinite(createdMs) ? Math.max(0, Date.now() - createdMs) : 0;
  const pct = Math.min(100, Math.max(4, Math.round((elapsedMs / Math.max(1, totalMs)) * 100)));
  const elapsedDays = Math.min(item.coolingDays, Math.floor(elapsedMs / 86_400_000));
  return {
    pct,
    elapsedLabel: `${elapsedDays}/${item.coolingDays} ngày`
  };
}

export function CoolingVaultSection({
  cooling,
  isLoading,
  formOpen: controlledOpen,
  onFormOpenChange,
  onSwitchToMaintenance
}: CoolingVaultSectionProps) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [internalOpen, setInternalOpen] = useState(false);
  const formOpen = controlledOpen ?? internalOpen;
  const setFormOpen = (next: boolean | ((prev: boolean) => boolean)) => {
    const resolved = typeof next === 'function' ? next(formOpen) : next;
    if (onFormOpenChange) onFormOpenChange(resolved);
    else setInternalOpen(resolved);
  };

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  useEffect(() => {
    if (!confirmDeleteId) return;
    const timer = window.setTimeout(() => setConfirmDeleteId(null), 4500);
    return () => window.clearTimeout(timer);
  }, [confirmDeleteId]);

  const dnaQuery = useQuery({
    queryKey: ['profile-dna'],
    queryFn: () => api.getProfileDna(),
    staleTime: 5 * 60_000
  });

  const createMutation = useCreateCoolingItem();
  const updateMutation = useUpdateCoolingItem();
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

  const [editingItem, setEditingItem] = useState<CoolingVaultItem | null>(null);
  const [editDraft, setEditDraft] = useState<{
    title: string;
    category: CoolingCategory;
    priceStr: string;
    sourceUrl: string;
    notes: string;
    isPlannedNeed: boolean;
  }>({
    title: '',
    category: 'tech',
    priceStr: '',
    sourceUrl: '',
    notes: '',
    isPlannedNeed: false
  });

  const openEditDialog = (item: CoolingVaultItem) => {
    setEditingItem(item);
    setEditDraft({
      title: item.title,
      category: item.category,
      priceStr: String(item.priceVnd),
      sourceUrl: item.sourceUrl ?? '',
      notes: item.notes,
      isPlannedNeed: item.isPlannedNeed
    });
  };

  const handleEditSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingItem) return;
    const numericPrice = Number(editDraft.priceStr.replace(/[^\d]/g, ''));
    if (!editDraft.title.trim()) {
      toast.error('Nhập tên món muốn mua.');
      return;
    }
    if (!Number.isFinite(numericPrice) || numericPrice < 1000) {
      toast.error('Nhập giá từ 1.000₫.');
      return;
    }
    updateMutation.mutate(
      {
        id: editingItem.id,
        payload: {
          title: editDraft.title.trim(),
          category: editDraft.category,
          priceVnd: numericPrice,
          sourceUrl: editDraft.sourceUrl.trim() || null,
          isPlannedNeed: editDraft.isPlannedNeed,
          notes: editDraft.notes.trim()
        }
      },
      {
        onSuccess: () => setEditingItem(null)
      }
    );
  };

  const numericPricePreview = Number(priceStr.replace(/[^\d]/g, '')) || 0;

  const handleAddSavedToTodayFund = (item: CoolingVaultItem) => {
    if (item.creditedToFundAt) {
      toast.info('Khoản này đã được cộng vào Quỹ.');
      return;
    }
    creditFundMutation.mutate(item);
  };

  const handleDropSaveMoney = (item: CoolingVaultItem) => {
    resolveMutation.mutate(
      { id: item.id, action: 'drop_save_money', skipDefaultToast: true },
      {
        onSuccess: () => {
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

  const handleTwoStepDelete = (itemId: string) => {
    if (confirmDeleteId === itemId) {
      setConfirmDeleteId(null);
      deleteMutation.mutate(itemId);
    } else {
      setConfirmDeleteId(itemId);
    }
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
            <h2 id="cooling-vault-heading" className="font-display text-xl font-normal text-ink">
              Chờ mua
            </h2>
          </CardTitle>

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
                  <Select
                    id="cooling-category"
                    value={category}
                    onChange={(e) => setCategory(e.target.value as CoolingCategory)}
                  >
                    <option value="tech">Công nghệ</option>
                    <option value="clothing">Quần áo</option>
                    <option value="game">Game</option>
                    <option value="figure_hobby">Sở thích</option>
                  </Select>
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
                    <p className="text-xs font-mono tabular-nums text-accent">
                      = {formatVnd(numericPricePreview)}
                    </p>
                  )}
                </div>
              </div>

              {/* Quick VND amount chips */}
              <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Chọn nhanh mức giá">
                <span className="text-xs text-ink-muted mr-0.5">Chọn nhanh:</span>
                {QUICK_PRICE_CHIPS.map((chip) => {
                  const active = numericPricePreview === chip.value;
                  return (
                    <button
                      key={chip.label}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setPriceStr(String(chip.value))}
                      className={cn(
                        'min-h-9 sm:min-h-7 px-2.5 rounded-md border text-xs font-mono tabular-nums font-medium cursor-pointer transition-colors',
                        active
                          ? 'border-accent bg-accent-soft text-accent-soft-fg'
                          : 'border-border bg-surface text-ink-secondary hover:border-border-strong hover:text-ink'
                      )}
                    >
                      {chip.label}
                    </button>
                  );
                })}
              </div>

              {category === 'clothing' && title.trim().length >= 2 && (
                <div className="rounded-[var(--radius-md)] border border-accent/25 bg-accent-soft/45 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-ink-secondary">Kiểm tra xem tủ đồ đã có món tương tự chưa?</span>
                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    className="bg-surface min-h-9 sm:min-h-7"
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
                className="flex items-center justify-between gap-3 rounded-[var(--radius-md)] border border-border bg-surface px-3 py-2.5 cursor-pointer min-h-11 sm:min-h-10"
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
              <Skeleton className="h-28 w-full rounded-lg" />
              <Skeleton className="h-28 w-full rounded-lg" />
            </div>
          ) : items.length === 0 ? (
            <EmptyState
              compact
              icon={<ShieldAlert className="size-5" />}
              title="Chưa có món nào đang chờ mua"
              description="Đưa món định mua vào đây để đếm ngược làm nguội trước khi xuống tiền."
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
                    <span>Thêm món đầu tiên</span>
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <div className="space-y-4">
              {activeItems.length === 0 ? (
                <p className="text-xs text-ink-muted">Không có món nào đang chờ.</p>
              ) : (
                <div className="divide-y divide-border/70 border-t border-border/70">
                  {activeItems.map((item) => {
                    const safeUrl = sanitizeHttpUrl(item.sourceUrl);
                    const isReady = item.status === 'ready_to_decide' || item.isExpiredNow;
                    const progress = computeCoolingProgress(item);
                    const isConfirmingDelete = confirmDeleteId === item.id;

                    return (
                      <article
                        key={item.id}
                        className={cn(
                          'py-4 first:pt-4 last:pb-1 space-y-3 min-w-0',
                          isReady && 'rounded-lg bg-status-warning-soft/25 px-3 my-2 border-l-2 border-l-status-warning'
                        )}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <h3 className="text-sm font-semibold text-ink break-words">
                                {item.title}
                              </h3>
                              <Badge variant="outline" className="text-xs">
                                {CATEGORY_LABELS[item.category]}
                              </Badge>
                              {isReady && (
                                <Badge className="bg-status-warning-soft text-status-warning-fg border border-status-warning/30 text-xs">
                                  Hết hạn chờ
                                </Badge>
                              )}
                            </div>

                            {item.notes && (
                              <p className="text-xs text-ink-secondary break-words">{item.notes}</p>
                            )}
                          </div>

                          <span className="font-mono text-base font-semibold tabular-nums text-ink shrink-0">
                            {formatVnd(item.priceVnd)}
                          </span>
                        </div>

                        {/* Horizontal cooling countdown progress bar */}
                        <div className="space-y-1">
                          <div className="flex items-center justify-between gap-2 text-xs font-mono tabular-nums">
                            <span className="inline-flex items-center gap-1 text-ink-secondary">
                              <Clock className="size-3 shrink-0 text-ink-muted" aria-hidden="true" />
                              <span>{item.remainingLabel}</span>
                            </span>
                            <span className="text-ink-muted">{progress.elapsedLabel}</span>
                          </div>
                          <div
                            role="progressbar"
                            aria-label={`Tiến độ làm nguội ${item.title}`}
                            aria-valuenow={progress.pct}
                            aria-valuemin={0}
                            aria-valuemax={100}
                            className="h-1.5 w-full rounded-full bg-surface-2 overflow-hidden"
                          >
                            <div
                              style={{ width: `${progress.pct}%` }}
                              className={cn(
                                'h-full rounded-full transition-[width] duration-260 ease-[var(--ease-spring-out)]',
                                isReady ? 'bg-status-warning' : 'bg-accent'
                              )}
                            />
                          </div>
                        </div>

                        {/* Cross-check hint */}
                        {item.crossCheckHint && (
                          <div className="rounded-md bg-surface-2/75 px-3 py-2 flex items-start gap-2 text-xs text-ink-secondary">
                            <Info className="size-3.5 text-accent shrink-0 mt-0.5" aria-hidden="true" />
                            <span className="min-w-0 leading-relaxed">{item.crossCheckHint}</span>
                          </div>
                        )}

                        {/* Aligned Card Footer */}
                        <div className="pt-2 border-t border-border/70 flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <Button
                              type="button"
                              size="sm"
                              disabled={resolveMutation.isPending}
                              onClick={() => handleDropSaveMoney(item)}
                              className="bg-status-success-soft text-status-success-fg border border-status-success/40 hover:bg-status-success hover:text-accent-fg min-h-10 sm:min-h-8"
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
                                className="min-h-10 sm:min-h-8 bg-surface"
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
                                className="min-h-10 sm:min-h-8 bg-surface"
                              >
                                <Shirt className="size-3.5" aria-hidden="true" />
                                <span>So Tủ đồ</span>
                              </Button>
                            )}
                          </div>

                          <div className="flex items-center gap-1.5 ml-auto">
                            {safeUrl && (
                              <a
                                href={safeUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex min-h-10 sm:min-h-8 items-center gap-1 rounded-[var(--radius-md)] border border-border bg-surface px-2.5 text-xs font-medium text-ink-secondary hover:border-border-strong hover:text-ink transition-colors"
                              >
                                <ExternalLink className="size-3.5" aria-hidden="true" />
                                <span>Mở link</span>
                              </a>
                            )}
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-sm"
                              aria-label={`Sửa ${item.title}`}
                              onClick={() => openEditDialog(item)}
                              className="min-h-10 min-w-10 sm:min-h-8 sm:min-w-8 text-ink-muted hover:text-ink hover:bg-surface-2"
                            >
                              <Pencil className="size-3.5" aria-hidden="true" />
                            </Button>
                            <Button
                              type="button"
                              variant={isConfirmingDelete ? 'destructive' : 'ghost'}
                              size={isConfirmingDelete ? 'sm' : 'icon-sm'}
                              aria-label={isConfirmingDelete ? `Xác nhận xoá ${item.title}` : `Xoá ${item.title}`}
                              disabled={deleteMutation.isPending}
                              onClick={() => handleTwoStepDelete(item.id)}
                              className={cn(
                                'min-h-10 sm:min-h-8',
                                isConfirmingDelete
                                  ? 'px-2.5 bg-status-danger-soft text-status-danger-fg border border-status-danger/40 hover:bg-status-danger hover:text-accent-fg'
                                  : 'min-w-10 sm:min-w-8 text-ink-muted hover:text-status-danger-fg hover:bg-status-danger-soft'
                              )}
                            >
                              <Trash2 className="size-3.5" aria-hidden="true" />
                              {isConfirmingDelete && <span>Xoá thật?</span>}
                            </Button>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}

              {resolvedItems.length > 0 && (
                <details className="rounded-[var(--radius-lg)] border border-border bg-bg/50 overflow-hidden">
                  <summary className="px-3.5 py-2.5 text-xs font-medium text-ink-secondary cursor-pointer select-none hover:bg-surface-2/60 min-h-10 flex items-center">
                    Đã xử lý ({resolvedItems.length})
                  </summary>
                  <div className="border-t border-border divide-y divide-border">
                    {resolvedItems.map((item) => {
                      const isSaved = item.status === 'dropped_saved';
                      const isConfirming = confirmDeleteId === item.id;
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
                                  ? 'bg-status-success-soft text-status-success-fg border-transparent text-xs'
                                  : 'text-xs'
                              }
                            >
                              {isSaved ? 'Đã giữ ví' : 'Đã mua'}
                            </Badge>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                            {isSaved && (
                              <>
                                <Button
                                  type="button"
                                  size="xs"
                                  variant="outline"
                                  disabled={
                                    Boolean(item.creditedToFundAt) ||
                                    (creditFundMutation.isPending &&
                                      creditFundMutation.variables?.id === item.id)
                                  }
                                  onClick={() => handleAddSavedToTodayFund(item)}
                                  className="bg-surface text-ink min-h-10 sm:min-h-8"
                                >
                                  <PiggyBank className="size-3 text-accent" aria-hidden="true" />
                                  <span>
                                    {item.creditedToFundAt
                                      ? 'Đã cộng quỹ'
                                      : `+Quỹ (${Math.round(item.priceVnd / 1000)}k)`}
                                  </span>
                                </Button>
                                <Button
                                  type="button"
                                  size="xs"
                                  variant="outline"
                                  onClick={() => {
                                    const seed = `Giữ ví thành công +${formatVnd(item.priceVnd)} nhờ chờ ${item.coolingDays} ngày không mua "${item.title}"`;
                                    startTransition(() =>
                                      navigate(`/content?tab=ideas&sourceText=${encodeURIComponent(seed)}`)
                                    );
                                  }}
                                  className="bg-surface text-ink min-h-10 sm:min-h-8"
                                >
                                  <Sparkles className="size-3 text-accent" aria-hidden="true" />
                                  <span>Kể chuyện giữ ví</span>
                                </Button>
                              </>
                            )}
                            <Button
                              type="button"
                              variant={isConfirming ? 'destructive' : 'ghost'}
                              size={isConfirming ? 'xs' : 'icon-xs'}
                              aria-label={
                                isConfirming ? `Xác nhận xoá ${item.title}` : `Xoá ${item.title}`
                              }
                              disabled={deleteMutation.isPending}
                              onClick={() => handleTwoStepDelete(item.id)}
                              className={cn(
                                'min-h-10 sm:min-h-8',
                                isConfirming
                                  ? 'px-2 bg-status-danger-soft text-status-danger-fg border border-status-danger/40'
                                  : 'min-w-10 sm:min-w-8 text-ink-muted hover:text-status-danger-fg'
                              )}
                            >
                              <Trash2 className="size-3.5" aria-hidden="true" />
                              {isConfirming && <span>Xoá thật?</span>}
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

      {/* Edit Cooling Item Dialog */}
      <Dialog
        open={editingItem !== null}
        onOpenChange={(open) => {
          if (!open) setEditingItem(null);
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="font-display text-xl">Sửa món chờ mua</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleEditSubmit} className="space-y-3.5">
            <div className="space-y-1.5">
              <Label htmlFor="edit-cooling-title">Tên món</Label>
              <Input
                id="edit-cooling-title"
                value={editDraft.title}
                maxLength={160}
                onChange={(e) => setEditDraft((prev) => ({ ...prev, title: e.target.value }))}
                autoFocus
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="edit-cooling-cat">Nhóm</Label>
                <Select
                  id="edit-cooling-cat"
                  value={editDraft.category}
                  onChange={(e) =>
                    setEditDraft((prev) => ({
                      ...prev,
                      category: e.target.value as CoolingCategory
                    }))
                  }
                >
                  <option value="tech">Công nghệ</option>
                  <option value="clothing">Quần áo</option>
                  <option value="game">Game</option>
                  <option value="figure_hobby">Sở thích</option>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="edit-cooling-price">Giá (VND)</Label>
                <Input
                  id="edit-cooling-price"
                  inputMode="numeric"
                  value={editDraft.priceStr}
                  disabled={Boolean(editingItem?.creditedToFundAt)}
                  onChange={(e) => setEditDraft((prev) => ({ ...prev, priceStr: e.target.value }))}
                  className="font-mono tabular-nums"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="edit-cooling-url">Link sản phẩm</Label>
              <Input
                id="edit-cooling-url"
                type="url"
                value={editDraft.sourceUrl}
                placeholder="https://..."
                onChange={(e) => setEditDraft((prev) => ({ ...prev, sourceUrl: e.target.value }))}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="edit-cooling-notes">Ghi chú</Label>
              <Input
                id="edit-cooling-notes"
                value={editDraft.notes}
                maxLength={300}
                placeholder="Lý do mua…"
                onChange={(e) => setEditDraft((prev) => ({ ...prev, notes: e.target.value }))}
              />
            </div>

            <label
              htmlFor="edit-cooling-planned"
              className="flex items-center justify-between gap-3 rounded-[var(--radius-md)] border border-border bg-surface-2/40 px-3 py-2.5 cursor-pointer min-h-10"
            >
              <span className="text-xs sm:text-sm text-ink-secondary">
                Đã lên kế hoạch trước (không cần chờ)
              </span>
              <Switch
                id="edit-cooling-planned"
                checked={editDraft.isPlannedNeed}
                onCheckedChange={(v) =>
                  setEditDraft((prev) => ({ ...prev, isPlannedNeed: Boolean(v) }))
                }
              />
            </label>

            <DialogFooter className="gap-2 pt-1">
              <Button type="button" variant="outline" onClick={() => setEditingItem(null)}>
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
