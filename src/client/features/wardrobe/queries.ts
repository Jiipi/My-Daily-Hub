import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { formatDdMmVn } from '../../../shared/date-vn';
import type { DaNangClimateMode, WardrobeCategory, WardrobeItem } from '../../../shared/types';

export const WARDROBE_KEYS = {
  all: ['wardrobe'] as const,
  items: () => ['wardrobe', 'items'] as const,
  gaps: () => ['wardrobe', 'gaps'] as const,
  fashionDigest: () => ['wardrobe', 'fashion-digest'] as const
};

function isUnauthorizedError(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { status?: number }).status === 401;
}

export function useWardrobeItems() {
  const query = useQuery({
    queryKey: WARDROBE_KEYS.items(),
    queryFn: () => api.getWardrobeItems()
  });

  return {
    ...query,
    items: query.data?.items ?? []
  };
}

export function useSeedStarterWardrobe() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: () => api.seedStarterWardrobe(),
    onSuccess: (res) => {
      toast.success(`Đã nạp ${res.count} món mẫu vào tủ đồ.`);
      void queryClient.invalidateQueries({ queryKey: WARDROBE_KEYS.all });
      void queryClient.invalidateQueries({ queryKey: ['briefing'] });
    },
    onError: (err) => {
      if (!isUnauthorizedError(err)) {
        toast.error(err instanceof Error ? err.message : 'Không thể nạp tủ đồ mẫu.');
      }
    }
  });
}

export function useClearStarterWardrobe() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: () => api.clearStarterWardrobe(),
    onSuccess: (res) => {
      toast.success(
        res.deletedCount > 0
          ? `Đã dọn ${res.deletedCount} món đồ mẫu (giữ nguyên đồ thật của bạn).`
          : 'Không còn món đồ mẫu nào cần xoá.'
      );
      void queryClient.invalidateQueries({ queryKey: WARDROBE_KEYS.all });
      void queryClient.invalidateQueries({ queryKey: ['briefing'] });
    },
    onError: (err) => {
      if (!isUnauthorizedError(err)) {
        toast.error(err instanceof Error ? err.message : 'Không thể xoá đồ mẫu.');
      }
    }
  });
}

export function useExtractWardrobeUrl() {
  return useMutation({
    mutationFn: (url: string) => api.extractWardrobeUrl(url),
    onError: (err) => {
      if (!isUnauthorizedError(err)) {
        toast.error(err instanceof Error ? err.message : 'Không trích xuất được ảnh từ đường link.');
      }
    }
  });
}

export function useCreateQuickWardrobeItem() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: Parameters<typeof api.createQuickWardrobeItem>[0]) =>
      api.createQuickWardrobeItem(payload),
    onSuccess: (res) => {
      toast.success(`Đã thêm nhanh "${res.item.name}" vào tủ đồ.`);
      void queryClient.invalidateQueries({ queryKey: WARDROBE_KEYS.all });
      void queryClient.invalidateQueries({ queryKey: ['briefing'] });
    },
    onError: (err) => {
      if (!isUnauthorizedError(err)) {
        toast.error(err instanceof Error ? err.message : 'Không thể thêm nhanh món đồ.');
      }
    }
  });
}

export function useUploadWardrobeItem() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (formData: FormData) => api.uploadWardrobeItem(formData),
    onSuccess: (res) => {
      toast.success(`Đã lưu "${res.autoTag.name}" vào tủ đồ.`);
      void queryClient.invalidateQueries({ queryKey: WARDROBE_KEYS.all });
      void queryClient.invalidateQueries({ queryKey: ['briefing'] });
    },
    onError: (err) => {
      if (!isUnauthorizedError(err)) {
        toast.error(err instanceof Error ? err.message : 'Không thể lưu món đồ mới.');
      }
    }
  });
}

export function useMarkItemCleanEarly() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => api.markItemCleanEarly(id),
    onMutate: async (id) => {
      await queryClient.cancelQueries({ queryKey: WARDROBE_KEYS.items() });
      const prev = queryClient.getQueryData<{ items: WardrobeItem[] }>(WARDROBE_KEYS.items());
      if (prev) {
        queryClient.setQueryData<{ items: WardrobeItem[] }>(WARDROBE_KEYS.items(), {
          items: prev.items.map((item) =>
            item.id === id
              ? { ...item, isCleanToday: true, washUntilDateVn: null }
              : item
          )
        });
      }
      return { prev };
    },
    onSuccess: () => {
      toast.success('Đã đánh dấu sạch sớm — sẵn sàng phối đồ.');
    },
    onError: (err, _id, ctx) => {
      if (ctx?.prev) {
        queryClient.setQueryData(WARDROBE_KEYS.items(), ctx.prev);
      }
      if (!isUnauthorizedError(err)) {
        toast.error(err instanceof Error ? err.message : 'Không thể cập nhật trạng thái giặt.');
      }
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: WARDROBE_KEYS.all });
      void queryClient.invalidateQueries({ queryKey: ['briefing'] });
    }
  });
}

