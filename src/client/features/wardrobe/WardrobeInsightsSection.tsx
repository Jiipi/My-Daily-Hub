import { useEffect, useState } from 'react';
import { useOutletContext } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Layers,
  Loader2,
  PiggyBank,
  RefreshCw,
  ShieldCheck,
  Sparkles
} from 'lucide-react';
import { toast } from 'sonner';
import type { QuickCapturePrefill, QuickCaptureTab } from '@/app/shell/QuickCaptureSheet';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { api } from '@/lib/api';
import type {
  DaNangClimateMode,
  PurchaseCheckResult,
  WardrobeCategory
} from '../../../shared/types';

interface ShellOutletContext {
  openQuickCapture?: (tab?: QuickCaptureTab, prefill?: QuickCapturePrefill) => void;
}

export const WARDROBE_INSIGHTS_KEYS = {
  gaps: () => ['wardrobe', 'gaps'] as const,
  fashionDigest: () => ['wardrobe', 'fashion-digest'] as const
};

const CLIMATE_SHORT: Record<DaNangClimateMode, string> = {
  heavy_rain: 'Mưa bão',
  extreme_heat: 'Nắng gắt',
  cool_humid: 'Mát ẩm',
  dry_warm: 'Khô vàng'
};

function isUnauthorizedError(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { status?: number }).status === 401;
}

