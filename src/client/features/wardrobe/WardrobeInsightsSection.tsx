import { useEffect, useMemo, useState } from 'react';
import { useOutletContext } from 'react-router';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Layers,
  Loader2,
  Newspaper,
  PiggyBank,
  RefreshCw,
  ShieldCheck,
  Shirt,
  Sparkles
} from 'lucide-react';
import { toast } from 'sonner';
import type { QuickCapturePrefill, QuickCaptureTab } from '@/app/shell/QuickCaptureSheet';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/ui/state-blocks';
import { Switch } from '@/components/ui/switch';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';
import type {
  DaNangClimateMode,
  PurchaseCheckResult,
  WardrobeCategory,
  WardrobeItem
} from '../../../shared/types';
import { sanitizeHttpUrl } from '../../../shared/url-safety';
import {
  useFashionWeeklyDigest,
  useRefreshFashionWeeklyDigest,
  useWardrobeItems,
  WARDROBE_KEYS
} from './queries';

interface ShellOutletContext {
  openQuickCapture?: (tab?: QuickCaptureTab, prefill?: QuickCapturePrefill) => void;
}

export const WARDROBE_INSIGHTS_KEYS = {
  gaps: () => WARDROBE_KEYS.gaps()
};

const CLIMATE_SHORT: Record<DaNangClimateMode, string> = {
  heavy_rain: 'Đi mưa',
  extreme_heat: 'Nắng gắt',
  cool_humid: 'Mát ẩm',
  dry_warm: 'Khô ấm'
};

function isUnauthorizedError(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { status?: number }).status === 401;
}

function GarmentThumb({ item, alt }: { item?: WardrobeItem; alt: string }) {
  if (!item?.imageUrl) {
    return (
      <div
        aria-hidden="true"
        className="size-9 rounded-[var(--radius-sm)] border border-border bg-surface-2 flex items-center justify-center text-ink-muted shrink-0"
      >
        <Shirt className="size-4" />
      </div>
    );
  }
  return (
    <div className="size-9 rounded-[var(--radius-sm)] border border-border bg-surface-2 overflow-hidden flex items-center justify-center shrink-0">
      <img
        src={item.imageUrl}
        alt={alt}
        loading="lazy"
        className={cn('size-full', item.bgRemoved ? 'object-contain p-0.5' : 'object-cover')}
      />
    </div>
  );
}

