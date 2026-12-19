import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api } from '@/lib/api';

export const SOCIAL_KEYS = {
  overview: () => ['socials', 'overview'] as const
};

export function useSocialsOverview() {
  const query = useQuery({
    queryKey: SOCIAL_KEYS.overview(),
    queryFn: () => api.getSocialsOverview(),
    staleTime: 60_000
  });
  return {
    ...query,
    accounts: query.data?.accounts ?? [],
    snapshotsByAccount: query.data?.snapshotsByAccount ?? {},
    posts: query.data?.posts ?? [],
    summary: query.data?.summary ?? {
      totalAccounts: 0,
      coveredPlatforms: 0,
      totalPrimaryReach: 0,
      totalDelta7d: 0,
      scheduledPostsCount: 0,
      publishedThisWeekCount: 0,
      staleAccountsCount: 0
    }
  };
}

export function useCreateSocialAccount() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: api.createSocialAccount,
    onSuccess: (res) => {
      void qc.invalidateQueries({ queryKey: SOCIAL_KEYS.overview() });
      toast.success(`Đã thêm "${res.account.displayName}".`);
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : 'Không thêm được tài khoản.');
    }
  });
}

export function useUpdateSocialAccount() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: Parameters<typeof api.updateSocialAccount>[1] }) =>
      api.updateSocialAccount(id, payload),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: SOCIAL_KEYS.overview() });
      toast.success('Đã cập nhật thông tin kênh.');
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : 'Không cập nhật được tài khoản.');
    }
  });
}

export function useDeleteSocialAccount() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: api.deleteSocialAccount,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: SOCIAL_KEYS.overview() });
      toast.success('Đã xoá tài khoản khỏi danh sách.');
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : 'Không xoá được tài khoản.');
    }
  });
}

export function useSyncSocialAccount() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: api.syncSocialAccount,
    onSuccess: (res) => {
      void qc.invalidateQueries({ queryKey: SOCIAL_KEYS.overview() });
      if (res.ok) toast.success(res.message);
      else toast.info(res.message);
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : 'Đồng bộ thất bại.');
    }
  });
}

export function useSyncAllSocialAccounts() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: api.syncAllSocialAccounts,
    onSuccess: (res) => {
      void qc.invalidateQueries({ queryKey: SOCIAL_KEYS.overview() });
      if (res.totalAttempted === 0) {
        toast.info('Chưa có kênh nào có thể đồng bộ tự động.');
      } else {
        toast.success(
          `Đồng bộ xong ${res.syncedCount}/${res.totalAttempted} kênh${res.failedCount > 0 ? ` (${res.failedCount} cần kiểm tra)` : ''}.`
        );
      }
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : 'Không đồng bộ được các kênh.');
    }
  });
}

export function useBatchSaveSocialSnapshots() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: api.batchSaveSocialSnapshots,
    onSuccess: (res) => {
      void qc.invalidateQueries({ queryKey: SOCIAL_KEYS.overview() });
      toast.success(`Đã lưu số liệu Check-in cho ${res.updatedCount} kênh (${res.dateVn}).`);
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : 'Không lưu được bảng Check-in.');
    }
  });
}

export function useUpsertSocialSnapshot() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      accountId,
      payload
    }: {
      accountId: string;
      payload: Parameters<typeof api.upsertSocialSnapshot>[1];
    }) => api.upsertSocialSnapshot(accountId, payload),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: SOCIAL_KEYS.overview() });
      toast.success('Đã ghi nhận mốc số liệu.');
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : 'Không lưu được mốc số liệu.');
    }
  });
}

export function useDeleteSocialSnapshot() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: api.deleteSocialSnapshot,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: SOCIAL_KEYS.overview() });
      toast.success('Đã xoá mốc số liệu.');
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : 'Không xoá được mốc số liệu.');
    }
  });
}

export function useCreateSocialPost() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: api.createSocialPost,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: SOCIAL_KEYS.overview() });
      void qc.invalidateQueries({ queryKey: ['calendar'] });
      toast.success('Đã tạo bài đăng mới.');
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : 'Không tạo được bài đăng.');
    }
  });
}

export function useCreateSocialCampaign() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: api.createSocialCampaign,
    onSuccess: (res) => {
      void qc.invalidateQueries({ queryKey: SOCIAL_KEYS.overview() });
      void qc.invalidateQueries({ queryKey: ['calendar'] });
      toast.success(`Đã tạo chiến dịch phân phối lên ${res.posts.length} nền tảng.`);
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : 'Không tạo được chiến dịch.');
    }
  });
}

export function useUpdateSocialPost() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: Parameters<typeof api.updateSocialPost>[1] }) =>
      api.updateSocialPost(id, payload),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: SOCIAL_KEYS.overview() });
      void qc.invalidateQueries({ queryKey: ['calendar'] });
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : 'Không cập nhật được bài đăng.');
    }
  });
}

export function useDeleteSocialPost() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: api.deleteSocialPost,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: SOCIAL_KEYS.overview() });
      void qc.invalidateQueries({ queryKey: ['calendar'] });
      toast.success('Đã xoá bài đăng.');
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : 'Không xoá được bài đăng.');
    }
  });
}

export function usePushSocialPostToCalendar() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: api.pushSocialPostToCalendar,
    onSuccess: (res) => {
      void qc.invalidateQueries({ queryKey: SOCIAL_KEYS.overview() });
      void qc.invalidateQueries({ queryKey: ['calendar'] });
      toast.success(`Đã đẩy lịch đăng sang Lịch (${res.dateVn}).`);
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : 'Không đẩy được sang Lịch.');
    }
  });
}

export function useNotifyDiscordSocialPost() {
  return useMutation({
    mutationFn: ({ id, customMessage }: { id: string; customMessage?: string }) =>
      api.notifyDiscordSocialPost(id, { customMessage }),
    onSuccess: (res) => {
      toast.success(res.message);
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : 'Không gửi được thông báo Discord.');
    }
  });
}
