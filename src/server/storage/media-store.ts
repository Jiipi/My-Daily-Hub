import type { Env } from '../env';

export const MAX_WARDROBE_IMAGE_BYTES = 250 * 1024; // 250 KB hard cap

export function isValidWebpMagicBytes(bytes: Uint8Array): boolean {
  if (bytes.byteLength < 12) return false;
  // 'RIFF' at 0..3 and 'WEBP' at 8..11
  return (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  );
}

export async function storeWardrobeImage(
  env: Env,
  bytes: Uint8Array,
  mimeType: 'image/webp' | 'image/svg+xml' = 'image/webp'
): Promise<{ fileId: string; imageUrl: string; storedInImageKit: boolean }> {
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_WARDROBE_IMAGE_BYTES) {
    throw new Error('IMAGE_TOO_LARGE');
  }
  if (mimeType === 'image/webp' && !isValidWebpMagicBytes(bytes)) {
    throw new Error('INVALID_WEBP_FORMAT');
  }

  const fileId = `item-${crypto.randomUUID()}`;
  const ikPrivateKey = env.IMAGEKIT_PRIVATE_KEY?.trim();
  const ikEndpoint = env.IMAGEKIT_URL_ENDPOINT?.trim();

  if (ikPrivateKey && ikEndpoint && mimeType === 'image/webp') {
    const form = new FormData();
    form.append('file', new Blob([bytes], { type: mimeType }), `${fileId}.webp`);
    form.append('fileName', `${fileId}.webp`);
    form.append('folder', '/my-daily-hub/wardrobe');

    const res = await fetch('https://upload.imagekit.io/api/v1/files/upload', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${btoa(`${ikPrivateKey}:`)}`
      },
      body: form
    });

    if (!res.ok) {
      throw new Error(`IMAGEKIT_UPLOAD_FAILED_${res.status}`);
    }
    const json = (await res.json()) as { fileId: string; url: string };
    return {
      fileId: json.fileId,
      imageUrl: json.url,
      storedInImageKit: true
    };
  }

  // Local-First Simulation Mode: lưu trực tiếp vào bảng local_media_blobs trong D1
  await env.DB.prepare(
    `INSERT INTO local_media_blobs (file_id, mime_type, data, created_at) VALUES (?, ?, ?, ?)`
  )
    .bind(fileId, mimeType, bytes, new Date().toISOString())
    .run();

  return {
    fileId,
    imageUrl: `/api/media/${fileId}`,
    storedInImageKit: false
  };
}

export async function deleteStoredMedia(
  env: Env,
  fileId: string,
  imageUrl?: string
): Promise<void> {
  // Luôn dọn bảng local_media_blobs trước
  await env.DB.prepare(`DELETE FROM local_media_blobs WHERE file_id = ?`).bind(fileId).run();

  const ikPrivateKey = env.IMAGEKIT_PRIVATE_KEY?.trim();
  const isExternalImageKitUrl = Boolean(imageUrl && !imageUrl.startsWith('/api/media/'));
  if (ikPrivateKey && isExternalImageKitUrl) {
    await fetch(`https://api.imagekit.io/v1/files/${encodeURIComponent(fileId)}`, {
      method: 'DELETE',
      headers: {
        Authorization: `Basic ${btoa(`${ikPrivateKey}:`)}`
      }
    }).catch(() => undefined);
  }
}
