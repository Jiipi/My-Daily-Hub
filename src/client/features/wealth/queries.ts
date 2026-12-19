import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { formatDdMmVn } from '../../../shared/date-vn';
import type { CoolingCategory, MaintenanceCategory } from '../../../shared/types';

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
  if (amount === null) return 'Chưa quét';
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
          ? 'Đã lưu nhu cầu có kế hoạch.'
          : `Đã đưa vào Chờ mua (${res.coolingDays} ngày).`
      );
      void queryClient.invalidateQueries({ queryKey: PROTECTION_KEYS.all });
      void queryClient.invalidateQueries({ queryKey: ['briefing'] });
    },
    onError: (err) => {
      if (!isUnauthorizedError(err)) {
        toast.error(err instanceof Error ? err.message : 'Không thể lưu mục chờ mua.');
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
          vars.action === 'drop_save_money' ? 'Đã cộng vào tiền giữ ví.' : 'Đã ghi nhận mua.'
        );
      }
      void queryClient.invalidateQueries({ queryKey: PROTECTION_KEYS.all });
      void queryClient.invalidateQueries({ queryKey: ['briefing'] });
    },
    onError: (err) => {
      if (!isUnauthorizedError(err)) {
        toast.error(err instanceof Error ? err.message : 'Không thể cập nhật mục này.');
      }
    }
  });
}

export function useUpdateCoolingItem() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (vars: {
      id: string;
      payload: {
        title?: string;
        category?: CoolingCategory;
        priceVnd?: number;
        sourceUrl?: string | null;
        isPlannedNeed?: boolean;
        notes?: string;
      };
    }) => api.updateCoolingItem(vars.id, vars.payload),
    onSuccess: () => {
      toast.success('Đã cập nhật món chờ mua.');
      void queryClient.invalidateQueries({ queryKey: PROTECTION_KEYS.all });
      void queryClient.invalidateQueries({ queryKey: ['briefing'] });
    },
    onError: (err) => {
      if (!isUnauthorizedError(err)) {
        toast.error(err instanceof Error ? err.message : 'Không thể cập nhật mục chờ mua.');
      }
    }
  });
}

export function useDeleteCoolingItem() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => api.deleteCoolingItem(id),
    onSuccess: () => {
      toast.success('Đã xoá.');
      void queryClient.invalidateQueries({ queryKey: PROTECTION_KEYS.all });
      void queryClient.invalidateQueries({ queryKey: ['briefing'] });
      void queryClient.invalidateQueries({ queryKey: ['tracker', 'docs'] });
    },
    onError: (err) => {
      if (!isUnauthorizedError(err)) {
        toast.error(err instanceof Error ? err.message : 'Không thể xoá mục này.');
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
      toast.success(`Đã thêm · Hạn kế tiếp ${formatDdMmVn(res.nextDueDateVn)}.`);
      void queryClient.invalidateQueries({ queryKey: PROTECTION_KEYS.all });
      void queryClient.invalidateQueries({ queryKey: ['briefing'] });
    },
    onError: (err) => {
      if (!isUnauthorizedError(err)) {
        toast.error(err instanceof Error ? err.message : 'Không thể thêm thiết bị.');
      }
    }
  });
}

export function useMarkMaintenanceServiced() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: { id: string; name: string }) => api.markMaintenanceServiced(payload.id),
    onSuccess: (res, vars) => {
      toast.success(`Đã bảo dưỡng "${vars.name}" · Hạn kế tiếp ${formatDdMmVn(res.nextDueDateVn)}.`);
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

export function useUpdateMaintenanceAsset() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (vars: {
      id: string;
      payload: {
        name?: string;
        category?: MaintenanceCategory;
        intervalDays?: number;
        lastServicedDateVn?: string;
        warrantyUntilDateVn?: string | null;
        notes?: string;
      };
    }) => api.updateMaintenanceAsset(vars.id, vars.payload),
    onSuccess: (res) => {
      toast.success(`Đã cập nhật thiết bị · Hạn kế tiếp ${formatDdMmVn(res.nextDueDateVn)}.`);
      void queryClient.invalidateQueries({ queryKey: PROTECTION_KEYS.all });
      void queryClient.invalidateQueries({ queryKey: ['briefing'] });
    },
    onError: (err) => {
      if (!isUnauthorizedError(err)) {
        toast.error(err instanceof Error ? err.message : 'Không thể cập nhật thiết bị.');
      }
    }
  });
}

export function useDeleteMaintenanceAsset() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => api.deleteMaintenanceAsset(id),
    onSuccess: () => {
      toast.success('Đã xoá thiết bị.');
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
      toast.success('Đã thêm game theo dõi.');
      void queryClient.invalidateQueries({ queryKey: GAMES_KEYS.all });
      void queryClient.invalidateQueries({ queryKey: ['briefing'] });
    },
    onError: (err) => {
      if (!isUnauthorizedError(err)) {
        toast.error(err instanceof Error ? err.message : 'Không thể thêm game.');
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
          ? `Đã giả lập sale (${res.dealHitCount} deal đạt ngưỡng).`
          : `Đã quét ${res.checkedCount} game (${res.dealHitCount} deal đạt ngưỡng).`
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

export function useUpdateGameWatch() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (vars: {
      id: string;
      payload: {
        title?: string;
        steamAppId?: string | null;
        targetDiscountPct?: number;
        status?: 'watching' | 'purchased' | 'dropped';
      };
    }) => api.updateGameWatch(vars.id, vars.payload),
    onSuccess: (_res, vars) => {
      toast.success(
        vars.payload.status === 'purchased'
          ? 'Đã đánh dấu đã mua game.'
          : 'Đã cập nhật thông tin game theo dõi.'
      );
      void queryClient.invalidateQueries({ queryKey: GAMES_KEYS.all });
      void queryClient.invalidateQueries({ queryKey: ['briefing'] });
    },
    onError: (err) => {
      if (!isUnauthorizedError(err)) {
        toast.error(err instanceof Error ? err.message : 'Không thể cập nhật game.');
      }
    }
  });
}

export function useDeleteGameWatch() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => api.deleteGameWatch(id),
    onSuccess: () => {
      toast.success('Đã xoá game.');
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
