import type { DaNangClimateMode, WardrobeCategory, WardrobeUrlExtractResult } from '../../shared/types';
import { sniffLinkThumbnailMime } from '../storage/media-store';
import { decodeHtmlEntities, readOpenGraph } from './link-metadata';

const FETCH_TIMEOUT_MS = 5000;
const MAX_REDIRECTS = 4;
const MAX_HTML_BYTES = 768 * 1024;
const MAX_IMAGE_BYTES = 1536 * 1024; // 1.5 MB raw fetched before client WebP compression

const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

/** Kiểm tra nghiêm ngặt URL công khai để chống SSRF (chặn localhost, private IPv4/IPv6, link-local, metadata cloud) */
export function isSafePublicHttpUrl(rawUrl: string): boolean {
  let u: URL;
  try {
    u = new URL(rawUrl.trim());
  } catch {
    return false;
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
  if (u.username || u.password) return false;

  const host = u.hostname.toLowerCase().replace(/\.$/, '');
  if (!host) return false;

  // Chặn IPv6 literal & localhost/internal suffixes
  if (host.includes(':') || host.startsWith('[') || host.endsWith(']')) return false;
  if (
    host === 'localhost' ||
    host === '0.0.0.0' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.home.arpa')
  ) {
    return false;
  }

  // Chặn mọi địa chỉ IPv4 thuộc dải private / loopback / CGNAT / link-local / multicast
  const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const a = Number(ipv4Match[1]);
    const b = Number(ipv4Match[2]);
    const c = Number(ipv4Match[3]);
    const d = Number(ipv4Match[4]);
    if ([a, b, c, d].some((n) => n < 0 || n > 255)) return false;
    if (a === 0 || a === 10 || a === 127) return false;
    if (a === 169 && b === 254) return false;
    if (a === 172 && b >= 16 && b <= 31) return false;
    if (a === 192 && b === 168) return false;
    if (a === 100 && b >= 64 && b <= 127) return false;
    if (a >= 224) return false;
  }

  // Chặn dạng số nguyên thuần (VD: http://2130706433)
  if (/^\d+$/.test(host) || /^0x[0-9a-f]+$/i.test(host)) return false;
  if (!host.includes('.')) return false;

  return true;
}

async function readCappedBytes(
  res: Response,
  maxBytes: number,
  allowPartial: boolean
): Promise<Uint8Array | null> {
  const declared = Number(res.headers.get('content-length') ?? '');
  if (!allowPartial && Number.isFinite(declared) && declared > maxBytes) return null;
  if (!res.body) {
    const buf = new Uint8Array(await res.arrayBuffer());
    if (buf.byteLength > maxBytes) return allowPartial ? buf.slice(0, maxBytes) : null;
    return buf;
  }
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  let truncated = false;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      if (total + value.byteLength > maxBytes) {
        if (!allowPartial) {
          await reader.cancel();
          return null;
        }
        chunks.push(value.slice(0, maxBytes - total));
        total = maxBytes;
        truncated = true;
        await reader.cancel();
        break;
      }
      chunks.push(value);
      total += value.byteLength;
    }
  } finally {
    if (!truncated) reader.releaseLock();
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const ch of chunks) {
    out.set(ch, offset);
    offset += ch.byteLength;
  }
  return out;
}

async function fetchPublicSafe(
  rawUrl: string,
  accept: string
): Promise<{ res: Response; finalUrl: string } | null> {
  let current = rawUrl.trim();
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    if (!isSafePublicHttpUrl(current)) return null;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    let res: Response;
    try {
      res = await fetch(current, {
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent': BROWSER_UA,
          Accept: accept,
          'Accept-Language': 'vi-VN,vi;q=0.9,en;q=0.8'
        }
      });
    } catch {
      clearTimeout(timer);
      return null;
    }
    clearTimeout(timer);

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location');
      await res.body?.cancel().catch(() => undefined);
      if (!location) return null;
      try {
        current = new URL(location, current).toString();
      } catch {
        return null;
      }
      continue;
    }

    return { res, finalUrl: current };
  }
  return null;
}

function bytesToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  let binary = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    binary += String.fromCharCode(...bytes.subarray(i, i + step));
  }
  return btoa(binary);
}

