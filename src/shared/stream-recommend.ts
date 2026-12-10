import { recommendedBitrateFor } from './stream-kit';
import type { StreamEncoder, StreamPlatform, StreamResolution } from './types';

export type GpuVendor = 'nvidia' | 'amd' | 'intel' | 'apple' | 'unknown';
export type GpuTier = 'modern_nvenc' | 'legacy_nvenc' | 'very_old_nvidia' | 'non_nvidia' | 'unknown';

export interface ParsedGpuInfo {
  raw: string | null;
  displayName: string;
  vendor: GpuVendor;
  tier: GpuTier;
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
  resolution: StreamResolution;
  fps: 30 | 60;
  videoBitrateKbps: number;
  tierLabel: 'Mạnh · Tối đa' | 'Ổn định · Cân bằng' | 'Tiết kiệm máy & mạng';
  gpu: ParsedGpuInfo;
  reasons: string[];
  warnings: string[];
}

/**
 * Làm sạch chuỗi WebGL UNMASKED_RENDERER_WEBGL và phân loại khả năng NVENC.
 * VD: "ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 (0x00002504) Direct3D11 vs_5_0 ps_5_0, D3D11)" -> "NVIDIA GeForce RTX 3060"
 */
export function parseGpuInfo(rawRenderer: string | null | undefined): ParsedGpuInfo {
  const raw = rawRenderer?.trim() || null;
  if (!raw) {
    return { raw: null, displayName: 'Trình duyệt ẩn tên card', vendor: 'unknown', tier: 'unknown' };
  }

  // Làm gọn chuỗi ANGLE (...)
  let clean = raw;
  const angleMatch = raw.match(/^ANGLE\s*\((?:[^,]+,\s*)?([^,()]+?)(?:\s*\(0x[0-9a-f]+\))?(?:\s+Direct3D|\s+OpenGL|\s+Vulkan|,|\))/i);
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
      tier: 'non_nvidia'
    };
  }

  if (lower.includes('nvidia') || lower.includes('geforce') || lower.includes('quadro')) {
    // Card rất cũ (GT 7xx, GTX 6xx/7xx) dễ lỗi NVENC với OBS 30+ / driver mới
    const isVeryOld = /\b(gt|gtx)\s*(6\d{2}|7\d{2})\b/i.test(raw);
    if (isVeryOld) {
      return { raw, displayName: clean, vendor: 'nvidia', tier: 'very_old_nvidia' };
    }
    // Modern NVENC (Turing/Ampere/Ada/Blackwell): RTX 20xx-50xx, GTX 16xx, RTX A-series
    const isModern =
      /\brtx\s*(2\d{3}|3\d{3}|4\d{3}|5\d{3}|a\d{3,4})\b/i.test(raw) ||
      /\bgtx\s*16\d{2}\b/i.test(raw);
    if (isModern) {
      return { raw, displayName: clean, vendor: 'nvidia', tier: 'modern_nvenc' };
    }
    // GTX 9xx / 10xx hoặc NVIDIA khác
    return { raw, displayName: clean, vendor: 'nvidia', tier: 'legacy_nvenc' };
  }

  if (lower.includes('amd') || lower.includes('radeon')) {
    return { raw, displayName: clean, vendor: 'amd', tier: 'non_nvidia' };
  }

  if (lower.includes('intel')) {
    return { raw, displayName: clean, vendor: 'intel', tier: 'non_nvidia' };
  }

  if (lower.includes('apple')) {
    return { raw, displayName: clean, vendor: 'apple', tier: 'non_nvidia' };
  }

  return { raw, displayName: clean.slice(0, 64), vendor: 'unknown', tier: 'unknown' };
}

interface QualityStep {
  resolution: StreamResolution;
  fps: 30 | 60;
}

