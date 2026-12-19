import { toast } from 'sonner';
import type { PreparedVideoDownload } from '../../shared/types';

export interface NhipAndroidNativeBridge {
  getAppVersion?: () => string;
  isBubbleRunning?: () => boolean;
  startFloatingBubble?: (minimizeApp: boolean) => boolean;
  stopFloatingBubble?: () => void;
  enterPipMode?: () => boolean;
  downloadVideo?: (downloadUrl: string, fileName: string, title: string) => boolean;
  openNativeSettings?: () => void;
  syncSessionCookie?: () => void;
}

declare global {
  interface Window {
    NhipAndroid?: NhipAndroidNativeBridge;
  }
}

export function getNhipAndroidBridge(): NhipAndroidNativeBridge | null {
  if (typeof window === 'undefined') return null;
  return window.NhipAndroid ?? null;
}

export function isNhipAndroidApp(): boolean {
  return Boolean(getNhipAndroidBridge());
}

export function minimizeToFloatingBubble(): void {
  const bridge = getNhipAndroidBridge();
  if (!bridge?.startFloatingBubble) return;
  const started = bridge.startFloatingBubble(true);
  if (!started) {
    toast.info('Hãy bật quyền "Hiển thị trên ứng dụng khác" cho Nhịp rồi bấm Thu nhỏ lại.');
  }
}

export function toggleFloatingBubble(): void {
  const bridge = getNhipAndroidBridge();
  if (!bridge) return;
  if (bridge.isBubbleRunning?.()) {
    bridge.stopFloatingBubble?.();
    toast.success('Đã tắt bong bóng nổi.');
    return;
  }
  const started = bridge.startFloatingBubble?.(false);
  if (started) {
    toast.success('Đã bật bong bóng nổi Nhịp.');
  } else {
    toast.info('Cần cấp quyền "Hiển thị trên ứng dụng khác" để dùng bong bóng nổi.');
  }
}

export function enterAndroidPipMode(): void {
  const bridge = getNhipAndroidBridge();
  if (!bridge?.enterPipMode) return;
  const ok = bridge.enterPipMode();
  if (!ok) {
    toast.info('Thiết bị chưa hỗ trợ hoặc đang tắt chế độ Hình trong hình (PiP).');
  }
}

export function openAndroidNativeSettings(): void {
  getNhipAndroidBridge()?.openNativeSettings?.();
}

export function triggerPreparedVideoDownload(prepared: PreparedVideoDownload): void {
  const absoluteUrl = new URL(prepared.downloadUrl, window.location.origin).toString();
  const bridge = getNhipAndroidBridge();
  if (bridge?.downloadVideo?.(absoluteUrl, prepared.fileName, prepared.title)) {
    toast.success('Đang tải video (.mp4) về thư mục Movies/Nhip trên điện thoại…');
    return;
  }

  const link = document.createElement('a');
  link.href = prepared.downloadUrl;
  link.download = prepared.fileName;
  link.rel = 'noopener noreferrer';
  document.body.appendChild(link);
  link.click();
  link.remove();
  toast.success('Đã bắt đầu tải video (.mp4)…');
}
