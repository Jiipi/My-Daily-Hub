/**
 * Pipeline xử lý ảnh trang phục trên trình duyệt di động Android:
 * 1. Bắt buộc thu nhỏ ảnh camera về tối đa 768px qua <canvas> và xuất WebP (~60-90KB)
 *    -> giảm >90% RAM và xóa sạch 100% siêu dữ liệu GPS/EXIF trước khi gửi lên server.
 * 2. Nhận diện màu chủ đạo ở vùng trung tâm ảnh để hỗ trợ gắn thẻ tức thì ở chế độ Giả lập.
 * 3. Hỗ trợ tùy chọn tách nền @imgly/background-removal (isnet_quint8 nhẹ) có watchdog 12 giây.
 */

export interface ProcessedClothingImage {
  webpBlob: Blob;
  previewUrl: string;
  sizeBytes: number;
  dominantColorVi: string;
  bgRemoved: boolean;
}

const MAX_EDGE_PX = 768;

function classifyRgbToVietnameseColor(r: number, g: number, b: number): string {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const lum = (r * 0.299 + g * 0.587 + b * 0.114) / 255;
  const sat = max === 0 ? 0 : (max - min) / max;

  if (lum < 0.22) return 'Đen';
  if (lum > 0.84 && sat < 0.14) return 'Trắng Kem';
  if (sat < 0.15) return lum > 0.55 ? 'Xám Sáng' : 'Xám Tro';

  if (b > r + 25 && b > g + 10) return lum < 0.4 ? 'Xanh Navy' : 'Xanh Dương';
  if (g > r + 15 && g >= b) return 'Xanh Rêu';
  if (r > b + 35 && g > b + 20) return lum > 0.65 ? 'Be Sáng' : 'Nâu Đất';
  if (r > g + 35 && r > b + 35) return 'Đỏ Đô';
  return 'Trung tính';
}

function extractCenterDominantColor(ctx: CanvasRenderingContext2D, w: number, h: number): string {
  const sx = Math.floor(w * 0.3);
  const sy = Math.floor(h * 0.3);
  const sw = Math.max(1, Math.floor(w * 0.4));
  const sh = Math.max(1, Math.floor(h * 0.4));
  const data = ctx.getImageData(sx, sy, sw, sh).data;

  let rSum = 0;
  let gSum = 0;
  let bSum = 0;
  let count = 0;

  for (let i = 0; i < data.length; i += 16) {
    const alpha = data[i + 3];
    if (alpha < 128) continue;
    rSum += data[i];
    gSum += data[i + 1];
    bSum += data[i + 2];
    count++;
  }

  if (count === 0) return 'Đen';
  return classifyRgbToVietnameseColor(
    Math.round(rSum / count),
    Math.round(gSum / count),
    Math.round(bSum / count)
  );
}

async function blobToWebp768(inputBlob: Blob): Promise<{
  webpBlob: Blob;
  dominantColorVi: string;
}> {
  const bitmap = await createImageBitmap(inputBlob);
  const scale = Math.min(1, MAX_EDGE_PX / Math.max(bitmap.width, bitmap.height));
  const targetW = Math.max(1, Math.round(bitmap.width * scale));
  const targetH = Math.max(1, Math.round(bitmap.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    bitmap.close();
    throw new Error('Trình duyệt không hỗ trợ xử lý ảnh Canvas.');
  }

  ctx.drawImage(bitmap, 0, 0, targetW, targetH);
  bitmap.close();

  const dominantColorVi = extractCenterDominantColor(ctx, targetW, targetH);

  let quality = 0.82;
  let webpBlob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Không thể xử lý định dạng ảnh'))),
      'image/webp',
      quality
    );
  });

  // Nếu ảnh vẫn > 220KB thì nén thêm một bậc để đảm bảo dưới trần 250KB
  if (webpBlob.size > 220 * 1024) {
    quality = 0.65;
    webpBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('Không thể xử lý định dạng ảnh'))),
        'image/webp',
        quality
      );
    });
  }

  return { webpBlob, dominantColorVi };
}

