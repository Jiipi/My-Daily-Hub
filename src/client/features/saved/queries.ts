import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import type { SavedLink, SavedLinkList } from '../../../shared/types';

export const SAVED_LINK_KEYS = {
  all: ['saved-links'] as const
};

interface SavedLinksData {
  links: SavedLink[];
  lists: SavedLinkList[];
}

function isUnauthorizedError(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { status?: number }).status === 401;
}

function toastError(err: unknown, fallback: string): void {
  if (isUnauthorizedError(err)) return;
  toast.error(err instanceof Error ? err.message : fallback);
}

export function useSavedLinks() {
  const query = useQuery({
    queryKey: SAVED_LINK_KEYS.all,
    queryFn: () => api.getSavedLinks(),
    staleTime: 30_000
  });
  return {
    ...query,
    links: query.data?.links ?? [],
    lists: query.data?.lists ?? []
  };
}

function upsertLink(data: SavedLinksData | undefined, link: SavedLink): SavedLinksData | undefined {
  if (!data) return data;
  const exists = data.links.some((l) => l.id === link.id);
  const links = exists ? data.links.map((l) => (l.id === link.id ? link : l)) : [link, ...data.links];
  return { ...data, links };
}

export type CreateSavedLinkResult = Awaited<ReturnType<typeof api.createSavedLink>>;

/** Lưu link mới. Thông báo (toast) để nơi gọi tự quyết, vì trang và Thêm nhanh cần lời khác nhau */
export function useCreateSavedLink() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: { url: string; titleHint?: string; note?: string | null; listIds?: string[] }) =>
      api.createSavedLink(payload),
    onSuccess: (res) => {
      queryClient.setQueryData<SavedLinksData>(SAVED_LINK_KEYS.all, (old) => upsertLink(old, res.link));
      void queryClient.invalidateQueries({ queryKey: SAVED_LINK_KEYS.all });
    },
    onError: (err) => toastError(err, 'Chưa lưu được link. Thử lại sau ít phút.')
  });
}

export function useUpdateSavedLink() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (vars: {
      id: string;
      patch: {
        title?: string;
        note?: string | null;
        isFavorite?: boolean;
        listIds?: string[];
        markUnread?: boolean;
      };
    }) => api.updateSavedLink(vars.id, vars.patch),
    onMutate: async ({ id, patch }) => {
      await queryClient.cancelQueries({ queryKey: SAVED_LINK_KEYS.all });
      const previous = queryClient.getQueryData<SavedLinksData>(SAVED_LINK_KEYS.all);
      queryClient.setQueryData<SavedLinksData>(SAVED_LINK_KEYS.all, (old) =>
        old
          ? {
              ...old,
              links: old.links.map((l) =>
                l.id === id
                  ? {
                      ...l,
                      ...(patch.title !== undefined ? { title: patch.title } : {}),
                      ...(patch.note !== undefined ? { note: patch.note } : {}),
                      ...(patch.isFavorite !== undefined ? { isFavorite: patch.isFavorite } : {}),
                      ...(patch.listIds !== undefined ? { listIds: patch.listIds } : {}),
                      ...(patch.markUnread ? { lastOpenedAt: null } : {})
                    }
                  : l
              )
            }
          : old
      );
      return { previous };
    },
    onError: (err, _vars, ctx) => {
      if (ctx?.previous) queryClient.setQueryData(SAVED_LINK_KEYS.all, ctx.previous);
      toastError(err, 'Chưa lưu được thay đổi.');
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: SAVED_LINK_KEYS.all });
    }
  });
}

