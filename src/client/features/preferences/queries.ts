import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import type { UserPreferences } from '../../../shared/types';

export const PREFERENCES_KEY = ['preferences'] as const;
const LS_PREFS_CACHE = 'nhip:prefs-cache:v1';

export const DEFAULT_PREFERENCES: UserPreferences = {
  theme: 'system',
  accent: 'coral',
  customAccentHex: '#cc785c',
  density: 'comfortable',
  pinnedNavIds: ['today', 'calendar', 'tasks', 'habits', 'wardrobe'],
  weekStartsOn: 1,
  timeFormat: '24h',
  defaultCalendarView: 'week',
  reducedMotion: 'system',
  showTemplateSchedule: false,
  roadmapModeEnabled: false,
  wallpaperEnabled: false,
  wallpaperUrl: null,
  wallpaperOpacity: 0.3
};

function readCachedPreferences(): UserPreferences | undefined {
  if (typeof window === 'undefined') return undefined;
  try {
    const raw = localStorage.getItem(LS_PREFS_CACHE);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw) as Partial<UserPreferences>;
    if (!parsed || typeof parsed !== 'object') return undefined;
    return { ...DEFAULT_PREFERENCES, ...parsed };
  } catch {
    return undefined;
  }
}

function writeCachedPreferences(prefs: UserPreferences): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(LS_PREFS_CACHE, JSON.stringify(prefs));
  } catch {
    // ignore storage quota errors
  }
}

export function clearCachedPreferences(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(LS_PREFS_CACHE);
  } catch {
    // ignore
  }
}

export function usePreferences(options?: { enabled?: boolean }) {
  const query = useQuery({
    queryKey: PREFERENCES_KEY,
    queryFn: async () => {
      const prefs = await api.getPreferences();
      writeCachedPreferences(prefs);
      return prefs;
    },
    initialData: () => readCachedPreferences(),
    initialDataUpdatedAt: 0,
    enabled: options?.enabled ?? true
  });

  return {
    ...query,
    preferences: query.data ?? DEFAULT_PREFERENCES
  };
}

export function useUpdatePreferences() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: Partial<UserPreferences>) => api.updatePreferences(payload),
    onMutate: async (payload) => {
      await queryClient.cancelQueries({ queryKey: PREFERENCES_KEY });
      const prev = queryClient.getQueryData<UserPreferences>(PREFERENCES_KEY);
      queryClient.setQueryData<UserPreferences>(PREFERENCES_KEY, {
        ...(prev ?? DEFAULT_PREFERENCES),
        ...payload
      });
      return { prev };
    },
    onError: (err, _vars, ctx) => {
      if (ctx?.prev) {
        queryClient.setQueryData(PREFERENCES_KEY, ctx.prev);
      }
      if ((err as { status?: number })?.status !== 401) {
        toast.error(err instanceof Error ? err.message : 'Không thể lưu tùy chỉnh');
      }
    },
    onSuccess: (res) => {
      writeCachedPreferences(res.preferences);
      queryClient.setQueryData<UserPreferences>(PREFERENCES_KEY, res.preferences);
    }
  });
}

export function useUploadWallpaper() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (image: Blob) => api.uploadWallpaper(image),
    onSuccess: (res) => {
      writeCachedPreferences(res.preferences);
      queryClient.setQueryData<UserPreferences>(PREFERENCES_KEY, res.preferences);
      toast.success('Đã cập nhật ảnh nền.');
    },
    onError: (err) => {
      if ((err as { status?: number })?.status !== 401) {
        toast.error(err instanceof Error ? err.message : 'Không thể tải ảnh nền lên.');
      }
    }
  });
}

export function useDeleteWallpaper() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: () => api.deleteWallpaper(),
    onSuccess: (res) => {
      writeCachedPreferences(res.preferences);
      queryClient.setQueryData<UserPreferences>(PREFERENCES_KEY, res.preferences);
      toast.success('Đã xoá ảnh nền.');
    },
    onError: (err) => {
      if ((err as { status?: number })?.status !== 401) {
        toast.error(err instanceof Error ? err.message : 'Không thể xoá ảnh nền.');
      }
    }
  });
}
