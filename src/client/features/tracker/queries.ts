import { useEffect, useMemo } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import {
  buildTrackerStateFromDocs,
  type TrackerState
} from '../../../shared/roadmap/logic';

export const TRACKER_DOCS_KEY = ['tracker', 'docs'] as const;

export interface TrackerDocsCacheData {
  docs: Record<string, unknown>;
  updatedAtById: Record<string, string>;
  totalBytes: number;
}

// Per-doc latest server updatedAt & sequential write queue so rapid clicks on the same tab
// chain smoothly while unloaded tabs or concurrent devices trigger 409 protection.
const serverUpdatedAtByDocId = new Map<string, string | null>();
const inFlightByDocId = new Map<string, Promise<unknown>>();
let trackerHydratedOnce = false;

export function resetTrackerConcurrencyStateForTests(): void {
  serverUpdatedAtByDocId.clear();
  inFlightByDocId.clear();
  trackerHydratedOnce = false;
}

export function getLastKnownTrackerUpdatedAt(docId: string): string | null {
  return serverUpdatedAtByDocId.get(docId) ?? null;
}

function syncServerUpdatedAtMap(updatedAtById: Record<string, string>, docIds: string[]) {
  const activeSet = new Set(docIds);
  for (const existingKey of Array.from(serverUpdatedAtByDocId.keys())) {
    if (!activeSet.has(existingKey) && !(existingKey in updatedAtById)) {
      serverUpdatedAtByDocId.delete(existingKey);
    }
  }
  for (const [id, ts] of Object.entries(updatedAtById)) {
    // Do not clobber if a write for this doc is currently in flight
    if (!inFlightByDocId.has(id)) {
      serverUpdatedAtByDocId.set(id, ts);
    }
  }
  trackerHydratedOnce = true;
}

export function useTrackerDocs() {
  const query = useQuery({
    queryKey: TRACKER_DOCS_KEY,
    queryFn: () => api.getTrackerDocs()
  });

  useEffect(() => {
    if (query.isSuccess && query.data) {
      syncServerUpdatedAtMap(query.data.updatedAtById, Object.keys(query.data.docs));
    }
  }, [query.isSuccess, query.data]);

  const state: TrackerState = useMemo(
    () => buildTrackerStateFromDocs(query.data?.docs ?? {}),
    [query.data?.docs]
  );

  const hasAnySqlData = useMemo(() => {
    const docs = query.data?.docs ?? {};
    return Object.keys(docs).length > 0;
  }, [query.data?.docs]);

  return {
    ...query,
    isReady: query.isSuccess && Boolean(query.data),
    state,
    hasAnySqlData,
    rawDocs: query.data?.docs ?? {}
  };
}

