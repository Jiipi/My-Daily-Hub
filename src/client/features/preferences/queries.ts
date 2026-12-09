import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import type { UserPreferences } from '../../../shared/types';

export const PREFERENCES_KEY = ['preferences'] as const;

export const DEFAULT_PREFERENCES: UserPreferences = {
  theme: 'system',
  accent: 'cobalt',
  weekStartsOn: 1,
  timeFormat: '24h',
  defaultCalendarView: 'week',
  reducedMotion: 'system',
  showTemplateSchedule: true
};

export function usePreferences() {
  const query = useQuery({
    queryKey: PREFERENCES_KEY,
    queryFn: () => api.getPreferences()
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
      queryClient.setQueryData<UserPreferences>(PREFERENCES_KEY, res.preferences);
    }
  });
}