export function WardrobeGapsAndPreBuySection({
  initialCheckName,
  onConsumeInitialCheckName
}: {
  initialCheckName?: string | null;
  onConsumeInitialCheckName?: () => void;
} = {}) {
  const outletCtx = useOutletContext<ShellOutletContext | null>();
  const gapsQuery = useQuery({
    queryKey: WARDROBE_INSIGHTS_KEYS.gaps(),
    queryFn: () => api.getWardrobeGaps()
  });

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
      onConsumeInitialCheckName?.();
    }
  }, [initialCheckName, onConsumeInitialCheckName]);

  const checkMutation = useMutation({
    mutationFn: () =>
      api.checkWardrobePurchase({
        name: candName.trim(),
        category: candCategory,
        colorPrimary: candColor.trim(),
        material: candMaterial,
        warmthLevel: candMaterial === 'linen' ? 1 : 2,
        waterSafe: candWaterSafe,
        climateModes: candModes.length > 0 ? candModes : ['dry_warm']
      }),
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
      toast.error('Nhập tên món định mua và màu sắc chính.');
      return;
    }
    checkMutation.mutate();
  };

  const gaps = gapsQuery.data;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* Left 7 cols: 4 Climate Modes Coverage & Unworn Items */}
      <div className="min-w-0 lg:col-span-7 space-y-5">
        <Card className="min-w-0">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Layers className="size-4 text-accent" aria-hidden="true" />
              <span>Độ phủ 4 chế độ khí hậu Đà Nẵng</span>
            </CardTitle>
            <CardDescription>
              Nhìn ngay mùa nào đang thừa, mùa nào thiếu giày chống nước hoặc áo thoáng để không mua sắm cảm tính.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {gapsQuery.isError ? (
              <div className="rounded-lg border border-status-danger/35 bg-status-danger-soft/30 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs text-status-danger-fg">
                  <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
                  <span>Không tải được phân tích độ phủ tủ đồ Đà Nẵng.</span>
                </div>
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  onClick={() => void gapsQuery.refetch()}
                >
                  <RefreshCw className="size-3" aria-hidden="true" />
                  <span>Thử lại</span>
                </Button>
              </div>
            ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
                          ? 'bg-status-success-soft text-status-success-fg border border-status-success/25 text-[10px]'
                          : cov.status === 'thin'
                            ? 'bg-status-warning-soft text-status-warning-fg border border-status-warning/30 text-[10px]'
                            : 'bg-status-danger-soft text-status-danger-fg border border-status-danger/30 text-[10px]'
                      }
                    >
                      {cov.status === 'solid'
                        ? 'Vững'
                        : cov.status === 'thin'
                          ? 'Mỏng'
                          : 'Thiếu'}
                    </Badge>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono tabular-nums text-ink-secondary">
                    <span>Áo: {cov.tops}</span>
                    <span>Quần: {cov.bottoms}</span>
                    <span>Khoác: {cov.outerwear}</span>
                    <span>Giày: {cov.shoes}</span>
                  </div>
                  <p className="text-xs font-mono tabular-nums text-ink">
                    ~{cov.estimatedOutfitCombos} bộ phối hợp lệ
                  </p>
                </div>
              ))}
            </div>
            )}

            {(gaps?.gapWarnings ?? []).length > 0 && (
              <div className="rounded-lg border border-status-warning/35 bg-status-warning-soft/50 p-3 space-y-1.5">
                <p className="text-xs font-semibold text-status-warning-fg flex items-center gap-1.5">
                  <AlertTriangle className="size-3.5" aria-hidden="true" />
                  <span>Cảnh báo lỗ hổng thực tế</span>
                </p>
                <ul className="list-disc pl-4 space-y-1 text-xs text-ink">
                  {gaps!.gapWarnings.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              </div>
            )}

            {(gaps?.unwornItems ?? []).length > 0 && (
              <div className="space-y-2 pt-2 border-t border-border">
                <p className="text-xs font-semibold text-ink">
                  Món đồ ít mặc / nằm góc tủ (&gt; 30 ngày hoặc 0 lần mặc)
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {gaps!.unwornItems.map((u) => (
                    <Badge key={u.id} variant="outline" className="text-[11px] font-normal">
                      {u.name} · {u.wearCount} lần
                    </Badge>
                  ))}
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Right 5 cols: Pre-Buy Duplicate & Outfit Unlock Simulator */}
      <div className="min-w-0 lg:col-span-5">
        <Card className="min-w-0">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <ShieldCheck className="size-4 text-accent" aria-hidden="true" />
              <span>Kiểm tra trước khi mua (+N bộ phối)</span>
            </CardTitle>
            <CardDescription>
              Đối chiếu món sắp mua với tủ đồ hiện tại để cảnh báo trùng màu/chất liệu và tính chính xác số bộ phối mới mở khóa.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <form onSubmit={handleCheck} className="space-y-3">
              <div className="space-y-1">
                <Label htmlFor="prebuy-name" className="text-xs">
                  Tên món dự định mua
                </Label>
                <Input
                  id="prebuy-name"
                  value={candName}
                  onChange={(e) => setCandName(e.target.value)}
                  placeholder="VD: Áo sơ mi linen xanh rêu, Sandal chống nước..."
                  className="h-9 text-xs"
                />
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="space-y-1">
                  <Label htmlFor="prebuy-cat" className="text-xs">
                    Loại
                  </Label>
                  <select
                    id="prebuy-cat"
                    value={candCategory}
                    onChange={(e) => setCandCategory(e.target.value as WardrobeCategory)}
                    className="h-9 w-full rounded-md border border-input bg-surface px-2 text-xs text-ink"
                  >
                    <option value="top">Áo</option>
                    <option value="bottom">Quần</option>
                    <option value="outerwear">Áo khoác</option>
                    <option value="shoes">Giày</option>
                    <option value="onepiece">Nguyên bộ</option>
                  </select>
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
                    className="h-9 text-xs"
                  />
                </div>

                <div className="space-y-1">
                  <Label htmlFor="prebuy-mat" className="text-xs">
                    Chất liệu
                  </Label>
                  <select
                    id="prebuy-mat"
                    value={candMaterial}
                    onChange={(e) => setCandMaterial(e.target.value)}
                    className="h-9 w-full rounded-md border border-input bg-surface px-2 text-xs text-ink"
                  >
                    <option value="linen">Linen</option>
                    <option value="cotton">Cotton</option>
                    <option value="synthetic">Thể thao</option>
                    <option value="waterproof">Trượt nước</option>
                    <option value="leather">Da trơn</option>
                    <option value="suede">Da lộn</option>
                  </select>
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="text-xs font-medium text-ink">Chế độ khí hậu phù hợp</span>
                <div className="flex flex-wrap gap-1.5">
                  {(['heavy_rain', 'extreme_heat', 'cool_humid', 'dry_warm'] as DaNangClimateMode[]).map(
                    (mode) => {
                      const active = candModes.includes(mode);
                      return (
                        <button
                          key={mode}
                          type="button"
                          onClick={() => toggleMode(mode)}
                          className={`px-2.5 h-7 rounded border text-[11px] font-medium cursor-pointer ${
                            active
                              ? 'border-accent bg-accent-soft text-accent-soft-fg'
                              : 'border-border bg-bg text-ink-secondary'
                          }`}
                        >
                          {CLIMATE_SHORT[mode]}
                        </button>
                      );
                    }
                  )}
                </div>
              </div>

              <label className="flex items-center justify-between rounded-md border border-border bg-bg px-3 py-2 cursor-pointer">
                <span className="text-xs text-ink">Chịu nước / đi mưa an toàn</span>
                <Switch
                  checked={candWaterSafe}
                  onCheckedChange={(v) => setCandWaterSafe(Boolean(v))}
                />
              </label>

              <Button type="submit" className="w-full" disabled={checkMutation.isPending}>
                {checkMutation.isPending ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <ShieldCheck className="size-4" aria-hidden="true" />
                )}
                <span>Kiểm tra trùng &amp; tính số bộ phối mới</span>
              </Button>
            </form>

            {checkResult && (
              <div className="rounded-lg border border-border bg-bg p-3.5 space-y-2.5">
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
                        : 'Đẩy vào Kho Làm Nguội'}
                  </Badge>
                  <span className="font-mono text-sm font-semibold text-accent tabular-nums">
                    +{checkResult.unlockedCombosDelta} bộ phối mới
                  </span>
                </div>

                <p className="text-xs text-ink leading-relaxed">{checkResult.verdict}</p>

                {checkResult.similarOwnedItems.length > 0 && (
                  <div className="pt-2 border-t border-border space-y-1">
                    <p className="text-[11px] font-medium text-ink-secondary">
                      Món tương tự bạn ĐÃ có trong tủ:
                    </p>
                    <ul className="space-y-0.5 text-[11px] text-ink-muted">
                      {checkResult.similarOwnedItems.map((s) => (
                        <li key={s.id}>
                          • {s.name} ({s.colorPrimary} · {s.material} · mặc {s.wearCount} lần)
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {outletCtx?.openQuickCapture && candName.trim() && (
                  <div className="pt-2 border-t border-border flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] text-ink-muted">
                      {checkResult.recommendation === 'skip_duplicate'
                        ? 'Vẫn muốn cân nhắc sau 48h?'
                        : 'Chặn mua bốc đồng trước khi thanh toán:'}
                    </span>
                    <Button
                      type="button"
                      size="xs"
                      variant={
                        checkResult.recommendation === 'cool_down_first' ? 'default' : 'outline'
                      }
                      onClick={() =>
                        outletCtx.openQuickCapture?.('cooling', {
                          title: candName.trim(),
                          coolingCategory: 'clothing'
                        })
                      }
                    >
                      <PiggyBank className="size-3" aria-hidden="true" />
                      <span>Đẩy vào Kho Làm Nguội</span>
                    </Button>
                  </div>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

export function FashionWeeklyDigestSection() {
  const queryClient = useQueryClient();
  const digestQuery = useQuery({
    queryKey: WARDROBE_INSIGHTS_KEYS.fashionDigest(),
    queryFn: () => api.getFashionWeeklyDigest()
  });

  const refreshMutation = useMutation({
    mutationFn: () => api.refreshFashionWeeklyDigest(),
    onSuccess: () => {
      toast.success('Đã làm mới 3 công thức phối tuần này từ đồ sẵn có.');
      void queryClient.invalidateQueries({ queryKey: WARDROBE_INSIGHTS_KEYS.fashionDigest() });
    },
    onError: (err) => {
      if (!isUnauthorizedError(err)) {
        toast.error(err instanceof Error ? err.message : 'Không thể làm mới điểm tin.');
      }
    }
  });

  const digest = digestQuery.data;

  return (
    <Card className="min-w-0">
      <CardHeader className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
        <div className="space-y-1">
          <CardTitle className="flex items-center gap-2 flex-wrap">
            <Sparkles className="size-4 text-accent" aria-hidden="true" />
            <span>Điểm tin Thời trang Tuần ({digest?.periodKey ?? 'Tuần này'})</span>
            <Badge variant="secondary" className="text-[11px]">
              Chống mua sắm · Phối từ đồ sẵn có
            </Badge>
          </CardTitle>
          <CardDescription>
            Thay vì gợi ý mua thêm đồ mới theo mốt, hệ thống đối chiếu xu hướng gọn nhẹ vào đúng những món đã có trong tủ đồ Đà Nẵng của bạn.
          </CardDescription>
        </div>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={refreshMutation.isPending}
          onClick={() => refreshMutation.mutate()}
          className="shrink-0"
        >
          {refreshMutation.isPending ? (
            <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <RefreshCw className="size-3.5" aria-hidden="true" />
          )}
          <span>Làm mới tuần này</span>
        </Button>
      </CardHeader>

      <CardContent>
        {digestQuery.isError ? (
          <div className="rounded-lg border border-status-danger/35 bg-status-danger-soft/30 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs text-status-danger-fg">
              <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
              <span>Không tải được điểm tin thời trang tuần này.</span>
            </div>
            <Button
              type="button"
              size="xs"
              variant="outline"
              onClick={() => void digestQuery.refetch()}
            >
              <RefreshCw className="size-3" aria-hidden="true" />
              <span>Thử lại</span>
            </Button>
          </div>
        ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {(digest?.formulas ?? []).map((f, idx) => (
            <div
              key={f.id}
              className="rounded-lg border border-border bg-bg p-4 flex flex-col justify-between gap-3"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <Badge variant="outline" className="font-mono text-[10px]">
                    Công thức #{idx + 1}
                  </Badge>
                  {f.sourceUrl ? (
                    <a
                      href={f.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] text-accent hover:underline"
                    >
                      <span>{f.sourceLabel}</span>
                      <ExternalLink className="size-3" aria-hidden="true" />
                    </a>
                  ) : (
                    <span className="text-[11px] text-ink-muted">{f.sourceLabel}</span>
                  )}
                </div>

                <h3 className="text-sm font-semibold text-ink leading-snug">{f.trendTitle}</h3>
                <p className="text-xs text-ink-secondary leading-relaxed">{f.danangAdaptation}</p>

                <div className="pt-2 border-t border-border space-y-1.5">
                  <p className="text-[11px] font-semibold text-ink flex items-center gap-1">
                    <CheckCircle2 className="size-3 text-status-success-fg" aria-hidden="true" />
                    <span>Phối ngay bằng món bạn đã có:</span>
                  </p>
                  {f.matchedClosetItems.length > 0 ? (
                    <ul className="space-y-1 text-xs text-ink">
                      {f.matchedClosetItems.map((it) => (
                        <li key={it.id} className="rounded bg-surface border border-border px-2 py-1">
                          {it.name}{' '}
                          <span className="text-ink-muted text-[11px]">({it.colorPrimary})</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-[11px] text-ink-muted">
                      Hãy nạp 10 món mẫu hoặc thêm trang phục vào Tủ đồ để hệ thống ghép công thức tự động.
                    </p>
                  )}
                </div>
              </div>

              <p className="text-[11px] text-status-success-fg bg-status-success-soft/60 rounded p-2">
                {f.antiShoppingTip}
              </p>
            </div>
          ))}
        </div>
        )}
      </CardContent>
    </Card>
  );
}
