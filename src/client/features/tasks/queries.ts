import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { formatDdMmVn } from '../../../shared/date-vn';
import type { DailyMit, PlannerTask, TaskStatus } from '../../../shared/types';

export function useTasks(filters?: {
  status?: TaskStatus;
  projectId?: string;
  dueDateVn?: string;
  inbox?: boolean;
  includeArchived?: boolean;
}) {
  return useQuery({
    queryKey: ['tasks', filters ?? {}],
    queryFn: () => api.getTasks(filters)
  });
}

export function useMitsByDate(dateVn: string, enabled = true) {
  return useQuery({
    queryKey: ['mits', dateVn],
    queryFn: () => api.getMitsByDate(dateVn),
    enabled
  });
}

export function useProjects() {
  return useQuery({
    queryKey: ['projects'],
    queryFn: () => api.getProjects()
  });
}

export function useFocusSessions(params?: { from?: string; to?: string; enabled?: boolean }) {
  return useQuery({
    queryKey: ['focus-sessions', params?.from ?? '', params?.to ?? ''],
    queryFn: () => api.getFocusSessions({ from: params?.from, to: params?.to }),
    enabled: params?.enabled ?? true,
    staleTime: 30_000
  });
}

export function useCreateTask() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: api.createTask,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['tasks'] });
      void queryClient.invalidateQueries({ queryKey: ['calendar'] });
      void queryClient.invalidateQueries({ queryKey: ['briefing'] });
    },
    onError: (err) => {
      if ((err as { status?: number })?.status !== 401) {
        toast.error(err instanceof Error ? err.message : 'Không thể tạo việc');
      }
    }
  });
}

export function useUpdateTask() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: Parameters<typeof api.updateTask>[1] }) =>
      api.updateTask(id, payload),
    onMutate: async ({ id, payload }) => {
      await queryClient.cancelQueries({ queryKey: ['tasks'] });
      const snapshots = queryClient.getQueriesData<{ tasks: PlannerTask[] }>({
        queryKey: ['tasks']
      });
      for (const [key, data] of snapshots) {
        if (!data) continue;
        queryClient.setQueryData<{ tasks: PlannerTask[] }>(key, {
          tasks: data.tasks.map((t) => (t.id === id ? { ...t, ...payload } : t))
        });
      }
      return { snapshots };
    },
    onError: (err, _vars, ctx) => {
      if (ctx?.snapshots) {
        for (const [key, data] of ctx.snapshots) {
          queryClient.setQueryData(key, data);
        }
      }
      if ((err as { status?: number })?.status !== 401) {
        toast.error(err instanceof Error ? err.message : 'Không thể cập nhật việc');
      }
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ['tasks'] });
      void queryClient.invalidateQueries({ queryKey: ['calendar'] });
      void queryClient.invalidateQueries({ queryKey: ['briefing'] });
      void queryClient.invalidateQueries({ queryKey: ['mits'] });
      void queryClient.invalidateQueries({ queryKey: ['habits'] });
    }
  });
}

export function useDeleteTask() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.deleteTask(id, { clearMit: true }),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ['tasks'] });
      void queryClient.invalidateQueries({ queryKey: ['calendar'] });
      void queryClient.invalidateQueries({ queryKey: ['briefing'] });
      void queryClient.invalidateQueries({ queryKey: ['mits'] });
      void queryClient.invalidateQueries({ queryKey: ['habits'] });
    },
    onError: (err) => {
      if ((err as { status?: number })?.status !== 401) {
        toast.error(err instanceof Error ? err.message : 'Không thể xoá việc');
      }
    }
  });
}

export function useReorderTasks() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (items: Array<{ id: string; sortOrder: number }>) => api.reorderTasks(items),
    onError: (err) => {
      if ((err as { status?: number })?.status !== 401) {
        toast.error(err instanceof Error ? err.message : 'Không thể lưu thứ tự sắp xếp việc');
      }
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ['tasks'] });
    }
  });
}

