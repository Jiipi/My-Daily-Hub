import { startTransition } from 'react';
import { useNavigate } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { formatDdMmVn } from '../../../shared/date-vn';
import type {
  ContentSourceType,
  CoolingCategory,
  MaintenanceCategory
} from '../../../shared/types';

export const PROTECTION_KEYS = {
  all: ['protection'] as const,
  overview: () => ['protection', 'overview'] as const
};

export const GAMES_KEYS = {
  all: ['games'] as const,
  list: () => ['games', 'list'] as const
};

function isUnauthorizedError(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { status?: number }).status === 401;
}

export function formatVnd(amount: number | null): string {
  if (amount === null) return 'Chưa quét giá';
  return `${amount.toLocaleString('vi-VN')}₫`;
}

export function useProtectionOverview() {
  const query = useQuery({
    queryKey: PROTECTION_KEYS.overview(),
    queryFn: () => api.getProtectionOverview()
  });

  return {
    ...query,
    cooling: query.data?.cooling ?? null,
    maintenance: query.data?.maintenance ?? []
  };
}

export function useGamesWatchlist() {
  const query = useQuery({
    queryKey: GAMES_KEYS.list(),
    queryFn: () => api.getGames()
  });

  return {
    ...query,
    games: query.data?.games ?? []
  };
}

export function useSeedProtectionDemo() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: () => api.seedProtectionDemo(),
    onSuccess: () => {
      toast.success('Đã nạp mẫu Kho làm nguội và 4 thiết bị cốt lõi.');
      void queryClient.invalidateQueries({ queryKey: PROTECTION_KEYS.all });
      void queryClient.invalidateQueries({ queryKey: ['briefing'] });
    },
    onError: (err) => {
      if (!isUnauthorizedError(err)) {
        toast.error(err instanceof Error ? err.message : 'Không thể nạp dữ liệu mẫu bảo vệ ví.');
      }
    }
  });
}

export function useSeedGamesDemo() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: () => api.seedGamesDemo(),
    onSuccess: () => {
      toast.success('Đã nạp danh sách game Steam mẫu vào Radar săn đáy giá.');
      void queryClient.invalidateQueries({ queryKey: GAMES_KEYS.all });
      void queryClient.invalidateQueries({ queryKey: ['briefing'] });
    },
    onError: (err) => {
      if (!isUnauthorizedError(err)) {
        toast.error(err instanceof Error ? err.message : 'Không thể nạp danh sách game mẫu.');
      }
    }
  });
}

export function useSeedAllWealthDemo() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async () => {
      await Promise.all([api.seedProtectionDemo(), api.seedGamesDemo()]);
    },
    onSuccess: () => {
      toast.success('Đã nạp đầy đủ mẫu Kho Làm Nguội, thiết bị bảo dưỡng và Game Steam.');
      void queryClient.invalidateQueries({ queryKey: PROTECTION_KEYS.all });
      void queryClient.invalidateQueries({ queryKey: GAMES_KEYS.all });
      void queryClient.invalidateQueries({ queryKey: ['briefing'] });
    },
    onError: (err) => {
      if (!isUnauthorizedError(err)) {
        toast.error(err instanceof Error ? err.message : 'Không thể nạp dữ liệu mẫu.');
      }
    }
  });
}

export function useCreateCoolingItem() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: {
      title: string;
      category: CoolingCategory;
      priceVnd: number;
      sourceUrl?: string | null;
      isPlannedNeed?: boolean;
      notes?: string;
    }) => api.createCoolingItem(payload),
    onSuccess: (res) => {
      toast.success(
        res.coolingDays === 0
          ? 'Đã lưu vào Nhu cầu đã lên kế hoạch (sẵn sàng quyết định).'
          : `Đã khóa làm nguội ${res.coolingDays} ngày — thắng cơn bốc đồng đầu tiên.`
      );
      void queryClient.invalidateQueries({ queryKey: PROTECTION_KEYS.all });
      void queryClient.invalidateQueries({ queryKey: ['briefing'] });
    },
    onError: (err) => {
      if (!isUnauthorizedError(err)) {
        toast.error(err instanceof Error ? err.message : 'Không thể lưu vào Kho Làm Nguội.');
      }
    }
  });
}

export function useResolveCoolingItem() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: {
      id: string;
      action: 'drop_save_money' | 'mark_purchased';
      skipDefaultToast?: boolean;
    }) => api.resolveCoolingItem(payload.id, payload.action),
    onSuccess: (_res, vars) => {
      if (!vars.skipDefaultToast) {
        toast.success(
          vars.action === 'drop_save_money'
            ? 'Đã cộng số tiền vào Tổng tiền đã giữ ví!'
            : 'Đã ghi nhận mua món đồ sau khi cân nhắc kỹ.'
        );
      }
      void queryClient.invalidateQueries({ queryKey: PROTECTION_KEYS.all });
      void queryClient.invalidateQueries({ queryKey: ['briefing'] });
    },
    onError: (err) => {
      if (!isUnauthorizedError(err)) {
        toast.error(err instanceof Error ? err.message : 'Không thể cập nhật mục làm nguội.');
      }
    }
  });
}

