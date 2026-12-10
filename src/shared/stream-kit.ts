import type {
  StreamEncoder,
  StreamKitConfig,
  StreamOverlayKind,
  StreamPlatform,
  StreamResolution
} from './types';

export const STREAM_PLATFORM_META: Record<
  StreamPlatform,
  {
    label: string;
    shortLabel: string;
    orientation: '16:9 ngang' | '9:16 dọc';
    defaultResolution: StreamResolution;
    defaultFps: 30 | 60;
    defaultBitrateKbps: number;
    recommendedRange: string;
    minUploadMbps: number;
    rtmpServiceName: string;
    defaultRtmpServer: string;
    note: string;
  }
> = {
  youtube: {
    label: 'YouTube Live',
    shortLabel: 'YouTube 16:9',
    orientation: '16:9 ngang',
    defaultResolution: '1080p',
    defaultFps: 60,
    defaultBitrateKbps: 6500,
    recommendedRange: '6.000 – 9.000 kbps',
    minUploadMbps: 12,
    rtmpServiceName: 'YouTube - RTMPS',
    defaultRtmpServer: 'rtmps://a.rtmps.youtube.com:443/live2',
    note: 'Ổn định nhất ở 1080p60 (6.500 kbps) với NVENC trên máy tiệm net.'
  },
  facebook: {
    label: 'Facebook Gaming / Live',
    shortLabel: 'Facebook 16:9',
    orientation: '16:9 ngang',
    defaultResolution: '1080p',
    defaultFps: 60,
    defaultBitrateKbps: 6000,
    recommendedRange: '4.000 – 6.000 kbps',
    minUploadMbps: 10,
    rtmpServiceName: 'Facebook Live',
    defaultRtmpServer: 'rtmps://live-api-s.facebook.com:443/rtmp/',
    note: 'Facebook giới hạn trần phổ biến ở 6.000 kbps (1080p60) hoặc 4.000 kbps (720p60).'
  },
  tiktok: {
    label: 'TikTok Live',
    shortLabel: 'TikTok 9:16',
    orientation: '9:16 dọc',
    defaultResolution: '1080p',
    defaultFps: 60,
    defaultBitrateKbps: 4500,
    recommendedRange: '3.500 – 5.000 kbps',
    minUploadMbps: 8,
    rtmpServiceName: 'Custom',
    defaultRtmpServer: '',
    note: 'Khung dọc 1080×1920. Dùng RTMP tuỳ chọn (nếu có Stream Key) hoặc bật Virtual Camera đưa vào TikTok Live Studio.'
  }
};

export const STREAM_ENCODER_META: Record<
  StreamEncoder,
  { label: string; shortLabel: string; youtubeOnly?: boolean; description: string }
> = {
  nvenc: {
    label: 'NVIDIA NVENC (H.264)',
    shortLabel: 'NVENC H.264',
    description: 'Tương thích mọi nền tảng (YouTube, Facebook, TikTok), stream mượt không tụt FPS game.'
  },
  nvenc_hevc: {
    label: 'NVIDIA NVENC HEVC (H.265)',
    shortLabel: 'NVENC HEVC',
    youtubeOnly: true,
    description: 'Chỉ YouTube · GTX 16xx / RTX 20–50xx — nét hơn H.264 khoảng 30% cùng mức bitrate.'
  },
  nvenc_av1: {
    label: 'NVIDIA NVENC AV1',
    shortLabel: 'NVENC AV1',
    youtubeOnly: true,
    description: 'Chỉ YouTube · RTX 40xx / 50xx — chất lượng sắc nét nhất, tiết kiệm băng thông ~45%.'
  },
  amd: {
    label: 'AMD AMF (H.264)',
    shortLabel: 'AMD AMF',
    description: 'Dành cho máy quán dùng card rời AMD Radeon RX, nhẹ hơn nhiều so với CPU x264.'
  },
  x264: {
    label: 'CPU (x264)',
    shortLabel: 'CPU x264',
    description: 'Dự phòng an toàn khi máy không có card rời hoặc dùng card đời quá cũ.'
  }
};

export const STREAM_QUALITY_LABELS: Record<'performance' | 'balanced' | 'quality', string> = {
  performance: 'Nhẹ máy (p4 / superfast)',
  balanced: 'Cân bằng (p5 / veryfast)',
  quality: 'Chất lượng cao (p6 / faster)'
};

export const STREAM_OVERLAY_KIND_LABEL: Record<StreamOverlayKind, string> = {
  alert: 'Alert Box (Thông báo Sub/Donate)',
  chat: 'Khung Chat',
  donate: 'Donate / QR',
  custom: 'Overlay khác'
};