export function useCreateProject() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: api.createProject,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['projects'] });
      void queryClient.invalidateQueries({ queryKey: ['briefing'] });
      toast.success('Đã mở dự án mới');
    },
    onError: (err) => {
      if ((err as { status?: number })?.status !== 401) {
        toast.error(err instanceof Error ? err.message : 'Không thể tạo dự án');
      }
    }
  });
}

export function useUpdateProject() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      payload
    }: {
      id: string;
      payload: Parameters<typeof api.updateProject>[1];
    }) => api.updateProject(id, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['projects'] });
      void queryClient.invalidateQueries({ queryKey: ['mits'] });
      void queryClient.invalidateQueries({ queryKey: ['briefing'] });
    },
    onError: (err) => {
      if ((err as { status?: number })?.status !== 401) {
        toast.error(err instanceof Error ? err.message : 'Không thể cập nhật dự án');
      }
    }
  });
}

export function useDeleteProject() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.deleteProject(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['projects'] });
      void queryClient.invalidateQueries({ queryKey: ['tasks'] });
      void queryClient.invalidateQueries({ queryKey: ['mits'] });
      void queryClient.invalidateQueries({ queryKey: ['briefing'] });
      toast.success('Đã xoá dự án');
    },
    onError: (err) => {
      if ((err as { status?: number })?.status !== 401) {
        toast.error(err instanceof Error ? err.message : 'Không thể xoá dự án');
      }
    }
  });
}

export function useUpsertMit() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: api.upsertMit,
    onSuccess: (res) => {
      void queryClient.invalidateQueries({ queryKey: ['briefing'] });
      void queryClient.invalidateQueries({ queryKey: ['mits'] });
      void queryClient.invalidateQueries({ queryKey: ['tasks'] });
      void queryClient.invalidateQueries({ queryKey: ['calendar'] });
      void queryClient.invalidateQueries({ queryKey: ['habits'] });
      toast.success(
        res.dateVn ? `Đã chốt việc trọng tâm ngày ${formatDdMmVn(res.dateVn)}` : 'Đã chốt việc trọng tâm hôm nay'
      );
    },
    onError: (err) => {
      if ((err as { status?: number })?.status !== 401) {
        toast.error(err instanceof Error ? err.message : 'Không thể lưu MIT');
      }
    }
  });
}

export function useToggleMit() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, status }: { id: string; status: 'todo' | 'done' | 'skipped' }) =>
      api.toggleMit(id, status),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['briefing'] });
      void queryClient.invalidateQueries({ queryKey: ['mits'] });
      void queryClient.invalidateQueries({ queryKey: ['tasks'] });
      void queryClient.invalidateQueries({ queryKey: ['calendar'] });
      void queryClient.invalidateQueries({ queryKey: ['habits'] });
    },
    onError: (err) => {
      if ((err as { status?: number })?.status !== 401) {
        toast.error(err instanceof Error ? err.message : 'Không thể cập nhật trạng thái MIT');
      }
    }
  });
}

