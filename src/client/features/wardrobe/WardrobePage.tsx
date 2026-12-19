import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  BarChart3,
  Camera,
  Check,
  CloudRain,
  Droplets,
  Layers,
  Loader2,
  MoreHorizontal,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  ShieldCheck,
  Shirt,
  Sun,
  Trash2,
  Wind,
  X
} from 'lucide-react';
import { toast } from 'sonner';
import { useSuppressMobileFab } from '@/app/shell/mobile-fab';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';
import { useTodayVn } from '@/lib/use-today-vn';
import { compressCoverImage } from '@/lib/image-pipeline';
import { normalizeVietnameseSearch } from '@/lib/platform';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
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
import { PageHeader } from '@/components/ui/page-header';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Select } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/ui/state-blocks';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { formatDdMmVn } from '../../../shared/date-vn';
import type { DaNangClimateMode, WardrobeCategory, WardrobeItem } from '../../../shared/types';
import { AddWardrobeItemSheet } from './AddWardrobeItemSheet';
import { GarmentVisual, isStarterDemoItem, parseSwatchHex } from './GarmentVisual';
import { WardrobeGapsAndPreBuySection } from './WardrobeInsightsSection';
import {
  useClearStarterWardrobe,
  useDeleteWardrobeItem,
  useMarkItemCleanEarly,
  useSeedStarterWardrobe,
  useUpdateWardrobeItem,
  useWardrobeItems,
  useWearOutfit
} from './queries';

type CategoryFilter = 'all' | WardrobeCategory;
type WardrobeView = 'closet' | 'gaps';
type WardrobeSort = 'least_worn' | 'washing_first' | 'newest';

const CATEGORY_TABS: Array<{ value: CategoryFilter; label: string }> = [
  { value: 'all', label: 'Tất cả' },
  { value: 'top', label: 'Áo' },
  { value: 'bottom', label: 'Quần' },
  { value: 'outerwear', label: 'Áo khoác' },
  { value: 'shoes', label: 'Giày' },
  { value: 'onepiece', label: 'Nguyên bộ' },
  { value: 'accessory', label: 'Phụ kiện' }
];

const CATEGORY_LABELS: Record<WardrobeCategory, string> = {
  top: 'Áo',
  bottom: 'Quần',
  outerwear: 'Áo khoác',
  shoes: 'Giày',
  onepiece: 'Nguyên bộ',
  accessory: 'Phụ kiện'
};

const MATERIAL_LABELS: Record<string, string> = {
  cotton: 'Cotton',
  linen: 'Linen',
  synthetic: 'Thể thao',
  waterproof: 'Trượt nước',
  leather: 'Da trơn',
  suede: 'Da lộn',
  denim: 'Denim / Jean',
  knit: 'Len / Dệt kim'
};

const CLIMATE_LABELS: Record<DaNangClimateMode, string> = {
  cool_humid: 'Mát ẩm',
  dry_warm: 'Khô ấm',
  extreme_heat: 'Nắng gắt',
  heavy_rain: 'Đi mưa'
};

const MENU_ITEM =
  'w-full min-h-10 sm:min-h-8 px-2.5 rounded-md flex items-center gap-2 text-xs font-medium text-ink hover:bg-surface-2 cursor-pointer text-left';

function getClimateChips(item: WardrobeItem): Array<{
  key: string;
  label: string;
  tone: string;
  icon: 'rain' | 'heat' | 'cool';
}> {
  const chips: Array<{
    key: string;
    label: string;
    tone: string;
    icon: 'rain' | 'heat' | 'cool';
  }> = [];

  const rainOk =
    item.waterSafe ||
    (item.climateModes.includes('heavy_rain') && item.hemClearance !== 'floor_drag');
  if (rainOk) {
    chips.push({
      key: 'rain',
      label: 'Đi mưa',
      tone: 'bg-ev-cobalt-bg text-ev-cobalt-fg border-ev-cobalt-border/60',
      icon: 'rain'
    });
  }
  if (item.climateModes.includes('extreme_heat')) {
    chips.push({
      key: 'heat',
      label: 'Nắng gắt',
      tone: 'bg-ev-amber-bg text-ev-amber-fg border-ev-amber-border/60',
      icon: 'heat'
    });
  }
  if (item.climateModes.includes('cool_humid')) {
    chips.push({
      key: 'cool',
      label: 'Mát ẩm',
      tone: 'bg-ev-sage-bg text-ev-sage-fg border-ev-sage-border/60',
      icon: 'cool'
    });
  }
  return chips.slice(0, 3);
}

