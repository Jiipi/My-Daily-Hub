import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  BarChart3,
  Camera,
  Droplets,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Shirt,
  Trash2
} from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { compressCoverImage } from '@/lib/image-pipeline';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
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
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { formatDdMmVn } from '../../../shared/date-vn';
import type { DaNangClimateMode, WardrobeCategory, WardrobeItem } from '../../../shared/types';
import { AddWardrobeItemSheet } from './AddWardrobeItemSheet';
import { WardrobeGapsAndPreBuySection } from './WardrobeInsightsSection';
import {
  useDeleteWardrobeItem,
  useMarkItemCleanEarly,
  useSeedStarterWardrobe,
  useUpdateWardrobeItem,
  useWardrobeItems
} from './queries';

type CategoryFilter = 'all' | WardrobeCategory;
type WardrobeView = 'closet' | 'gaps';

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

export function WardrobePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const { items, isLoading, isError, error, refetch } = useWardrobeItems();
  const seedMutation = useSeedStarterWardrobe();
  const markCleanMutation = useMarkItemCleanEarly();
  const updateMutation = useUpdateWardrobeItem();
  const deleteMutation = useDeleteWardrobeItem();
  const replacePhotoInputRef = useRef<HTMLInputElement | null>(null);
  const [replacingPhoto, setReplacingPhoto] = useState(false);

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
  const [addSheetOpen, setAddSheetOpen] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<WardrobeItem | null>(null);
  const [editingItem, setEditingItem] = useState<WardrobeItem | null>(null);
  const [editName, setEditName] = useState('');
  const [editCategory, setEditCategory] = useState<WardrobeCategory>('top');
  const [editColor, setEditColor] = useState('');
  const [editMaterial, setEditMaterial] = useState('cotton');
  const [editWaterSafe, setEditWaterSafe] = useState(false);
  const [editHem, setEditHem] = useState<'high' | 'normal' | 'floor_drag'>('normal');
  const [editModes, setEditModes] = useState<DaNangClimateMode[]>(['dry_warm']);

  const openEditDialog = (item: WardrobeItem) => {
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
      setEditingItem((prev) => (prev ? { ...prev, imageUrl: res.imageUrl } : prev));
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
    return { clean, washing, total };
  }, [items]);

  const filteredItems = useMemo(() => {
    return items.filter((item) => {
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      if (cleanOnly && !item.isCleanToday) return false;
      return true;
    });
  }, [items, categoryFilter, cleanOnly]);

  const handleConfirmDelete = () => {
    if (!pendingDelete) return;
    const targetId = pendingDelete.id;
    setPendingDelete(null);
    deleteMutation.mutate(targetId);
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <section className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between border-b border-border pb-5">
        <div className="min-w-0 space-y-1.5">
          <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-ink">
            Tủ đồ
          </h1>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink-secondary">
            <span className="font-mono tabular-nums text-status-success-fg font-medium">
              {stats.clean} sạch
            </span>
            <span className="text-ink-muted">/</span>
            <span className="font-mono tabular-nums text-status-warning-fg font-medium">
              {stats.washing} đang giặt
            </span>
            <span className="text-ink-muted">/</span>
            <span className="font-mono tabular-nums text-ink font-medium">
              {stats.total} tổng
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Button
            type="button"
            variant={activeView === 'gaps' ? 'secondary' : 'outline'}
            onClick={() => changeView(activeView === 'gaps' ? 'closet' : 'gaps')}
            className="min-h-10"
          >
            <BarChart3 className="size-4" aria-hidden="true" />
            <span>{activeView === 'gaps' ? 'Quay lại tủ đồ' : 'Phân tích'}</span>
          </Button>
          <Button
            type="button"
            onClick={() => setAddSheetOpen(true)}
            className="min-h-10"
          >
            <Plus className="size-4" aria-hidden="true" />
            <span>Thêm món đồ</span>
          </Button>
        </div>
      </section>

      {activeView === 'gaps' ? (
        <WardrobeGapsAndPreBuySection
          initialCheckName={initialCheckName}
          onConsumeInitialCheckName={handleConsumeInitialCheckName}
        />
      ) : (
        <>
          {/* Filter Bar */}
          <section
            aria-label="Bộ lọc tủ đồ"
            className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between"
          >
            <Tabs
              value={categoryFilter}
              onValueChange={(val) => setCategoryFilter(val as CategoryFilter)}
              className="min-w-0"
            >
              <TabsList className="h-auto group-data-[orientation=horizontal]/tabs:h-auto w-full sm:w-fit flex-nowrap overflow-x-auto justify-start gap-1 p-1 bg-surface-2">
                {CATEGORY_TABS.map((tab) => (
                  <TabsTrigger
                    key={tab.value}
                    value={tab.value}
                    className="flex-none shrink-0 whitespace-nowrap h-auto min-h-8 px-2.5 sm:px-3 py-1.5 text-xs sm:text-sm"
                  >
                    {tab.label}
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>

            <label
              htmlFor="wardrobe-clean-only"
              className="inline-flex items-center justify-between sm:justify-start gap-2.5 rounded-[var(--radius-md)] border border-border bg-surface px-3 py-2 text-sm text-ink cursor-pointer shrink-0 min-h-10"
            >
              <span className="text-xs sm:text-sm font-medium text-ink-secondary">
                Chỉ xem đồ sạch
              </span>
              <Switch
                id="wardrobe-clean-only"
                checked={cleanOnly}
                onCheckedChange={(checked) => setCleanOnly(Boolean(checked))}
              />
            </label>
          </section>

          {/* Main Content Area: Loading / Error / Empty / Grid */}
          {isLoading ? (
            <section
              aria-label="Đang tải tủ đồ"
              className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4"
            >
              {Array.from({ length: 8 }).map((_, idx) => (
                <Card key={idx} className="p-0 gap-0 overflow-hidden">
                  <Skeleton className="aspect-square w-full rounded-none" />
                  <div className="p-3.5 space-y-2.5">
                    <Skeleton className="h-4 w-4/5" />
                    <Skeleton className="h-3 w-3/5" />
                    <div className="pt-2 border-t border-border flex items-center justify-between">
                      <Skeleton className="h-3.5 w-16" />
                      <Skeleton className="size-7 rounded-md" />
                    </div>
                  </div>
                </Card>
              ))}
            </section>
          ) : isError ? (
            <Card className="border-status-danger/35">
              <CardContent className="py-10 flex flex-col items-center text-center gap-3">
                <div className="size-11 rounded-[var(--radius-lg)] bg-status-danger-soft text-status-danger-fg flex items-center justify-center">
                  <AlertCircle className="size-5" aria-hidden="true" />
                </div>
                <div className="space-y-1 max-w-md">
                  <h2 className="text-base font-semibold text-ink">
                    Không tải được danh sách tủ đồ
                  </h2>
                  <p className="text-sm text-ink-muted">
                    {error instanceof Error
                      ? error.message
                      : 'Kết nối tạm gián đoạn. Vui lòng thử lại.'}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => void refetch()}
                  className="min-h-10"
                >
                  <RefreshCw className="size-4" aria-hidden="true" />
                  <span>Thử lại</span>
                </Button>
              </CardContent>
            </Card>
          ) : items.length === 0 ? (
            <Card>
              <CardContent className="py-12 flex flex-col items-center text-center gap-4">
                <div className="size-12 rounded-[var(--radius-lg)] bg-surface-2 border border-border flex items-center justify-center text-ink-muted">
                  <Shirt className="size-6" aria-hidden="true" />
                </div>
                <p className="text-sm text-ink-secondary max-w-md">
                  Tủ đồ đang trống. Nạp 10 món mẫu để dùng thử hoặc thêm từng món.
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2.5">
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
                </div>
              </CardContent>
            </Card>
          ) : filteredItems.length === 0 ? (
            <Card>
              <CardContent className="py-10 flex flex-col items-center text-center gap-3">
                <p className="text-sm text-ink-secondary">Không có món đồ nào khớp bộ lọc.</p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setCategoryFilter('all');
                    setCleanOnly(false);
                  }}
                >
                  Hiển thị tất cả
                </Button>
              </CardContent>
            </Card>
          ) : (
            <section
              aria-label="Danh sách trang phục"
              className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4"
            >
              {filteredItems.map((item) => {
                const materialLabel = MATERIAL_LABELS[item.material] ?? item.material;
                return (
                  <Card key={item.id} className="min-w-0 p-0 gap-0 flex flex-col overflow-hidden">
                    <div className="relative aspect-square w-full bg-surface-2 border-b border-border p-3 flex items-center justify-center overflow-hidden">
                      <img
                        src={item.imageUrl}
                        alt={item.name}
                        loading="lazy"
                        className="w-full h-full object-contain"
                      />

                      {!item.isCleanToday && (
                        <Badge className="absolute top-2 left-2 bg-status-warning-soft text-status-warning-fg border border-status-warning/30 text-[11px]">
                          Đang giặt
                        </Badge>
                      )}

                      {item.waterSafe && (
                        <Badge
                          className="absolute top-2 right-2 bg-ev-cobalt-bg text-ev-cobalt-fg border border-ev-cobalt-border text-[10px] px-1.5"
                          title="Chịu nước / phù hợp đi mưa"
                        >
                          <Droplets className="size-3" aria-hidden="true" />
                          <span className="hidden sm:inline">Chịu nước</span>
                        </Badge>
                      )}
                    </div>

                    <div className="p-3 sm:p-3.5 flex-1 flex flex-col justify-between gap-2.5 min-w-0">
                      <div className="space-y-2 min-w-0">
                        <div className="min-w-0">
                          <h2 className="text-sm font-semibold text-ink leading-snug line-clamp-2">
                            {item.name}
                          </h2>
                          <p className="text-xs text-ink-secondary truncate mt-0.5">
                            {CATEGORY_LABELS[item.category]} · {item.colorPrimary} · {materialLabel}
                          </p>
                        </div>

                        {item.hemClearance === 'floor_drag' && (
                          <span className="inline-flex items-center rounded-[var(--radius-sm)] border border-status-warning/30 bg-status-warning-soft px-1.5 py-0.5 text-[11px] text-status-warning-fg">
                            Gấu dài · kỵ mưa
                          </span>
                        )}

                        {!item.isCleanToday && (
                          <div className="rounded-[var(--radius-md)] border border-status-warning/30 bg-status-warning-soft px-2.5 py-2 space-y-1.5">
                            <p className="text-[11px] font-medium text-status-warning-fg font-mono tabular-nums">
                              Giặt đến{' '}
                              {item.washUntilDateVn ? formatDdMmVn(item.washUntilDateVn) : '—'}
                            </p>
                            <Button
                              type="button"
                              variant="outline"
                              size="xs"
                              disabled={markCleanMutation.isPending}
                              onClick={() => markCleanMutation.mutate(item.id)}
                              className="w-full bg-surface text-ink border-border-strong min-h-9 sm:min-h-8"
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
                        <div className="flex items-center gap-0.5">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            aria-label={`Sửa ${item.name}`}
                            onClick={() => openEditDialog(item)}
                            className="min-h-11 min-w-11 sm:min-h-8 sm:min-w-8 text-ink-muted hover:text-ink hover:bg-surface-2"
                          >
                            <Pencil className="size-3.5" aria-hidden="true" />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            aria-label={`Xoá ${item.name}`}
                            onClick={() => setPendingDelete(item)}
                            className="min-h-11 min-w-11 sm:min-h-8 sm:min-w-8 text-ink-muted hover:text-status-danger-fg hover:bg-status-danger-soft"
                          >
                            <Trash2 className="size-3.5" aria-hidden="true" />
                          </Button>
                        </div>
                      </div>
                    </div>
                  </Card>
                );
              })}
            </section>
          )}
        </>
      )}

      {/* Add Item Sheet */}
      <AddWardrobeItemSheet open={addSheetOpen} onOpenChange={setAddSheetOpen} />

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
              <div className="flex items-center gap-3 rounded-lg border border-border bg-bg p-2.5">
                <img
                  src={editingItem.imageUrl}
                  alt={editingItem.name}
                  className="size-16 shrink-0 rounded-md border border-border bg-surface-2 object-contain p-1"
                />
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="text-xs font-medium text-ink">
                    {editingItem.imageFileId.includes('seed-')
                      ? 'Đang dùng ảnh minh hoạ mẫu'
                      : 'Ảnh hiện tại của món đồ'}
                  </p>
                  <p className="text-[11px] text-ink-muted">
                    Chụp hoặc chọn ảnh thật từ máy để thay thế ngay.
                  </p>
                </div>
                <input
                  ref={replacePhotoInputRef}
                  type="file"
                  accept="image/*"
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
                  className="shrink-0"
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
                <select
                  id="edit-wardrobe-cat"
                  value={editCategory}
                  onChange={(e) => setEditCategory(e.target.value as WardrobeCategory)}
                  className="h-9 w-full rounded-md border border-input bg-surface px-2.5 text-sm text-ink"
                >
                  <option value="top">Áo</option>
                  <option value="bottom">Quần</option>
                  <option value="outerwear">Áo khoác</option>
                  <option value="shoes">Giày</option>
                  <option value="onepiece">Nguyên bộ</option>
                  <option value="accessory">Phụ kiện</option>
                </select>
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
                <select
                  id="edit-wardrobe-mat"
                  value={editMaterial}
                  onChange={(e) => setEditMaterial(e.target.value)}
                  className="h-9 w-full rounded-md border border-input bg-surface px-2.5 text-sm text-ink"
                >
                  <option value="cotton">Cotton</option>
                  <option value="linen">Linen</option>
                  <option value="synthetic">Thể thao</option>
                  <option value="waterproof">Trượt nước</option>
                  <option value="leather">Da trơn</option>
                  <option value="suede">Da lộn</option>
                  <option value="denim">Denim / Jean</option>
                  <option value="knit">Len / Dệt kim</option>
                </select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="edit-wardrobe-hem" className="text-xs">
                  Độ cao gấu
                </Label>
                <select
                  id="edit-wardrobe-hem"
                  value={editHem}
                  onChange={(e) => setEditHem(e.target.value as 'high' | 'normal' | 'floor_drag')}
                  className="h-9 w-full rounded-md border border-input bg-surface px-2.5 text-sm text-ink"
                >
                  <option value="normal">Vừa gọn</option>
                  <option value="high">Cao / ngắn</option>
                  <option value="floor_drag">Dài quét đất (kỵ mưa)</option>
                </select>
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
                      className={`px-3 min-h-9 rounded-md border text-xs font-medium cursor-pointer ${
                        active
                          ? 'border-accent bg-accent-soft text-accent-soft-fg'
                          : 'border-border bg-bg text-ink-secondary'
                      }`}
                    >
                      {CLIMATE_LABELS[mode]}
                    </button>
                  );
                })}
              </div>
            </div>

            <label className="flex items-center justify-between rounded-md border border-border bg-bg px-3 py-2 cursor-pointer min-h-10">
              <span className="text-xs text-ink">Chịu nước / đi mưa</span>
              <Switch
                checked={editWaterSafe}
                onCheckedChange={(v) => setEditWaterSafe(Boolean(v))}
              />
            </label>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setEditingItem(null)}>
                Huỷ
              </Button>
              <Button type="submit" disabled={updateMutation.isPending}>
                {updateMutation.isPending ? 'Đang lưu…' : 'Lưu thay đổi'}
              </Button>
            </DialogFooter>
          </form>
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
            <Button type="button" variant="outline" onClick={() => setPendingDelete(null)}>
              Huỷ
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={deleteMutation.isPending}
              onClick={handleConfirmDelete}
            >
              Xoá món đồ
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