function cleanProductTitle(raw: string | null | undefined, host: string): string {
  if (!raw) return '';
  let text = decodeHtmlEntities(raw).replace(/\s+/g, ' ').trim();
  // Gỡ hậu tố tên sàn / hãng bán lẻ phổ biến
  text = text
    .replace(
      /\s*[-|–•·]\s*(Shopee(\s+Việt\s+Nam)?|Lazada|Tiki|UNIQLO(\s+VN|\s+Vietnam)?|Coolmate|Routine|Yody|ZARA|H&M|Nike|Adidas|MUJI|Owen|Canifa|Biluxury|Aristino).*$/i,
      ''
    )
    .replace(/^Mua\s+/i, '')
    .trim();
  if (!text || text.toLowerCase() === host.toLowerCase()) return '';
  return text.slice(0, 120);
}

function extractJsonLdProduct(html: string): { name?: string; image?: string; description?: string } {
  const scriptRegex = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let match: RegExpExecArray | null;
  while ((match = scriptRegex.exec(html)) !== null) {
    try {
      const parsed = JSON.parse(match[1].trim()) as unknown;
      const queue: unknown[] = Array.isArray(parsed) ? [...parsed] : [parsed];
      while (queue.length > 0) {
        const node = queue.shift();
        if (!node || typeof node !== 'object') continue;
        const rec = node as Record<string, unknown>;
        if (Array.isArray(rec['@graph'])) {
          queue.push(...rec['@graph']);
        }
        const typeVal = rec['@type'];
        const isProduct =
          typeVal === 'Product' ||
          (Array.isArray(typeVal) && typeVal.includes('Product'));
        if (!isProduct) continue;

        const name = typeof rec.name === 'string' ? rec.name : undefined;
        const description = typeof rec.description === 'string' ? rec.description : undefined;
        let image: string | undefined;
        if (typeof rec.image === 'string') {
          image = rec.image;
        } else if (Array.isArray(rec.image)) {
          const firstStr = rec.image.find((x): x is string => typeof x === 'string');
          const firstObj = rec.image.find(
            (x): x is { url?: string } => Boolean(x && typeof x === 'object' && 'url' in x)
          );
          image = firstStr ?? (typeof firstObj?.url === 'string' ? firstObj.url : undefined);
        } else if (rec.image && typeof rec.image === 'object' && 'url' in rec.image) {
          const u = (rec.image as { url?: unknown }).url;
          if (typeof u === 'string') image = u;
        }
        if (name || image) return { name, image, description };
      }
    } catch {
      // Bỏ qua block JSON-LD lỗi cú pháp
    }
  }
  return {};
}