export function WardrobeGapsAndPreBuySection({
  initialCheckName,
  onConsumeInitialCheckName
}: {
  initialCheckName?: string | null;
  onConsumeInitialCheckName?: () => void;
} = {}) {
  const outletCtx = useOutletContext<ShellOutletContext | null>();
  const { items: wardrobeItems } = useWardrobeItems();
  const itemsById = useMemo(() => {
    const map = new Map<string, WardrobeItem>();
    for (const item of wardrobeItems) {
      map.set(item.id, item);
    }
    return map;
  }, [wardrobeItems]);

  const gapsQuery = useQuery({
    queryKey: WARDROBE_INSIGHTS_KEYS.gaps(),
    queryFn: () => api.getWardrobeGaps()
  });

  const [digestOpen, setDigestOpen] = useState(true);
  const digestQuery = useFashionWeeklyDigest(digestOpen);
  const refreshDigestMutation = useRefreshFashionWeeklyDigest();

  const [formOpen, setFormOpen] = useState(Boolean(initialCheckName));
  const [candName, setCandName] = useState(initialCheckName ?? '');
  const [candCategory, setCandCategory] = useState<WardrobeCategory>('top');
  const [candColor, setCandColor] = useState('Đen');
  const [candMaterial, setCandMaterial] = useState('linen');
  const [candWaterSafe, setCandWaterSafe] = useState(false);
  const [candModes, setCandModes] = useState<DaNangClimateMode[]>(['dry_warm', 'extreme_heat']);
  const [checkResult, setCheckResult] = useState<PurchaseCheckResult | null>(null);

  useEffect(() => {
    if (initialCheckName) {
      setCandName(initialCheckName);
      const lower = initialCheckName.toLowerCase();
      if (/\b(quần|jean|jeans|kaki|short|trousers|chino)\b/i.test(lower)) {
        setCandCategory('bottom');
      } else if (/\b(khoác|jacket|hoodie|cardigan|blazer|áo mưa|windbreaker)\b/i.test(lower)) {
        setCandCategory('outerwear');
      } else if (/\b(giày|dép|sandal|sneaker|boot|loafer)\b/i.test(lower)) {
        setCandCategory('shoes');
      }
      if (/\b(jean|denim)\b/i.test(lower)) setCandMaterial('denim');
      else if (/\b(len|nỉ|knit|wool|fleece)\b/i.test(lower)) setCandMaterial('knit');
      else if (/\b(da|leather)\b/i.test(lower)) setCandMaterial('leather');
      else if (/\b(linen|đũi)\b/i.test(lower)) setCandMaterial('linen');
      else if (/\b(dù|nylon|poly|gore)\b/i.test(lower)) {
        setCandMaterial('nylon');
        setCandWaterSafe(true);
      }
      if (/\b(trắng|white|kem)\b/i.test(lower)) setCandColor('Trắng');
      else if (/\b(xanh|blue|navy)\b/i.test(lower)) setCandColor('Xanh navy');
      else if (/\b(xám|grey|gray)\b/i.test(lower)) setCandColor('Xám');
      else if (/\b(be|beige|nâu)\b/i.test(lower)) setCandColor('Be');
      setFormOpen(true);
      onConsumeInitialCheckName?.();
    }
  }, [initialCheckName, onConsumeInitialCheckName]);

  const checkMutation = useMutation({
    mutationFn: () => {
      const warmthByMaterial: Record<string, number> = {
        linen: 1,
        cotton: 2,
        nylon: 2,
        denim: 3,
        knit: 4,
        leather: 4
      };
      return api.checkWardrobePurchase({
        name: candName.trim(),
        category: candCategory,
        colorPrimary: candColor.trim(),
        material: candMaterial,
        warmthLevel: warmthByMaterial[candMaterial] ?? 2,
        waterSafe: candWaterSafe,
        climateModes: candModes.length > 0 ? candModes : ['dry_warm']
      });
    },
    onSuccess: (res) => {
      setCheckResult(res);
    },
    onError: (err) => {
      if (!isUnauthorizedError(err)) {
        toast.error(err instanceof Error ? err.message : 'Không thể phân tích món dự kiến mua.');
      }
    }
  });

  const toggleMode = (mode: DaNangClimateMode) => {
    setCandModes((prev) =>
      prev.includes(mode) ? prev.filter((m) => m !== mode) : [...prev, mode]
    );
  };

  const handleCheck = (e: React.FormEvent) => {
    e.preventDefault();
    if (!candName.trim() || !candColor.trim()) {
      toast.error('Nhập tên món định mua và màu chính.');
      return;
    }
    checkMutation.mutate();
  };

  const gaps = gapsQuery.data;
  const digest = digestQuery.data;

  return (
    <div className="space-y-5">
      {/* Coverage by 4 Climate Modes */}
      <Card className="min-w-0">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Layers className="size-4 text-accent" aria-hidden="true" />
            <h2 className="text-base font-semibold text-ink">Độ phủ theo thời tiết</h2>
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {gapsQuery.isLoading ? (
            <div
              role="status"
              aria-label="Đang tải phân tích độ phủ tủ đồ"
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3"
            >
              {Array.from({ length: 4 }).map((_, idx) => (
                <div
                  key={idx}
                  className="rounded-lg border border-border bg-bg p-3 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <Skeleton className="h-4 w-24" />
                    <Skeleton className="h-5 w-12 rounded-full" />
                  </div>
                  <Skeleton className="h-3.5 w-full" />
                  <Skeleton className="h-4 w-20" />
                </div>
              ))}
            </div>
          ) : gapsQuery.isError ? (
            <ErrorState
              compact
              title="Không tải được phân tích độ phủ tủ đồ"
              onRetry={() => void gapsQuery.refetch()}
            />
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {(gaps?.coverageByClimate ?? []).map((cov) => (
                <div
                  key={cov.mode}
                  className="rounded-lg border border-border bg-bg p-3 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-ink">{cov.label}</span>
                    <Badge
                      className={
                        cov.status === 'solid'
                          ? 'bg-status-success-soft text-status-success-fg border border-status-success/25 text-xs'
                          : cov.status === 'thin'
                            ? 'bg-status-warning-soft text-status-warning-fg border border-status-warning/30 text-xs'
                            : 'bg-status-danger-soft text-status-danger-fg border border-status-danger/30 text-xs'
                      }
                    >
                      {cov.status === 'solid'
                        ? 'Đủ'
                        : cov.status === 'thin'
                          ? 'Mỏng'
                          : 'Thiếu'}
                    </Badge>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-mono tabular-nums text-ink-secondary">
                    <span>Áo {cov.tops}</span>
                    <span>Quần {cov.bottoms}</span>
                    <span>Khoác {cov.outerwear}</span>
                    <span>Giày {cov.shoes}</span>
                  </div>
                  <p className="text-xs font-mono tabular-nums text-ink">
                    ~{cov.estimatedOutfitCombos} bộ phối
                  </p>
                </div>
              ))}
            </div>
          )}

          {(gaps?.gapWarnings ?? []).length > 0 && (
            <div className="rounded-lg border border-status-warning/35 bg-status-warning-soft/50 p-3 space-y-1.5">
              <p className="text-xs font-semibold text-status-warning-fg flex items-center gap-1.5">
                <AlertTriangle className="size-3.5" aria-hidden="true" />
                <span>Thiếu hụt cần bổ sung</span>
              </p>
              <ul className="list-disc pl-4 space-y-1 text-xs text-ink">
                {gaps!.gapWarnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            </div>
          )}

          {(gaps?.unwornItems ?? []).length > 0 && (
            <div className="space-y-2.5 pt-2 border-t border-border">
              <p className="text-xs font-semibold text-ink">
                Ít mặc (&gt; 30 ngày hoặc 0 lần)
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {gaps!.unwornItems.map((u) => {
                  const matched = itemsById.get(u.id);
                  return (
                    <div
                      key={u.id}
                      className="flex items-center gap-2.5 rounded-[var(--radius-md)] border border-border bg-bg p-2 min-w-0"
                    >
                      <GarmentThumb item={matched} alt={u.name} />
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-medium text-ink truncate">{u.name}</p>
                        <p className="text-xs font-mono tabular-nums text-ink-muted truncate">
                          {u.colorPrimary} · mặc {u.wearCount} lần
                          {u.daysUnworn !== null ? ` · ${u.daysUnworn}d` : ''}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Pre-Buy Duplicate Checker (collapsible) */}
      <Card className="min-w-0">
        <CardHeader className="flex flex-row items-center justify-between gap-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <ShieldCheck className="size-4 text-accent" aria-hidden="true" />
            <h2 className="text-base font-semibold text-ink">Kiểm tra trước khi mua</h2>
          </CardTitle>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setFormOpen((v) => !v)}
            className="min-h-10 sm:min-h-9 shrink-0"
          >
            <span>{formOpen ? 'Thu gọn' : 'Kiểm tra món định mua'}</span>
            {formOpen ? (
              <ChevronUp className="size-3.5" aria-hidden="true" />
            ) : (
              <ChevronDown className="size-3.5" aria-hidden="true" />
            )}
          </Button>
        </CardHeader>

        {(formOpen || checkResult) && (
          <CardContent className="space-y-4">
            {formOpen && (
              <form onSubmit={handleCheck} className="space-y-3">
                <div className="space-y-1">
                  <Label htmlFor="prebuy-name" className="text-xs">
                    Tên món dự định mua
                  </Label>
                  <Input
                    id="prebuy-name"
                    value={candName}
                    onChange={(e) => setCandName(e.target.value)}
                    placeholder="VD: Áo sơ mi linen xanh rêu, Sandal đi mưa..."
                    className="min-h-10 sm:min-h-9 text-sm sm:text-xs"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div className="space-y-1">
                    <Label htmlFor="prebuy-cat" className="text-xs">
                      Loại
                    </Label>
                    <Select
                      id="prebuy-cat"
                      selectSize="sm"
                      value={candCategory}
                      onChange={(e) => setCandCategory(e.target.value as WardrobeCategory)}
                    >
                      <option value="top">Áo</option>
                      <option value="bottom">Quần</option>
                      <option value="outerwear">Áo khoác</option>
                      <option value="shoes">Giày</option>
                      <option value="onepiece">Nguyên bộ</option>
                      <option value="accessory">Phụ kiện</option>
                    </Select>
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor="prebuy-color" className="text-xs">
                      Màu chính
                    </Label>
                    <Input
                      id="prebuy-color"
                      value={candColor}
                      onChange={(e) => setCandColor(e.target.value)}
                      placeholder="Đen, Kem..."
                      className="min-h-10 sm:min-h-8 text-sm sm:text-xs"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor="prebuy-mat" className="text-xs">
                      Chất liệu
                    </Label>
                    <Select
                      id="prebuy-mat"
                      selectSize="sm"
                      value={candMaterial}
                      onChange={(e) => setCandMaterial(e.target.value)}
                    >
                      <option value="linen">Linen</option>
                      <option value="cotton">Cotton</option>
                      <option value="synthetic">Thể thao</option>
                      <option value="waterproof">Trượt nước</option>
                      <option value="leather">Da trơn</option>
                      <option value="suede">Da lộn</option>
                      <option value="denim">Denim / Jean</option>
                      <option value="knit">Len / Dệt kim</option>
                    </Select>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <span className="text-xs font-medium text-ink">Thời tiết phù hợp</span>
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      ['heavy_rain', 'extreme_heat', 'cool_humid', 'dry_warm'] as DaNangClimateMode[]
                    ).map((mode) => {
                      const active = candModes.includes(mode);
                      return (
                        <button
                          key={mode}
                          type="button"
                          aria-pressed={active}
                          onClick={() => toggleMode(mode)}
                          className={cn(
                            'px-3 min-h-10 sm:min-h-8 rounded-md border text-xs font-medium cursor-pointer transition-colors',
                            active
                              ? 'border-accent bg-accent-soft text-accent-soft-fg'
                              : 'border-border bg-bg text-ink-secondary hover:text-ink'
                          )}
                        >
                          {CLIMATE_SHORT[mode]}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <label className="flex items-center justify-between rounded-md border border-border bg-bg px-3 py-2 cursor-pointer min-h-11 sm:min-h-10">
                  <span className="text-xs text-ink">Chịu nước / đi mưa</span>
                  <Switch
                    checked={candWaterSafe}
                    onCheckedChange={(v) => setCandWaterSafe(Boolean(v))}
                  />
                </label>

                <Button type="submit" className="w-full min-h-10" disabled={checkMutation.isPending}>
                  {checkMutation.isPending ? (
                    <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <ShieldCheck className="size-4" aria-hidden="true" />
                  )}
                  <span>Kiểm tra trùng &amp; bộ phối</span>
                </Button>
              </form>
            )}

            {checkResult && (
              <div className="rounded-lg border border-border bg-bg p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Badge
                    className={
                      checkResult.recommendation === 'fills_real_gap'
                        ? 'bg-status-success-soft text-status-success-fg border border-status-success/25'
                        : checkResult.recommendation === 'skip_duplicate'
                          ? 'bg-status-danger-soft text-status-danger-fg border border-status-danger/25'
                          : 'bg-status-warning-soft text-status-warning-fg border border-status-warning/30'
                    }
                  >
                    {checkResult.recommendation === 'fills_real_gap'
                      ? 'Lấp lỗ hổng thật'
                      : checkResult.recommendation === 'skip_duplicate'
                        ? 'Trùng đồ · Nên bỏ qua'
                        : 'Nên đưa vào Chờ mua'}
                  </Badge>
                  <span className="font-mono text-sm font-semibold text-accent tabular-nums">
                    +{checkResult.unlockedCombosDelta} bộ phối mới
                  </span>
                </div>

                <p className="text-xs text-ink leading-relaxed">{checkResult.verdict}</p>

                {checkResult.similarOwnedItems.length > 0 && (
                  <div className="pt-2.5 border-t border-border space-y-2">
                    <p className="text-xs font-semibold text-ink-secondary">
                      Món tương tự đã có trong tủ ({checkResult.similarOwnedItems.length}):
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {checkResult.similarOwnedItems.map((s) => {
                        const matched = itemsById.get(s.id);
                        return (
                          <div
                            key={s.id}
                            className="flex items-center gap-2.5 rounded-[var(--radius-md)] border border-border bg-surface p-2 min-w-0"
                          >
                            <GarmentThumb item={matched} alt={s.name} />
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-medium text-ink truncate">{s.name}</p>
                              <p className="text-xs text-ink-muted truncate">
                                {s.colorPrimary} · {s.material} · mặc {s.wearCount} lần
                              </p>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {outletCtx?.openQuickCapture && candName.trim() && (
                  <div className="pt-2 border-t border-border flex flex-wrap items-center justify-end gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant={
                        checkResult.recommendation === 'cool_down_first' ? 'default' : 'outline'
                      }
                      onClick={() =>
                        outletCtx.openQuickCapture?.('cooling', {
                          title: candName.trim(),
                          coolingCategory: 'clothing'
                        })
                      }
                      className="min-h-10 sm:min-h-8"
                    >
                      <PiggyBank className="size-3.5" aria-hidden="true" />
                      <span>Đẩy vào Chờ mua</span>
                    </Button>
                  </div>
                )}
              </div>
            )}
          </CardContent>
        )}
      </Card>

      {/* Weekly Fashion Trend Digest (collapsible) */}
      <Card className="min-w-0">
        <CardHeader className="flex flex-wrap flex-row items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Newspaper className="size-4 text-accent shrink-0" aria-hidden="true" />
            <CardTitle className="text-base truncate">
              <h2 className="text-base font-semibold text-ink truncate">Điểm tin Xu hướng Tuần</h2>
            </CardTitle>
            {digest?.periodKey && (
              <span className="hidden sm:inline font-mono text-xs text-ink-muted tabular-nums">
                {digest.periodKey}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {digestOpen && (
              <Button
                type="button"
                variant="outline"
                size="icon-sm"
                aria-label="Làm mới xu hướng tuần"
                disabled={refreshDigestMutation.isPending}
                onClick={() => refreshDigestMutation.mutate()}
                className="min-h-10 min-w-10 sm:min-h-8 sm:min-w-8 bg-surface"
              >
                <RefreshCw
                  className={cn('size-3.5', refreshDigestMutation.isPending && 'animate-spin')}
                  aria-hidden="true"
                />
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              aria-expanded={digestOpen}
              onClick={() => setDigestOpen((v) => !v)}
              className="min-h-10 sm:min-h-8"
            >
              <span>{digestOpen ? 'Thu gọn' : 'Xem điểm tin'}</span>
              {digestOpen ? (
                <ChevronUp className="size-3.5" aria-hidden="true" />
              ) : (
                <ChevronDown className="size-3.5" aria-hidden="true" />
              )}
            </Button>
          </div>
        </CardHeader>

        {digestOpen && (
          <CardContent className="space-y-3">
            {digestQuery.isLoading ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <Skeleton className="h-32 w-full rounded-lg" />
                <Skeleton className="h-32 w-full rounded-lg" />
              </div>
            ) : digestQuery.isError ? (
              <ErrorState
                compact
                title="Không tải được Điểm tin Xu hướng Tuần"
                onRetry={() => void digestQuery.refetch()}
              />
            ) : !digest || digest.formulas.length === 0 ? (
              <EmptyState
                compact
                icon={<Sparkles className="size-4" />}
                title="Chưa có điểm tin tuần này"
                description="Bấm làm mới để tổng hợp công thức phối theo tủ đồ sẵn có."
                action={
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={refreshDigestMutation.isPending}
                    onClick={() => refreshDigestMutation.mutate()}
                  >
                    <RefreshCw className="size-3.5" aria-hidden="true" />
                    <span>Tải xu hướng</span>
                  </Button>
                }
              />
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {digest.formulas.map((f) => {
                  const safeUrl = sanitizeHttpUrl(f.sourceUrl);
                  return (
                    <article
                      key={f.id}
                      className="rounded-[var(--radius-lg)] border border-border bg-bg p-3.5 space-y-2.5 min-w-0 flex flex-col justify-between"
                    >
                      <div className="space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="text-sm font-semibold text-ink leading-snug">
                            {f.trendTitle}
                          </h3>
                          {safeUrl ? (
                            <a
                              href={safeUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded border border-border bg-surface px-1.5 py-0.5 text-xs font-medium text-ink-secondary hover:border-accent hover:text-accent shrink-0"
                            >
                              <span>{f.sourceLabel}</span>
                              <ExternalLink className="size-2.5" aria-hidden="true" />
                            </a>
                          ) : (
                            <Badge variant="outline" className="text-xs shrink-0">
                              {f.sourceLabel}
                            </Badge>
                          )}
                        </div>

                        <p className="text-xs text-ink-secondary leading-relaxed">
                          {f.danangAdaptation}
                        </p>

                        {f.matchedClosetItems.length > 0 && (
                          <div className="space-y-1.5 pt-1">
                            <p className="text-xs font-medium text-ink-muted">
                              Phối ngay bằng đồ sẵn có:
                            </p>
                            <div className="flex flex-wrap gap-1.5">
                              {f.matchedClosetItems.map((m) => {
                                const owned = itemsById.get(m.id);
                                return (
                                  <span
                                    key={m.id}
                                    className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface pr-2 pl-1 py-0.5 text-xs text-ink max-w-full"
                                  >
                                    {owned?.imageUrl ? (
                                      <img
                                        src={owned.imageUrl}
                                        alt=""
                                        loading="lazy"
                                        className={cn(
                                          'size-5 rounded-xs bg-surface-2 shrink-0',
                                          owned.bgRemoved ? 'object-contain p-0.5' : 'object-cover'
                                        )}
                                      />
                                    ) : (
                                      <Shirt
                                        className="size-3.5 text-ink-muted ml-0.5 shrink-0"
                                        aria-hidden="true"
                                      />
                                    )}
                                    <span className="truncate">{m.name}</span>
                                  </span>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>

                      <p className="rounded-[var(--radius-sm)] border border-status-success/25 bg-status-success-soft/45 px-2.5 py-1.5 text-xs text-status-success-fg">
                        <strong className="font-semibold">Giữ ví: </strong>
                        {f.antiShoppingTip}
                      </p>
                    </article>
                  );
                })}
              </div>
            )}
          </CardContent>
        )}
      </Card>
    </div>
  );
}
