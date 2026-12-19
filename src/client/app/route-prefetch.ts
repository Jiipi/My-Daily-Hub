import type { QueryClient } from '@tanstack/react-query';
import { SAVED_MOVIE_KEYS } from '@/features/movies/queries';
import { SAVED_LINK_KEYS } from '@/features/saved/queries';
import { SOCIAL_KEYS } from '@/features/socials/queries';
import { TRACKER_DOCS_KEY } from '@/features/tracker/queries';
import { api } from '@/lib/api';
import { getVnDateParts } from '../../shared/date-vn';

const ROUTE_CHUNK_LOADERS: Record<string, () => Promise<unknown>> = {
  '/': () => import('@/features/today/TodayPage'),
  '/calendar': () => import('@/features/calendar/CalendarPage'),
  '/tasks': () => import('@/features/tasks/TasksPage'),
  '/habits': () => import('@/features/habits/HabitsPage'),
  '/goals': () => import('@/features/goals/GoalsPage'),
  '/cv': () => import('@/features/cv/CvPage'),
  '/wardrobe': () => import('@/features/wardrobe/WardrobePage'),
  '/content': () => import('@/features/content/ContentPage'),
  '/socials': () => import('@/features/socials/SocialsPage'),
  '/stream': () => import('@/features/stream/StreamPage'),
  '/movies': () => import('@/features/movies/MoviesPage'),
  '/genshin': () => import('@/features/genshin/GenshinPage'),
  '/drive': () => import('@/features/gdrive/GoogleDrivePage'),
  '/saved': () => import('@/features/saved/SavedLinksPage'),
  '/wealth': () => import('@/features/wealth/WealthPage'),
  '/settings': () => import('@/features/settings/SettingsPage'),
  '/styleguide': () => import('@/features/styleguide/StyleguidePage')
};

const prefetchedChunks = new Set<string>();

function normalizeBasePath(rawPath: string): string {
  const clean = rawPath.split(/[?#]/)[0] || '/';
  return clean === '' ? '/' : clean;
}

/**
 * SPA Speculative Prefetch (tương đương Speculation Rules cho kiến trúc React Router SPA):
 * Nạp ngầm JS chunk của trang đích + prefetch dữ liệu TanStack Query khi người dùng
 * dừng chuột trên mục điều hướng 150ms hoặc chạm/focus vào nút.
 */
export function prefetchRouteIntent(
  rawPath: string,
  queryClient?: QueryClient | null,
  authenticated = true
): void {
  const basePath = normalizeBasePath(rawPath);
  const loader = ROUTE_CHUNK_LOADERS[basePath];
  if (loader && !prefetchedChunks.has(basePath)) {
    prefetchedChunks.add(basePath);
    void loader().catch(() => {
      prefetchedChunks.delete(basePath);
    });
  }

  if (!queryClient || !authenticated) return;

  const staleTime = 25_000;
  switch (basePath) {
    case '/':
      void queryClient.prefetchQuery({
        queryKey: ['briefing', 'today', getVnDateParts().dateVn],
        queryFn: () => api.getTodayBriefing(),
        staleTime
      });
      break;
    case '/tasks':
      void queryClient.prefetchQuery({
        queryKey: ['tasks', {}],
        queryFn: () => api.getTasks({}),
        staleTime
      });
      break;
    case '/movies':
      void queryClient.prefetchQuery({
        queryKey: SAVED_MOVIE_KEYS.all,
        queryFn: () => api.getSavedMovies(),
        staleTime
      });
      break;
    case '/saved':
      void queryClient.prefetchQuery({
        queryKey: SAVED_LINK_KEYS.all,
        queryFn: () => api.getSavedLinks(),
        staleTime
      });
      break;
    case '/socials':
      void queryClient.prefetchQuery({
        queryKey: SOCIAL_KEYS.overview(),
        queryFn: () => api.getSocialsOverview(),
        staleTime: 45_000
      });
      break;
    case '/wardrobe':
      void queryClient.prefetchQuery({
        queryKey: ['wardrobe', 'items'],
        queryFn: () => api.getWardrobeItems(),
        staleTime
      });
      break;
    case '/wealth':
      void queryClient.prefetchQuery({
        queryKey: ['protection', 'overview'],
        queryFn: () => api.getProtectionOverview(),
        staleTime
      });
      break;
    case '/content':
      void queryClient.prefetchQuery({
        queryKey: ['content', 'overview'],
        queryFn: () => api.getContentOverview(),
        staleTime
      });
      break;
    case '/habits':
    case '/goals':
    case '/cv':
      void queryClient.prefetchQuery({
        queryKey: TRACKER_DOCS_KEY,
        queryFn: () => api.getTrackerDocs(),
        staleTime: 45_000
      });
      break;
    default:
      break;
  }
}

// ─── Ghi nhớ thói quen cho Thanh lệnh thông minh Ctrl+K ("Gần đây cho bạn") ──

export type RecentCommandEntry = {
  id: string;
  kind: 'route' | 'action';
  target: string; // route path (e.g. '/movies') or action key (e.g. 'quick:task')
  count: number;
  lastUsedAt: number;
};

const LS_CMDK_RECENTS = 'nhip:cmdk-recents:v1';
const MAX_STORED_RECENTS = 18;

function readRawRecents(): RecentCommandEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(LS_CMDK_RECENTS);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (x): x is RecentCommandEntry =>
        Boolean(x) &&
        typeof x.id === 'string' &&
        (x.kind === 'route' || x.kind === 'action') &&
        typeof x.target === 'string' &&
        typeof x.count === 'number' &&
        typeof x.lastUsedAt === 'number'
    );
  } catch {
    return [];
  }
}

function writeRawRecents(entries: RecentCommandEntry[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(LS_CMDK_RECENTS, JSON.stringify(entries.slice(0, MAX_STORED_RECENTS)));
  } catch {
    // ignore storage errors
  }
}

export function recordCommandHabit(kind: 'route' | 'action', target: string): void {
  const cleanTarget = kind === 'route' ? normalizeBasePath(target) : target;
  if (kind === 'route' && cleanTarget === '/styleguide') return;
  const id = `${kind}:${cleanTarget}`;
  const now = Date.now();
  const list = readRawRecents();
  const idx = list.findIndex((item) => item.id === id);
  if (idx >= 0) {
    const prev = list[idx];
    // Chống tăng đếm ảo khi cùng 1 route render lại liên tiếp dưới 1.5s
    if (now - prev.lastUsedAt < 1500) return;
    list[idx] = {
      ...prev,
      count: Math.min(999, prev.count + 1),
      lastUsedAt: now
    };
  } else {
    list.unshift({
      id,
      kind,
      target: cleanTarget,
      count: 1,
      lastUsedAt: now
    });
  }

  // Xếp hạng kết hợp độ mới (recency decay 72h) + tần suất sử dụng
  list.sort((a, b) => {
    const score = (e: RecentCommandEntry) => {
      const hoursAgo = Math.max(0, (now - e.lastUsedAt) / 3_600_000);
      const recencyWeight = Math.max(0.2, 1 - hoursAgo / 72);
      return recencyWeight * 10 + Math.min(12, Math.log2(e.count + 1) * 3.5);
    };
    return score(b) - score(a);
  });

  writeRawRecents(list);
}

export function getTopCommandHabits(limit = 5, excludeCurrentPath?: string): RecentCommandEntry[] {
  const excludedBase = excludeCurrentPath ? normalizeBasePath(excludeCurrentPath) : null;
  return readRawRecents()
    .filter((e) => !(e.kind === 'route' && excludedBase && e.target === excludedBase))
    .slice(0, limit);
}
