import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { getVnDateParts } from '../../shared/date-vn';

/**
 * Theo dõi ngày hiện tại theo múi giờ Việt Nam (GMT+7).
 * Tự động chuyển sang ngày mới khi để tab mở qua nửa đêm hoặc khi quay lại tab vào sáng hôm sau.
 */
export function useTodayVn(): string {
  const queryClient = useQueryClient();
  const [todayVn, setTodayVn] = useState(() => getVnDateParts().dateVn);

  useEffect(() => {
    const checkRollover = () => {
      const current = getVnDateParts().dateVn;
      setTodayVn((prev) => {
        if (prev === current) return prev;
        // Sang ngày mới: làm mới toàn bộ dữ liệu theo ngày
        queueMicrotask(() => {
          void queryClient.invalidateQueries({ queryKey: ['briefing'] });
          void queryClient.invalidateQueries({ queryKey: ['calendar'] });
          void queryClient.invalidateQueries({ queryKey: ['tasks'] });
          void queryClient.invalidateQueries({ queryKey: ['habits'] });
          void queryClient.invalidateQueries({ queryKey: ['tracker'] });
          toast.info(`Đã chuyển sang ngày mới (${current})`);
        });
        return current;
      });
    };

    const intervalId = window.setInterval(checkRollover, 15_000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        checkRollover();
      }
    };
    window.addEventListener('focus', checkRollover);
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', checkRollover);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [queryClient]);

  return todayVn;
}