export async function processWardrobePhoto(
  file: File,
  enableAiCutout: boolean
): Promise<ProcessedClothingImage> {
  // Bước 1: Luôn thu nhỏ về <= 768px WebP trước để giải phóng RAM và xóa sạch GPS/EXIF
  const resized = await blobToWebp768(file);

  if (!enableAiCutout) {
    return {
      webpBlob: resized.webpBlob,
      previewUrl: URL.createObjectURL(resized.webpBlob),
      sizeBytes: resized.webpBlob.size,
      dominantColorVi: resized.dominantColorVi,
      bgRemoved: false
    };
  }

  // Bước 2: Tùy chọn tách nền @imgly/background-removal bản nhẹ isnet_quint8 kèm watchdog 12s
  let timerId: ReturnType<typeof setTimeout> | undefined;
  try {
    const cutoutPromise = (async () => {
      const mod = await import('@imgly/background-removal');
      const pngCutout = await mod.removeBackground(resized.webpBlob, {
        model: 'isnet_quint8',
        output: { format: 'image/webp', quality: 0.82 }
      });
      return pngCutout;
    })();

    const timeoutPromise = new Promise<never>((_, reject) => {
      timerId = setTimeout(() => reject(new Error('CUTOUT_TIMEOUT')), 12_000);
    });

    const cutoutBlob = await Promise.race([cutoutPromise, timeoutPromise]);
    const finalResized =
      cutoutBlob.size <= 240 * 1024 ? cutoutBlob : (await blobToWebp768(cutoutBlob)).webpBlob;

    return {
      webpBlob: finalResized,
      previewUrl: URL.createObjectURL(finalResized),
      sizeBytes: finalResized.size,
      dominantColorVi: resized.dominantColorVi,
      bgRemoved: true
    };
  } catch {
    // Tự động lùi về ảnh 768px WebP sạch nếu mạng chưa tải kịp mô hình tách nền
    return {
      webpBlob: resized.webpBlob,
      previewUrl: URL.createObjectURL(resized.webpBlob),
      sizeBytes: resized.webpBlob.size,
      dominantColorVi: resized.dominantColorVi,
      bgRemoved: false
    };
  } finally {
    if (timerId !== undefined) {
      clearTimeout(timerId);
    }
  }
}

/** Nén ảnh bìa (ảnh chụp màn hình bài Facebook/TikTok…) về WebP ≤ 768px trước khi tải lên */
export async function compressCoverImage(input: Blob): Promise<Blob> {
  const { webpBlob } = await blobToWebp768(input);
  return webpBlob;
}

const MAX_WALLPAPER_EDGE_PX = 1920;
const MAX_WALLPAPER_UPLOAD_BYTES = 1_800_000;

/** Thu gọn ảnh nền về tối đa 1920px WebP/JPEG (xoá EXIF/GPS) trước khi tải lên */
export async function compressWallpaperImage(input: File): Promise<Blob> {
  const bitmap = await createImageBitmap(input);
  const scale = Math.min(1, MAX_WALLPAPER_EDGE_PX / Math.max(bitmap.width, bitmap.height));
  const targetW = Math.max(1, Math.round(bitmap.width * scale));
  const targetH = Math.max(1, Math.round(bitmap.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    bitmap.close();
    throw new Error('Trình duyệt không hỗ trợ xử lý ảnh Canvas.');
  }
  ctx.drawImage(bitmap, 0, 0, targetW, targetH);
  bitmap.close();

  const encode = (mime: 'image/webp' | 'image/jpeg', quality: number) =>
    new Promise<Blob | null>((resolve) => canvas.toBlob((b) => resolve(b), mime, quality));

  let out = (await encode('image/webp', 0.84)) ?? (await encode('image/jpeg', 0.84));
  if (out && out.size > MAX_WALLPAPER_UPLOAD_BYTES) {
    out = (await encode('image/webp', 0.68)) ?? (await encode('image/jpeg', 0.72));
  }
  if (!out) {
    throw new Error('Không thể nén tệp ảnh nền.');
  }
  return out;
}
