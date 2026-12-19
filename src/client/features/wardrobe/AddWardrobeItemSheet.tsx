import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  ChevronDown,
  ClipboardPaste,
  ImagePlus,
  Link2,
  Loader2,
  Palette,
  ShieldCheck,
  Sparkles,
  Upload
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { cn } from '@/lib/cn';
import { processWardrobePhoto, type ProcessedClothingImage } from '@/lib/image-pipeline';
import type { WardrobeCategory } from '../../../shared/types';
import { GarmentVisual, WARDROBE_COLOR_SWATCHES } from './GarmentVisual';
import {
  useCreateQuickWardrobeItem,
  useExtractWardrobeUrl,
  useUploadWardrobeItem
} from './queries';

interface AddWardrobeItemSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialImportUrl?: string | null;
}

type EntryMode = 'photo' | 'link' | 'quick';

async function dataUrlToFile(dataUrl: string, fileName: string): Promise<File> {
  const res = await fetch(dataUrl);
  const blob = await res.blob();
  const mime = blob.type && blob.type.startsWith('image/') ? blob.type : 'image/jpeg';
  return new File([blob], fileName, { type: mime });
}

function matchSwatchByColorName(colorName: string) {
  const norm = colorName.trim().toLowerCase();
  const exact = WARDROBE_COLOR_SWATCHES.find((s) => s.name.toLowerCase() === norm);
  if (exact) return exact;
  if (norm.includes('đen')) return WARDROBE_COLOR_SWATCHES[0];
  if (norm.includes('trắng') || norm.includes('kem')) return WARDROBE_COLOR_SWATCHES[1];
  if (norm.includes('xám')) return WARDROBE_COLOR_SWATCHES[2];
  if (norm.includes('be')) return WARDROBE_COLOR_SWATCHES[3];
  if (norm.includes('navy')) return WARDROBE_COLOR_SWATCHES[4];
  if (norm.includes('rêu')) return WARDROBE_COLOR_SWATCHES[6];
  if (norm.includes('nâu')) return WARDROBE_COLOR_SWATCHES[7];
  if (norm.includes('đỏ')) return WARDROBE_COLOR_SWATCHES[8];
  if (norm.includes('xanh')) return WARDROBE_COLOR_SWATCHES[5];
  return WARDROBE_COLOR_SWATCHES[0];
}