export function WardrobePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const todayVn = useTodayVn();
  const { items, isLoading, isError, error, refetch } = useWardrobeItems();
  const briefingQuery = useQuery({
    queryKey: ['briefing', 'today', todayVn],
    queryFn: () => api.getTodayBriefing(),
    staleTime: 5 * 60_000
  });
  const seedMutation = useSeedStarterWardrobe();
  const clearDemoMutation = useClearStarterWardrobe();
  const markCleanMutation = useMarkItemCleanEarly();
  const updateMutation = useUpdateWardrobeItem();
  const deleteMutation = useDeleteWardrobeItem();
  const wearOutfitMutation = useWearOutfit();
  const replacePhotoInputRef = useRef<HTMLInputElement | null>(null);
  const [replacingPhoto, setReplacingPhoto] = useState(false);
  const [clearDemoConfirmOpen, setClearDemoConfirmOpen] = useState(false);

  const [activeView, setActiveView] = useState<WardrobeView>(() =>
    searchParams.get('view') === 'gaps' ? 'gaps' : 'closet'
  );
  const [initialCheckName, setInitialCheckName] = useState<string | null>(() => {
    const c = searchParams.get('checkName');
    return c ? c.trim() : null;
  });

  useEffect(() => {
    setActiveView(searchParams.get('view') === 'gaps' ? 'gaps' : 'closet');
    const c = searchParams.get('checkName');
    if (c && c.trim()) {
      setInitialCheckName(c.trim());
    }
  }, [searchParams]);

  const changeView = (next: WardrobeView) => {
    setActiveView(next);
    if (next !== 'closet') {
      setPickMode(false);
      setSelectedIds([]);
    }
    const nextParams = new URLSearchParams(searchParams);
    if (next === 'closet') nextParams.delete('view');
    else nextParams.set('view', next);
    if (next !== 'gaps') nextParams.delete('checkName');
    setSearchParams(nextParams, { replace: true });
  };

  const handleConsumeInitialCheckName = () => {
    setInitialCheckName(null);
    if (searchParams.has('checkName')) {
      const nextParams = new URLSearchParams(searchParams);
      nextParams.delete('checkName');
      setSearchParams(nextParams, { replace: true });
    }
  };

  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all');
  const [cleanOnly, setCleanOnly] = useState(false);
  const [rainOnly, setRainOnly] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<WardrobeSort>('least_worn');

  // Manual Outfit Builder ("Phối bộ hôm nay")
  const [pickMode, setPickMode] = useState(false);
  // Khi đang chọn set, thanh xác nhận nằm đúng chỗ nút "+" nổi → tạm ẩn FAB.
  useSuppressMobileFab(pickMode);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const [addSheetOpen, setAddSheetOpen] = useState(false);
  const [pendingImportUrl, setPendingImportUrl] = useState<string | null>(null);

  useEffect(() => {
    const importUrl = searchParams.get('importUrl')?.trim();
    if (!importUrl) return;
    setPendingImportUrl(importUrl);
    setAddSheetOpen(true);
    const nextParams = new URLSearchParams(searchParams);
    nextParams.delete('importUrl');
    setSearchParams(nextParams, { replace: true });
  }, [searchParams, setSearchParams]);

  useEffect(() => {
    const onMobileFab = (e: Event) => {
      e.preventDefault();
      setAddSheetOpen(true);
    };
    window.addEventListener('nhip:mobile-fab', onMobileFab);
    return () => window.removeEventListener('nhip:mobile-fab', onMobileFab);
  }, []);
  const [pendingDelete, setPendingDelete] = useState<WardrobeItem | null>(null);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [editingItem, setEditingItem] = useState<WardrobeItem | null>(null);
  const [editName, setEditName] = useState('');
  const [editCategory, setEditCategory] = useState<WardrobeCategory>('top');
  const [editColor, setEditColor] = useState('');
  const [editMaterial, setEditMaterial] = useState('cotton');
  const [editWaterSafe, setEditWaterSafe] = useState(false);
  const [editHem, setEditHem] = useState<'high' | 'normal' | 'floor_drag'>('normal');
  const [editModes, setEditModes] = useState<DaNangClimateMode[]>(['dry_warm']);

  const togglePickMode = () => {
    if (pickMode) {
      setPickMode(false);
      setSelectedIds([]);
      return;
    }
    if (activeView !== 'closet') {
      changeView('closet');
    }
    setPickMode(true);
    setSelectedIds([]);
  };

  const toggleSelectedGarment = (item: WardrobeItem) => {
    if (!item.isCleanToday) {
      toast.info(`"${item.name}" đang giặt — chọn món sạch hoặc đánh dấu sạch sớm.`);
      return;
    }
    setSelectedIds((prev) =>
      prev.includes(item.id) ? prev.filter((id) => id !== item.id) : [...prev, item.id]
    );
  };

  const selectedItems = useMemo(() => {
    const byId = new Map(items.map((it) => [it.id, it]));
    return selectedIds
      .map((id) => byId.get(id))
      .filter((it): it is WardrobeItem => Boolean(it && it.isCleanToday));
  }, [items, selectedIds]);

  const outfitWeatherCheck = useMemo(() => {
    if (selectedItems.length === 0) return null;
    const weather = briefingQuery.data?.weather;
    const climateMode = briefingQuery.data?.climate.mode;
    if (!weather) return null;
    const warnings: string[] = [];
    const highRain = weather.maxRainProbPct >= 60 || climateMode === 'heavy_rain';
    if (highRain) {
      for (const it of selectedItems) {
        const mat = it.material.toLowerCase();
        if (mat.includes('suede') || mat.includes('da lộn')) {
          warnings.push(`"${it.name}" chất da lộn dễ hư khi mưa (${Math.round(weather.maxRainProbPct)}%)`);
        } else if (it.hemClearance === 'floor_drag') {
          warnings.push(`"${it.name}" gấu dài dễ bắn bẩn khi mưa`);
        } else if (it.category === 'shoes' && !it.waterSafe) {
          warnings.push(`Giày "${it.name}" không chống nước`);
        }
      }
    }
    if (climateMode === 'extreme_heat' || weather.tempMaxC >= 35) {
      for (const it of selectedItems) {
        if (it.warmthLevel >= 4) {
          warnings.push(`"${it.name}" hơi dày so với trời nóng ${Math.round(weather.tempMaxC)}°C`);
        }
      }
    }
    if (warnings.length > 0) {
      return { ok: false as const, message: warnings[0], extraCount: warnings.length - 1 };
    }
    return {
      ok: true as const,
      message: `Hợp thời tiết hôm nay (${Math.round(weather.tempMaxC)}°C · mưa ${Math.round(weather.maxRainProbPct)}%)`,
      extraCount: 0
    };
  }, [selectedItems, briefingQuery.data?.weather, briefingQuery.data?.climate.mode]);

  const handleWearSelectedOutfit = () => {
    if (selectedItems.length === 0) return;
    wearOutfitMutation.mutate(
      { itemIds: selectedItems.map((it) => it.id), source: 'manual' },
      {
        onSuccess: () => {
          setPickMode(false);
          setSelectedIds([]);
        }
      }
    );
  };

  const openEditDialog = (item: WardrobeItem) => {
    setOpenMenuId(null);
    setEditingItem(item);
    setEditName(item.name);
    setEditCategory(item.category);
    setEditColor(item.colorPrimary);
    setEditMaterial(item.material);
    setEditWaterSafe(item.waterSafe);
    setEditHem(item.hemClearance);
    setEditModes(item.climateModes.length > 0 ? item.climateModes : ['dry_warm']);
  };

  const toggleEditMode = (mode: DaNangClimateMode) => {
    setEditModes((prev) =>
      prev.includes(mode)
        ? prev.length > 1
          ? prev.filter((m) => m !== mode)
          : prev
        : [...prev, mode]
    );
  };

  const handleReplacePhoto = async (file: File) => {
    if (!editingItem) return;
    if (!file.type.startsWith('image/')) {
      toast.error('Hãy chọn một file ảnh (JPG, PNG, WebP).');
      return;
    }
    setReplacingPhoto(true);
    try {
      const webp = await compressCoverImage(file);
      const fd = new FormData();
      fd.append('image', webp, 'garment.webp');
      fd.append('bgRemoved', '0');
      const res = await api.replaceWardrobeItemImage(editingItem.id, fd);
      setEditingItem((prev) =>
        prev
          ? { ...prev, imageUrl: res.imageUrl, imageFileId: res.imageFileId, bgRemoved: false }
          : prev
      );
      void queryClient.invalidateQueries({ queryKey: ['wardrobe'] });
      void queryClient.invalidateQueries({ queryKey: ['briefing'] });
      toast.success('Đã đổi ảnh thật cho món đồ.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không đổi được ảnh món đồ.');
    } finally {
      setReplacingPhoto(false);
    }
  };

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingItem) return;
    if (!editName.trim()) {
      toast.error('Tên món đồ không được để trống.');
      return;
    }
    updateMutation.mutate(
      {
        id: editingItem.id,
        payload: {
          name: editName.trim(),
          category: editCategory,
          colorPrimary: editColor.trim() || editingItem.colorPrimary,
          material: editMaterial,
          waterSafe: editWaterSafe,
          hemClearance: editHem,
          climateModes: editModes
        }
      },
      {
        onSuccess: () => setEditingItem(null)
      }
    );
  };

  const stats = useMemo(() => {
    const total = items.length;
    const clean = items.filter((item) => item.isCleanToday).length;
    const washing = total - clean;
    const demoCount = items.filter((item) => isStarterDemoItem(item)).length;
    return { clean, washing, total, demoCount };
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = normalizeVietnameseSearch(searchQuery);
    const list = items.filter((item) => {
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      if (cleanOnly && !item.isCleanToday) return false;
      if (rainOnly) {
        const rainOk =
          item.waterSafe ||
          (item.climateModes.includes('heavy_rain') && item.hemClearance !== 'floor_drag');
        if (!rainOk) return false;
      }
      if (q) {
        const matLabel = MATERIAL_LABELS[item.material] ?? item.material;
        const catLabel = CATEGORY_LABELS[item.category] ?? item.category;
        const haystack = normalizeVietnameseSearch(
          `${item.name} ${item.colorPrimary} ${matLabel} ${catLabel}`
        );
        if (!haystack.includes(q)) return false;
      }
      return true;
    });

    const sorted = [...list];
    if (sortBy === 'least_worn') {
      sorted.sort((a, b) => a.wearCount - b.wearCount || b.createdAt.localeCompare(a.createdAt));
    } else if (sortBy === 'washing_first') {
      sorted.sort(
        (a, b) =>
          Number(a.isCleanToday) - Number(b.isCleanToday) ||
          a.wearCount - b.wearCount
      );
    } else {
      sorted.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    }
    return sorted;
  }, [items, categoryFilter, cleanOnly, rainOnly, searchQuery, sortBy]);

  const hasActiveFilter =
    categoryFilter !== 'all' || cleanOnly || rainOnly || searchQuery.trim().length > 0;

  const resetAllFilters = () => {
    setCategoryFilter('all');
    setCleanOnly(false);
    setRainOnly(false);
    setSearchQuery('');
  };

  const handleConfirmDelete = () => {
    if (!pendingDelete) return;
    const targetId = pendingDelete.id;
    setPendingDelete(null);
    setEditingItem((cur) => (cur?.id === targetId ? null : cur));
    setSelectedIds((prev) => prev.filter((id) => id !== targetId));
    deleteMutation.mutate(targetId);
  };

  return (
    <Tabs
      value={activeView}
      onValueChange={(val) => changeView(val as WardrobeView)}
      className="space-y-5"
    >
      <PageHeader
        title="Tủ đồ"
        meta={
          stats.total > 0 ? (
            <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-mono tabular-nums text-ink-muted">
              <span className="text-status-success-fg font-medium">{stats.clean} sạch</span>
              <span>·</span>
              <span>{stats.washing} đang giặt</span>
              <span>·</span>
              <span>{stats.total} món</span>
            </span>
          ) : undefined
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {stats.demoCount > 0 && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={clearDemoMutation.isPending}
                onClick={() => setClearDemoConfirmOpen(true)}
                className="text-ink-secondary hover:text-status-danger-fg"
              >
                <Trash2 className="size-3.5" aria-hidden="true" />
                <span>Xoá {stats.demoCount} đồ mẫu</span>
              </Button>
            )}
            <Button
              type="button"
              size="sm"
              variant={pickMode ? 'secondary' : 'outline'}
              disabled={!pickMode && stats.clean === 0}
              onClick={togglePickMode}
              className={cn(
                pickMode && 'border-accent bg-accent-soft text-accent-soft-fg hover:bg-accent-soft'
              )}
            >
              {pickMode ? (
                <X className="size-4" aria-hidden="true" />
              ) : (
                <Layers className="size-4" aria-hidden="true" />
              )}
              <span>{pickMode ? 'Đóng phối bộ' : 'Phối bộ hôm nay'}</span>
            </Button>
            <Button type="button" size="sm" onClick={() => setAddSheetOpen(true)}>
              <Plus className="size-4" aria-hidden="true" />
              <span>Thêm món đồ</span>
            </Button>
          </div>
        }
      >
        <TabsList className="w-full sm:w-fit grid grid-cols-2 sm:inline-flex">
          <TabsTrigger
            value="closet"
            className="h-auto min-h-10 sm:min-h-9 px-3 py-1.5 text-xs sm:text-sm gap-1.5"
          >
            <Shirt className="size-3.5 shrink-0" aria-hidden="true" />
            <span>Tủ đồ</span>
            <span className="font-mono text-xs tabular-nums text-ink-muted">
              ({stats.total})
            </span>
          </TabsTrigger>
          <TabsTrigger
            value="gaps"
            className="h-auto min-h-10 sm:min-h-9 px-3 py-1.5 text-xs sm:text-sm gap-1.5"
          >
            <BarChart3 className="size-3.5 shrink-0" aria-hidden="true" />
            <span>Phân tích &amp; Xu hướng</span>
          </TabsTrigger>
        </TabsList>
      </PageHeader>

        <TabsContent value="gaps" className="mt-0">
          <WardrobeGapsAndPreBuySection
            initialCheckName={initialCheckName}
            onConsumeInitialCheckName={handleConsumeInitialCheckName}
          />
        </TabsContent>

        <TabsContent value="closet" className="mt-0 space-y-5">
          {/* Manual Outfit Builder Guide Strip */}
          {pickMode && (
            <div className="rounded-[var(--radius-lg)] border border-accent/40 bg-accent-soft/45 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-accent-soft-fg">
              <p className="font-medium">
                Chạm vào từng món đồ sạch bên dưới để ghép set mặc hôm nay.
              </p>
              <span className="font-mono tabular-nums font-semibold">
                Đã chọn: {selectedItems.length} món
              </span>
            </div>
          )}

          {/* Filter Bar */}
          {items.length > 0 && (
            <section aria-label="Bộ lọc tủ đồ" className="space-y-3">
              {/* Mobile-scrollable category strip */}
              <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                <Tabs
                  value={categoryFilter}
                  onValueChange={(val) => setCategoryFilter(val as CategoryFilter)}
                  className="min-w-0"
                >
                  <TabsList className="scroll-fade-x scrollbar-none h-auto group-data-[orientation=horizontal]/tabs:h-auto w-full sm:w-fit flex-nowrap overflow-x-auto justify-start gap-1 p-1 bg-surface-2">
                    {CATEGORY_TABS.map((tab) => (
                      <TabsTrigger
                        key={tab.value}
                        value={tab.value}
                        className="flex-none shrink-0 whitespace-nowrap h-auto min-h-11 sm:min-h-8 px-2.5 sm:px-3 py-1.5 text-xs sm:text-sm"
                      >
                        {tab.label}
                      </TabsTrigger>
                    ))}
                  </TabsList>
                </Tabs>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    aria-pressed={rainOnly}
                    onClick={() => setRainOnly((v) => !v)}
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-[var(--radius-md)] border px-3 min-h-10 sm:min-h-8 text-xs font-medium transition-colors cursor-pointer',
                      rainOnly
                        ? 'border-accent bg-accent-soft text-accent-soft-fg'
                        : 'border-border bg-surface text-ink-secondary hover:text-ink'
                    )}
                  >
                    <CloudRain className="size-3.5 shrink-0" aria-hidden="true" />
                    <span>Đi mưa hôm nay</span>
                  </button>

                  <label
                    htmlFor="wardrobe-clean-only"
                    className="inline-flex items-center gap-2 rounded-[var(--radius-md)] border border-border bg-surface px-3 text-xs font-medium text-ink-secondary cursor-pointer shrink-0 min-h-10 sm:min-h-8"
                  >
                    <span>Chỉ đồ sạch</span>
                    <Switch
                      id="wardrobe-clean-only"
                      checked={cleanOnly}
                      onCheckedChange={(checked) => setCleanOnly(Boolean(checked))}
                    />
                  </label>
                </div>
              </div>

              {/* Search + Sort Row */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
                <div className="relative flex-1 sm:max-w-xs">
                  <Label htmlFor="wardrobe-search" className="sr-only">
                    Tìm món đồ trong tủ
                  </Label>
                  <Search
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 size-3.5 text-ink-muted"
                    aria-hidden="true"
                  />
                  <Input
                    id="wardrobe-search"
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Tìm tên, màu, chất liệu…"
                    className="min-h-10 sm:min-h-8 pl-8 pr-8 text-sm sm:text-xs bg-surface"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label="Xoá từ khoá tìm tủ đồ"
                      className="absolute right-0.5 top-1/2 -translate-y-1/2 flex min-h-10 min-w-10 sm:min-h-7 sm:min-w-7 items-center justify-center rounded text-ink-muted hover:text-ink cursor-pointer"
                    >
                      <X className="size-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-2 sm:w-48">
                  <Label htmlFor="wardrobe-sort" className="sr-only">
                    Sắp xếp tủ đồ
                  </Label>
                  <Select
                    id="wardrobe-sort"
                    selectSize="sm"
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as WardrobeSort)}
                  >
                    <option value="least_worn">Mặc ít nhất</option>
                    <option value="washing_first">Đang giặt trước</option>
                    <option value="newest">Mới nhất</option>
                  </Select>
                </div>
              </div>
            </section>
          )}

          {/* Main Content Area: Loading / Error / Empty / Grid */}
          {isLoading ? (
            <section
              aria-label="Đang tải tủ đồ"
              className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4"
            >
              {Array.from({ length: 8 }).map((_, idx) => (
                <Card key={idx} className="p-0 gap-0 rounded-[8px] shadow-none overflow-hidden">
                  <Skeleton className="aspect-[4/5] w-full rounded-none" />
                  <div className="p-3 space-y-2">
                    <Skeleton className="h-4 w-4/5" />
                    <Skeleton className="h-3 w-3/5" />
                    <div className="pt-2 border-t border-border flex items-center justify-between">
                      <Skeleton className="h-3.5 w-16" />
                      <Skeleton className="size-7 rounded-[6px]" />
                    </div>
                  </div>
                </Card>
              ))}
            </section>
          ) : isError ? (
            <ErrorState
              title="Không tải được danh sách tủ đồ"
              description={
                error instanceof Error
                  ? error.message
                  : 'Kết nối tạm gián đoạn. Vui lòng thử lại.'
              }
              onRetry={() => void refetch()}
            />
          ) : items.length === 0 ? (
            <EmptyState
              icon={<Shirt className="size-6" />}
              title="Tủ đồ đang trống"
              description="Nạp 10 món mẫu để trải nghiệm phối đồ theo thời tiết Đà Nẵng hoặc thêm từng món."
              action={
                <>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={seedMutation.isPending}
                    onClick={() => seedMutation.mutate()}
                    className="min-h-10"
                  >
                    {seedMutation.isPending && (
                      <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                    )}
                    <span>Nạp 10 món mẫu</span>
                  </Button>
                  <Button
                    type="button"
                    onClick={() => setAddSheetOpen(true)}
                    className="min-h-10"
                  >
                    <Plus className="size-4" aria-hidden="true" />
                    <span>Thêm món đầu tiên</span>
                  </Button>
                </>
              }
            />
          ) : filteredItems.length === 0 ? (
            <EmptyState
              compact
              icon={<Shirt className="size-5" />}
              title="Không có món đồ nào khớp bộ lọc"
              action={
                hasActiveFilter ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={resetAllFilters}
                    className="min-h-10 sm:min-h-8"
                  >
                    Hiển thị tất cả
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <section
              aria-label="Danh sách trang phục"
              className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4"
            >
              {filteredItems.map((item) => {
                const materialLabel = MATERIAL_LABELS[item.material] ?? item.material;
                const climateChips = getClimateChips(item);
                const isSelected = selectedIds.includes(item.id);
                const isDisabledPick = pickMode && !item.isCleanToday;

                return (
                  <Card
                    key={item.id}
                    className={cn(
                      'min-w-0 p-0 gap-0 rounded-[8px] shadow-none border border-border bg-surface hover:border-border-strong flex flex-col overflow-hidden transition-[border-color,opacity] duration-150',
                      isSelected && 'ring-2 ring-accent border-accent',
                      isDisabledPick && 'opacity-60'
                    )}
                  >
                    {/* Lookbook 4:5 Visual Frame */}
                    <div className="relative aspect-[4/5] w-full bg-surface-2 border-b border-border overflow-hidden">
                      {pickMode ? (
                        <button
                          type="button"
                          disabled={isDisabledPick}
                          aria-pressed={isSelected}
                          aria-label={`${isSelected ? 'Bỏ chọn' : 'Chọn'} ${item.name} vào set hôm nay`}
                          onClick={() => toggleSelectedGarment(item)}
                          className="size-full flex items-center justify-center cursor-pointer disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent"
                        >
                          <GarmentVisual item={item} size="card" />
                        </button>
                      ) : (
                        <div className="size-full flex items-center justify-center">
                          <GarmentVisual item={item} size="card" />
                        </div>
                      )}

                      {!item.isCleanToday && (
                        <Badge className="pointer-events-none absolute top-2 left-2 rounded-[4px] bg-status-warning-soft text-status-warning-fg border border-status-warning/35 text-[11px] font-medium px-1.5 py-0.5">
                          Đang giặt
                        </Badge>
                      )}

                      {pickMode && item.isCleanToday ? (
                        <span
                          aria-hidden="true"
                          className={cn(
                            'pointer-events-none absolute top-2 right-2 size-7 rounded-full border flex items-center justify-center transition-colors',
                            isSelected
                              ? 'border-accent bg-accent text-accent-fg'
                              : 'border-border-strong bg-surface/95 text-transparent'
                          )}
                        >
                          <Check className="size-4" />
                        </span>
                      ) : (
                        item.waterSafe && (
                          <span
                            className="pointer-events-none absolute top-2 right-2 inline-flex items-center gap-1 rounded-[4px] border border-border bg-surface/95 px-1.5 py-0.5 text-[11px] font-medium text-ink"
                            title="Chịu nước / phù hợp đi mưa"
                          >
                            <Droplets className="size-3 text-accent shrink-0" aria-hidden="true" />
                            <span className="hidden sm:inline">Chịu nước</span>
                          </span>
                        )
                      )}
                    </div>

                    <div className="p-3 flex-1 flex flex-col justify-between gap-2.5 min-w-0">
                      <div className="space-y-1.5 min-w-0">
                        <div className="min-w-0">
                          <h2 className="text-sm font-semibold text-ink leading-snug line-clamp-2">
                            {item.name}
                          </h2>
                          <p className="text-xs text-ink-secondary truncate mt-0.5">
                            {CATEGORY_LABELS[item.category]} · {item.colorPrimary} · {materialLabel}
                          </p>
                        </div>

                        {/* Restrained Climate Spec Line */}
                        {(climateChips.length > 0 || item.hemClearance === 'floor_drag') && (
                          <div className="flex flex-wrap items-center gap-1 pt-0.5">
                            {climateChips.map((chip) => (
                              <span
                                key={chip.key}
                                className="inline-flex items-center gap-1 rounded-[4px] border border-border bg-surface-2/60 px-1.5 py-0.5 text-[11px] font-medium text-ink-secondary leading-none"
                              >
                                {chip.icon === 'rain' ? (
                                  <CloudRain className="size-2.5 shrink-0" aria-hidden="true" />
                                ) : chip.icon === 'heat' ? (
                                  <Sun className="size-2.5 shrink-0" aria-hidden="true" />
                                ) : (
                                  <Wind className="size-2.5 shrink-0" aria-hidden="true" />
                                )}
                                <span>{chip.label}</span>
                              </span>
                            ))}
                            {item.hemClearance === 'floor_drag' && (
                              <span className="inline-flex items-center rounded-[4px] border border-status-warning/35 bg-status-warning-soft px-1.5 py-0.5 text-[11px] text-status-warning-fg leading-none">
                                Gấu dài · kỵ mưa
                              </span>
                            )}
                          </div>
                        )}

                        {!item.isCleanToday && !pickMode && (
                          <div className="rounded-[var(--radius-md)] border border-status-warning/30 bg-status-warning-soft px-2.5 py-2 space-y-1.5">
                            <p className="text-xs font-medium text-status-warning-fg font-mono tabular-nums">
                              Giặt đến{' '}
                              {item.washUntilDateVn ? formatDdMmVn(item.washUntilDateVn) : '—'}
                            </p>
                            <Button
                              type="button"
                              variant="outline"
                              size="xs"
                              disabled={markCleanMutation.isPending}
                              onClick={() => markCleanMutation.mutate(item.id)}
                              className="w-full bg-surface text-ink border-border-strong min-h-10 sm:min-h-8"
                            >
                              <RotateCcw className="size-3" aria-hidden="true" />
                              <span>Giặt xong sớm</span>
                            </Button>
                          </div>
                        )}
                      </div>

                      <div className="pt-2 border-t border-border flex items-center justify-between gap-1.5">
                        <span className="text-xs font-mono tabular-nums text-ink-muted whitespace-nowrap">
                          <span className="hidden sm:inline">Mặc </span>
                          {item.wearCount} lần
                        </span>

                        {pickMode ? (
                          <Button
                            type="button"
                            size="xs"
                            variant={isSelected ? 'default' : 'outline'}
                            disabled={isDisabledPick}
                            onClick={() => toggleSelectedGarment(item)}
                            className="min-h-10 sm:min-h-7 px-2.5 text-xs"
                          >
                            {isSelected ? 'Đã chọn' : 'Chọn'}
                          </Button>
                        ) : (
                          <Popover
                            open={openMenuId === item.id}
                            onOpenChange={(open) => setOpenMenuId(open ? item.id : null)}
                          >
                            <PopoverTrigger
                              render={
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon-sm"
                                  aria-label={`Tuỳ chọn: ${item.name}`}
                                  className="min-h-11 min-w-11 sm:min-h-8 sm:min-w-8 text-ink-muted hover:text-ink hover:bg-surface-2"
                                >
                                  <MoreHorizontal className="size-4" aria-hidden="true" />
                                </Button>
                              }
                            />
                            <PopoverContent align="end" className="w-44 space-y-1 p-1.5">
                              <button
                                type="button"
                                className={MENU_ITEM}
                                onClick={() => openEditDialog(item)}
                              >
                                <Pencil className="size-3.5 text-ink-muted shrink-0" aria-hidden="true" />
                                <span>Sửa món đồ</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenMenuId(null);
                                  setPendingDelete(item);
                                }}
                                className="flex min-h-10 sm:min-h-8 w-full cursor-pointer items-center gap-2 rounded-md px-2.5 text-left text-xs font-medium text-status-danger-fg hover:bg-status-danger-soft"
                              >
                                <Trash2 className="size-3.5 shrink-0" aria-hidden="true" />
                                <span>Xoá món đồ</span>
                              </button>
                            </PopoverContent>
                          </Popover>
                        )}
                      </div>
                    </div>
                  </Card>
                );
              })}
            </section>
          )}

          {/* Sticky Visual Flat-Lay Outfit Tray with Live Weather Check */}
          {pickMode && (
            <div
              role="region"
              aria-label="Khay phối đồ trực quan hôm nay"
              className="sticky bottom-[calc(5.25rem+env(safe-area-inset-bottom))] md:bottom-4 z-40 glass-panel rounded-xl border border-accent/45 p-3.5 space-y-3"
            >
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-semibold text-ink">
                      {selectedItems.length > 0
                        ? `Khay phối bộ · ${selectedItems.length} món`
                        : 'Chọn ít nhất 1 món đồ sạch'}
                    </p>
                    {outfitWeatherCheck && (
                      <span
                        className={cn(
                          'inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-medium',
                          outfitWeatherCheck.ok
                            ? 'bg-status-success-soft text-status-success-fg border-status-success/35'
                            : 'bg-status-warning-soft text-status-warning-fg border-status-warning/40'
                        )}
                      >
                        {outfitWeatherCheck.ok ? (
                          <ShieldCheck className="size-3.5 shrink-0" aria-hidden="true" />
                        ) : (
                          <AlertTriangle className="size-3.5 shrink-0" aria-hidden="true" />
                        )}
                        <span className="truncate max-w-[280px] sm:max-w-[360px]">
                          {outfitWeatherCheck.message}
                          {outfitWeatherCheck.extraCount > 0
                            ? ` (+${outfitWeatherCheck.extraCount})`
                            : ''}
                        </span>
                      </span>
                    )}
                  </div>
                  {selectedItems.length === 0 && (
                    <p className="text-xs text-ink-muted">
                      Chạm vào áo, quần, giày sạch bên dưới để ghép flat-lay và kiểm tra thời tiết.
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {selectedItems.length > 0 && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setSelectedIds([])}
                      className="min-h-10 sm:min-h-9"
                    >
                      Bỏ hết
                    </Button>
                  )}
                  <Button
                    type="button"
                    disabled={selectedItems.length === 0 || wearOutfitMutation.isPending}
                    onClick={handleWearSelectedOutfit}
                    className="flex-1 sm:flex-none min-h-10 sm:min-h-9"
                  >
                    {wearOutfitMutation.isPending ? (
                      <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Check className="size-4" aria-hidden="true" />
                    )}
                    <span>Mặc bộ này</span>
                  </Button>
                </div>
              </div>

              {selectedItems.length > 0 && (
                <div className="flex items-center gap-2 overflow-x-auto pb-0.5 scrollbar-none">
                  {selectedItems.map((it) => (
                    <div
                      key={it.id}
                      className="relative flex items-center gap-2 rounded-lg border border-border bg-surface/90 p-1.5 pr-7 shrink-0 max-w-[190px]"
                    >
                      <div className="size-10 rounded-sm bg-surface-2 overflow-hidden flex items-center justify-center ring-1 ring-inset ring-black/8 dark:ring-white/10 shrink-0">
                        <GarmentVisual item={it} size="thumb" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-ink truncate">{it.name}</p>
                        <p className="text-[11px] text-ink-muted truncate">
                          {CATEGORY_LABELS[it.category]}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedIds((prev) => prev.filter((id) => id !== it.id))
                        }
                        aria-label={`Bỏ chọn ${it.name}`}
                        title="Bỏ khỏi khay"
                        className="absolute top-1 right-1 size-5 rounded-sm inline-flex items-center justify-center text-ink-muted hover:text-status-danger-fg hover:bg-status-danger-soft cursor-pointer transition-colors"
                      >
                        <X className="size-3" aria-hidden="true" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </TabsContent>

      {/* Add Item Sheet */}
      <AddWardrobeItemSheet
        open={addSheetOpen}
        onOpenChange={(open) => {
          setAddSheetOpen(open);
          if (!open) setPendingImportUrl(null);
        }}
        initialImportUrl={pendingImportUrl}
      />

      {/* Edit Wardrobe Item Dialog */}
      <Dialog
        open={editingItem !== null}
        onOpenChange={(open) => {
          if (!open) setEditingItem(null);
        }}
      >
        <DialogContent className="bg-surface border border-border sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-display text-lg text-ink">Sửa món đồ</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSaveEdit} className="space-y-3.5">
            {editingItem && (
              <div className="flex items-center gap-3 rounded-[8px] border border-border bg-bg p-2.5">
                <div className="w-14 aspect-[4/5] shrink-0 rounded-[6px] border border-border bg-surface-2 overflow-hidden flex items-center justify-center">
                  <GarmentVisual item={editingItem} size="thumb" />
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="text-xs font-medium text-ink">
                    {isStarterDemoItem(editingItem)
                      ? 'Ảnh studio mẫu khởi đầu'
                      : parseSwatchHex(editingItem.imageFileId)
                        ? 'Đang hiển thị thẻ màu vải'
                        : 'Ảnh hiện tại của món đồ'}
                  </p>
                  <p className="text-xs text-ink-muted">
                    Chọn ảnh thật từ máy để thay thế bất kỳ lúc nào.
                  </p>
                </div>
                <input
                  ref={replacePhotoInputRef}
                  type="file"
                  accept="image/*"
                  tabIndex={-1}
                  aria-hidden="true"
                  className="sr-only"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (f) void handleReplacePhoto(f);
                  }}
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={replacingPhoto}
                  onClick={() => replacePhotoInputRef.current?.click()}
                  className="shrink-0 min-h-9"
                >
                  {replacingPhoto ? (
                    <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Camera className="size-3.5" aria-hidden="true" />
                  )}
                  <span>Đổi ảnh</span>
                </Button>
              </div>
            )}

            <div className="space-y-1">
              <Label htmlFor="edit-wardrobe-name" className="text-xs">
                Tên món đồ
              </Label>
              <Input
                id="edit-wardrobe-name"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                maxLength={120}
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <Label htmlFor="edit-wardrobe-cat" className="text-xs">
                  Phân loại
                </Label>
                <Select
                  id="edit-wardrobe-cat"
                  value={editCategory}
                  onChange={(e) => setEditCategory(e.target.value as WardrobeCategory)}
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
                <Label htmlFor="edit-wardrobe-color" className="text-xs">
                  Màu chính
                </Label>
                <Input
                  id="edit-wardrobe-color"
                  value={editColor}
                  onChange={(e) => setEditColor(e.target.value)}
                  maxLength={40}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <Label htmlFor="edit-wardrobe-mat" className="text-xs">
                  Chất liệu
                </Label>
                <Select
                  id="edit-wardrobe-mat"
                  value={editMaterial}
                  onChange={(e) => setEditMaterial(e.target.value)}
                >
                  <option value="cotton">Cotton</option>
                  <option value="linen">Linen</option>
                  <option value="synthetic">Thể thao</option>
                  <option value="waterproof">Trượt nước</option>
                  <option value="leather">Da trơn</option>
                  <option value="suede">Da lộn</option>
                  <option value="denim">Denim / Jean</option>
                  <option value="knit">Len / Dệt kim</option>
                </Select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="edit-wardrobe-hem" className="text-xs">
                  Độ cao gấu
                </Label>
                <Select
                  id="edit-wardrobe-hem"
                  value={editHem}
                  onChange={(e) => setEditHem(e.target.value as 'high' | 'normal' | 'floor_drag')}
                >
                  <option value="normal">Vừa gọn</option>
                  <option value="high">Cao / ngắn</option>
                  <option value="floor_drag">Dài quét đất (kỵ mưa)</option>
                </Select>
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="text-xs font-medium text-ink">Thời tiết phù hợp</span>
              <div className="flex flex-wrap gap-1.5">
                {(
                  ['heavy_rain', 'extreme_heat', 'cool_humid', 'dry_warm'] as DaNangClimateMode[]
                ).map((mode) => {
                  const active = editModes.includes(mode);
                  return (
                    <button
                      key={mode}
                      type="button"
                      aria-pressed={active}
                      onClick={() => toggleEditMode(mode)}
                      className={cn(
                        'px-3 min-h-10 sm:min-h-8 rounded-md border text-xs font-medium cursor-pointer transition-colors',
                        active
                          ? 'border-accent bg-accent-soft text-accent-soft-fg'
                          : 'border-border bg-bg text-ink-secondary hover:text-ink'
                      )}
                    >
                      {CLIMATE_LABELS[mode]}
                    </button>
                  );
                })}
              </div>
            </div>

            <label className="flex items-center justify-between rounded-md border border-border bg-bg px-3 py-2 cursor-pointer min-h-11 sm:min-h-10">
              <span className="text-xs text-ink">Chịu nước / đi mưa</span>
              <Switch
                checked={editWaterSafe}
                onCheckedChange={(v) => setEditWaterSafe(Boolean(v))}
              />
            </label>

            <DialogFooter className="flex-row items-center justify-between gap-2">
              {editingItem && (
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => setPendingDelete(editingItem)}
                  className="mr-auto text-status-danger-fg hover:bg-status-danger-soft hover:text-status-danger-fg min-h-10 sm:min-h-9"
                >
                  <Trash2 className="size-4" aria-hidden="true" />
                  <span>Xoá</span>
                </Button>
              )}
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setEditingItem(null)}
                  className="min-h-10 sm:min-h-9"
                >
                  Huỷ
                </Button>
                <Button
                  type="submit"
                  disabled={updateMutation.isPending}
                  className="min-h-10 sm:min-h-9"
                >
                  {updateMutation.isPending ? 'Đang lưu…' : 'Lưu thay đổi'}
                </Button>
              </div>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Clear Starter Demo Items Confirmation Dialog */}
      <Dialog open={clearDemoConfirmOpen} onOpenChange={setClearDemoConfirmOpen}>
        <DialogContent className="bg-surface border border-border">
          <DialogHeader>
            <DialogTitle className="font-display text-lg text-ink">
              Xoá {stats.demoCount} món đồ mẫu?
            </DialogTitle>
            <DialogDescription className="text-ink-secondary">
              Chỉ các món mẫu khởi đầu chưa đổi ảnh thật sẽ bị xoá. Mọi món đồ bạn tự thêm hoặc đã thay ảnh thật đều được giữ nguyên.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="bg-surface-2/60 border-border">
            <Button
              type="button"
              variant="outline"
              onClick={() => setClearDemoConfirmOpen(false)}
              className="min-h-10 sm:min-h-9"
            >
              Huỷ
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={clearDemoMutation.isPending}
              onClick={() => {
                clearDemoMutation.mutate(undefined, {
                  onSuccess: () => setClearDemoConfirmOpen(false)
                });
              }}
              className="min-h-10 sm:min-h-9"
            >
              {clearDemoMutation.isPending ? 'Đang xoá…' : `Xoá ${stats.demoCount} món mẫu`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Safe Delete Confirmation Dialog */}
      <Dialog
        open={pendingDelete !== null}
        onOpenChange={(open) => {
          if (!open) setPendingDelete(null);
        }}
      >
        <DialogContent className="bg-surface border border-border">
          <DialogHeader>
            <DialogTitle className="font-display text-lg text-ink">
              Xoá món đồ khỏi tủ?
            </DialogTitle>
            <DialogDescription className="text-ink-secondary">
              Món <strong className="text-ink">{pendingDelete?.name}</strong> và ảnh đi kèm sẽ bị
              xoá vĩnh viễn.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="bg-surface-2/60 border-border">
            <Button
              type="button"
              variant="outline"
              onClick={() => setPendingDelete(null)}
              className="min-h-10 sm:min-h-9"
            >
              Huỷ
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={deleteMutation.isPending}
              onClick={handleConfirmDelete}
              className="min-h-10 sm:min-h-9"
            >
              Xoá món đồ
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Tabs>
  );
}
