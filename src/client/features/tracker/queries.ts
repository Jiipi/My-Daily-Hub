import { useMemo } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import {
  buildTrackerStateFromDocs,
  type TrackerState
} from '../../../shared/roadmap/logic';

export const TRACKER_DOCS_KEY = ['tracker', 'docs'] as const;

export function useTrackerDocs() {
  const query = useQuery({
    queryKey: TRACKER_DOCS_KEY,
    queryFn: () => api.getTrackerDocs()
  });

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
    state,
    hasAnySqlData,
    rawDocs: query.data?.docs ?? {}
  };
}

export function usePutTrackerDoc() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: unknown }) =>
      api.putTrackerDoc(id, data),
    onMutate: async ({ id, data }) => {
      await queryClient.cancelQueries({ queryKey: TRACKER_DOCS_KEY });
      const previous = queryClient.getQueryData<{
        docs: Record<string, unknown>;
        updatedAtById: Record<string, string>;
        totalBytes: number;
      }>(TRACKER_DOCS_KEY);

      queryClient.setQueryData(
        TRACKER_DOCS_KEY,
        (
          old:
            | {
                docs: Record<string, unknown>;
                updatedAtById: Record<string, string>;
                totalBytes: number;
              }
            | undefined
        ) => {
          const base = old ?? { docs: {}, updatedAtById: {}, totalBytes: 0 };
          return {
            ...base,
            docs: {
              ...base.docs,
              [id]: data
            },
            updatedAtById: {
              ...base.updatedAtById,
              [id]: new Date().toISOString()
            }
          };
        }
      );

      return { previous };
    },
    onError: (err, _vars, ctx) => {
      if (ctx?.previous) {
        queryClient.setQueryData(TRACKER_DOCS_KEY, ctx.previous);
      }
      if ((err as { status?: number })?.status !== 401) {
        toast.error(err instanceof Error ? err.message : 'Không thể lưu dữ liệu Lộ trình');
      }
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: TRACKER_DOCS_KEY });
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
