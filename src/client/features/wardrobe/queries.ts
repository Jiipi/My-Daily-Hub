import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import type { WardrobeItem } from '../../../shared/types';

export const WARDROBE_KEYS = {
  all: ['wardrobe'] as const,
  items: () => ['wardrobe', 'items'] as const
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
      toast.success(`Đã nạp ${res.count} món mẫu Đà Nẵng vào tủ đồ.`);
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
      toast.success('Đã xóa món đồ khỏi tủ.');
    },
    onError: (err, _id, ctx) => {
      if (ctx?.prev) {
        queryClient.setQueryData(WARDROBE_KEYS.items(), ctx.prev);
      }
      if (!isUnauthorizedError(err)) {
        toast.error(err instanceof Error ? err.message : 'Không thể xóa món đồ.');
      }
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: WARDROBE_KEYS.all });
      void queryClient.invalidateQueries({ queryKey: ['briefing'] });
    }
  });
}