export const STREAM_CHECKLIST_ITEMS: Array<{
  id: string;
  label: string;
  hint: string;
  phase: 'before' | 'after';
}> = [
  {
    id: 'mic-check',
    label: 'Chọn đúng Mic tai nghe quán net & thử nói (đèn xanh chạm -12dB đến -6dB)',
    hint: 'Trong OBS → Audio Mixer → bấm bánh răng ở Mic quán net → Properties chọn tai nghe đang đeo.',
    phase: 'before'
  },
  {
    id: 'game-audio',
    label: 'Kéo âm lượng Game/Desktop xuống khoảng -12dB đến -18dB',
    hint: 'Giữ giọng nói nổi hơn tiếng súng/nhạc game (bộ OBS dựng sẵn đã hạ mặc định xuống ~25%).',
    phase: 'before'
  },
  {
    id: 'cam-game',
    label: 'Bật game trước rồi kiểm tra Scene "Game + Cam" có lên hình & webcam chưa',
    hint: 'Nếu game không lên ở Game Capture, bấm con mắt mở nguồn "Màn hình (Dự phòng)".',
    phase: 'before'
  },
  {
    id: 'speed-test',
    label: 'Kiểm tra mạng Upload của máy quán đạt ít nhất 10–15 Mbps',
    hint: 'Mở nhanh speedtest.net hoặc fast.com — mạng thấp hơn 8 Mbps nên hạ về 720p60 (4.000 kbps).',
    phase: 'before'
  },
  {
    id: 'stream-key',
    label: 'Dán Stream Key trực tiếp vào OBS (hoặc bật Virtual Camera cho TikTok Live Studio)',
    hint: 'OBS → Settings → Stream → dán Stream Key. Không lưu Stream Key thành file chữ trên máy quán.',
    phase: 'before'
  },
  {
    id: 'cleanup-leave',
    label: 'Trước khi trả máy: chạy file DON-DEP-KHI-VE.bat & đăng xuất trình duyệt',
    hint: 'Xoá sạch thư mục OBS-Nhip, profile trên máy, xoá bộ nhớ tạm (Clipboard) và đăng xuất Nhịp / Google.',
    phase: 'after'
  }
];

export const DEFAULT_STREAM_KIT_CONFIG: Omit<StreamKitConfig, 'updatedAt'> = {
  activePlatform: 'youtube',
  encoder: 'nvenc',
  resolution: '1080p',
  fps: 60,
  videoBitrateKbps: 6500,
  audioBitrateKbps: 160,
  encoderQuality: 'balanced',
  scaleFilter: 'bicubic',
  overlayFps: 30,
  highPriority: true,
  customRtmpServer: '',
  micFilters: {
    rnnoise: true,
    noiseGate: true,
    compressor: true,
    limiter: true
  },
  scenes: {
    startingSoon: true,
    gameplayCam: true,
    justChatting: true,
    beRightBack: true
  },
  overlays: [],
  notes: ''
};

export function getCanvasDimensions(
  platform: StreamPlatform,
  resolution: StreamResolution
): { baseWidth: number; baseHeight: number; outputWidth: number; outputHeight: number } {
  const isVertical = platform === 'tiktok';
  if (isVertical) {
    if (resolution === '2160p') {
      return { baseWidth: 2160, baseHeight: 3840, outputWidth: 2160, outputHeight: 3840 };
    }
    if (resolution === '1440p') {
      return { baseWidth: 1440, baseHeight: 2560, outputWidth: 1440, outputHeight: 2560 };
    }
    if (resolution === '720p') {
      return { baseWidth: 1080, baseHeight: 1920, outputWidth: 720, outputHeight: 1280 };
    }
    return { baseWidth: 1080, baseHeight: 1920, outputWidth: 1080, outputHeight: 1920 };
  }
  if (resolution === '2160p') {
    return { baseWidth: 3840, baseHeight: 2160, outputWidth: 3840, outputHeight: 2160 };
  }
  if (resolution === '1440p') {
    return { baseWidth: 2560, baseHeight: 1440, outputWidth: 2560, outputHeight: 1440 };
  }
  if (resolution === '720p') {
    return { baseWidth: 1920, baseHeight: 1080, outputWidth: 1280, outputHeight: 720 };
  }
  return { baseWidth: 1920, baseHeight: 1080, outputWidth: 1920, outputHeight: 1080 };
}

export function recommendedBitrateFor(
  platform: StreamPlatform,
  resolution: StreamResolution,
  fps: 30 | 60
): number {
  if (platform === 'tiktok') {
    if (resolution === '2160p') return fps === 60 ? 12000 : 9000;
    if (resolution === '1440p') return fps === 60 ? 8000 : 6000;
    if (resolution === '720p') return fps === 60 ? 3500 : 2800;
    return fps === 60 ? 4500 : 3800;
  }
  if (platform === 'facebook') {
    if (resolution === '2160p') return fps === 60 ? 12000 : 9000;
    if (resolution === '1440p') return fps === 60 ? 9000 : 6500;
    if (resolution === '720p') return fps === 60 ? 4000 : 3000;
    return fps === 60 ? 6000 : 4500;
  }
  // YouTube (hỗ trợ đầy đủ tới 2K 1440p60 mở khoá VP9 & 4K 2160p60)
  if (resolution === '2160p') return fps === 60 ? 28000 : 20000;
  if (resolution === '1440p') return fps === 60 ? 14000 : 10000;
  if (resolution === '720p') return fps === 60 ? 4500 : 3200;
  return fps === 60 ? 6500 : 5000;
}

export function minUploadMbpsFor(videoBitrateKbps: number): number {
  return Math.max(5, Math.ceil((videoBitrateKbps / 1000) * 1.55));
}
