import type { StreamHardwareProbe } from '../../../shared/stream-recommend';

export type ProbeStage = 'idle' | 'hardware' | 'network' | 'done';

const SPEED_PROBE_BYTES = 1_200_000; // 1.2 MB — gọn dưới trần 5 MB của Nginx, đo mất ~0.4–2 giây trên cáp quang quán net
const SPEED_PROBE_TIMEOUT_MS = 10_000;

function readWebGlRenderer(): string | null {
  try {
    const canvas = document.createElement('canvas');
    const gl =
      (canvas.getContext('webgl2') as WebGL2RenderingContext | null) ||
      (canvas.getContext('webgl') as WebGLRenderingContext | null);
    if (!gl) return null;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const renderer = ext
      ? (gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) as string | null)
      : (gl.getParameter(gl.RENDERER) as string | null);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return typeof renderer === 'string' && renderer.trim() ? renderer.trim() : null;
  } catch {
    return null;
  }
}

function buildRandomBytes(totalBytes: number): Uint8Array<ArrayBuffer> {
  const buf = new Uint8Array(new ArrayBuffer(totalBytes));
  // crypto.getRandomValues giới hạn 65.536 byte mỗi lần gọi
  const chunk = 65_536;
  for (let offset = 0; offset < totalBytes; offset += chunk) {
    const slice = buf.subarray(offset, Math.min(offset + chunk, totalBytes));
    crypto.getRandomValues(slice);
  }
  return buf;
}

async function measureUploadSpeed(): Promise<{
  uploadMbps: number | null;
  pingMs: number | null;
  note: string | null;
}> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), SPEED_PROBE_TIMEOUT_MS);
  try {
    // 1. Làm ấm kết nối TLS + đo độ trễ RTT thực tế
    await fetch('/api/stream/speed-probe', {
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
      signal: controller.signal
    });
    const pingStart = performance.now();
    const pingRes = await fetch('/api/stream/speed-probe', {
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
      signal: controller.signal
    });
    if (!pingRes.ok) {
      return { uploadMbps: null, pingMs: null, note: 'Không kết nối được điểm đo tốc độ trên máy chủ.' };
    }
    const pingMs = Math.max(1, Math.round(performance.now() - pingStart));

    // 2. Đẩy 1.2 MB dữ liệu ngẫu nhiên (không nén được) để đo Upload thực tế
    const payload = buildRandomBytes(SPEED_PROBE_BYTES);
    const upStart = performance.now();
    const upRes = await fetch('/api/stream/speed-probe', {
      method: 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/octet-stream' },
      body: payload,
      signal: controller.signal
    });
    const rawElapsedMs = performance.now() - upStart;
    if (!upRes.ok) {
      return { uploadMbps: null, pingMs, note: 'Đo tốc độ Upload không thành công.' };
    }
    // Trừ nhẹ 1/2 RTT để phản ánh băng thông truyền tải thực tế (tối thiểu 40ms tránh chia cho 0 trên localhost)
    const effectiveSec = Math.max(0.04, (rawElapsedMs - pingMs * 0.5) / 1000);
    const rawMbps = (SPEED_PROBE_BYTES * 8) / (effectiveSec * 1_000_000);
    const uploadMbps = Number(Math.min(1000, Math.max(0.5, rawMbps)).toFixed(1));
    return { uploadMbps, pingMs, note: null };
  } catch (err) {
    const aborted = err instanceof DOMException && err.name === 'AbortError';
    return {
      uploadMbps: null,
      pingMs: null,
      note: aborted
        ? 'Đo mạng quá 10 giây (mạng Upload rất chậm) — nên ưu tiên bản 720p30.'
        : 'Chưa đo được tốc độ mạng Upload — tạm đề xuất theo phần cứng.'
    };
  } finally {
    window.clearTimeout(timer);
  }
}

export async function runStreamMachineProbe(
  onStage?: (stage: ProbeStage) => void
): Promise<StreamHardwareProbe> {
  onStage?.('hardware');
  const gpuRaw = readWebGlRenderer();
  const cpuCores = typeof navigator.hardwareConcurrency === 'number' ? navigator.hardwareConcurrency : 4;
  const rawMem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  const ramGb = typeof rawMem === 'number' && Number.isFinite(rawMem) ? rawMem : null;
  const dpr = typeof window.devicePixelRatio === 'number' && window.devicePixelRatio > 0 ? window.devicePixelRatio : 1;
  const screenWidth = Math.round((window.screen?.width || 1920) * dpr);
  const screenHeight = Math.round((window.screen?.height || 1080) * dpr);

  onStage?.('network');
  const net = await measureUploadSpeed();
  onStage?.('done');

  return {
    gpuRaw,
    cpuCores,
    ramGb,
    screenWidth,
    screenHeight,
    uploadMbps: net.uploadMbps,
    pingMs: net.pingMs,
    uploadNote: net.note
  };
}
