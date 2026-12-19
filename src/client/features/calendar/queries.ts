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
      void queryClient.invalidateQueries({ queryKey: ['socials'] });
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
      void queryClient.invalidateQueries({ queryKey: ['socials'] });
    },
    onError: (err) => {
      if ((err as { status?: number })?.status !== 401) {
        toast.error(err instanceof Error ? err.message : 'Không thể cập nhật sự kiện');
      }
    }
  });
}

export type DeleteEventInput = string | { id: string; occurrenceDate?: string };

export function useDeleteEvent() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: DeleteEventInput) => {
      if (typeof input === 'string') return api.deleteEvent(input);
      return api.deleteEvent(input.id, input.occurrenceDate);
    },
    onMutate: (input) => {
      const targetId = typeof input === 'string' ? input : input.id;
      const occurrenceDate = typeof input === 'string' ? undefined : input.occurrenceDate;
      // Lưu ảnh chụp sự kiện từ cache hiện tại để hỗ trợ bấm "Hoàn tác" trong toast
      const queries = queryClient.getQueriesData<{ items: UnifiedCalendarItem[] }>({
        queryKey: ['calendar']
      });
      let snapshot: UnifiedCalendarItem | null = null;
      for (const [, data] of queries) {
        const found = data?.items?.find(
          (it) =>
            it.source === 'planner' &&
            (it.masterEventId === targetId || it.id === targetId) &&
            (!occurrenceDate || it.occurrenceDateVn === occurrenceDate)
        );
        if (found) {
          snapshot = found;
          break;
        }
      }
      return { snapshot, targetId, occurrenceDate };
    },
    onSuccess: (_res, _input, ctx) => {
      void queryClient.invalidateQueries({ queryKey: ['calendar'] });
      void queryClient.invalidateQueries({ queryKey: ['briefing'] });
      void queryClient.invalidateQueries({ queryKey: ['socials'] });
      const snap = ctx?.snapshot;
      const occDate = ctx?.occurrenceDate;

      if (occDate && snap?.masterEventId) {
        const prevExdates = snap.recurrenceExdates ?? [];
        toast.success(`Đã bỏ buổi "${snap.title}" ngày ${occDate.slice(8, 10)}/${occDate.slice(5, 7)}`, {
          duration: 6000,
          action: {
            label: 'Hoàn tác',
            onClick: () => {
              void api
                .updateEvent(snap.masterEventId!, {
                  recurrenceExdates: prevExdates.filter((d) => d !== occDate)
                })
                .then(() => {
                  void queryClient.invalidateQueries({ queryKey: ['calendar'] });
                  void queryClient.invalidateQueries({ queryKey: ['briefing'] });
      void queryClient.invalidateQueries({ queryKey: ['socials'] });
                  toast.success(`Đã khôi phục buổi "${snap.title}"`);
                })
                .catch(() => {
                  toast.error('Không thể khôi phục buổi lặp');
                });
            }
          }
        });
        return;
      }

      const masterDate = snap?.masterStartDateVn ?? snap?.startAt.slice(0, 10);
      const restoreStartAt =
        snap && masterDate
          ? snap.allDay
            ? `${masterDate}T00:00`
            : `${masterDate}T${snap.startAt.slice(11, 16)}`
          : snap?.startAt;
      const restoreEndAt =
        snap && masterDate && snap.startAt.slice(0, 10) !== masterDate
          ? snap.allDay
            ? `${masterDate}T23:59`
            : `${snap.endAt.slice(0, 10) > snap.startAt.slice(0, 10) ? `${masterDate}` : masterDate}T${snap.endAt.slice(11, 16)}`
          : snap?.endAt;

      toast.success(
        snap
          ? snap.isRecurring
            ? `Đã xoá chuỗi lặp "${snap.title}"`
            : `Đã xoá "${snap.title}"`
          : 'Đã xoá sự kiện',
        snap && restoreStartAt && restoreEndAt
          ? {
              duration: 6000,
              action: {
                label: 'Hoàn tác',
                onClick: () => {
                  const durationDiffCrosses =
                    !snap.allDay && snap.endAt.slice(0, 10) > snap.startAt.slice(0, 10);
                  let finalEndAt = restoreEndAt;
                  if (durationDiffCrosses && masterDate) {
                    const [y, m, d] = masterDate.split('-').map(Number);
                    const nextDt = new Date(Date.UTC(y, m - 1, d + 1));
                    const nextIso = `${nextDt.getUTCFullYear()}-${String(nextDt.getUTCMonth() + 1).padStart(2, '0')}-${String(nextDt.getUTCDate()).padStart(2, '0')}`;
                    finalEndAt = `${nextIso}T${snap.endAt.slice(11, 16)}`;
                  }
                  void api
                    .createEvent({
                      title: snap.title,
                      notes: snap.notes ?? '',
                      startAt: restoreStartAt,
                      endAt: finalEndAt,
                      allDay: snap.allDay,
                      color: snap.color,
                      category: snap.category,
                      locationMode: snap.locationMode,
                      formality: snap.formality,
                      recurrenceDays: snap.recurrenceDays ?? null,
                      recurrenceUntil: snap.recurrenceUntil ?? null,
                      recurrenceExdates: snap.recurrenceExdates ?? []
                    })
                    .then(() => {
                      void queryClient.invalidateQueries({ queryKey: ['calendar'] });
                      void queryClient.invalidateQueries({ queryKey: ['briefing'] });
      void queryClient.invalidateQueries({ queryKey: ['socials'] });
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
