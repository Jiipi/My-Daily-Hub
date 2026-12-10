import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import type { ContentSourceType } from '../../../shared/types';

export const CONTENT_KEYS = {
  all: ['content'] as const,
  overview: () => ['content', 'overview'] as const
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

export function useSeedContentDemo() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: () => api.seedContentDemo(),
    onSuccess: () => {
      toast.success('Đã nạp kênh mẫu, tín hiệu nỗi đau khán giả và ý tưởng mẫu.');
      void queryClient.invalidateQueries({ queryKey: CONTENT_KEYS.all });
      void queryClient.invalidateQueries({ queryKey: ['briefing'] });
    },
    onError: (err) => {
      if (!isUnauthorizedError(err)) {
        toast.error(err instanceof Error ? err.message : 'Không thể nạp dữ liệu mẫu Nội dung.');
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
    }) => api.generateContentBridge(payload),
    onSuccess: () => {
      toast.success('Đã sinh 3 góc mở bài 3 giây và dàn ý 3 ý chính.');
      void queryClient.invalidateQueries({ queryKey: CONTENT_KEYS.all });
      void queryClient.invalidateQueries({ queryKey: ['briefing'] });
    },
    onError: (err) => {
      if (!isUnauthorizedError(err)) {
        toast.error(err instanceof Error ? err.message : 'Không thể sinh dàn ý nội dung.');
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
        toast.error(err instanceof Error ? err.message : 'Không thể cập nhật trạng thái sao chép.');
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
      toast.success(
        vars.vote === 1
          ? 'Đã ghi nhận kiểu mở bài hợp giọng điệu của bạn.'
          : 'Đã ghi nhận để tránh lối mở bài này lần sau.'
      );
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
      toast.success('Đã thêm kênh YouTube vào radar RSS.');
      void queryClient.invalidateQueries({ queryKey: CONTENT_KEYS.all });
    },
    onError: (err) => {
      if (!isUnauthorizedError(err)) {
        toast.error(err instanceof Error ? err.message : 'Không thể thêm kênh YouTube.');
      }
    }
  });
}

export function useDeleteYoutubeChannel() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => api.deleteYoutubeChannel(id),
    onSuccess: () => {
      toast.success('Đã xoá kênh khỏi danh sách theo dõi.');
      void queryClient.invalidateQueries({ queryKey: CONTENT_KEYS.all });
    },
    onError: (err) => {
      if (!isUnauthorizedError(err)) {
        toast.error(err instanceof Error ? err.message : 'Không thể xoá kênh YouTube.');
      }
    }
  });
}

export function useSyncYoutubeRss() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: () => api.syncYoutubeRss(),
    onSuccess: (res) => {
      toast.success(`Đã quét RSS 0 quota (${res.syncedVideos} video mới).`);
      void queryClient.invalidateQueries({ queryKey: CONTENT_KEYS.all });
    },
    onError: (err) => {
      if (!isUnauthorizedError(err)) {
        toast.error(err instanceof Error ? err.message : 'Không thể đồng bộ YouTube RSS.');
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
      toast.success('Đã phân tích cấu trúc mở bài và giữ chân khán giả.');
      void queryClient.invalidateQueries({ queryKey: CONTENT_KEYS.all });
    },
    onError: (err) => {
      if (!isUnauthorizedError(err)) {
        toast.error(err instanceof Error ? err.message : 'Đường dẫn YouTube chưa hợp lệ.');
      }
    }
  });
}
