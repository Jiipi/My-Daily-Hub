import { useEffect, useSyncExternalStore } from 'react';
import { type QueryClient, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { createTodayVnStore } from '../../shared/today-vn-store';

// Bộ đếm form đang nhập dở toàn cục để không tự nhảy ngày lúc 00:00 làm mất nội dung đang gõ
const dirtyGuards = new Set<symbol>();

export function useDirtyFormGuard(isDirty: boolean): void {
  useEffect(() => {
    if (!isDirty) return;
    const token = Symbol('dirty-form');
    dirtyGuards.add(token);
    return () => {
      dirtyGuards.delete(token);
    };
  }, [isDirty]);
}

function hasActiveTypingOrDirtyForm(): boolean {
  if (dirtyGuards.size > 0) return true;
  if (typeof document === 'undefined') return false;
  const el = document.activeElement;
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
    return el.value.trim().length > 0;
  }
  return false;
}

const registeredQueryClients = new Set<QueryClient>();

const singletonStore = createTodayVnStore({
  isDirty: hasActiveTypingOrDirtyForm,
  onNotify: (message, opts) => {
    toast.info(message, opts);
  },
  onRollover: () => {
    queueMicrotask(() => {
      for (const qc of registeredQueryClients) {
        void qc.invalidateQueries({ queryKey: ['briefing'] });
        void qc.invalidateQueries({ queryKey: ['calendar'] });
        void qc.invalidateQueries({ queryKey: ['tasks'] });
        void qc.invalidateQueries({ queryKey: ['habits'] });
        void qc.invalidateQueries({ queryKey: ['tracker'] });
      }
    });
  }
});

let refCount = 0;
let intervalId: number | null = null;
let onVisibilityHandler: (() => void) | null = null;

function subscribeWithLifecycle(listener: () => void): () => void {
  const unsubscribe = singletonStore.subscribe(listener);
  refCount++;
  if (refCount === 1 && typeof window !== 'undefined') {
    intervalId = window.setInterval(() => singletonStore.checkRollover(), 15_000);
    onVisibilityHandler = () => {
      if (document.visibilityState === 'visible') {
        singletonStore.checkRollover();
      }
    };
    window.addEventListener('focus', singletonStore.checkRollover);
    document.addEventListener('visibilitychange', onVisibilityHandler);
  }
  return () => {
    unsubscribe();
    refCount = Math.max(0, refCount - 1);
    if (refCount === 0 && typeof window !== 'undefined') {
      if (intervalId !== null) {
        window.clearInterval(intervalId);
        intervalId = null;
      }
      window.removeEventListener('focus', singletonStore.checkRollover);
      if (onVisibilityHandler) {
        document.removeEventListener('visibilitychange', onVisibilityHandler);
        onVisibilityHandler = null;
      }
    }
  };
}

/**
 * Theo dõi ngày hiện tại theo múi giờ Việt Nam (GMT+7) qua 1 store singleton duy nhất.
 * Tự động chuyển sang ngày mới khi qua nửa đêm; nếu đang gõ dở form thì chỉ hiện 1 thông báo kèm nút chuyển đồng bộ toàn app.
 */
export function useTodayVn(): string {
  const queryClient = useQueryClient();

  useEffect(() => {
    registeredQueryClients.add(queryClient);
    return () => {
      registeredQueryClients.delete(queryClient);
    };
  }, [queryClient]);

  return useSyncExternalStore(
    subscribeWithLifecycle,
    singletonStore.getSnapshot,
    singletonStore.getSnapshot
  );
}
