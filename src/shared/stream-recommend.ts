import { recommendedBitrateFor } from './stream-kit';
import type {
  StreamEncoder,
  StreamEncoderQuality,
  StreamPlatform,
  StreamResolution,
  StreamScaleFilter
} from './types';

export type GpuVendor = 'nvidia' | 'amd' | 'intel' | 'apple' | 'unknown';
export type GpuTier = 'modern_nvenc' | 'legacy_nvenc' | 'very_old_nvidia' | 'amd_amf' | 'non_nvidia' | 'unknown';

export interface ParsedGpuInfo {
  raw: string | null;
  displayName: string;
  vendor: GpuVendor;
  tier: GpuTier;
  supportsAv1: boolean;
  isHighEndRtx: boolean;
  isRtx30Plus: boolean;
}

export interface StreamHardwareProbe {
  gpuRaw: string | null;
  cpuCores: number;
  ramGb: number | null;
  screenWidth: number;
  screenHeight: number;
  uploadMbps: number | null;
  pingMs: number | null;
  uploadNote?: string | null;
}

export interface StreamRecommendation {
  platform: StreamPlatform;
  encoder: StreamEncoder;
  encoderQuality: StreamEncoderQuality;
  scaleFilter: StreamScaleFilter;
  resolution: StreamResolution;
  fps: 30 | 60;
  videoBitrateKbps: number;
  audioBitrateKbps: 128 | 160 | 192;
  overlayFps: 30 | 60;
  highPriority: boolean;
  tierLabel: 'Mạnh · Tối đa' | 'Ổn định · Cân bằng' | 'Tiết kiệm máy & mạng';
  gpu: ParsedGpuInfo;
  reasons: string[];
  warnings: string[];
}

/**
 * Làm sạch chuỗi WebGL UNMASKED_RENDERER_WEBGL và phân loại khả năng NVENC / AV1 / HEVC / AMD AMF.
 */
export function parseGpuInfo(rawRenderer: string | null | undefined): ParsedGpuInfo {
  const raw = rawRenderer?.trim() || null;
  const emptyFlags = { supportsAv1: false, isHighEndRtx: false, isRtx30Plus: false };
  if (!raw) {
    return { raw: null, displayName: 'Trình duyệt ẩn tên card', vendor: 'unknown', tier: 'unknown', ...emptyFlags };
  }

  let clean = raw;
  const angleMatch = raw.match(
    /^ANGLE\s*\((?:[^,]+,\s*)?([^,()]+?)(?:\s*\(0x[0-9a-f]+\))?(?:\s+Direct3D|\s+OpenGL|\s+Vulkan|,|\))/i
  );
  if (angleMatch?.[1]) {
    clean = angleMatch[1].trim();
  }
  clean = clean.replace(/\s+Direct3D\d+.*$/i, '').replace(/\s+vs_\d+_\d+.*$/i, '').trim() || raw;

  const lower = raw.toLowerCase();

  if (lower.includes('swiftshader') || lower.includes('llvmpipe') || lower.includes('microsoft basic render')) {
    return {
      raw,
      displayName: 'Đồ hoạ phần mềm (không có GPU rời)',
      vendor: 'unknown',
      tier: 'non_nvidia',
      ...emptyFlags
    };
  }

  if (lower.includes('nvidia') || lower.includes('geforce') || lower.includes('quadro')) {
    const isVeryOld = /\b(gt|gtx)\s*(6\d{2}|7\d{2})\b/i.test(raw);
    if (isVeryOld) {
      return { raw, displayName: clean, vendor: 'nvidia', tier: 'very_old_nvidia', ...emptyFlags };
    }
    const supportsAv1 = /\brtx\s*(4\d{3}|5\d{3})\b/i.test(raw);
    const isHighEndRtx = /\brtx\s*(30[7-9]0|40[6-9]0|50\d{2})\b/i.test(raw);
    const isRtx30Plus = /\brtx\s*(3\d{3}|4\d{3}|5\d{3})\b/i.test(raw);
    const isModern =
      /\brtx\s*(2\d{3}|3\d{3}|4\d{3}|5\d{3}|a\d{3,4})\b/i.test(raw) || /\bgtx\s*16\d{2}\b/i.test(raw);
    if (isModern) {
      return {
        raw,
        displayName: clean,
        vendor: 'nvidia',
        tier: 'modern_nvenc',
        supportsAv1,
        isHighEndRtx,
        isRtx30Plus
      };
    }
    return { raw, displayName: clean, vendor: 'nvidia', tier: 'legacy_nvenc', ...emptyFlags };
  }

  if (lower.includes('amd') || lower.includes('radeon')) {
    const isDiscreteRx = /\brx\s*\d{3,4}\b/i.test(raw) || /\bradeon\s+(pro|vega|vii)\b/i.test(raw);
    return {
      raw,
      displayName: clean,
      vendor: 'amd',
      tier: isDiscreteRx ? 'amd_amf' : 'non_nvidia',
      ...emptyFlags
    };
  }

  if (lower.includes('intel')) {
    return { raw, displayName: clean, vendor: 'intel', tier: 'non_nvidia', ...emptyFlags };
  }

  if (lower.includes('apple')) {
    return { raw, displayName: clean, vendor: 'apple', tier: 'non_nvidia', ...emptyFlags };
  }

  return { raw, displayName: clean.slice(0, 64), vendor: 'unknown', tier: 'unknown', ...emptyFlags };
}

