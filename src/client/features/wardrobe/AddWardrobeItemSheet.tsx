import React, { useEffect, useState } from 'react';
import { Camera, Loader2, ShieldCheck, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle
} from '@/components/ui/sheet';
import { Switch } from '@/components/ui/switch';
import { processWardrobePhoto, type ProcessedClothingImage } from '@/lib/image-pipeline';
import type { WardrobeCategory } from '../../../shared/types';
import { useUploadWardrobeItem } from './queries';

interface AddWardrobeItemSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const SELECT_CLS =
  'h-9 w-full min-w-0 rounded-md border border-input bg-surface px-2.5 text-sm text-ink transition-colors outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50';

export function AddWardrobeItemSheet({ open, onOpenChange }: AddWardrobeItemSheetProps) {
  const uploadMutation = useUploadWardrobeItem();

  const [rawFile, setRawFile] = useState<File | null>(null);
  const [processedImg, setProcessedImg] = useState<ProcessedClothingImage | null>(null);
  const [processingImg, setProcessingImg] = useState(false);
  const [enableAiCutout, setEnableAiCutout] = useState(false);

  const [itemName, setItemName] = useState('');
  const [category, setCategory] = useState<WardrobeCategory | 'auto'>('auto');
  const [material, setMaterial] = useState<string>('auto');
  const [waterSafeMode, setWaterSafeMode] = useState<'auto' | '1' | '0'>('auto');
  const [hemClearance, setHemClearance] = useState<'auto' | 'high' | 'normal' | 'floor_drag'>(
    'auto'
  );

  // Clean up object URL when image changes or component unmounts
  useEffect(() => {
    const url = processedImg?.previewUrl;
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [processedImg]);

  // Reset transient file preview when sheet closes
  useEffect(() => {
    if (!open) {
      setRawFile(null);
      setProcessedImg(null);
      setProcessingImg(false);
    }
  }, [open]);

  // Run 768px WebP EXIF-strip (+ optional AI cutout) whenever file or toggle changes
  useEffect(() => {
    if (!rawFile) return;
    let cancelled = false;
    setProcessingImg(true);

    processWardrobePhoto(rawFile, enableAiCutout)
      .then((res) => {
        if (cancelled) {
          URL.revokeObjectURL(res.previewUrl);
        } else {
          setProcessedImg(res);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          toast.error(err instanceof Error ? err.message : 'Lỗi xử lý ảnh trang phục.');
        }
      })
      .finally(() => {
        if (!cancelled) setProcessingImg(false);
      });

    return () => {
      cancelled = true;
    };
  }, [rawFile, enableAiCutout]);

  const resetForm = () => {
    setRawFile(null);
    setProcessedImg(null);
    setItemName('');
    setCategory('auto');
    setMaterial('auto');
    setWaterSafeMode('auto');
    setHemClearance('auto');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!processedImg) {
      toast.error('Vui lòng chọn hoặc chụp ảnh món đồ trước khi lưu.');
      return;
    }

    const fd = new FormData();
    fd.append('image', new File([processedImg.webpBlob], 'item.webp', { type: 'image/webp' }));
    fd.append('name', itemName.trim());
    fd.append('dominantColor', processedImg.dominantColorVi);
    fd.append('bgRemoved', processedImg.bgRemoved ? '1' : '0');
    if (category !== 'auto') fd.append('category', category);
    if (material !== 'auto') fd.append('material', material);
    if (waterSafeMode !== 'auto') fd.append('waterSafe', waterSafeMode);
    if (hemClearance !== 'auto') fd.append('hemClearance', hemClearance);

    uploadMutation.mutate(fd, {
      onSuccess: () => {
        resetForm();
        onOpenChange(false);
      }
    });
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="w-full data-[side=right]:w-full data-[side=right]:sm:max-w-md overflow-y-auto bg-surface"
      >
        <SheetHeader className="border-b border-border pb-3">
          <SheetTitle className="font-display text-xl font-semibold text-ink">
            Thêm món đồ mới
          </SheetTitle>
          <SheetDescription className="text-ink-secondary">
            Ảnh được tự động tối ưu dung lượng và xoá sạch thông tin vị trí ngay trên thiết bị trước khi lưu.
          </SheetDescription>
        </SheetHeader>

        <form onSubmit={handleSubmit} className="px-4 pb-6 space-y-4">
          {/* File / Camera upload surface */}
          <div className="space-y-1.5">
            <Label htmlFor="wardrobe-photo-input">Ảnh trang phục</Label>
            <label
              htmlFor="wardrobe-photo-input"
              className="block rounded-[var(--radius-lg)] border border-dashed border-border-strong bg-surface-2/70 hover:bg-surface-2 hover:border-accent transition-colors duration-120 p-4 cursor-pointer focus-within:ring-2 focus-within:ring-accent"
            >
              <input
                id="wardrobe-photo-input"
                type="file"
                accept="image/*"
                capture="environment"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) setRawFile(file);
                }}
                className="sr-only"
              />

              {processingImg ? (
                <div className="py-5 flex flex-col items-center justify-center gap-2 text-center">
                  <Loader2 className="size-5 animate-spin text-accent" aria-hidden="true" />
                  <p className="text-xs font-medium text-ink-secondary">
                    {enableAiCutout
                      ? 'Đang tối ưu ảnh, xoá thông tin vị trí và tách nền tự động…'
                      : 'Đang tối ưu ảnh và xoá thông tin vị trí…'}
                  </p>
                </div>
              ) : processedImg ? (
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="size-20 rounded-[var(--radius-md)] bg-surface border border-border p-1.5 shrink-0 flex items-center justify-center overflow-hidden">
                    <img
                      src={processedImg.previewUrl}
                      alt="Ảnh xem trước món đồ"
                      className="w-full h-full object-contain"
                    />
                  </div>
                  <div className="min-w-0 space-y-1">
                    <div className="inline-flex items-center gap-1 rounded-full bg-status-success-soft text-status-success-fg px-2 py-0.5 text-[11px] font-medium">
                      <ShieldCheck className="size-3 shrink-0" aria-hidden="true" />
                      <span className="font-mono tabular-nums">
                        Đã xoá vị trí · {Math.round(processedImg.sizeBytes / 1024)} KB
                      </span>
                    </div>
                    <p className="text-xs text-ink-secondary truncate">
                      Màu chủ đạo: <strong className="text-ink">{processedImg.dominantColorVi}</strong>
                      {processedImg.bgRemoved ? ' · Đã tách nền' : ''}
                    </p>
                    <p className="text-[11px] text-ink-muted">Chạm để chọn hoặc chụp ảnh khác</p>
                  </div>
                </div>
              ) : (
                <div className="py-4 flex flex-col items-center text-center gap-1.5">
                  <div className="size-10 rounded-[var(--radius-md)] bg-surface border border-border flex items-center justify-center text-ink-secondary">
                    <Camera className="size-5" aria-hidden="true" />
                  </div>
                  <p className="text-sm font-medium text-ink">
                    Chạm để mở Camera hoặc chọn ảnh
                  </p>
                  <p className="text-xs text-ink-muted">
                    Ảnh nhẹ dưới 100 KB · Tự xoá toàn bộ dữ liệu vị trí
                  </p>
                </div>
              )}
            </label>
          </div>

          {/* Optional local AI background removal toggle */}
          <label
            htmlFor="wardrobe-ai-cutout"
            className="flex items-center justify-between gap-3 rounded-[var(--radius-md)] border border-border bg-surface-2/60 px-3 py-2.5 cursor-pointer min-h-11"
          >
            <div className="min-w-0 space-y-0.5">
              <span className="text-xs font-medium text-ink flex items-center gap-1.5">
                <Sparkles className="size-3.5 text-accent shrink-0" aria-hidden="true" />
                <span>Tự động tách nền ảnh</span>
              </span>
              <span className="block text-[11px] text-ink-muted">
                Chạy trực tiếp trên thiết bị của bạn (lần đầu tải gói xử lý ~40 MB, tự giữ ảnh gốc nếu chậm).
              </span>
            </div>
            <Switch
              id="wardrobe-ai-cutout"
              checked={enableAiCutout}
              onCheckedChange={(v) => setEnableAiCutout(Boolean(v))}
            />
          </label>

          {/* Name */}
          <div className="space-y-1.5">
            <Label htmlFor="wardrobe-item-name">Tên gợi nhớ (tùy chọn)</Label>
            <Input
              id="wardrobe-item-name"
              value={itemName}
              onChange={(e) => setItemName(e.target.value)}
              maxLength={120}
              placeholder="VD: Áo polo linen trắng, Giày da lộn nâu, Quần short…"
            />
            <p className="text-[11px] text-ink-muted">
              Để trống nếu muốn hệ thống tự đặt tên và gắn thẻ từ ảnh.
            </p>
          </div>

          {/* Category & Material */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5 min-w-0">
              <Label htmlFor="wardrobe-category">Phân loại</Label>
              <select
                id="wardrobe-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as WardrobeCategory | 'auto')}
                className={SELECT_CLS}
              >
                <option value="auto">Tự động nhận diện</option>
                <option value="top">Áo</option>
                <option value="bottom">Quần</option>
                <option value="outerwear">Áo khoác</option>
                <option value="shoes">Giày</option>
                <option value="onepiece">Nguyên bộ</option>
                <option value="accessory">Phụ kiện</option>
              </select>
            </div>

            <div className="space-y-1.5 min-w-0">
              <Label htmlFor="wardrobe-material">Chất liệu</Label>
              <select
                id="wardrobe-material"
                value={material}
                onChange={(e) => setMaterial(e.target.value)}
                className={SELECT_CLS}
              >
                <option value="auto">Tự động nhận diện</option>
                <option value="cotton">Cotton thoáng</option>
                <option value="linen">Linen / Đũi mát</option>
                <option value="synthetic">Thể thao nhanh khô</option>
                <option value="waterproof">Dù / Trượt nước</option>
                <option value="leather">Da trơn</option>
                <option value="suede">Da lộn (kỵ mưa)</option>
              </select>
            </div>
          </div>

          {/* Water safe & Hem clearance */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5 min-w-0">
              <Label htmlFor="wardrobe-water-safe">Chịu nước / Đi mưa</Label>
              <select
                id="wardrobe-water-safe"
                value={waterSafeMode}
                onChange={(e) => setWaterSafeMode(e.target.value as 'auto' | '1' | '0')}
                className={SELECT_CLS}
              >
                <option value="auto">Tự động</option>
                <option value="1">Chịu nước thoải mái</option>
                <option value="0">Tránh dầm mưa</option>
              </select>
            </div>

            <div className="space-y-1.5 min-w-0">
              <Label htmlFor="wardrobe-hem-clearance">Độ cao gấu quần / ống</Label>
              <select
                id="wardrobe-hem-clearance"
                value={hemClearance}
                onChange={(e) =>
                  setHemClearance(e.target.value as 'auto' | 'high' | 'normal' | 'floor_drag')
                }
                className={SELECT_CLS}
              >
                <option value="auto">Tự động</option>
                <option value="high">Short / Trên gối</option>
                <option value="normal">Gấu gọn trên mắt cá</option>
                <option value="floor_drag">Ống rộng chạm đất (kỵ mưa)</option>
              </select>
            </div>
          </div>

          <div className="pt-2 flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              className="h-10"
            >
              Đóng
            </Button>
            <Button
              type="submit"
              disabled={!processedImg || processingImg || uploadMutation.isPending}
              className="flex-1 h-10"
            >
              {uploadMutation.isPending ? (
                <>
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  <span>Đang lưu vào tủ đồ…</span>
                </>
              ) : (
                <span>Lưu món đồ vào tủ</span>
              )}
            </Button>
          </div>
        </form>
      </SheetContent>
    </Sheet>
  );
}
