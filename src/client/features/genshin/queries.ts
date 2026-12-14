import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import type { GenshinAccountView } from '../../../shared/types';

export const GENSHIN_KEYS = {
  accounts: ['genshin-accounts'] as const
};

interface GenshinAccountsData {
  accounts: GenshinAccountView[];
}

function isUnauthorizedError(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { status?: number }).status === 401;
}

function toastError(err: unknown, fallback: string): void {
  if (isUnauthorizedError(err)) return;
  toast.error(err instanceof Error ? err.message : fallback);
}

export function useGenshinAccounts() {
  const query = useQuery({
    queryKey: GENSHIN_KEYS.accounts,
    queryFn: () => api.getGenshinAccounts(),
    staleTime: 60_000
  });
  return {
    ...query,
    accounts: query.data?.accounts ?? []
  };
}

export function useConnectGenshinAccount() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: {
      label?: string;
      cookieRaw?: string;
      ltuidV2?: string;
      ltokenV2?: string;
      ltmidV2?: string;
      cookieTokenV2?: string;
    }) => api.connectGenshinAccount(payload),
    onSuccess: (res) => {
      queryClient.setQueryData<GenshinAccountsData>(GENSHIN_KEYS.accounts, {
        accounts: res.accounts
      });
      toast.success(
        res.importedCount > 1
          ? `Đã kết nối ${res.importedCount} hồ sơ Genshin từ HoYoLAB.`
          : 'Đã kết nối tài khoản Genshin Impact thành công.'
      );
    },
    onError: (err) => toastError(err, 'Chưa kết nối được tài khoản HoYoLAB.')
  });
}

export function useSyncGenshinAccount() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (vars: { id: string; force?: boolean }) =>
      api.syncGenshinAccount(vars.id, vars.force),
    onSuccess: (res) => {
      queryClient.setQueryData<GenshinAccountsData>(GENSHIN_KEYS.accounts, (old) =>
        old
          ? {
              accounts: old.accounts.map((a) => (a.id === res.account.id ? res.account : a))
            }
          : { accounts: [res.account] }
      );
      if (res.throttled) {
        toast.info('Dữ liệu vừa được cập nhật cách đây vài giây.');
      } else if (res.account.syncStatus === 'ok') {
        toast.success(`Đã làm mới dữ liệu ${res.account.label}.`);
      } else if (res.account.syncMessage) {
        toast.error(res.account.syncMessage);
      }
    },
    onError: (err) => toastError(err, 'Chưa đồng bộ được từ HoYoLAB.')
  });
}

export function useUpdateGenshinAccount() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (vars: {
      id: string;
      patch: {
        label?: string;
        cookieRaw?: string;
        ltuidV2?: string;
        ltokenV2?: string;
        ltmidV2?: string;
        cookieTokenV2?: string;
      };
    }) => api.updateGenshinAccount(vars.id, vars.patch),
    onSuccess: (res) => {
      queryClient.setQueryData<GenshinAccountsData>(GENSHIN_KEYS.accounts, (old) =>
        old
          ? {
              accounts: old.accounts.map((a) => (a.id === res.account.id ? res.account : a))
            }
          : { accounts: [res.account] }
      );
      toast.success('Đã cập nhật thông tin tài khoản Genshin.');
    },
    onError: (err) => toastError(err, 'Chưa cập nhật được tài khoản Genshin.')
  });
}

export function useDeleteGenshinAccount() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.deleteGenshinAccount(id),
    onSuccess: (_res, id) => {
      queryClient.setQueryData<GenshinAccountsData>(GENSHIN_KEYS.accounts, (old) =>
        old ? { accounts: old.accounts.filter((a) => a.id !== id) } : old
      );
      toast.success('Đã gỡ tài khoản Genshin khỏi Nhịp.');
    },
    onError: (err) => toastError(err, 'Chưa gỡ được tài khoản Genshin.')
  });
}
