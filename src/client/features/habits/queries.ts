import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import type { EventColor, Habit, HabitLog, HabitsListResponse } from '../../../shared/types';

export const HABITS_KEY = ['habits'] as const;
export const HABITS_ALL_KEY = ['habits', 'all'] as const;
export const HABIT_LOGS_PREFIX = ['habits', 'logs'] as const;

export function habitLogsKey(from: string, to: string) {
  return [...HABIT_LOGS_PREFIX, from, to] as const;
}

export function useHabits(includeArchived = false) {
  const query = useQuery({
    queryKey: includeArchived ? HABITS_ALL_KEY : HABITS_KEY,
    queryFn: () => api.getHabits(includeArchived)
  });

  return {
    ...query,
    habits: query.data?.habits ?? [],
    activityStreakDays: query.data?.activityStreakDays ?? 0,
    habitStreaks: query.data?.habitStreaks ?? {}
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
  dailyTarget?: number;
  unitLabel?: string | null;
  sortOrder?: number;
}

export function useCreateHabit() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: CreateHabitInput) => api.createHabit(payload),
    onMutate: async (payload) => {
      await queryClient.cancelQueries({ queryKey: HABITS_KEY });
      const previous = queryClient.getQueryData<HabitsListResponse>(HABITS_KEY);
      const previousAll = queryClient.getQueryData<HabitsListResponse>(HABITS_ALL_KEY);

      const optimisticHabit: Habit = {
        id: `temp-${Date.now()}`,
        name: payload.name.trim(),
        color: payload.color ?? 'cobalt',
        targetPerWeek: payload.targetPerWeek ?? 5,
        dailyTarget: payload.dailyTarget ?? 1,
        unitLabel: payload.unitLabel ?? null,
        sortOrder:
          payload.sortOrder ??
          (((previousAll?.habits.length ?? previous?.habits.length ?? 0) + 1) * 1000),
        archivedAt: null,
        createdAt: new Date().toISOString()
      };

      queryClient.setQueryData<HabitsListResponse>(HABITS_KEY, (old) =>
        old ? { ...old, habits: [...old.habits, optimisticHabit] } : old
      );
      queryClient.setQueryData<HabitsListResponse>(HABITS_ALL_KEY, (old) =>
        old ? { ...old, habits: [...old.habits, optimisticHabit] } : old
      );

      return { previous, previousAll };
    },
    onError: (err, _vars, ctx) => {
      if (ctx?.previous) {
        queryClient.setQueryData(HABITS_KEY, ctx.previous);
      }
      if (ctx?.previousAll) {
        queryClient.setQueryData(HABITS_ALL_KEY, ctx.previousAll);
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
    dailyTarget: number;
    unitLabel: string | null;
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
      const previous = queryClient.getQueryData<HabitsListResponse>(HABITS_KEY);
      const previousAll = queryClient.getQueryData<HabitsListResponse>(HABITS_ALL_KEY);

      queryClient.setQueryData<HabitsListResponse>(HABITS_KEY, (old) => {
        if (!old) return old;
        const updated = old.habits
          .map((h) => (h.id === id ? { ...h, ...payload } : h))
          .filter((h) => !h.archivedAt);
        return { ...old, habits: updated };
      });
      queryClient.setQueryData<HabitsListResponse>(HABITS_ALL_KEY, (old) => {
        if (!old) return old;
        return {
          ...old,
          habits: old.habits.map((h) => (h.id === id ? { ...h, ...payload } : h))
        };
      });

      return { previous, previousAll };
    },
    onError: (err, _vars, ctx) => {
      if (ctx?.previous) {
        queryClient.setQueryData(HABITS_KEY, ctx.previous);
      }
      if (ctx?.previousAll) {
        queryClient.setQueryData(HABITS_ALL_KEY, ctx.previousAll);
      }
      if ((err as { status?: number })?.status !== 401) {
        toast.error(err instanceof Error ? err.message : 'Không thể cập nhật thói quen');
      }
    },
    onSuccess: (res, vars) => {
      if (vars.payload.archivedAt === null) {
        toast.success(`Đã khôi phục thói quen "${res.habit.name}"`);
      } else {
        toast.success('Đã cập nhật thói quen');
      }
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
    onMutate: async ({ id, hard = false }) => {
      await queryClient.cancelQueries({ queryKey: HABITS_KEY });
      const previous = queryClient.getQueryData<HabitsListResponse>(HABITS_KEY);
      const previousAll = queryClient.getQueryData<HabitsListResponse>(HABITS_ALL_KEY);
      const archivedNow = new Date().toISOString();

      queryClient.setQueryData<HabitsListResponse>(HABITS_KEY, (old) => {
        if (!old) return old;
        return { ...old, habits: old.habits.filter((h) => h.id !== id) };
      });
      queryClient.setQueryData<HabitsListResponse>(HABITS_ALL_KEY, (old) => {
        if (!old) return old;
        if (hard) {
          return { ...old, habits: old.habits.filter((h) => h.id !== id) };
        }
        return {
          ...old,
          habits: old.habits.map((h) => (h.id === id ? { ...h, archivedAt: archivedNow } : h))
        };
      });

      return { previous, previousAll };
    },
    onError: (err, _vars, ctx) => {
      if (ctx?.previous) {
        queryClient.setQueryData(HABITS_KEY, ctx.previous);
      }
      if (ctx?.previousAll) {
        queryClient.setQueryData(HABITS_ALL_KEY, ctx.previousAll);
      }
      if ((err as { status?: number })?.status !== 401) {
        toast.error(err instanceof Error ? err.message : 'Không thể lưu trữ thói quen');
      }
    },
    onSuccess: (_res, vars) => {
      if (vars.hard) {
        toast.success('Đã xoá hẳn thói quen');
      } else {
        toast.success('Đã lưu trữ thói quen', {
          duration: 6000,
          action: {
            label: 'Hoàn tác',
            onClick: () => {
              void api
                .updateHabit(vars.id, { archivedAt: null })
                .then((res) => {
                  void queryClient.invalidateQueries({ queryKey: HABITS_KEY });
                  toast.success(`Đã khôi phục "${res.habit.name}"`);
                })
                .catch(() => {
                  toast.error('Không thể khôi phục thói quen');
                });
            }
          }
        });
      }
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
      void queryClient.invalidateQueries({ queryKey: HABITS_KEY });
    }
  });
}
