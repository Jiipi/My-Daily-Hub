import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import type { ContentSourceType } from '../../../shared/types';

export const CONTENT_KEYS = {
  all: ['content'] as const,
  overview: () => ['content', 'overview'] as const,
  retro: () => ['content', 'retro'] as const,
  trendsVn: () => ['content', 'trends-vn'] as const
};

function isUnauthorizedError(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { status?: number }).status === 401;
}

export function useContentOverview() {
  const query = useQuery({
    queryKey: CONTENT_KEYS.overview(),
    queryFn: () => api.getContentOverview()
  });

  return {
    ...query,
    channels: query.data?.channels ?? [],
    signals: query.data?.signals ?? [],
    ideas: query.data?.ideas ?? []
  };
}

export function useContentRetroSummary() {
  return useQuery({
    queryKey: CONTENT_KEYS.retro(),
    queryFn: () => api.getContentRetroSummary()
  });
}

export function useGoogleTrendsVn() {
  return useQuery({
    queryKey: CONTENT_KEYS.trendsVn(),
    queryFn: () => api.getGoogleTrendsVn(),
    staleTime: 10 * 60_000
  });
}

export function useRefreshGoogleTrendsVn() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: () => api.refreshGoogleTrendsVn(),
    onSuccess: (res) => {
      queryClient.setQueryData(CONTENT_KEYS.trendsVn(), res);
      toast.success('Đã cập nhật Google Trends VN.');
    },
    onError: (err) => {
      if (!isUnauthorizedError(err)) {
        toast.error(err instanceof Error ? err.message : 'Không thể làm mới xu hướng VN.');
      }
    }
  });
}

export function useSeedContentDemo() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: () => api.seedContentDemo(),
    onSuccess: () => {
      toast.success('Đã nạp dữ liệu mẫu.');
      void queryClient.invalidateQueries({ queryKey: CONTENT_KEYS.all });
      void queryClient.invalidateQueries({ queryKey: ['briefing'] });
    },
    onError: (err) => {
      if (!isUnauthorizedError(err)) {
        toast.error(err instanceof Error ? err.message : 'Không thể nạp dữ liệu mẫu.');
      }
    }
  });
}

export function useGenerateContentBridge() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: {
      sourceType: ContentSourceType;
      sourceRefId?: string | null;
      sourceSummary: string;
      pillarIndex?: 0 | 1 | 2;
      suppressDefaultToast?: boolean;
    }) => {
      const { suppressDefaultToast: _ignore, ...body } = payload;
      return api.generateContentBridge(body);
    },
    onSuccess: (_res, vars) => {
      if (!vars.suppressDefaultToast) {
        toast.success('Đã tạo dàn ý.');
      }
      void queryClient.invalidateQueries({ queryKey: CONTENT_KEYS.all });
      void queryClient.invalidateQueries({ queryKey: ['briefing'] });
    },
    onError: (err) => {
      if (!isUnauthorizedError(err)) {
        toast.error(err instanceof Error ? err.message : 'Không thể tạo dàn ý.');
      }
    }
  });
}

export function useMarkIdeaCopiedToStudio() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => api.markIdeaCopiedToStudio(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: CONTENT_KEYS.all });
    },
    onError: (err) => {
      if (!isUnauthorizedError(err)) {
        toast.error(err instanceof Error ? err.message : 'Không thể cập nhật trạng thái.');
      }
    }
  });
}

export function useContentFeedback() {
  return useMutation({
    mutationFn: (payload: {
      targetRefId: string;
      vote: 1 | -1;
      reasonTag: 'used_now' | 'wrong_style';
    }) =>
      api.sendFeedback({
        domain: 'content',
        targetRefId: payload.targetRefId,
        vote: payload.vote,
        reasonTag: payload.reasonTag
      }),
    onSuccess: (_res, vars) => {
      toast.success(vars.vote === 1 ? 'Đã lưu phản hồi.' : 'Đã hạ ưu tiên kiểu này.');
    },
    onError: (err) => {
      if (!isUnauthorizedError(err)) {
        toast.error(err instanceof Error ? err.message : 'Không thể gửi phản hồi.');
      }
    }
  });
}

export function useAddYoutubeChannel() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: { channelId: string; channelTitle: string; nicheTag?: string }) =>
      api.addYoutubeChannel(payload),
    onSuccess: () => {
      toast.success('Đã thêm kênh RSS.');
      void queryClient.invalidateQueries({ queryKey: CONTENT_KEYS.all });
    },
    onError: (err) => {
      if (!isUnauthorizedError(err)) {
        toast.error(err instanceof Error ? err.message : 'Không thể thêm kênh.');
      }
    }
  });
}

export function useDeleteYoutubeChannel() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => api.deleteYoutubeChannel(id),
    onSuccess: () => {
      toast.success('Đã xoá kênh.');
      void queryClient.invalidateQueries({ queryKey: CONTENT_KEYS.all });
    },
    onError: (err) => {
      if (!isUnauthorizedError(err)) {
        toast.error(err instanceof Error ? err.message : 'Không thể xoá kênh.');
      }
    }
  });
}

export function useSyncYoutubeRss() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: () => api.syncYoutubeRss(),
    onSuccess: (res) => {
      toast.success(`Đã quét RSS (${res.syncedVideos} video mới).`);
      void queryClient.invalidateQueries({ queryKey: CONTENT_KEYS.all });
    },
    onError: (err) => {
      if (!isUnauthorizedError(err)) {
        toast.error(err instanceof Error ? err.message : 'Không thể quét YouTube RSS.');
      }
    }
  });
}

export function useAnalyzeYoutubeVideo() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: {
      videoUrl: string;
      videoTitle?: string;
      estimatedMinutes?: number;
    }) => api.analyzeYoutubeVideo(payload),
    onSuccess: () => {
      toast.success('Đã phân tích video.');
      void queryClient.invalidateQueries({ queryKey: CONTENT_KEYS.all });
    },
    onError: (err) => {
      if (!isUnauthorizedError(err)) {
        toast.error(err instanceof Error ? err.message : 'Link YouTube chưa hợp lệ.');
      }
    }
  });
}

export function useDeleteContentIdea() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => api.deleteContentIdea(id),
    onSuccess: () => {
      toast.success('Đã xoá dàn ý.');
      void queryClient.invalidateQueries({ queryKey: CONTENT_KEYS.all });
      void queryClient.invalidateQueries({ queryKey: ['briefing'] });
    },
    onError: (err) => {
      if (!isUnauthorizedError(err)) {
        toast.error(err instanceof Error ? err.message : 'Không thể xoá dàn ý.');
      }
    }
  });
}

export function useDeleteYoutubeSignal() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => api.deleteYoutubeSignal(id),
    onSuccess: () => {
      toast.success('Đã xoá video đã phân tích.');
      void queryClient.invalidateQueries({ queryKey: CONTENT_KEYS.all });
    },
    onError: (err) => {
      if (!isUnauthorizedError(err)) {
        toast.error(err instanceof Error ? err.message : 'Không thể xoá video.');
      }
    }
  });
}