export function useDeleteSavedLink() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (link: SavedLink) => api.deleteSavedLink(link.id),
    onMutate: async (link) => {
      await queryClient.cancelQueries({ queryKey: SAVED_LINK_KEYS.all });
      const previous = queryClient.getQueryData<SavedLinksData>(SAVED_LINK_KEYS.all);
      queryClient.setQueryData<SavedLinksData>(SAVED_LINK_KEYS.all, (old) =>
        old ? { ...old, links: old.links.filter((l) => l.id !== link.id) } : old
      );
      return { previous };
    },
    onSuccess: (_res, link) => {
      toast.success(`Đã xoá "${link.title.slice(0, 60)}"`, {
        action: {
          label: 'Hoàn tác',
          onClick: () => {
            api
              .restoreSavedLink(link.id)
              .then((res) => {
                queryClient.setQueryData<SavedLinksData>(SAVED_LINK_KEYS.all, (old) => upsertLink(old, res.link));
                void queryClient.invalidateQueries({ queryKey: SAVED_LINK_KEYS.all });
              })
              .catch((err: unknown) => toastError(err, 'Không hoàn tác được.'));
          }
        }
      });
    },
    onError: (err, _link, ctx) => {
      if (ctx?.previous) queryClient.setQueryData(SAVED_LINK_KEYS.all, ctx.previous);
      toastError(err, 'Chưa xoá được.');
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: SAVED_LINK_KEYS.all });
    }
  });
}

export function useUploadSavedLinkThumbnail() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (vars: { id: string; image: Blob }) => api.uploadSavedLinkThumbnail(vars.id, vars.image),
    onSuccess: (res) => {
      queryClient.setQueryData<SavedLinksData>(SAVED_LINK_KEYS.all, (old) => upsertLink(old, res.link));
      toast.success('Đã đổi ảnh bìa.');
    },
    onError: (err) => toastError(err, 'Chưa tải được ảnh bìa.')
  });
}

export function useRemoveSavedLinkThumbnail() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.removeSavedLinkThumbnail(id),
    onSuccess: (res) => {
      queryClient.setQueryData<SavedLinksData>(SAVED_LINK_KEYS.all, (old) => upsertLink(old, res.link));
    },
    onError: (err) => toastError(err, 'Chưa gỡ được ảnh bìa.')
  });
}

export function useRefreshSavedLink() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.refreshSavedLink(id),
    onSuccess: (res) => {
      queryClient.setQueryData<SavedLinksData>(SAVED_LINK_KEYS.all, (old) => upsertLink(old, res.link));
      toast.success(
        res.link.metaStatus === 'failed'
          ? 'Nền tảng vẫn chưa cho lấy thông tin. Bạn có thể tự dán ảnh chụp màn hình.'
          : 'Đã cập nhật tên và ảnh bìa.'
      );
    },
    onError: (err) => toastError(err, 'Chưa lấy lại được thông tin.')
  });
}

function setLists(queryClient: ReturnType<typeof useQueryClient>, lists: SavedLinkList[]): void {
  queryClient.setQueryData<SavedLinksData>(SAVED_LINK_KEYS.all, (old) => (old ? { ...old, lists } : old));
}

export function useCreateSavedLinkList() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (name: string) => api.createSavedLinkList(name),
    onSuccess: (res) => setLists(queryClient, res.lists),
    onError: (err) => toastError(err, 'Chưa tạo được thể loại.')
  });
}

export function useRenameSavedLinkList() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (vars: { id: string; name: string }) => api.renameSavedLinkList(vars.id, vars.name),
    onSuccess: (res) => setLists(queryClient, res.lists),
    onError: (err) => toastError(err, 'Chưa đổi được tên thể loại.')
  });
}

export function useDeleteSavedLinkList() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.deleteSavedLinkList(id),
    onSuccess: (res, id) => {
      queryClient.setQueryData<SavedLinksData>(SAVED_LINK_KEYS.all, (old) =>
        old
          ? {
              lists: res.lists,
              links: old.links.map((l) => ({ ...l, listIds: l.listIds.filter((x) => x !== id) }))
            }
          : old
      );
      toast.success('Đã xoá thể loại. Các bài bên trong vẫn được giữ.');
    },
    onError: (err) => toastError(err, 'Chưa xoá được thể loại.')
  });
}

export function markSavedLinkOpened(id: string): void {
  api.markSavedLinkOpened(id).catch(() => undefined);
}

export function useMarkSavedLinkOpened() {
  const queryClient = useQueryClient();
  return (id: string) => {
    const nowIso = new Date().toISOString();
    queryClient.setQueryData<SavedLinksData>(SAVED_LINK_KEYS.all, (old) =>
      old
        ? {
            ...old,
            links: old.links.map((l) => (l.id === id ? { ...l, lastOpenedAt: nowIso } : l))
          }
        : old
    );
    api.markSavedLinkOpened(id).catch(() => undefined);
  };
}