export function inferGarmentAttributesFromText(text: string): WardrobeUrlExtractResult['guessed'] {
  const lower = text.toLowerCase();

  let category: WardrobeCategory = 'top';
  if (/(giày|giay|sneaker|loafer|sandal|dép|dep|boot|oxford|derby|slip-on|running shoe|trainer)/i.test(lower)) {
    category = 'shoes';
  } else if (/(áo khoác|ao khoac|jacket|windbreaker|hoodie|blazer|cardigan|bomber|parka|coat|vest|gile)/i.test(lower)) {
    category = 'outerwear';
  } else if (/(quần|quan|jean|denim pants|chino|short|trouser|pants|jogger|kaki|khaki|slack)/i.test(lower)) {
    category = 'bottom';
  } else if (/(váy|vay|đầm|dam|jumpsuit|dress|nguyên bộ|set bộ|set bo)/i.test(lower)) {
    category = 'onepiece';
  } else if (/(mũ|nón|túi|balo|thắt lưng|dây nịt|kính|vớ|tất|cap|hat|bag|belt|watch|scarf)/i.test(lower)) {
    category = 'accessory';
  }

  let material = 'cotton';
  if (/(linen|vải đũi|vai dui|lanh)/i.test(lower)) material = 'linen';
  else if (/(da lộn|da lon|suede)/i.test(lower)) material = 'suede';
  else if (/(da trơn|da thật|da bò|leather|pu leather)/i.test(lower)) material = 'leather';
  else if (/(trượt nước|chống nước|vải dù|vai du|nylon|waterproof|water-repellent|gore-tex|eva)/i.test(lower)) {
    material = 'waterproof';
  } else if (/(jean|denim)/i.test(lower)) material = 'denim';
  else if (/(len|dệt kim|det kim|knit|wool|sweater)/i.test(lower)) material = 'knit';
  else if (/(thể thao|the thao|airism|dry-ex|polyester|poly|quick-dry|nhanh khô|nhanh kho|dri-fit)/i.test(lower)) {
    material = 'synthetic';
  }

  let colorPrimary = 'Đen';
  if (/(trắng kem|trang kem|kem|cream|ivory|off-white|off white)/i.test(lower)) colorPrimary = 'Trắng Kem';
  else if (/(trắng|trang|white)/i.test(lower)) colorPrimary = 'Trắng';
  else if (/(xanh navy|navy|xanh than|xanh đậm|dark blue)/i.test(lower)) colorPrimary = 'Xanh Navy';
  else if (/(xanh rêu|rêu|olive|army|xanh lá|green|moss)/i.test(lower)) colorPrimary = 'Xanh Rêu';
  else if (/(xanh dương|xanh biển|xanh nhạt|blue|sky|indigo)/i.test(lower)) colorPrimary = 'Xanh Dương';
  else if (/(be sáng|màu be|beige|sand|khaki|kaki|oatmeal)/i.test(lower)) colorPrimary = 'Be Sáng';
  else if (/(nâu|nau|brown|camel|tan|coffee|chestnut|chocolate)/i.test(lower)) colorPrimary = 'Nâu Đất';
  else if (/(xám sáng|light gray|light grey|ghi sáng)/i.test(lower)) colorPrimary = 'Xám Sáng';
  else if (/(xám|xam|ghi|grey|gray|charcoal)/i.test(lower)) colorPrimary = 'Xám Tro';
  else if (/(đỏ|do|burgundy|wine|maroon|red)/i.test(lower)) colorPrimary = 'Đỏ Đô';
  else if (/(đen|den|black)/i.test(lower)) colorPrimary = 'Đen';

  const waterSafe =
    material === 'waterproof' ||
    /(chịu nước|chiu nuoc|chống nước|chong nuoc|trượt nước|truot nuoc|nhanh khô|nhanh kho|waterproof|sandal|dép)/i.test(
      lower
    );

  let hemClearance: 'high' | 'normal' | 'floor_drag' = 'normal';
  if (/(short|đùi|ngắn|sandal|dép)/i.test(lower)) {
    hemClearance = 'high';
  } else if (/(ống rộng|ong rong|chạm gót|cham got|quét đất|quet dat|wide-leg|wide leg|baggy|maxi)/i.test(lower)) {
    hemClearance = 'floor_drag';
  }

  return { category, colorPrimary, material, waterSafe, hemClearance };
}

export function deriveGarmentClimateProfile(input: {
  category: WardrobeCategory;
  material: string;
  waterSafe: boolean;
  hemClearance: 'high' | 'normal' | 'floor_drag';
}): {
  warmthLevel: number;
  formality: number;
  climateModes: DaNangClimateMode[];
} {
  let warmthLevel = 2;
  if (input.material === 'linen' || input.hemClearance === 'high') warmthLevel = 1;
  else if (input.material === 'knit' || input.category === 'outerwear') warmthLevel = 3;
  else if (input.material === 'denim') warmthLevel = 3;

  let formality = 3;
  if (input.hemClearance === 'high' || input.material === 'synthetic') formality = 2;
  else if (input.material === 'leather' || input.material === 'suede') formality = 4;

  const modes: DaNangClimateMode[] = ['dry_warm'];
  if (warmthLevel <= 2) modes.push('extreme_heat');
  if (warmthLevel >= 2) modes.push('cool_humid');
  const rainOk =
    input.category === 'shoes'
      ? input.waterSafe
      : input.material !== 'suede' && input.hemClearance !== 'floor_drag' && warmthLevel <= 3;
  if (rainOk) modes.push('heavy_rain');

  return {
    warmthLevel,
    formality,
    climateModes: Array.from(new Set(modes))
  };
}

