import { useEffect, useState } from 'react';
import { cn } from '@/lib/cn';
import type { WardrobeItem } from '../../../shared/types';

export interface WardrobeColorSwatch {
  name: string;
  hex: string;
}

export const WARDROBE_COLOR_SWATCHES: readonly WardrobeColorSwatch[] = [
  { name: 'Đen', hex: '#1B1D21' },
  { name: 'Trắng Kem', hex: '#F3EFE6' },
  { name: 'Xám Tro', hex: '#7B828E' },
  { name: 'Be Sáng', hex: '#D9CDB8' },
  { name: 'Xanh Navy', hex: '#1F2D45' },
  { name: 'Xanh Dương', hex: '#3B6699' },
  { name: 'Xanh Rêu', hex: '#43533E' },
  { name: 'Nâu Đất', hex: '#7A543E' },
  { name: 'Đỏ Đô', hex: '#7A2934' },
  { name: 'Xanh Denim', hex: '#456080' },
  { name: 'Than Chì', hex: '#393E46' },
  { name: 'Hồng Pastel', hex: '#D9A7AE' }
] as const;

const MATERIAL_SHORT_LABELS: Record<string, string> = {
  cotton: 'COTTON',
  linen: 'LINEN',
  synthetic: 'TECH POLY',
  waterproof: 'WATERPROOF',
  leather: 'LEATHER',
  suede: 'SUEDE',
  denim: 'DENIM',
  knit: 'KNIT'
};

const CATEGORY_SHORT_LABELS: Record<string, string> = {
  top: 'ÁO',
  bottom: 'QUẦN',
  outerwear: 'KHOÁC',
  shoes: 'GIÀY',
  onepiece: 'BỘ',
  accessory: 'PHỤ KIỆN'
};

export function parseSwatchHex(imageFileId?: string | null): string | null {
  if (!imageFileId) return null;
  const match = imageFileId.trim().match(/^swatch:(#[0-9a-fA-F]{6})$/);
  return match ? match[1].toUpperCase() : null;
}

export function isStarterDemoItem(
  item: Pick<WardrobeItem, 'id' | 'imageFileId'>
): boolean {
  return (
    item.id.startsWith('seed-') &&
    (item.imageFileId.startsWith('starter-') || item.imageFileId.includes('seed-'))
  );
}

function resolveFallbackHex(colorPrimary: string): string {
  const norm = colorPrimary.trim().toLowerCase();
  const matched = WARDROBE_COLOR_SWATCHES.find((s) => s.name.toLowerCase() === norm);
  if (matched) return matched.hex;
  if (norm.includes('đen')) return '#1B1D21';
  if (norm.includes('trắng') || norm.includes('kem')) return '#F3EFE6';
  if (norm.includes('be')) return '#D9CDB8';
  if (norm.includes('navy')) return '#1F2D45';
  if (norm.includes('rêu') || norm.includes('lá')) return '#43533E';
  if (norm.includes('nâu')) return '#7A543E';
  if (norm.includes('đỏ') || norm.includes('đô')) return '#7A2934';
  if (norm.includes('xanh')) return '#3B6699';
  return '#7B828E';
}

function isLightHex(hex: string): boolean {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.62;
}

interface GarmentVisualProps {
  item: Pick<
    WardrobeItem,
    'name' | 'category' | 'colorPrimary' | 'material' | 'imageUrl' | 'imageFileId' | 'bgRemoved'
  >;
  size?: 'card' | 'thumb';
  className?: string;
}

export function GarmentVisual({
  item,
  size = 'card',
  className
}: GarmentVisualProps) {
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    setLoadFailed(false);
  }, [item.imageUrl, item.imageFileId]);

  const swatchHex = parseSwatchHex(item.imageFileId);
  const useSwatch = Boolean(swatchHex) || !item.imageUrl || loadFailed;

  if (useSwatch) {
    const hex = swatchHex ?? resolveFallbackHex(item.colorPrimary);
    const light = isLightHex(hex);
    const weaveInk = light ? 'rgba(20, 20, 19, 0.055)' : 'rgba(255, 255, 255, 0.075)';
    const stitchBorder = light ? 'rgba(20, 20, 19, 0.14)' : 'rgba(255, 255, 255, 0.18)';
    const materialTag =
      MATERIAL_SHORT_LABELS[item.material] ?? item.material.toUpperCase().slice(0, 10);
    const categoryTag = CATEGORY_SHORT_LABELS[item.category] ?? 'ĐỒ';

    return (
      <div
        role="img"
        aria-label={`${item.name} — ${item.colorPrimary} (${materialTag})`}
        className={cn(
          'relative size-full flex flex-col justify-between overflow-hidden select-none',
          className
        )}
        style={{
          backgroundColor: hex,
          backgroundImage: `repeating-linear-gradient(0deg, ${weaveInk} 0px, ${weaveInk} 1px, transparent 1px, transparent 5px), repeating-linear-gradient(90deg, ${weaveInk} 0px, ${weaveInk} 1px, transparent 1px, transparent 5px)`
        }}
      >
        <div
          aria-hidden="true"
          className={cn(
            'pointer-events-none absolute rounded-[4px] border border-dashed',
            size === 'card' ? 'inset-2.5' : 'inset-1'
          )}
          style={{ borderColor: stitchBorder }}
        />

        {size === 'card' ? (
          <>
            <div className="relative z-10 p-3 flex items-start justify-between">
              <span className="inline-flex items-center rounded-[4px] border border-border bg-surface/95 px-1.5 py-0.5 font-mono text-[10px] font-medium tracking-wider text-ink">
                {categoryTag}
              </span>
            </div>

            <div className="relative z-10 bg-surface/95 border-t border-border px-3 py-2 flex items-center justify-between gap-2">
              <span className="font-mono text-[10px] font-semibold tracking-wider text-ink truncate">
                {materialTag} · {item.colorPrimary.toUpperCase()}
              </span>
              <span
                className="size-3 rounded-full border border-border-strong shrink-0"
                style={{ backgroundColor: hex }}
                aria-hidden="true"
              />
            </div>
          </>
        ) : (
          <div className="relative z-10 mt-auto bg-surface/92 border-t border-border/80 px-1.5 py-0.5">
            <span className="block font-mono text-[9px] font-semibold tracking-wider text-ink truncate">
              {materialTag}
            </span>
          </div>
        )}
      </div>
    );
  }

  return (
    <img
      src={item.imageUrl}
      alt={item.name}
      loading="lazy"
      decoding="async"
      onError={() => setLoadFailed(true)}
      className={cn(
        'size-full',
        item.bgRemoved ? 'object-contain p-2.5' : 'object-cover',
        className
      )}
    />
  );
}