export function useUpdateWardrobeItem() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      id,
      payload
    }: {
      id: string;
      payload: Partial<{
        name: string;
        category: WardrobeCategory;
        colorPrimary: string;
        material: string;
        waterSafe: boolean;
        hemClearance: 'high' | 'normal' | 'floor_drag';
        warmthLevel: number;
        formality: number;
        climateModes: DaNangClimateMode[];
      }>;
    }) => api.updateWardrobeItem(id, payload),
    onSuccess: () => {
      toast.success('Đã cập nhật thông tin món đồ.');
      void queryClient.invalidateQueries({ queryKey: WARDROBE_KEYS.all });
      void queryClient.invalidateQueries({ queryKey: ['briefing'] });
    },
    onError: (err) => {
      if (!isUnauthorizedError(err)) {
        toast.error(err instanceof Error ? err.message : 'Không thể cập nhật món đồ.');
      }
    }
  });
}

export function useDeleteWardrobeItem() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => api.deleteWardrobeItem(id),
    onMutate: async (id) => {
      await queryClient.cancelQueries({ queryKey: WARDROBE_KEYS.items() });
      const prev = queryClient.getQueryData<{ items: WardrobeItem[] }>(WARDROBE_KEYS.items());
      if (prev) {
        queryClient.setQueryData<{ items: WardrobeItem[] }>(WARDROBE_KEYS.items(), {
          items: prev.items.filter((item) => item.id !== id)
        });
      }
      return { prev };
    },
    onSuccess: () => {
      toast.success('Đã xoá món đồ khỏi tủ.');
    },
    onError: (err, _id, ctx) => {
      if (ctx?.prev) {
        queryClient.setQueryData(WARDROBE_KEYS.items(), ctx.prev);
      }
      if (!isUnauthorizedError(err)) {
        toast.error(err instanceof Error ? err.message : 'Không thể xoá món đồ.');
      }
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: WARDROBE_KEYS.all });
      void queryClient.invalidateQueries({ queryKey: ['briefing'] });
    }
  });
}

export function useWearOutfit() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: {
      itemIds: string[];
      source: 'ai_pick' | 'deterministic_fallback' | 'manual';
    }) => api.wearOutfit(payload.itemIds, payload.source),
    onSuccess: (res, vars) => {
      const count = vars.itemIds.length;
      const washLabel = res.washUntilDateVn ? formatDdMmVn(res.washUntilDateVn) : null;
      toast.success(
        washLabel
          ? `Đã ghi nhận mặc ${count} món · giặt đến ${washLabel}.`
          : `Đã ghi nhận mặc ${count} món hôm nay.`,
        res.wearLogId
          ? {
              duration: 7000,
              action: {
                label: 'Hoàn tác',
                onClick: () => {
                  if (!res.wearLogId) return;
                  api
                    .undoWearOutfit(res.wearLogId)
                    .then(() => {
                      toast.success('Đã hoàn tác lượt mặc.');
                      void queryClient.invalidateQueries({ queryKey: WARDROBE_KEYS.all });
                      void queryClient.invalidateQueries({ queryKey: ['briefing'] });
                    })
                    .catch((err: unknown) => {
                      if (!isUnauthorizedError(err)) {
                        toast.error(err instanceof Error ? err.message : 'Không thể hoàn tác.');
                      }
                    });
                }
              }
            }
          : undefined
      );
      void queryClient.invalidateQueries({ queryKey: WARDROBE_KEYS.all });
      void queryClient.invalidateQueries({ queryKey: ['briefing'] });
    },
    onError: (err) => {
      if (!isUnauthorizedError(err)) {
        toast.error(err instanceof Error ? err.message : 'Không thể ghi nhận set mặc hôm nay.');
      }
    }
  });
}

export function useFashionWeeklyDigest(enabled = true) {
  return useQuery({
    queryKey: WARDROBE_KEYS.fashionDigest(),
    queryFn: () => api.getFashionWeeklyDigest(),
    enabled,
    staleTime: 10 * 60_000
  });
}

export function useRefreshFashionWeeklyDigest() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: () => api.refreshFashionWeeklyDigest(),
    onSuccess: (res) => {
      queryClient.setQueryData(WARDROBE_KEYS.fashionDigest(), res);
      toast.success('Đã cập nhật điểm tin xu hướng tuần.');
    },
    onError: (err) => {
      if (!isUnauthorizedError(err)) {
        toast.error(err instanceof Error ? err.message : 'Không thể cập nhật xu hướng tuần.');
      }
    }
  });
}