export function useDeleteMit() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (arg: string | { id: string; keepTask?: boolean; silent?: boolean }) => {
      const id = typeof arg === 'string' ? arg : arg.id;
      const keepTask = typeof arg === 'string' ? false : Boolean(arg.keepTask);
      return api.deleteMit(id, { keepTask });
    },
    onSuccess: (res, arg) => {
      void queryClient.invalidateQueries({ queryKey: ['briefing'] });
      void queryClient.invalidateQueries({ queryKey: ['mits'] });
      void queryClient.invalidateQueries({ queryKey: ['tasks'] });
      void queryClient.invalidateQueries({ queryKey: ['calendar'] });
      void queryClient.invalidateQueries({ queryKey: ['habits'] });
      const silent = typeof arg !== 'string' && Boolean(arg.silent);
      if (silent) return;
      const keepTask = typeof arg !== 'string' && Boolean(arg.keepTask);
      if (keepTask) {
        toast.success('Đã bỏ nhãn Trọng tâm');
        return;
      }
      const snap = res.deletedMit;
      toast.success(
        res.deletedTask
          ? 'Đã xoá việc trọng tâm và việc đi kèm'
          : 'Đã xoá việc trọng tâm',
        snap
          ? {
              duration: 6000,
              action: {
                label: 'Hoàn tác',
                onClick: () => {
                  void api
                    .upsertMit({
                      slot: snap.slot,
                      title: snap.title,
                      dateVn: snap.dateVn,
                      projectId: snap.projectId,
                      taskId: snap.taskId,
                      autoCreateTask: Boolean(res.deletedTask)
                    })
                    .then(async (restored) => {
                      if (snap.status !== 'todo') {
                        await api.toggleMit(restored.id, snap.status);
                      }
                      void queryClient.invalidateQueries({ queryKey: ['briefing'] });
                      void queryClient.invalidateQueries({ queryKey: ['mits'] });
                      void queryClient.invalidateQueries({ queryKey: ['tasks'] });
                      void queryClient.invalidateQueries({ queryKey: ['calendar'] });
                      void queryClient.invalidateQueries({ queryKey: ['habits'] });
                      toast.success('Đã khôi phục việc trọng tâm');
                    })
                    .catch(() => {
                      toast.error('Không thể khôi phục việc trọng tâm');
                    });
                }
              }
            }
          : undefined
      );
    },
    onError: (err) => {
      if ((err as { status?: number })?.status !== 401) {
        toast.error(err instanceof Error ? err.message : 'Không thể xoá việc trọng tâm');
      }
    }
  });
}

export function useToggleTaskFocus(todayVn: string, mitsToday: DailyMit[]) {
  const queryClient = useQueryClient();

  const invalidateAll = () => {
    void queryClient.invalidateQueries({ queryKey: ['briefing'] });
    void queryClient.invalidateQueries({ queryKey: ['mits'] });
    void queryClient.invalidateQueries({ queryKey: ['tasks'] });
    void queryClient.invalidateQueries({ queryKey: ['calendar'] });
    void queryClient.invalidateQueries({ queryKey: ['habits'] });
  };

  return useMutation({
    mutationFn: async (task: PlannerTask) => {
      const existingMit =
        mitsToday.find((m) => m.taskId === task.id) ??
        (task.mitId ? mitsToday.find((m) => m.id === task.mitId) : undefined);

      if (existingMit || task.mitId) {
        const targetMitId = existingMit?.id ?? task.mitId!;
        await api.deleteMit(targetMitId, { keepTask: true });
        return { action: 'unpinned' as const, title: task.title };
      }

      const usedSlots = new Set(mitsToday.map((m) => m.slot));
      const freeSlot = ([1, 2, 3] as const).find((s) => !usedSlots.has(s));
      if (!freeSlot) {
        return { action: 'full' as const, title: task.title };
      }

      await api.upsertMit({
        slot: freeSlot,
        title: task.title,
        dateVn: todayVn,
        projectId: task.projectId,
        taskId: task.id,
        preserveStatus: true
      });
      return { action: 'pinned' as const, slot: freeSlot, title: task.title };
    },
    onSuccess: (res) => {
      if (res.action === 'full') {
        toast.info('Hôm nay đã đủ 3 việc Trọng tâm. Hãy hoàn thành hoặc bỏ gắn 1 việc trước.');
        return;
      }
      invalidateAll();
      toast.success(
        res.action === 'pinned'
          ? `Đã ghim "${res.title}" vào Trọng tâm hôm nay`
          : `Đã bỏ nhãn Trọng tâm cho "${res.title}"`
      );
    },
    onError: (err) => {
      if ((err as { status?: number })?.status !== 401) {
        toast.error(err instanceof Error ? err.message : 'Không thể cập nhật Trọng tâm');
      }
    }
  });
}