const QUALITY_LADDER: QualityStep[] = [
  { resolution: '720p', fps: 30 }, // index 0 (nhẹ nhất)
  { resolution: '720p', fps: 60 }, // index 1 (mượt cho game, nhẹ mạng)
  { resolution: '1080p', fps: 30 }, // index 2
  { resolution: '1080p', fps: 60 }, // index 3 (Full HD mượt)
  { resolution: '1440p', fps: 60 }, // index 4 (2K — mở khoá VP9 nét trên YouTube)
  { resolution: '2160p', fps: 60 } // index 5 (4K Ultra HD)
];

/**
 * Đưa ra bản cấu hình OBS hợp lý nhất từ thông số phần cứng & tốc độ Upload đo thật.
 * Lưu ý: Phần mềm OBS luôn dùng bản mới nhất (Portable x64 hoặc OBS có sẵn trên máy quán),
 * chỉ điều chỉnh Encoder + Độ phân giải + FPS + Bitrate cho khớp máy & mạng.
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
  const isHighEndRtx = Boolean(gpu.raw && /\brtx\s*(30[7-9]0|40[6-9]0|50\d{2})\b/i.test(gpu.raw));
  const isRtx30Plus = Boolean(gpu.raw && /\brtx\s*(3\d{3}|4\d{3}|5\d{3})\b/i.test(gpu.raw));

  // 1. Chọn Encoder + trần phần cứng
  let encoder: StreamEncoder = 'x264';
  let hwMaxIndex = 1; // mặc định 720p60

  if (gpu.tier === 'modern_nvenc') {
    encoder = 'nvenc';
    if (platform === 'youtube' && isHighEndRtx && maxDim >= 3840) {
      hwMaxIndex = 5; // 4K60
      reasons.push(`Card ${gpu.displayName} + màn 4K hỗ trợ NVENC mượt tới 4K 2160p60.`);
    } else if (platform === 'youtube' && isRtx30Plus && maxDim >= 2560) {
      hwMaxIndex = 4; // 2K 1440p60
      reasons.push(
        `Card ${gpu.displayName} + màn 2K — kéo mượt 1440p60 giúp YouTube bật VP9 sắc nét hơn hẳn 1080p.`
      );
    } else {
      hwMaxIndex = 3; // 1080p60
      reasons.push(`Card ${gpu.displayName} hỗ trợ NVENC đời mới — kéo mượt 1080p60 mà không tụt FPS game.`);
    }
  } else if (gpu.tier === 'legacy_nvenc') {
    encoder = 'nvenc';
    hwMaxIndex = 1; // 720p60 mượt hơn 1080p30 khi chơi game
    reasons.push(`Card ${gpu.displayName} hỗ trợ NVENC — chọn 720p60 để giữ FPS game ổn định nhất.`);
  } else if (gpu.tier === 'very_old_nvidia') {
    encoder = 'x264';
    hwMaxIndex = cores >= 8 ? 1 : 0;
    warnings.push(
      `Card ${gpu.displayName} đời cũ dễ gặp lỗi NVENC trên OBS mới nhất — tự chuyển sang CPU x264 cho an toàn.`
    );
  } else if (gpu.tier === 'non_nvidia') {
    encoder = 'x264';
    if (cores >= 12) {
      hwMaxIndex = 3;
      reasons.push(`Không có card NVIDIA (${gpu.displayName}), nhưng CPU ${cores} luồng đủ khoẻ cho x264.`);
    } else if (cores >= 8) {
      hwMaxIndex = 1;
      reasons.push(`Không có card NVIDIA — dùng CPU x264 (${cores} luồng) ở mức 720p60 để tránh giật game.`);
    } else {
      hwMaxIndex = 0;
      warnings.push(`Máy không có card NVIDIA và CPU chỉ ${cores} luồng — nên giữ 720p30 để game mượt.`);
    }
  } else {
    // Trình duyệt ẩn GPU -> chọn an toàn theo CPU, đồng thời nhắc .bat sẽ tự kiểm tra lại GPU Windows
    encoder = 'x264';
    hwMaxIndex = cores >= 12 ? 3 : cores >= 8 ? 1 : 0;
    warnings.push(
      'Trình duyệt đang ẩn tên card đồ hoạ nên tạm chọn CPU x264. Nếu máy quán có card NVIDIA, bạn có thể bấm chọn lại NVIDIA NVENC.'
    );
  }

  // Kiểm tra màn hình quá nhỏ (VD: 1366×768) cho nền tảng ngang
  if (platform !== 'tiktok' && maxDim > 0 && maxDim < 1600 && hwMaxIndex > 1) {
    hwMaxIndex = 1;
    reasons.push(`Màn hình máy này là ${probe.screenWidth}×${probe.screenHeight} nên xuất 720p gọn và sắc nét hơn.`);
  }

  // 2. Trần tốc độ mạng Upload (giữ 65% cho stream, chừa 35% cho game & Discord)
  let netMaxIndex = 5;
  let safeBitrateCapKbps = 35000;

  if (typeof probe.uploadMbps === 'number' && Number.isFinite(probe.uploadMbps) && probe.uploadMbps > 0) {
    const up = probe.uploadMbps;
    safeBitrateCapKbps = Math.max(1800, Math.floor(up * 1000 * 0.65));

    if (up >= 45 && platform === 'youtube') {
      netMaxIndex = 5;
      reasons.push(`Upload đo được ${up.toFixed(1)} Mbps — dư sức chạy tới 2K 1440p60 hoặc 4K 2160p60.`);
    } else if (up >= 22 && platform === 'youtube') {
      netMaxIndex = 4;
      reasons.push(
        hwMaxIndex >= 4
          ? `Upload đo được ${up.toFixed(1)} Mbps — đủ kéo mượt 2K 1440p60 (14.000 kbps) không nhảy ping game.`
          : `Upload đo được ${up.toFixed(1)} Mbps — dư sức 1080p60 (cũng có thể tự nâng lên 2K 1440p60 để YouTube bật VP9).`
      );
    } else if (up >= 12) {
      netMaxIndex = 3;
      reasons.push(`Upload đo được ${up.toFixed(1)} Mbps — dư sức đẩy mượt 1080p60 không nhảy ping game.`);
    } else if (up >= 8) {
      netMaxIndex = platform === 'tiktok' ? 3 : 1;
      reasons.push(
        platform === 'tiktok'
          ? `Upload ${up.toFixed(1)} Mbps đủ cho TikTok 9:16 1080p60 (4.500 kbps).`
          : `Upload ${up.toFixed(1)} Mbps — hạ về 720p60 giúp khung hình mượt và không rớt frame.`
      );
    } else if (up >= 5) {
      netMaxIndex = 1;
      warnings.push(`Upload chỉ ${up.toFixed(1)} Mbps — giới hạn bitrate quanh 3.200–3.500 kbps để giữ ping game ổn định.`);
    } else {
      netMaxIndex = 0;
      warnings.push(`Mạng Upload yếu (${up.toFixed(1)} Mbps) — chỉ nên live 720p30 hoặc kiểm tra lại dây mạng/đổi máy.`);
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

  // 3. Chốt mức hợp lý nhất (min giữa phần cứng & mạng)
  const finalIndex = Math.min(hwMaxIndex, netMaxIndex);
  const chosen = QUALITY_LADDER[finalIndex] ?? QUALITY_LADDER[1];
  const baseBitrate = recommendedBitrateFor(platform, chosen.resolution, chosen.fps);
  const videoBitrateKbps = Math.max(
    1800,
    Math.min(baseBitrate, Math.round(safeBitrateCapKbps / 100) * 100)
  );

  const tierLabel: StreamRecommendation['tierLabel'] =
    finalIndex >= 3
      ? 'Mạnh · Tối đa'
      : finalIndex >= 1
        ? 'Ổn định · Cân bằng'
        : 'Tiết kiệm máy & mạng';

  return {
    platform,
    encoder,
    resolution: chosen.resolution,
    fps: chosen.fps,
    videoBitrateKbps,
    tierLabel,
    gpu,
    reasons,
    warnings
  };
}
