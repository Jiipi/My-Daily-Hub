import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import type {
  MovieKind,
  MovieRegion,
  MovieWatchStatus,
  SavedMovie
} from '../../../shared/types';

export const SAVED_MOVIE_KEYS = {
  all: ['saved-movies'] as const,
  search: (q: string) => ['saved-movies-search', q] as const
};

interface SavedMoviesData {
  movies: SavedMovie[];
}

function isUnauthorizedError(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { status?: number }).status === 401;
}

function toastError(err: unknown, fallback: string): void {
  if (isUnauthorizedError(err)) return;
  toast.error(err instanceof Error ? err.message : fallback);
}

function upsertMovie(data: SavedMoviesData | undefined, movie: SavedMovie): SavedMoviesData | undefined {
  if (!data) return { movies: [movie] };
  const exists = data.movies.some((m) => m.id === movie.id);
  const movies = exists
    ? data.movies.map((m) => (m.id === movie.id ? movie : m))
    : [movie, ...data.movies];
  return { movies };
}

export function useSavedMovies() {
  const query = useQuery({
    queryKey: SAVED_MOVIE_KEYS.all,
    queryFn: () => api.getSavedMovies(),
    staleTime: 30_000
  });
  return {
    ...query,
    movies: query.data?.movies ?? []
  };
}

export function useMovieCatalogSearch(queryText: string) {
  const trimmed = queryText.trim();
  return useQuery({
    queryKey: SAVED_MOVIE_KEYS.search(trimmed),
    queryFn: () => api.searchMovieCatalog(trimmed),
    enabled: trimmed.length >= 2,
    staleTime: 5 * 60_000
  });
}

export function useCreateSavedMovie() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: {
      externalSource?: string;
      externalId?: string | null;
      title: string;
      originalTitle?: string | null;
      year?: number | null;
      kind: MovieKind;
      region: MovieRegion;
      network: string;
      posterUrl?: string | null;
      watchStatus?: MovieWatchStatus;
      isFavorite?: boolean;
      note?: string | null;
    }) => api.createSavedMovie(payload),
    onSuccess: (res) => {
      queryClient.setQueryData<SavedMoviesData>(SAVED_MOVIE_KEYS.all, (old) =>
        upsertMovie(old, res.movie)
      );
      void queryClient.invalidateQueries({ queryKey: SAVED_MOVIE_KEYS.all });
    },
    onError: (err) => toastError(err, 'Chưa lưu được phim. Hãy thử lại.')
  });
}

export function useUpdateSavedMovie() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (vars: {
      id: string;
      patch: {
        title?: string;
        originalTitle?: string | null;
        year?: number | null;
        kind?: MovieKind;
        region?: MovieRegion;
        network?: string;
        watchStatus?: MovieWatchStatus;
        isFavorite?: boolean;
        note?: string | null;
      };
    }) => api.updateSavedMovie(vars.id, vars.patch),
    onMutate: async ({ id, patch }) => {
      await queryClient.cancelQueries({ queryKey: SAVED_MOVIE_KEYS.all });
      const previous = queryClient.getQueryData<SavedMoviesData>(SAVED_MOVIE_KEYS.all);
      queryClient.setQueryData<SavedMoviesData>(SAVED_MOVIE_KEYS.all, (old) =>
        old
          ? {
              movies: old.movies.map((m) =>
                m.id === id
                  ? {
                      ...m,
                      ...(patch.title !== undefined ? { title: patch.title } : {}),
                      ...(patch.originalTitle !== undefined ? { originalTitle: patch.originalTitle } : {}),
                      ...(patch.year !== undefined ? { year: patch.year } : {}),
                      ...(patch.kind !== undefined ? { kind: patch.kind } : {}),
                      ...(patch.region !== undefined ? { region: patch.region } : {}),
                      ...(patch.network !== undefined ? { network: patch.network } : {}),
                      ...(patch.watchStatus !== undefined ? { watchStatus: patch.watchStatus } : {}),
                      ...(patch.isFavorite !== undefined ? { isFavorite: patch.isFavorite } : {}),
                      ...(patch.note !== undefined ? { note: patch.note } : {})
                    }
                  : m
              )
            }
          : old
      );
      return { previous };
    },
    onError: (err, _vars, ctx) => {
      if (ctx?.previous) queryClient.setQueryData(SAVED_MOVIE_KEYS.all, ctx.previous);
      toastError(err, 'Chưa cập nhật được thông tin phim.');
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: SAVED_MOVIE_KEYS.all });
    }
  });
}

export function useDeleteSavedMovie() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (movie: SavedMovie) => api.deleteSavedMovie(movie.id),
    onMutate: async (movie) => {
      await queryClient.cancelQueries({ queryKey: SAVED_MOVIE_KEYS.all });
      const previous = queryClient.getQueryData<SavedMoviesData>(SAVED_MOVIE_KEYS.all);
      queryClient.setQueryData<SavedMoviesData>(SAVED_MOVIE_KEYS.all, (old) =>
        old ? { movies: old.movies.filter((m) => m.id !== movie.id) } : old
      );
      return { previous };
    },
    onSuccess: (_res, movie) => {
      toast.success(`Đã xoá "${movie.title.slice(0, 56)}"`, {
        action: {
          label: 'Hoàn tác',
          onClick: () => {
            api
              .restoreSavedMovie(movie.id)
              .then((res) => {
                queryClient.setQueryData<SavedMoviesData>(SAVED_MOVIE_KEYS.all, (old) =>
                  upsertMovie(old, res.movie)
                );
                void queryClient.invalidateQueries({ queryKey: SAVED_MOVIE_KEYS.all });
              })
              .catch((err: unknown) => toastError(err, 'Không hoàn tác được.'));
          }
        }
      });
    },
    onError: (err, _movie, ctx) => {
      if (ctx?.previous) queryClient.setQueryData(SAVED_MOVIE_KEYS.all, ctx.previous);
      toastError(err, 'Chưa xoá được phim.');
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: SAVED_MOVIE_KEYS.all });
    }
  });
}

export function useUploadSavedMoviePoster() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (vars: { id: string; image: Blob }) => api.uploadSavedMoviePoster(vars.id, vars.image),
    onSuccess: (res) => {
      queryClient.setQueryData<SavedMoviesData>(SAVED_MOVIE_KEYS.all, (old) =>
        upsertMovie(old, res.movie)
      );
      toast.success('Đã cập nhật ảnh poster.');
    },
    onError: (err) => toastError(err, 'Chưa tải được ảnh poster.')
  });
}

export function useRemoveSavedMoviePoster() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.removeSavedMoviePoster(id),
    onSuccess: (res) => {
      queryClient.setQueryData<SavedMoviesData>(SAVED_MOVIE_KEYS.all, (old) =>
        upsertMovie(old, res.movie)
      );
      toast.success('Đã gỡ ảnh poster.');
    },
    onError: (err) => toastError(err, 'Chưa gỡ được ảnh poster.')
  });
}
