import React, { useEffect, useRef, useState } from 'react';
import { Camera, ChevronDown, ImagePlus, Loader2, ShieldCheck, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Switch } from '@/components/ui/switch';
import { cn } from '@/lib/cn';
import { processWardrobePhoto, type ProcessedClothingImage } from '@/lib/image-pipeline';
import type { WardrobeCategory } from '../../../shared/types';
import { useUploadWardrobeItem } from './queries';

interface AddWardrobeItemSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function AddWardrobeItemSheet({ open, onOpenChange }: AddWardrobeItemSheetProps) {
  const uploadMutation = useUploadWardrobeItem();
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);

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

  useEffect(() => {
    const url = processedImg?.previewUrl;
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [processedImg]);

  useEffect(() => {
    if (!open) {
      setRawFile(null);
      setProcessedImg(null);
      setProcessingImg(false);
    }
  }, [open]);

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

  const handleFilePick = (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast.error('Hãy chọn một file ảnh (JPG, PNG, WebP).');
      return;
    }
    setRawFile(file);
  };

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
      toast.error('Chọn hoặc chụp ảnh món đồ trước khi lưu.');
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
            Thêm món đồ
          </SheetTitle>
        </SheetHeader>

        <form onSubmit={handleSubmit} className="px-4 pb-6 space-y-4">
          {/* File / Camera upload surface */}
          <div className="space-y-2.5">
            <span className="block text-sm font-medium text-ink">Ảnh trang phục</span>

            <input
              ref={galleryInputRef}
              id="wardrobe-photo-gallery"
              type="file"
              accept="image/*"
              aria-label="Chọn ảnh từ máy"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                handleFilePick(file);
              }}
              className="sr-only"
            />
            <input
              ref={cameraInputRef}
              id="wardrobe-photo-camera"
              type="file"
              accept="image/*"
              capture="environment"
              aria-label="Chụp ảnh mới"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                handleFilePick(file);
              }}
              className="sr-only"
            />

            <div className="rounded-[var(--radius-lg)] border border-dashed border-border-strong bg-surface-2/60 p-3.5 space-y-3">
              {processingImg ? (
                <div className="py-6 flex flex-col items-center justify-center gap-2 text-center">
                  <Loader2 className="size-5 animate-spin text-accent" aria-hidden="true" />
                  <p className="text-xs font-medium text-ink-secondary">
                    {enableAiCutout ? 'Đang xử lý & tách nền flat-lay…' : 'Đang nén ảnh WebP…'}
                  </p>
                </div>
              ) : processedImg ? (
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="size-24 rounded-[var(--radius-md)] bg-surface-2 border border-border shrink-0 flex items-center justify-center overflow-hidden">
                    <img
                      src={processedImg.previewUrl}
                      alt="Ảnh xem trước món đồ"
                      className={cn(
                        'w-full h-full',
                        processedImg.bgRemoved ? 'object-contain p-2' : 'object-cover'
                      )}
                    />
                  </div>
                  <div className="min-w-0 space-y-1">
                    <div className="inline-flex items-center gap-1 rounded-full bg-status-success-soft text-status-success-fg px-2 py-0.5 text-[11px] font-medium">
                      <ShieldCheck className="size-3 shrink-0" aria-hidden="true" />
                      <span className="font-mono tabular-nums">
                        {Math.round(processedImg.sizeBytes / 1024)} KB
                      </span>
                    </div>
                    <p className="text-xs text-ink-secondary truncate">
                      Màu: <strong className="text-ink">{processedImg.dominantColorVi}</strong>
                      {processedImg.bgRemoved ? ' · Đã tách nền' : ''}
                    </p>
                    <p className="text-[11px] text-ink-muted">
                      Đã xoá EXIF &amp; vị trí trên máy
                    </p>
                  </div>
                </div>
              ) : (
                <div className="py-3 flex flex-col items-center text-center gap-1">
                  <div className="size-10 rounded-[var(--radius-md)] bg-surface border border-border flex items-center justify-center text-ink-secondary">
                    <ImagePlus className="size-5" aria-hidden="true" />
                  </div>
                  <p className="text-sm font-medium text-ink">Tải ảnh hoặc chụp trực tiếp</p>
                  <p className="text-xs text-ink-muted">
                    Ảnh được nén &amp; xoá dữ liệu vị trí ngay trên thiết bị
                  </p>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2">
                <Button
                  type="button"
                  variant={processedImg ? 'outline' : 'default'}
                  disabled={processingImg}
                  onClick={() => galleryInputRef.current?.click()}
                  className={cn('min-h-10', processedImg && 'bg-surface')}
                >
                  <ImagePlus className="size-4" aria-hidden="true" />
                  <span className="truncate">Chọn ảnh từ máy</span>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={processingImg}
                  onClick={() => cameraInputRef.current?.click()}
                  className="min-h-10 bg-surface"
                >
                  <Camera className="size-4" aria-hidden="true" />
                  <span className="truncate">Chụp ảnh mới</span>
                </Button>
              </div>
            </div>

            {/* Flat-lay background removal toggle visibly below preview */}
            <label
              htmlFor="wardrobe-ai-cutout"
              className="flex items-center justify-between gap-3 rounded-[var(--radius-md)] border border-border bg-surface-2/50 px-3 py-2.5 cursor-pointer min-h-11"
            >
              <div className="min-w-0 space-y-0.5">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-ink">
                  <Sparkles className="size-3.5 text-accent shrink-0" aria-hidden="true" />
                  <span>Tách nền flat-lay</span>
                </span>
                <span className="block text-[11px] text-ink-muted">
                  Tự tách phông nền trên máy để món đồ nổi bật ở cả sáng &amp; tối
                </span>
              </div>
              <Switch
                id="wardrobe-ai-cutout"
                checked={enableAiCutout}
                onCheckedChange={(v) => setEnableAiCutout(Boolean(v))}
              />
            </label>
          </div>

          {/* Name */}
          <div className="space-y-1.5">
            <Label htmlFor="wardrobe-item-name">Tên món (để trống để tự nhận diện)</Label>
            <Input
              id="wardrobe-item-name"
              value={itemName}
              onChange={(e) => setItemName(e.target.value)}
              maxLength={120}
              placeholder="VD: Áo polo linen trắng, Quần short…"
            />
          </div>

          {/* Collapsed optional overrides */}
          <details className="group rounded-[var(--radius-md)] border border-border bg-surface-2/40">
            <summary className="flex items-center justify-between gap-2 px-3 py-2.5 text-xs font-medium text-ink-secondary hover:text-ink cursor-pointer list-none min-h-10">
              <span>Tuỳ chỉnh thêm (phân loại, chất liệu, đi mưa)</span>
              <ChevronDown
                className="size-3.5 transition-transform duration-180 group-open:rotate-180"
                aria-hidden="true"
              />
            </summary>

            <div className="px-3 pb-3 pt-2.5 space-y-3 border-t border-border">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="space-y-1 min-w-0">
                  <Label htmlFor="wardrobe-category" className="text-xs">
                    Phân loại
                  </Label>
                  <Select
                    id="wardrobe-category"
                    value={category}
                    onChange={(e) => setCategory(e.target.value as WardrobeCategory | 'auto')}
                  >
                    <option value="auto">Tự động</option>
                    <option value="top">Áo</option>
                    <option value="bottom">Quần</option>
                    <option value="outerwear">Áo khoác</option>
                    <option value="shoes">Giày</option>
                    <option value="onepiece">Nguyên bộ</option>
                    <option value="accessory">Phụ kiện</option>
                  </Select>
                </div>

                <div className="space-y-1 min-w-0">
                  <Label htmlFor="wardrobe-material" className="text-xs">
                    Chất liệu
                  </Label>
                  <Select
                    id="wardrobe-material"
                    value={material}
                    onChange={(e) => setMaterial(e.target.value)}
                  >
                    <option value="auto">Tự động</option>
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
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="space-y-1 min-w-0">
                  <Label htmlFor="wardrobe-water-safe" className="text-xs">
                    Chịu nước
                  </Label>
                  <Select
                    id="wardrobe-water-safe"
                    value={waterSafeMode}
                    onChange={(e) => setWaterSafeMode(e.target.value as 'auto' | '1' | '0')}
                  >
                    <option value="auto">Tự động</option>
                    <option value="1">Chịu nước</option>
                    <option value="0">Tránh mưa</option>
                  </Select>
                </div>

                <div className="space-y-1 min-w-0">
                  <Label htmlFor="wardrobe-hem-clearance" className="text-xs">
                    Độ cao gấu
                  </Label>
                  <Select
                    id="wardrobe-hem-clearance"
                    value={hemClearance}
                    onChange={(e) =>
                      setHemClearance(e.target.value as 'auto' | 'high' | 'normal' | 'floor_drag')
                    }
                  >
                    <option value="auto">Tự động</option>
                    <option value="high">Cao / ngắn</option>
                    <option value="normal">Vừa gọn</option>
                    <option value="floor_drag">Dài quét đất (kỵ mưa)</option>
                  </Select>
                </div>
              </div>
            </div>
          </details>

          <div className="pt-2 flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              className="min-h-10"
            >
              Đóng
            </Button>
            <Button
              type="submit"
              disabled={!processedImg || processingImg || uploadMutation.isPending}
              className="flex-1 min-h-10"
            >
              {uploadMutation.isPending ? (
                <>
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  <span>Đang lưu…</span>
                </>
              ) : (
                <span>Lưu vào tủ</span>
              )}
            </Button>
          </div>
        </form>
      </SheetContent>
    </Sheet>
  );
}
