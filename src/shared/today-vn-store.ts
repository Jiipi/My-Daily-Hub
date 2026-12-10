import { formatDdMmVn, getVnDateParts } from './date-vn';

export interface TodayVnStoreOptions {
  getDateVn?: () => string;
  isDirty?: () => boolean;
  onNotify?: (
    message: string,
    opts?: { id?: string; duration?: number; action?: { label: string; onClick: () => void } }
  ) => void;
  onRollover?: (nextDate: string) => void;
}

export interface TodayVnStore {
  getSnapshot: () => string;
  subscribe: (listener: () => void) => () => void;
  checkRollover: () => void;
  applyRollover: (nextDate: string, showToast?: boolean) => void;
  getListenerCount: () => number;
}

/**
 * Store thuần theo dõi ngày Việt Nam (GMT+7) dùng chung cho singleton `useTodayVn` và unit test.
 * Đảm bảo chỉ có 1 nguồn ngày và 1 thông báo toast duy nhất dù nhiều màn hình cùng lắng nghe.
 */
export function createTodayVnStore(options: TodayVnStoreOptions = {}): TodayVnStore {
  const getDateVn = options.getDateVn ?? (() => getVnDateParts().dateVn);
  const isDirty = options.isDirty ?? (() => false);
  const onNotify = options.onNotify ?? (() => {});

  let currentTodayVn = getDateVn();
  let notifiedPendingDate: string | null = null;
  const listeners = new Set<() => void>();

  const emit = () => {
    for (const listener of listeners) {
      listener();
    }
  };

  const applyRollover = (nextDate: string, showToast = true) => {
    const changed = currentTodayVn !== nextDate;
    currentTodayVn = nextDate;
    notifiedPendingDate = null;
    if (changed) {
      emit();
      options.onRollover?.(nextDate);
    }
    if (showToast && changed) {
      onNotify(`Đã chuyển sang ngày mới (${formatDdMmVn(nextDate)})`, {
        id: 'vn-day-rollover'
      });
    }
  };

  const checkRollover = () => {
    const latest = getDateVn();
    if (latest === currentTodayVn) {
      notifiedPendingDate = null;
      return;
    }
    if (isDirty()) {
      if (notifiedPendingDate !== latest) {
        notifiedPendingDate = latest;
        onNotify(`Đã sang ngày mới (${formatDdMmVn(latest)}). Bấm chuyển khi bạn viết xong.`, {
          id: 'vn-day-rollover',
          duration: 12_000,
          action: {
            label: 'Chuyển sang hôm nay',
            onClick: () => applyRollover(latest, true)
          }
        });
      }
      return;
    }
    applyRollover(latest, true);
  };

  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  };

  return {
    getSnapshot: () => currentTodayVn,
    subscribe,
    checkRollover,
    applyRollover,
    getListenerCount: () => listeners.size
  };
}