export function AddWardrobeItemSheet({
  open,
  onOpenChange,
  initialImportUrl = null
}: AddWardrobeItemSheetProps) {
  const uploadMutation = useUploadWardrobeItem();
  const extractMutation = useExtractWardrobeUrl();
  const quickMutation = useCreateQuickWardrobeItem();

  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);

  const [mode, setMode] = useState<EntryMode>('photo');
  const [dragOver, setDragOver] = useState(false);

  // Photo & Link shared state
  const [rawFile, setRawFile] = useState<File | null>(null);
  const [processedImg, setProcessedImg] = useState<ProcessedClothingImage | null>(null);
  const [processingImg, setProcessingImg] = useState(false);
  const [enableAiCutout, setEnableAiCutout] = useState(false);

  const [sourceUrl, setSourceUrl] = useState('');
  const [extractedHost, setExtractedHost] = useState<string | null>(null);
  const [extractedNoImageHint, setExtractedNoImageHint] = useState(false);

  const [itemName, setItemName] = useState('');
  const [category, setCategory] = useState<WardrobeCategory | 'auto'>('auto');
  const [material, setMaterial] = useState<string>('auto');
  const [waterSafeMode, setWaterSafeMode] = useState<'auto' | '1' | '0'>('auto');
  const [hemClearance, setHemClearance] = useState<'auto' | 'high' | 'normal' | 'floor_drag'>(
    'auto'
  );

  // Quick add (no photo) state
  const [quickName, setQuickName] = useState('');
  const [quickCategory, setQuickCategory] = useState<WardrobeCategory>('top');
  const [quickMaterial, setQuickMaterial] = useState('cotton');
  const [quickSwatch, setQuickSwatch] = useState<(typeof WARDROBE_COLOR_SWATCHES)[number]>(
    WARDROBE_COLOR_SWATCHES[0]
  );
  const [quickWaterSafe, setQuickWaterSafe] = useState(false);
  const [quickHem, setQuickHem] = useState<'high' | 'normal' | 'floor_drag'>('normal');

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
      setDragOver(false);
      setExtractedHost(null);
      setExtractedNoImageHint(false);
    } else if (initialImportUrl && initialImportUrl.trim()) {
      setMode('link');
      setSourceUrl(initialImportUrl.trim());
    }
  }, [open, initialImportUrl]);

  // Global Ctrl+V image paste while Sheet is open
  useEffect(() => {
    if (!open) return;
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            e.preventDefault();
            setExtractedNoImageHint(false);
            setMode('photo');
            setRawFile(file);
            toast.success('Đã dán ảnh từ khay nhớ tạm.');
            return;
          }
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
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
    setExtractedNoImageHint(false);
    setRawFile(file);
  };

  const resetAll = () => {
    setRawFile(null);
    setProcessedImg(null);
    setSourceUrl('');
    setExtractedHost(null);
    setExtractedNoImageHint(false);
    setItemName('');
    setCategory('auto');
    setMaterial('auto');
    setWaterSafeMode('auto');
    setHemClearance('auto');
    setQuickName('');
    setQuickCategory('top');
    setQuickMaterial('cotton');
    setQuickSwatch(WARDROBE_COLOR_SWATCHES[0]);
    setQuickWaterSafe(false);
    setQuickHem('normal');
  };

  const handleExtractFromUrl = () => {
    const trimmed = sourceUrl.trim();
    if (!trimmed) {
      toast.error('Dán đường link sản phẩm hoặc link ảnh trước.');
      return;
    }
    setExtractedNoImageHint(false);
    extractMutation.mutate(trimmed, {
      onSuccess: async (res) => {
        setExtractedHost(res.sourceHost);
        if (res.title) setItemName(res.title);
        setCategory(res.guessed.category);
        setMaterial(res.guessed.material);
        setWaterSafeMode(res.guessed.waterSafe ? '1' : '0');
        setHemClearance(res.guessed.hemClearance);

        if (res.imageDataUrl) {
          try {
            const file = await dataUrlToFile(res.imageDataUrl, 'from-url.jpg');
            setRawFile(file);
            toast.success(`Đã lấy ảnh & thông tin từ ${res.sourceHost}.`);
          } catch {
            setExtractedNoImageHint(true);
            toast.info('Đã lấy tên & thông số. Bạn có thể dán ảnh (Ctrl+V) hoặc thêm nhanh không ảnh.');
          }
        } else {
          setExtractedNoImageHint(true);
          toast.info(
            `Trang ${res.sourceHost} chặn lấy ảnh tự động — đã điền sẵn tên & phân loại, bạn có thể Ctrl+V ảnh hoặc chuyển sang Không ảnh.`
          );
        }
      }
    });
  };

  const switchToQuickWithExtracted = () => {
    setQuickName(itemName.trim());
    if (category !== 'auto') setQuickCategory(category);
    if (material !== 'auto') setQuickMaterial(material);
    setQuickWaterSafe(waterSafeMode === '1');
    if (hemClearance !== 'auto') setQuickHem(hemClearance);
    if (extractMutation.data?.guessed.colorPrimary) {
      setQuickSwatch(matchSwatchByColorName(extractMutation.data.guessed.colorPrimary));
    }
    setMode('quick');
  };

  const handleSubmitPhoto = (e: React.FormEvent) => {
    e.preventDefault();
    if (!processedImg) {
      toast.error('Chọn ảnh, dán Ctrl+V hoặc lấy ảnh từ đường link trước khi lưu.');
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
        resetAll();
        onOpenChange(false);
      }
    });
  };

  const handleSubmitQuick = (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickName.trim()) {
      toast.error('Nhập tên món đồ trước khi lưu.');
      return;
    }

    quickMutation.mutate(
      {
        name: quickName.trim(),
        category: quickCategory,
        colorPrimary: quickSwatch.name,
        swatchHex: quickSwatch.hex,
        material: quickMaterial,
        waterSafe: quickWaterSafe,
        hemClearance: quickHem
      },
      {
        onSuccess: () => {
          resetAll();
          onOpenChange(false);
        }
      }
    );
  };

  const renderProcessedPreview = () => {
    if (processingImg) {
      return (
        <div className="py-6 flex flex-col items-center justify-center gap-2 text-center">
          <Loader2 className="size-5 animate-spin text-accent" aria-hidden="true" />
          <p className="text-xs font-medium text-ink-secondary">
            {enableAiCutout ? 'Đang xử lý & tách nền flat-lay…' : 'Đang nén ảnh WebP…'}
          </p>
        </div>
      );
    }

    if (!processedImg) return null;

    return (
      <div className="flex items-center gap-3.5 min-w-0">
        <div className="w-20 aspect-[4/5] rounded-[6px] bg-surface-2 border border-border shrink-0 flex items-center justify-center overflow-hidden">
          <img
            src={processedImg.previewUrl}
            alt="Ảnh xem trước món đồ"
            className={cn(
              'w-full h-full',
              processedImg.bgRemoved ? 'object-contain p-1.5' : 'object-cover'
            )}
          />
        </div>
        <div className="min-w-0 space-y-1">
          <div className="inline-flex items-center gap-1 rounded-[4px] border border-status-success/30 bg-status-success-soft text-status-success-fg px-1.5 py-0.5 text-xs font-medium">
            <ShieldCheck className="size-3 shrink-0" aria-hidden="true" />
            <span className="font-mono tabular-nums">
              {Math.round(processedImg.sizeBytes / 1024)} KB
            </span>
          </div>
          <p className="text-xs text-ink-secondary truncate">
            Màu: <strong className="text-ink">{processedImg.dominantColorVi}</strong>
            {processedImg.bgRemoved ? ' · Đã tách nền' : ''}
          </p>
          <p className="text-xs text-ink-muted">
            {extractedHost ? `Nguồn: ${extractedHost} · ` : ''}Đã xoá EXIF trên máy
          </p>
        </div>
      </div>
    );
  };

  const renderPhotoMetadataFields = () => (
    <>
      <label
        htmlFor="wardrobe-ai-cutout"
        className="flex items-center justify-between gap-3 rounded-[6px] border border-border bg-surface-2/45 px-3 py-2.5 cursor-pointer min-h-11"
      >
        <div className="min-w-0 space-y-0.5">
          <span className="flex items-center gap-1.5 text-xs font-semibold text-ink">
            <Sparkles className="size-3.5 text-ink-secondary shrink-0" aria-hidden="true" />
            <span>Tách nền flat-lay</span>
          </span>
          <span className="block text-xs text-ink-muted">
            Tự tách phông nền trên máy (tuỳ chọn, phù hợp ảnh chụp tại nhà)
          </span>
        </div>
        <Switch
          id="wardrobe-ai-cutout"
          checked={enableAiCutout}
          onCheckedChange={(v) => setEnableAiCutout(Boolean(v))}
        />
      </label>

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

      <details className="group rounded-[6px] border border-border bg-surface-2/35">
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
    </>
  );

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

        <div className="px-4 pb-6 pt-3">
          <Tabs
            value={mode}
            onValueChange={(v) => setMode(v as EntryMode)}
            className="space-y-4"
          >
            <TabsList className="w-full grid grid-cols-3">
              <TabsTrigger value="photo" className="text-xs gap-1 min-h-9">
                <Upload className="size-3.5 shrink-0" aria-hidden="true" />
                <span>Ảnh / Ctrl+V</span>
              </TabsTrigger>
              <TabsTrigger value="link" className="text-xs gap-1 min-h-9">
                <Link2 className="size-3.5 shrink-0" aria-hidden="true" />
                <span>Dán link web</span>
              </TabsTrigger>
              <TabsTrigger value="quick" className="text-xs gap-1 min-h-9">
                <Palette className="size-3.5 shrink-0" aria-hidden="true" />
                <span>Không ảnh</span>
              </TabsTrigger>
            </TabsList>

            {/* ── MODE 1: PHOTO / PASTE / DROPZONE ── */}
            <TabsContent value="photo" className="mt-0">
              <form onSubmit={handleSubmitPhoto} className="space-y-4">
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOver(true);
                  }}
                  onDragLeave={() => setDragOver(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragOver(false);
                    const file = e.dataTransfer.files?.[0];
                    handleFilePick(file);
                  }}
                  className={cn(
                    'rounded-[8px] border border-dashed p-3.5 space-y-3 transition-colors',
                    dragOver
                      ? 'border-accent bg-accent-soft/40'
                      : 'border-border-strong bg-surface-2/40'
                  )}
                >
                  {processingImg || processedImg ? (
                    renderProcessedPreview()
                  ) : (
                    <div className="py-3 flex flex-col items-center text-center gap-1">
                      <div className="size-10 rounded-[6px] bg-surface border border-border flex items-center justify-center text-ink-secondary">
                        <ClipboardPaste className="size-4.5" aria-hidden="true" />
                      </div>
                      <p className="text-sm font-medium text-ink">
                        Kéo thả ảnh, bấm Ctrl+V hoặc chọn tệp
                      </p>
                      <p className="text-xs text-ink-muted">
                        Hỗ trợ ảnh chụp màn hình từ Shopee, Uniqlo, Pinterest · Tự nén &amp; xoá GPS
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

                {renderPhotoMetadataFields()}
              </form>
            </TabsContent>

            {/* ── MODE 2: PASTE PRODUCT URL / IMAGE URL ── */}
            <TabsContent value="link" className="mt-0">
              <form onSubmit={handleSubmitPhoto} className="space-y-4">
                <div className="rounded-[8px] border border-border bg-surface-2/35 p-3.5 space-y-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="wardrobe-source-url" className="text-xs">
                      Link sản phẩm hoặc link ảnh trực tiếp
                    </Label>
                    <div className="flex items-center gap-2">
                      <Input
                        id="wardrobe-source-url"
                        type="url"
                        value={sourceUrl}
                        onChange={(e) => setSourceUrl(e.target.value)}
                        placeholder="https://uniqlo.com/... hoặc https://...jpg"
                        className="bg-surface text-xs"
                      />
                      <Button
                        type="button"
                        size="sm"
                        disabled={extractMutation.isPending || !sourceUrl.trim()}
                        onClick={handleExtractFromUrl}
                        className="shrink-0 min-h-9"
                      >
                        {extractMutation.isPending ? (
                          <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                          <span>Lấy ảnh</span>
                        )}
                      </Button>
                    </div>
                    <p className="text-xs text-ink-muted">
                      Tự đọc ảnh sản phẩm (OpenGraph/JSON-LD) và đoán loại đồ, chất liệu, màu sắc.
                    </p>
                  </div>

                  {(processingImg || processedImg) && (
                    <div className="pt-2 border-t border-border">{renderProcessedPreview()}</div>
                  )}

                  {extractedNoImageHint && !processedImg && (
                    <div className="rounded-[6px] border border-status-warning/35 bg-status-warning-soft/50 px-3 py-2 text-xs text-status-warning-fg space-y-2">
                      <p>
                        Trang này chặn tự lấy ảnh. Bạn có thể copy ảnh rồi bấm{' '}
                        <strong className="font-mono">Ctrl+V</strong>, hoặc lưu nhanh bằng thẻ màu vải.
                      </p>
                      <Button
                        type="button"
                        size="xs"
                        variant="outline"
                        onClick={switchToQuickWithExtracted}
                        className="bg-surface text-ink"
                      >
                        Chuyển sang Thêm nhanh (Không ảnh)
                      </Button>
                    </div>
                  )}
                </div>

                {renderPhotoMetadataFields()}
              </form>
            </TabsContent>

            {/* ── MODE 3: 3-SECOND QUICK ADD WITHOUT PHOTO (EDITORIAL FABRIC SWATCH) ── */}
            <TabsContent value="quick" className="mt-0">
              <form onSubmit={handleSubmitQuick} className="space-y-4">
                <div className="flex items-stretch gap-3.5 rounded-[8px] border border-border bg-surface-2/35 p-3">
                  <div className="w-24 aspect-[4/5] rounded-[6px] border border-border overflow-hidden shrink-0">
                    <GarmentVisual
                      size="card"
                      item={{
                        name: quickName.trim() || 'Món đồ mới',
                        category: quickCategory,
                        colorPrimary: quickSwatch.name,
                        material: quickMaterial,
                        imageUrl: '',
                        imageFileId: `swatch:${quickSwatch.hex}`,
                        bgRemoved: false
                      }}
                    />
                  </div>
                  <div className="min-w-0 flex-1 flex flex-col justify-center space-y-1">
                    <p className="text-xs font-semibold text-ink">Thẻ chất liệu &amp; màu vải</p>
                    <p className="text-xs text-ink-secondary leading-relaxed">
                      Không cần chụp ngay — thêm món đồ trong 3 giây để hệ thống phối đồ theo thời tiết, bổ sung ảnh thật sau bất kỳ lúc nào.
                    </p>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="wardrobe-quick-name">Tên món đồ *</Label>
                  <Input
                    id="wardrobe-quick-name"
                    required
                    value={quickName}
                    onChange={(e) => setQuickName(e.target.value)}
                    maxLength={120}
                    placeholder="VD: Áo thun trơn Uniqlo Đen, Quần jean xanh…"
                  />
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <Label className="text-xs font-medium text-ink">Màu vải chính</Label>
                    <span className="font-mono text-ink-secondary">
                      {quickSwatch.name} · {quickSwatch.hex}
                    </span>
                  </div>
                  <div
                    role="radiogroup"
                    aria-label="Chọn màu vải chính"
                    className="grid grid-cols-6 gap-2"
                  >
                    {WARDROBE_COLOR_SWATCHES.map((sw) => {
                      const active = quickSwatch.hex === sw.hex;
                      return (
                        <button
                          key={sw.hex}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          aria-label={sw.name}
                          title={sw.name}
                          onClick={() => setQuickSwatch(sw)}
                          className={cn(
                            'relative h-9 rounded-[6px] border flex items-center justify-center cursor-pointer transition-colors',
                            active
                              ? 'border-accent ring-2 ring-accent/40'
                              : 'border-border-strong hover:border-ink'
                          )}
                          style={{ backgroundColor: sw.hex }}
                        >
                          {active && (
                            <span className="size-4 rounded-full bg-surface text-ink flex items-center justify-center border border-border">
                              <Check className="size-3" aria-hidden="true" />
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div className="space-y-1">
                    <Label htmlFor="wardrobe-quick-cat" className="text-xs">
                      Phân loại
                    </Label>
                    <Select
                      id="wardrobe-quick-cat"
                      value={quickCategory}
                      onChange={(e) => setQuickCategory(e.target.value as WardrobeCategory)}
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
                    <Label htmlFor="wardrobe-quick-mat" className="text-xs">
                      Chất liệu
                    </Label>
                    <Select
                      id="wardrobe-quick-mat"
                      value={quickMaterial}
                      onChange={(e) => setQuickMaterial(e.target.value)}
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
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-center">
                  <div className="space-y-1">
                    <Label htmlFor="wardrobe-quick-hem" className="text-xs">
                      Độ cao gấu
                    </Label>
                    <Select
                      id="wardrobe-quick-hem"
                      value={quickHem}
                      onChange={(e) =>
                        setQuickHem(e.target.value as 'high' | 'normal' | 'floor_drag')
                      }
                    >
                      <option value="normal">Vừa gọn</option>
                      <option value="high">Cao / ngắn</option>
                      <option value="floor_drag">Dài quét đất (kỵ mưa)</option>
                    </Select>
                  </div>

                  <label
                    htmlFor="wardrobe-quick-water"
                    className="flex items-center justify-between gap-2 rounded-[6px] border border-border bg-surface-2/40 px-3 py-2 cursor-pointer min-h-10 sm:mt-4"
                  >
                    <span className="text-xs font-medium text-ink">Chịu nước</span>
                    <Switch
                      id="wardrobe-quick-water"
                      checked={quickWaterSafe}
                      onCheckedChange={(v) => setQuickWaterSafe(Boolean(v))}
                    />
                  </label>
                </div>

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
                    disabled={!quickName.trim() || quickMutation.isPending}
                    className="flex-1 min-h-10"
                  >
                    {quickMutation.isPending ? (
                      <>
                        <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                        <span>Đang lưu…</span>
                      </>
                    ) : (
                      <span>Lưu nhanh vào tủ</span>
                    )}
                  </Button>
                </div>
              </form>
            </TabsContent>
          </Tabs>
        </div>
      </SheetContent>
    </Sheet>
  );
}
