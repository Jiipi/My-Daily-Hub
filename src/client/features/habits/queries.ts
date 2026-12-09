import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import type { EventColor, Habit, HabitLog } from '../../../shared/types';

export const HABITS_KEY = ['habits'] as const;
export const HABIT_LOGS_PREFIX = ['habits', 'logs'] as const;

export function habitLogsKey(from: string, to: string) {
  return [...HABIT_LOGS_PREFIX, from, to] as const;
}

export function useHabits(includeArchived = false) {
  const query = useQuery({
    queryKey: includeArchived ? [...HABITS_KEY, 'all'] : HABITS_KEY,
    queryFn: () => api.getHabits(includeArchived)
  });

  return {
    ...query,
    habits: query.data?.habits ?? []
  };
}

export function useHabitLogs(from: string, to: string) {
  const query = useQuery({
    queryKey: habitLogsKey(from, to),
    queryFn: () => api.getHabitLogs(from, to),
    enabled: Boolean(from && to)
  });

  return {
    ...query,
    logs: query.data?.logs ?? []
  };
}

export interface CreateHabitInput {
  name: string;
  color?: EventColor;
  targetPerWeek?: number;
  sortOrder?: number;
}

export function useCreateHabit() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: CreateHabitInput) => api.createHabit(payload),
    onMutate: async (payload) => {
      await queryClient.cancelQueries({ queryKey: HABITS_KEY });
      const previous = queryClient.getQueryData<{ habits: Habit[] }>(HABITS_KEY);

      const optimisticHabit: Habit = {
        id: `temp-${Date.now()}`,
        name: payload.name.trim(),
        color: payload.color ?? 'cobalt',
        targetPerWeek: payload.targetPerWeek ?? 5,
        sortOrder: payload.sortOrder ?? ((previous?.habits.length ?? 0) + 1) * 1000,
        archivedAt: null,
        createdAt: new Date().toISOString()
      };

      queryClient.setQueryData<{ habits: Habit[] }>(HABITS_KEY, (old) => ({
        habits: [...(old?.habits ?? []), optimisticHabit]
      }));

      return { previous };
    },
    onError: (err, _vars, ctx) => {
      if (ctx?.previous) {
        queryClient.setQueryData(HABITS_KEY, ctx.previous);
      }
      if ((err as { status?: number })?.status !== 401) {
        toast.error(err instanceof Error ? err.message : 'Không thể tạo thói quen');
      }
    },
    onSuccess: (res) => {
      toast.success(`Đã tạo thói quen "${res.habit.name}"`);
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: HABITS_KEY });
    }
  });
}

export interface UpdateHabitInput {
  id: string;
  payload: Partial<{
    name: string;
    color: EventColor;
    targetPerWeek: number;
    sortOrder: number;
    archivedAt: string | null;
  }>;
}

export function useUpdateHabit() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, payload }: UpdateHabitInput) => api.updateHabit(id, payload),
    onMutate: async ({ id, payload }) => {
      await queryClient.cancelQueries({ queryKey: HABITS_KEY });
      const previous = queryClient.getQueryData<{ habits: Habit[] }>(HABITS_KEY);

      queryClient.setQueryData<{ habits: Habit[] }>(HABITS_KEY, (old) => {
        if (!old) return old;
        const updated = old.habits
          .map((h) => (h.id === id ? { ...h, ...payload } : h))
          .filter((h) => !h.archivedAt);
        return { habits: updated };
      });

      return { previous };
    },
    onError: (err, _vars, ctx) => {
      if (ctx?.previous) {
        queryClient.setQueryData(HABITS_KEY, ctx.previous);
      }
      if ((err as { status?: number })?.status !== 401) {
        toast.error(err instanceof Error ? err.message : 'Không thể cập nhật thói quen');
      }
    },
    onSuccess: () => {
      toast.success('Đã cập nhật thói quen');
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: HABITS_KEY });
    }
  });
}

export interface DeleteHabitInput {
  id: string;
  hard?: boolean;
}

export function useDeleteHabit() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, hard = false }: DeleteHabitInput) => api.deleteHabit(id, hard),
    onMutate: async ({ id }) => {
      await queryClient.cancelQueries({ queryKey: HABITS_KEY });
      const previous = queryClient.getQueryData<{ habits: Habit[] }>(HABITS_KEY);

      queryClient.setQueryData<{ habits: Habit[] }>(HABITS_KEY, (old) => {
        if (!old) return old;
        return { habits: old.habits.filter((h) => h.id !== id) };
      });

      return { previous };
    },
    onError: (err, _vars, ctx) => {
      if (ctx?.previous) {
        queryClient.setQueryData(HABITS_KEY, ctx.previous);
      }
      if ((err as { status?: number })?.status !== 401) {
        toast.error(err instanceof Error ? err.message : 'Không thể lưu trữ thói quen');
      }
    },
    onSuccess: (_res, vars) => {
      toast.success(vars.hard ? 'Đã xoá thói quen' : 'Đã lưu trữ thói quen');
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: HABITS_KEY });
      void queryClient.invalidateQueries({ queryKey: HABIT_LOGS_PREFIX });
    }
  });
}

export interface UpsertHabitLogInput {
  habitId: string;
  dateVn: string;
  value: number;
}

export function useUpsertHabitLog() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ habitId, dateVn, value }: UpsertHabitLogInput) =>
      api.upsertHabitLog(habitId, dateVn, value),
    onMutate: async ({ habitId, dateVn, value }) => {
      await queryClient.cancelQueries({ queryKey: HABIT_LOGS_PREFIX });
      const previousEntries = queryClient.getQueriesData<{ logs: HabitLog[] }>({
        queryKey: HABIT_LOGS_PREFIX
      });

      const nowIso = new Date().toISOString();
      queryClient.setQueriesData<{ logs: HabitLog[] }>(
        { queryKey: HABIT_LOGS_PREFIX },
        (old) => {
          if (!old) return old;
          const filtered = old.logs.filter(
            (l) => !(l.habitId === habitId && l.dateVn === dateVn)
          );
          if (value <= 0) {
            return { logs: filtered };
          }
          return {
            logs: [...filtered, { habitId, dateVn, value, updatedAt: nowIso }]
          };
        }
      );

      return { previousEntries };
    },
    onError: (err, _vars, ctx) => {
      if (ctx?.previousEntries) {
        for (const [key, data] of ctx.previousEntries) {
          queryClient.setQueryData(key, data);
        }
      }
      if ((err as { status?: number })?.status !== 401) {
        toast.error(err instanceof Error ? err.message : 'Không thể lưu nhật ký thói quen');
      }
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: HABIT_LOGS_PREFIX });
    }
  });
}
