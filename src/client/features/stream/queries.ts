import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { DEFAULT_STREAM_KIT_CONFIG } from '../../../shared/stream-kit';
import type { StreamBackupPlatform, StreamKitConfig, StreamObsBackup } from '../../../shared/types';

export const STREAM_KIT_QUERY_KEY = ['stream-kit'] as const;

interface StreamKitData {
  config: StreamKitConfig;
  backups: StreamObsBackup[];
}

function isUnauthorizedError(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { status?: number }).status === 401;
}

function toastError(err: unknown, fallback: string): void {
  if (isUnauthorizedError(err)) return;
  toast.error(err instanceof Error ? err.message : fallback);
}

export function useStreamKit() {
  const query = useQuery({
    queryKey: STREAM_KIT_QUERY_KEY,
    queryFn: () => api.getStreamKit(),
    staleTime: 30_000
  });

  return {
    ...query,
    config: query.data?.config ?? { ...DEFAULT_STREAM_KIT_CONFIG, updatedAt: '' },
    backups: query.data?.backups ?? [],
    isReady: query.isSuccess && Boolean(query.data)
  };
}

export function useUpdateStreamKitConfig() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (config: Omit<StreamKitConfig, 'updatedAt'>) => api.updateStreamKitConfig(config),
    onSuccess: (res) => {
      queryClient.setQueryData<StreamKitData>(STREAM_KIT_QUERY_KEY, (old) =>
        old ? { ...old, config: res.config } : { config: res.config, backups: [] }
      );
      toast.success('Đã lưu cấu hình OBS mặc định.');
    },
    onError: (err) => toastError(err, 'Chưa lưu được cấu hình OBS.')
  });
}

export function useUploadStreamObsBackup() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: {
      file: File;
      name: string;
      platform: StreamBackupPlatform;
      note?: string;
      isDefault?: boolean;
    }) => api.uploadStreamObsBackup(payload),
    onSuccess: (res) => {
      queryClient.setQueryData<StreamKitData>(STREAM_KIT_QUERY_KEY, (old) =>
        old ? { ...old, backups: res.backups } : old
      );
      void queryClient.invalidateQueries({ queryKey: STREAM_KIT_QUERY_KEY });
      toast.success(`Đã tải lên gói backup "${res.backup?.name ?? 'OBS'}".`);
    },
    onError: (err) => toastError(err, 'Chưa tải lên được gói backup OBS.')
  });
}

export function useUpdateStreamObsBackup() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (vars: {
      id: string;
      patch: { name?: string; platform?: StreamBackupPlatform; note?: string | null; isDefault?: boolean };
    }) => api.updateStreamObsBackup(vars.id, vars.patch),
    onSuccess: (res) => {
      queryClient.setQueryData<StreamKitData>(STREAM_KIT_QUERY_KEY, (old) =>
        old ? { ...old, backups: res.backups } : old
      );
      toast.success('Đã cập nhật gói backup OBS.');
    },
    onError: (err) => toastError(err, 'Chưa cập nhật được gói backup.')
  });
}

export function useDeleteStreamObsBackup() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.deleteStreamObsBackup(id),
    onSuccess: (res) => {
      queryClient.setQueryData<StreamKitData>(STREAM_KIT_QUERY_KEY, (old) =>
        old ? { ...old, backups: res.backups } : old
      );
      toast.success('Đã xoá gói backup OBS.');
    },
    onError: (err) => toastError(err, 'Chưa xoá được gói backup.')
  });
}

export function triggerStreamDownload(url: string): void {
  const a = document.createElement('a');
  a.href = url;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
}
