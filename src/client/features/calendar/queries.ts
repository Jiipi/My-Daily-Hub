import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import type { UnifiedCalendarItem } from '../../../shared/types';

export function useCalendarRange(from: string, to: string) {
  return useQuery({
    queryKey: ['calendar', from, to],
    queryFn: () => api.getCalendar(from, to)
  });
}

export function useCreateEvent() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: api.createEvent,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['calendar'] });
      void queryClient.invalidateQueries({ queryKey: ['briefing'] });
      toast.success('Đã tạo sự kiện');
    },
    onError: (err) => {
      if ((err as { status?: number })?.status !== 401) {
        toast.error(err instanceof Error ? err.message : 'Không thể tạo sự kiện');
      }
    }
  });
}

export function useUpdateEvent() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: Parameters<typeof api.updateEvent>[1] }) =>
      api.updateEvent(id, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['calendar'] });
      void queryClient.invalidateQueries({ queryKey: ['briefing'] });
    },
    onError: (err) => {
      if ((err as { status?: number })?.status !== 401) {
        toast.error(err instanceof Error ? err.message : 'Không thể cập nhật sự kiện');
      }
    }
  });
}

export function useDeleteEvent() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.deleteEvent(id),
    onMutate: (id) => {
      // Lưu ảnh chụp sự kiện từ cache hiện tại để hỗ trợ bấm "Hoàn tác" trong toast
      const queries = queryClient.getQueriesData<{ items: UnifiedCalendarItem[] }>({
        queryKey: ['calendar']
      });
      let snapshot: UnifiedCalendarItem | null = null;
      for (const [, data] of queries) {
        const found = data?.items?.find((it) => it.source === 'planner' && it.id === id);
        if (found) {
          snapshot = found;
          break;
        }
      }
      return { snapshot };
    },
    onSuccess: (_res, _id, ctx) => {
      void queryClient.invalidateQueries({ queryKey: ['calendar'] });
      void queryClient.invalidateQueries({ queryKey: ['briefing'] });
      const snap = ctx?.snapshot;
      toast.success(
        snap ? `Đã xoá "${snap.title}"` : 'Đã xoá sự kiện',
        snap
          ? {
              duration: 6000,
              action: {
                label: 'Hoàn tác',
                onClick: () => {
                  void api
                    .createEvent({
                      title: snap.title,
                      notes: snap.notes ?? '',
                      startAt: snap.startAt,
                      endAt: snap.endAt,
                      allDay: snap.allDay,
                      color: snap.color,
                      category: snap.category,
                      locationMode: snap.locationMode,
                      formality: snap.formality
                    })
                    .then(() => {
                      void queryClient.invalidateQueries({ queryKey: ['calendar'] });
                      void queryClient.invalidateQueries({ queryKey: ['briefing'] });
                      toast.success(`Đã khôi phục "${snap.title}"`);
                    })
                    .catch(() => {
                      toast.error('Không thể khôi phục sự kiện');
                    });
                }
              }
            }
          : undefined
      );
    },
    onError: (err) => {
      if ((err as { status?: number })?.status !== 401) {
        toast.error(err instanceof Error ? err.message : 'Không thể xoá sự kiện');
      }
    }
  });
}