export async function extractGarmentFromProductUrl(
  rawUrl: string
): Promise<{ ok: true; data: WardrobeUrlExtractResult } | { ok: false; error: string; message: string; status: 400 | 422 }> {
  const trimmed = rawUrl.trim();
  if (!isSafePublicHttpUrl(trimmed)) {
    return {
      ok: false,
      error: 'UNSAFE_OR_INVALID_URL',
      message: 'Đường dẫn chưa hợp lệ hoặc không thuộc địa chỉ web công khai.',
      status: 400
    };
  }

  const fetched = await fetchPublicSafe(
    trimmed,
    'text/html,application/xhtml+xml,image/webp,image/jpeg,image/png,*/*;q=0.8'
  );
  if (!fetched || !fetched.res.ok) {
    await fetched?.res.body?.cancel().catch(() => undefined);
    return {
      ok: false,
      error: 'FETCH_FAILED',
      message: 'Trang web không phản hồi hoặc chặn lấy ảnh tự động. Bạn có thể copy ảnh rồi bấm Ctrl+V trực tiếp.',
      status: 422
    };
  }

  const finalUrlObj = new URL(fetched.finalUrl);
  const sourceHost = finalUrlObj.hostname.replace(/^www\./i, '');
  const contentType = (fetched.res.headers.get('content-type') ?? '').toLowerCase();

  // Trường hợp 1: Link trỏ trực tiếp tới tệp ảnh (JPG/PNG/WebP)
  if (contentType.startsWith('image/')) {
    const imgBytes = await readCappedBytes(fetched.res, MAX_IMAGE_BYTES, false).catch(() => null);
    const sniffed = imgBytes ? sniffLinkThumbnailMime(imgBytes) : null;
    if (!imgBytes || !sniffed) {
      return {
        ok: false,
        error: 'INVALID_REMOTE_IMAGE',
        message: 'Ảnh vượt quá 1,5 MB hoặc không phải định dạng JPG/PNG/WebP.',
        status: 422
      };
    }
    const slugTitle = decodeURIComponent(finalUrlObj.pathname.split('/').pop() ?? '')
      .replace(/\.[a-z0-9]{2,5}$/i, '')
      .replace(/[-_]+/g, ' ')
      .trim()
      .slice(0, 100);
    return {
      ok: true,
      data: {
        title: slugTitle,
        imageDataUrl: `data:${sniffed};base64,${bytesToBase64(imgBytes)}`,
        sourceHost,
        guessed: inferGarmentAttributesFromText(slugTitle)
      }
    };
  }

  // Trường hợp 2: Trang sản phẩm HTML (Shopee, Uniqlo, Coolmate, Zara, Routine...)
  const htmlBytes = await readCappedBytes(fetched.res, MAX_HTML_BYTES, true).catch(() => null);
  if (!htmlBytes || htmlBytes.byteLength === 0) {
    return {
      ok: false,
      error: 'EMPTY_PAGE',
      message: 'Không đọc được nội dung trang sản phẩm. Hãy thử copy ảnh rồi Ctrl+V.',
      status: 422
    };
  }
  const html = new TextDecoder('utf-8', { fatal: false }).decode(htmlBytes);
  const og = readOpenGraph(html);
  const ld = extractJsonLdProduct(html);
  const titleTagMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);

  const rawTitle = ld.name || og['og:title'] || og['twitter:title'] || titleTagMatch?.[1] || '';
  const title = cleanProductTitle(rawTitle, sourceHost);
  const description = ld.description || og['og:description'] || og['description'] || '';

  const candidateImageRaw = ld.image || og['og:image:secure_url'] || og['og:image'] || og['twitter:image'] || null;
  let imageDataUrl: string | null = null;
  if (candidateImageRaw) {
    let resolvedImageUrl: string | null = null;
    try {
      resolvedImageUrl = new URL(candidateImageRaw, fetched.finalUrl).toString();
    } catch {
      resolvedImageUrl = null;
    }
    if (resolvedImageUrl && isSafePublicHttpUrl(resolvedImageUrl)) {
      const imgFetch = await fetchPublicSafe(
        resolvedImageUrl,
        'image/webp,image/jpeg,image/png,image/*;q=0.8'
      );
      if (imgFetch?.res.ok) {
        const imgBytes = await readCappedBytes(imgFetch.res, MAX_IMAGE_BYTES, false).catch(() => null);
        const sniffed = imgBytes ? sniffLinkThumbnailMime(imgBytes) : null;
        if (imgBytes && sniffed) {
          imageDataUrl = `data:${sniffed};base64,${bytesToBase64(imgBytes)}`;
        }
      } else {
        await imgFetch?.res.body?.cancel().catch(() => undefined);
      }
    }
  }

  if (!title && !imageDataUrl) {
    return {
      ok: false,
      error: 'NO_PRODUCT_METADATA',
      message:
        'Trang bán hàng này yêu cầu đăng nhập hoặc chặn đọc tự động. Mẹo nhanh: Chuột phải vào ảnh → Copy Image rồi bấm Ctrl+V vào đây!',
      status: 422
    };
  }

  return {
    ok: true,
    data: {
      title,
      imageDataUrl,
      sourceHost,
      guessed: inferGarmentAttributesFromText(`${title} ${description}`)
    }
  };
}