export function useDeleteCoolingItem() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => api.deleteCoolingItem(id),
    onSuccess: () => {
      toast.success('Đã xoá mục khỏi Kho làm nguội.');
      void queryClient.invalidateQueries({ queryKey: PROTECTION_KEYS.all });
      void queryClient.invalidateQueries({ queryKey: ['briefing'] });
    },
    onError: (err) => {
      if (!isUnauthorizedError(err)) {
        toast.error(err instanceof Error ? err.message : 'Không thể xoá mục làm nguội.');
      }
    }
  });
}

export function useCreateMaintenanceAsset() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: {
      name: string;
      category: MaintenanceCategory;
      intervalDays: number;
      lastServicedDateVn?: string;
      warrantyUntilDateVn?: string | null;
      notes?: string;
    }) => api.createMaintenanceAsset(payload),
    onSuccess: (res) => {
      toast.success(`Đã thêm thiết bị · Hạn bảo dưỡng kế tiếp ${formatDdMmVn(res.nextDueDateVn)}.`);
      void queryClient.invalidateQueries({ queryKey: PROTECTION_KEYS.all });
      void queryClient.invalidateQueries({ queryKey: ['briefing'] });
    },
    onError: (err) => {
      if (!isUnauthorizedError(err)) {
        toast.error(err instanceof Error ? err.message : 'Không thể thêm thiết bị bảo dưỡng.');
      }
    }
  });
}

export function useMarkMaintenanceServiced() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: { id: string; name: string }) => api.markMaintenanceServiced(payload.id),
    onSuccess: (res, vars) => {
      toast.success(`Đã bảo dưỡng "${vars.name}" hôm nay · Hạn kế tiếp ${formatDdMmVn(res.nextDueDateVn)}.`);
      void queryClient.invalidateQueries({ queryKey: PROTECTION_KEYS.all });
      void queryClient.invalidateQueries({ queryKey: ['briefing'] });
    },
    onError: (err) => {
      if (!isUnauthorizedError(err)) {
        toast.error(err instanceof Error ? err.message : 'Không thể cập nhật bảo dưỡng.');
      }
    }
  });
}

export function useDeleteMaintenanceAsset() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => api.deleteMaintenanceAsset(id),
    onSuccess: () => {
      toast.success('Đã xoá thiết bị khỏi lịch bảo dưỡng.');
      void queryClient.invalidateQueries({ queryKey: PROTECTION_KEYS.all });
      void queryClient.invalidateQueries({ queryKey: ['briefing'] });
    },
    onError: (err) => {
      if (!isUnauthorizedError(err)) {
        toast.error(err instanceof Error ? err.message : 'Không thể xoá thiết bị.');
      }
    }
  });
}

export function useAddGameWatch() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: {
      title: string;
      steamAppId?: string | null;
      targetDiscountPct?: number;
    }) => api.addGameWatch(payload),
    onSuccess: () => {
      toast.success('Đã thêm tựa game vào Radar săn đáy giá VND.');
      void queryClient.invalidateQueries({ queryKey: GAMES_KEYS.all });
      void queryClient.invalidateQueries({ queryKey: ['briefing'] });
    },
    onError: (err) => {
      if (!isUnauthorizedError(err)) {
        toast.error(err instanceof Error ? err.message : 'Không thể thêm game vào danh sách.');
      }
    }
  });
}

export function useCheckGameDeals() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (simulateFlashSale: boolean) => api.checkGameDeals(simulateFlashSale),
    onSuccess: (res, simulateFlashSale) => {
      toast.success(
        simulateFlashSale
          ? `Đã giả lập Flash Sale chạm đáy (${res.dealHitCount} deal đạt ngưỡng).`
          : `Đã quét ${res.checkedCount} tựa game (${res.dealHitCount} deal đạt ngưỡng).`
      );
      void queryClient.invalidateQueries({ queryKey: GAMES_KEYS.all });
      void queryClient.invalidateQueries({ queryKey: ['briefing'] });
    },
    onError: (err) => {
      if (!isUnauthorizedError(err)) {
        toast.error(err instanceof Error ? err.message : 'Không thể quét giá game.');
      }
    }
  });
}

export function useDeleteGameWatch() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => api.deleteGameWatch(id),
    onSuccess: () => {
      toast.success('Đã xoá game khỏi Radar săn đáy giá.');
      void queryClient.invalidateQueries({ queryKey: GAMES_KEYS.all });
      void queryClient.invalidateQueries({ queryKey: ['briefing'] });
    },
    onError: (err) => {
      if (!isUnauthorizedError(err)) {
        toast.error(err instanceof Error ? err.message : 'Không thể xoá game.');
      }
    }
  });
}

export function useCreateContentFromWealthItem() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  return useMutation({
    mutationFn: (payload: {
      sourceType: Extract<ContentSourceType, 'cooling_item' | 'game' | 'maintenance'>;
      sourceRefId: string;
      sourceSummary: string;
    }) => api.generateContentBridge(payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['content'] });
      void queryClient.invalidateQueries({ queryKey: ['briefing'] });
      toast.success('Đã tạo 3 câu mở bài & dàn ý mới trong trang Nội dung.', {
        action: {
          label: 'Mở Nội dung',
          onClick: () => {
            startTransition(() => {
              navigate('/content');
            });
          }
        }
      });
    },
    onError: (err) => {
      if (!isUnauthorizedError(err)) {
        toast.error(err instanceof Error ? err.message : 'Không thể tạo góc nội dung.');
      }
    }
  });
}
