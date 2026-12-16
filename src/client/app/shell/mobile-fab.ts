import { useEffect, useSyncExternalStore } from 'react';

/**
 * Cho phép một trang tạm ẩn nút FAB "+" nổi trên mobile khi trang đó đang hiện
 * thanh hành động cố định ở đáy (VD: thanh "Mặc set này" của Tủ đồ), tránh FAB
 * đè lên nút xác nhận.
 */
let suppressCount = 0;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useMobileFabSuppressed(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => suppressCount > 0,
    () => false
  );
}

export function useSuppressMobileFab(active: boolean): void {
  useEffect(() => {
    if (!active) return;
    suppressCount += 1;
    emit();
    return () => {
      suppressCount = Math.max(0, suppressCount - 1);
      emit();
    };
  }, [active]);
}