export function usePutTrackerDoc() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ id, data }: { id: string; data: unknown }) => {
      const queryState = queryClient.getQueryState<TrackerDocsCacheData>(TRACKER_DOCS_KEY);
      if (!queryState || queryState.status !== 'success' || !queryState.data) {
        const err = new Error(
          'Dữ liệu Lộ trình chưa tải xong hoặc đang lỗi mạng — đã chặn ghi để bảo vệ dữ liệu cũ.'
        ) as Error & { code?: string };
        err.code = 'TRACKER_NOT_READY';
        throw err;
      }

      if (!trackerHydratedOnce) {
        syncServerUpdatedAtMap(
          queryState.data.updatedAtById,
          Object.keys(queryState.data.docs)
        );
      }

      const prevChain = inFlightByDocId.get(id) ?? Promise.resolve();
      const runNext = prevChain
        .catch(() => undefined)
        .then(async () => {
          const baseUpdatedAt = serverUpdatedAtByDocId.has(id)
            ? (serverUpdatedAtByDocId.get(id) ?? null)
            : (queryState.data?.updatedAtById[id] ?? null);
          const res = await api.putTrackerDoc(id, data, baseUpdatedAt);
          serverUpdatedAtByDocId.set(id, res.updatedAt);
          return res;
        });

      const tracked = runNext.finally(() => {
        if (inFlightByDocId.get(id) === tracked) {
          inFlightByDocId.delete(id);
        }
      });
      inFlightByDocId.set(id, tracked);

      return tracked;
    },
    onMutate: async ({ id, data }) => {
      const queryState = queryClient.getQueryState<TrackerDocsCacheData>(TRACKER_DOCS_KEY);
      if (!queryState || queryState.status !== 'success' || !queryState.data) {
        return { previous: undefined, skippedOptimistic: true };
      }

      await queryClient.cancelQueries({ queryKey: TRACKER_DOCS_KEY });
      const previous = queryClient.getQueryData<TrackerDocsCacheData>(TRACKER_DOCS_KEY);

      queryClient.setQueryData<TrackerDocsCacheData>(TRACKER_DOCS_KEY, (old) => {
        if (!old) return old;
        return {
          ...old,
          docs: {
            ...old.docs,
            [id]: data
          }
        };
      });

      return { previous, skippedOptimistic: false };
    },
    onSuccess: (res, { id, data }) => {
      queryClient.setQueryData<TrackerDocsCacheData>(TRACKER_DOCS_KEY, (old) => {
        if (!old) return old;
        return {
          ...old,
          docs: {
            ...old.docs,
            [id]: data
          },
          updatedAtById: {
            ...old.updatedAtById,
            [id]: res.updatedAt
          },
          totalBytes: res.totalBytes ?? old.totalBytes
        };
      });
    },
    onError: (err, _vars, ctx) => {
      if (ctx?.previous && !ctx.skippedOptimistic) {
        queryClient.setQueryData(TRACKER_DOCS_KEY, ctx.previous);
      }
      const status = (err as { status?: number })?.status;
      if (status === 409) {
        void queryClient.invalidateQueries({ queryKey: TRACKER_DOCS_KEY });
      }
      if (status !== 401) {
        toast.error(err instanceof Error ? err.message : 'Không thể lưu dữ liệu Lộ trình');
      }
    }
  });
}

export function readClassicLocalStorageSnapshot(): {
  dayCount: number;
  appCount: number;
  payload: {
    app: 'lo-trinh-90-ngay';
    version: 2;
    exportedAt: string;
    days: Record<string, unknown>;
    road?: { done: Record<string, boolean> };
    apps?: { list: unknown[] };
    prefs?: Record<string, unknown>;
  };
} | null {
  try {
    const days: Record<string, unknown> = {};
    let road: { done: Record<string, boolean> } | undefined;
    let apps: { list: unknown[] } | undefined;
    let prefs: Record<string, unknown> | undefined;
    let found = false;

    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k || !k.startsWith('lt90:') || k === 'lt90:_dirty') continue;
      const raw = localStorage.getItem(k);
      if (!raw) continue;
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      const id = k.slice(5);
      if (id === 'road') {
        road = { done: (parsed.done as Record<string, boolean>) ?? {} };
        found = true;
      } else if (id === 'apps') {
        apps = { list: Array.isArray(parsed.list) ? parsed.list : [] };
        found = true;
      } else if (id === 'prefs') {
        prefs = parsed;
        found = true;
      } else if (/^d-\d{4}-\d{2}-\d{2}$/.test(id)) {
        days[id.slice(2)] = parsed;
        found = true;
      }
    }

    if (!found) return null;
    const dayCount = Object.keys(days).length;
    const appCount = apps?.list.length ?? 0;
    return {
      dayCount,
      appCount,
      payload: {
        app: 'lo-trinh-90-ngay',
        version: 2,
        exportedAt: new Date().toISOString(),
        days,
        ...(road ? { road } : {}),
        ...(apps ? { apps } : {}),
        ...(prefs ? { prefs } : {})
      }
    };
  } catch {
    return null;
  }
}