interface QualityStep {
  resolution: StreamResolution;
  fps: 30 | 60;
}

const QUALITY_LADDER: QualityStep[] = [
  { resolution: '720p', fps: 30 }, // index 0
  { resolution: '720p', fps: 60 }, // index 1
  { resolution: '1080p', fps: 30 }, // index 2
  { resolution: '1080p', fps: 60 }, // index 3
  { resolution: '1440p', fps: 60 }, // index 4 (2K — VP9 YouTube)
  { resolution: '2160p', fps: 60 } // index 5 (4K)
];

/**
 * Chấm trọn bộ cấu hình OBS hợp lý nhất từ phần cứng & mạng thực tế:
 * Encoder (AV1 / HEVC / H.264 / AMD AMF / x264), Preset chất lượng (p6/p5/p4 · faster/veryfast/superfast),
 * Bộ lọc thu phóng (Lanczos / Bicubic), Độ phân giải (720p–4K), Bitrate Video & Audio, Overlay FPS và ProcessPriority.
 */
export function recommendStreamConfig(
  probe: StreamHardwareProbe,
  platform: StreamPlatform
): StreamRecommendation {
  const gpu = parseGpuInfo(probe.gpuRaw);
  const cores = Math.max(1, Math.round(probe.cpuCores || 4));
  const reasons: string[] = [];
  const warnings: string[] = [];
  const maxDim = Math.max(probe.screenWidth || 0, probe.screenHeight || 0);

  // 1. Chọn Encoder + Preset chất lượng + Scale Filter + trần phần cứng
  let encoder: StreamEncoder = 'x264';
  let encoderQuality: StreamEncoderQuality = 'balanced';
  let scaleFilter: StreamScaleFilter = 'bicubic';
  let hwMaxIndex = 1;

  if (gpu.tier === 'modern_nvenc') {
    if (platform === 'youtube' && gpu.supportsAv1) {
      encoder = 'nvenc_av1';
      reasons.push(`Card ${gpu.displayName} hỗ trợ NVENC AV1 trên YouTube — sắc nét vượt trội cùng mức bitrate.`);
    } else if (platform === 'youtube') {
      encoder = 'nvenc_hevc';
      reasons.push(`Card ${gpu.displayName} hỗ trợ NVENC HEVC (H.265) trên YouTube — nét hơn H.264 ~30%.`);
    } else {
      encoder = 'nvenc';
      reasons.push(`Card ${gpu.displayName} hỗ trợ NVENC đời mới — kéo mượt 60 FPS mà không tụt FPS game.`);
    }

    encoderQuality = gpu.isHighEndRtx ? 'quality' : 'balanced';
    scaleFilter = 'lanczos';

    if (platform === 'youtube' && gpu.isHighEndRtx && maxDim >= 3840) {
      hwMaxIndex = 5; // 4K60
    } else if (platform === 'youtube' && gpu.isRtx30Plus && maxDim >= 2560) {
      hwMaxIndex = 4; // 2K 1440p60
    } else {
      hwMaxIndex = 3; // 1080p60
    }
  } else if (gpu.tier === 'legacy_nvenc') {
    encoder = 'nvenc';
    encoderQuality = 'performance'; // p4 nhẹ GPU
    scaleFilter = 'bicubic';
    hwMaxIndex = 1;
    reasons.push(`Card ${gpu.displayName} dùng NVENC (preset p4) ở 720p60 để giữ FPS game ổn định nhất.`);
  } else if (gpu.tier === 'amd_amf') {
    encoder = 'amd';
    const isModernAmd = /\brx\s*(6\d{3}|7\d{3}|9\d{3})\b/i.test(gpu.raw ?? '');
    encoderQuality = isModernAmd ? 'quality' : 'balanced';
    scaleFilter = isModernAmd ? 'lanczos' : 'bicubic';
    hwMaxIndex = isModernAmd ? 3 : 1;
    reasons.push(`Phát hiện card rời ${gpu.displayName} — dùng AMD AMF phần cứng nhẹ hơn nhiều so với CPU x264.`);
  } else if (gpu.tier === 'very_old_nvidia') {
    encoder = 'x264';
    encoderQuality = cores >= 8 ? 'balanced' : 'performance';
    scaleFilter = 'bicubic';
    hwMaxIndex = cores >= 8 ? 1 : 0;
    warnings.push(
      `Card ${gpu.displayName} đời cũ dễ gặp lỗi NVENC trên OBS mới nhất — tự chuyển sang CPU x264 cho an toàn.`
    );
  } else if (gpu.tier === 'non_nvidia') {
    encoder = 'x264';
    if (cores >= 16) {
      encoderQuality = 'quality'; // faster
      scaleFilter = 'lanczos';
      hwMaxIndex = 3;
      reasons.push(`CPU rất khoẻ (${cores} luồng) — dùng x264 preset faster + Lanczos mượt 1080p60.`);
    } else if (cores >= 12) {
      encoderQuality = 'balanced';
      scaleFilter = 'bicubic';
      hwMaxIndex = 3;
      reasons.push(`Không có card rời, nhưng CPU ${cores} luồng đủ khoẻ cho x264 1080p60.`);
    } else if (cores >= 8) {
      encoderQuality = 'balanced';
      scaleFilter = 'bicubic';
      hwMaxIndex = 1;
      reasons.push(`Không có card rời — dùng CPU x264 (${cores} luồng) ở mức 720p60 để tránh giật game.`);
    } else {
      encoderQuality = 'performance'; // superfast
      scaleFilter = 'bicubic';
      hwMaxIndex = 0;
      warnings.push(`Máy không có card rời và CPU chỉ ${cores} luồng — giữ 720p30 (superfast) để game mượt.`);
    }
  } else {
    encoder = 'x264';
    encoderQuality = cores >= 16 ? 'quality' : cores >= 8 ? 'balanced' : 'performance';
    scaleFilter = cores >= 12 ? 'lanczos' : 'bicubic';
    hwMaxIndex = cores >= 12 ? 3 : cores >= 8 ? 1 : 0;
    warnings.push(
      'Trình duyệt đang ẩn tên card đồ hoạ nên tạm chọn CPU x264. Nếu máy quán có card NVIDIA/AMD, bạn có thể chọn lại ở bước 1.'
    );
  }

  if (platform !== 'tiktok' && maxDim > 0 && maxDim < 1600 && hwMaxIndex > 1) {
    hwMaxIndex = 1;
    reasons.push(`Màn hình máy này là ${probe.screenWidth}×${probe.screenHeight} nên xuất 720p gọn và sắc nét hơn.`);
  }

  // 2. Trần tốc độ mạng Upload (giữ 65% cho stream, chừa 35% cho game & Discord)
  let netMaxIndex = 5;
  let safeBitrateCapKbps = 35000;
  let audioBitrateKbps: 128 | 160 | 192 = 160;

  if (typeof probe.uploadMbps === 'number' && Number.isFinite(probe.uploadMbps) && probe.uploadMbps > 0) {
    const up = probe.uploadMbps;
    safeBitrateCapKbps = Math.max(1800, Math.floor(up * 1000 * 0.65));

    if (up >= 45 && platform === 'youtube') {
      netMaxIndex = 5;
      audioBitrateKbps = 192;
      reasons.push(`Upload ${up.toFixed(1)} Mbps — dư sức chạy 2K/4K 60 FPS cùng âm thanh 192 kbps.`);
    } else if (up >= 22 && platform === 'youtube') {
      netMaxIndex = 4;
      audioBitrateKbps = 192;
      reasons.push(
        hwMaxIndex >= 4
          ? `Upload ${up.toFixed(1)} Mbps — kéo mượt 2K 1440p60 (14.000 kbps) + Audio 192 kbps.`
          : `Upload ${up.toFixed(1)} Mbps — dư sức 1080p60 + Audio 192 kbps (có thể tự chọn 2K 1440p60 để YouTube bật VP9).`
      );
    } else if (up >= 12) {
      netMaxIndex = 3;
      audioBitrateKbps = 192;
      reasons.push(`Upload ${up.toFixed(1)} Mbps — dư sức 1080p60 + Audio 192 kbps không nhảy ping game.`);
    } else if (up >= 8) {
      netMaxIndex = platform === 'tiktok' ? 3 : 1;
      audioBitrateKbps = 160;
      reasons.push(
        platform === 'tiktok'
          ? `Upload ${up.toFixed(1)} Mbps đủ cho TikTok 9:16 1080p60 (4.500 kbps).`
          : `Upload ${up.toFixed(1)} Mbps — hạ về 720p60 giúp khung hình mượt và không rớt frame.`
      );
    } else if (up >= 5) {
      netMaxIndex = 1;
      audioBitrateKbps = 160;
      warnings.push(`Upload chỉ ${up.toFixed(1)} Mbps — giới hạn bitrate quanh 3.200–3.500 kbps để giữ ping game ổn định.`);
    } else {
      netMaxIndex = 0;
      audioBitrateKbps = 128;
      warnings.push(`Mạng Upload yếu (${up.toFixed(1)} Mbps) — hạ 720p30 & Audio 128 kbps hoặc kiểm tra lại dây mạng.`);
    }

    if (typeof probe.pingMs === 'number' && probe.pingMs > 90) {
      warnings.push(`Độ trễ mạng khá cao (${Math.round(probe.pingMs)} ms) — nên kiểm tra quán có đang bị nghẽn mạng không.`);
    }
  } else {
    netMaxIndex = 3;
    warnings.push(
      probe.uploadNote || 'Chưa đo được tốc độ mạng Upload — cấu hình đang tạm tính theo phần cứng máy.'
    );
  }

  // 3. Chốt mức hợp lý nhất
  const finalIndex = Math.min(hwMaxIndex, netMaxIndex);
  const chosen = QUALITY_LADDER[finalIndex] ?? QUALITY_LADDER[1];
  if (chosen.resolution === '1440p' || chosen.resolution === '2160p') {
    scaleFilter = 'lanczos';
  }
  const baseBitrate = recommendedBitrateFor(platform, chosen.resolution, chosen.fps);
  const videoBitrateKbps = Math.max(
    1800,
    Math.min(baseBitrate, Math.round(safeBitrateCapKbps / 100) * 100)
  );
  const overlayFps: 30 | 60 =
    chosen.fps === 60 && (gpu.tier === 'modern_nvenc' || gpu.tier === 'amd_amf' || cores >= 12) ? 60 : 30;

  const tierLabel: StreamRecommendation['tierLabel'] =
    finalIndex >= 3
      ? 'Mạnh · Tối đa'
      : finalIndex >= 1
        ? 'Ổn định · Cân bằng'
        : 'Tiết kiệm máy & mạng';

  return {
    platform,
    encoder,
    encoderQuality,
    scaleFilter,
    resolution: chosen.resolution,
    fps: chosen.fps,
    videoBitrateKbps,
    audioBitrateKbps,
    overlayFps,
    highPriority: true,
    tierLabel,
    gpu,
    reasons,
    warnings
  };
}
