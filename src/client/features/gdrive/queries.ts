import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import type { GDriveAccountView, GDriveOAuthConfigView } from '../../../shared/types';

export const GDRIVE_KEYS = {
  overview: ['gdrive-overview'] as const,
  folder: (accountId: string, folderId: string, pageToken: string | null) =>
    ['gdrive-folder', accountId, folderId, pageToken ?? ''] as const,
  heavy: (mode: 'heavy' | 'trash', accountId: string) =>
    ['gdrive-heavy', mode, accountId] as const
};

interface GDriveOverviewData {
  oauth: GDriveOAuthConfigView;
  accounts: GDriveAccountView[];
}

function isUnauthorizedError(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { status?: number }).status === 401;
}

function toastError(err: unknown, fallback: string): void {
  if (isUnauthorizedError(err)) return;
  toast.error(err instanceof Error ? err.message : fallback);
}

export function useGDriveOverview() {
  const query = useQuery({
    queryKey: GDRIVE_KEYS.overview,
    queryFn: () => api.getGDriveOverview(),
    staleTime: 30_000
  });
  return {
    ...query,
    oauth: query.data?.oauth ?? null,
    accounts: query.data?.accounts ?? []
  };
}

export function useGDriveFolder(
  accountId: string | null,
  folderId: string,
  pageToken: string | null = null
) {
  return useQuery({
    queryKey: GDRIVE_KEYS.folder(accountId ?? '', folderId, pageToken),
    queryFn: () => api.browseGDriveFolder(accountId!, folderId, pageToken),
    enabled: Boolean(accountId),
    staleTime: 60_000
  });
}

export function useGDriveFolderPages(accountId: string | null, folderId: string) {
  return useInfiniteQuery({
    queryKey: ['gdrive-folder', 'pages', accountId ?? '', folderId] as const,
    queryFn: ({ pageParam }) => api.browseGDriveFolder(accountId!, folderId, pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (lastPage) => lastPage.nextPageToken ?? undefined,
    enabled: Boolean(accountId),
    staleTime: 60_000
  });
}

export function useGDriveHeavyFiles(
  mode: 'heavy' | 'trash',
  accountId: string,
  enabled: boolean
) {
  return useQuery({
    queryKey: GDRIVE_KEYS.heavy(mode, accountId),
    queryFn: () => api.getGDriveHeavyFiles(mode, accountId),
    enabled,
    staleTime: 60_000
  });
}

export function useSaveGDriveOAuthConfig() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: { clientId: string; clientSecret?: string }) =>
      api.saveGDriveOAuthConfig(payload),
    onSuccess: (res) => {
      queryClient.setQueryData<GDriveOverviewData>(GDRIVE_KEYS.overview, (old) =>
        old ? { ...old, oauth: res.oauth } : { oauth: res.oauth, accounts: [] }
      );
      toast.success('Đã lưu cấu hình Google OAuth2.');
    },
    onError: (err) => toastError(err, 'Chưa lưu được cấu hình Google OAuth2.')
  });
}

export function useStartGDriveOAuth() {
  return useMutation({
    mutationFn: () => api.startGDriveOAuth(),
    onSuccess: (res) => {
      window.location.assign(res.authUrl);
    },
    onError: (err) => toastError(err, 'Chưa mở được trang đăng nhập Google.')
  });
}

export function useSyncAllGDriveAccounts() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api.syncAllGDriveAccounts(),
    onSuccess: (res) => {
      queryClient.setQueryData<GDriveOverviewData>(GDRIVE_KEYS.overview, (old) =>
        old ? { ...old, accounts: res.accounts } : old
      );
      void queryClient.invalidateQueries({ queryKey: ['gdrive-folder'] });
      void queryClient.invalidateQueries({ queryKey: ['gdrive-heavy'] });
      toast.success('Đã cập nhật dung lượng tất cả tài khoản Google Drive.');
    },
    onError: (err) => toastError(err, 'Chưa làm mới được dung lượng Google Drive.')
  });
}

export function useSyncGDriveAccount() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.syncGDriveAccount(id),
    onSuccess: (res) => {
      queryClient.setQueryData<GDriveOverviewData>(GDRIVE_KEYS.overview, (old) =>
        old
          ? {
              ...old,
              accounts: old.accounts.map((a) => (a.id === res.account.id ? res.account : a))
            }
          : old
      );
      void queryClient.invalidateQueries({ queryKey: ['gdrive-folder'] });
      void queryClient.invalidateQueries({ queryKey: ['gdrive-heavy'] });
      toast.success(`Đã cập nhật dung lượng ${res.account.email}.`);
    },
    onError: (err) => toastError(err, 'Chưa cập nhật được dung lượng tài khoản này.')
  });
}

export function useUpdateGDriveAccountLabel() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (vars: { id: string; label: string | null }) =>
      api.updateGDriveAccountLabel(vars.id, vars.label),
    onSuccess: (res) => {
      queryClient.setQueryData<GDriveOverviewData>(GDRIVE_KEYS.overview, (old) =>
        old
          ? {
              ...old,
              accounts: old.accounts.map((a) => (a.id === res.account.id ? res.account : a))
            }
          : old
      );
      toast.success('Đã cập nhật nhãn gợi nhớ.');
    },
    onError: (err) => toastError(err, 'Chưa đổi được nhãn tài khoản.')
  });
}

export function useDeleteGDriveAccount() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.deleteGDriveAccount(id),
    onSuccess: (_res, id) => {
      queryClient.setQueryData<GDriveOverviewData>(GDRIVE_KEYS.overview, (old) =>
        old ? { ...old, accounts: old.accounts.filter((a) => a.id !== id) } : old
      );
      toast.success('Đã gỡ tài khoản Google Drive khỏi Nhịp.');
    },
    onError: (err) => toastError(err, 'Chưa gỡ được tài khoản Google Drive.')
  });
}
