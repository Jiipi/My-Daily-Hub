import type {
  ContentBridgeIdea,
  ContentSourceType,
  CoolingCategory,
  CoolingVaultSummary,
  GameWatchItem,
  MaintenanceAsset,
  MaintenanceCategory,
  ProfileDna,
  TodayBriefingResponse,
  WardrobeCategory,
  WardrobeItem,
  WeatherOverridePreset,
  YoutubeChannelItem,
  YoutubePainSignal
} from '../../shared/types';

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    credentials: 'same-origin',
    headers: {
      ...(init?.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
      ...(init?.headers ?? {})
    }
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const errMessage =
      (data as { message?: string; error?: string }).message ||
      (data as { error?: string }).error ||
      `Lỗi kết nối (${res.status})`;
    const error = new Error(errMessage) as Error & { status?: number; code?: string };
    error.status = res.status;
    error.code = (data as { error?: string }).error;
    throw error;
  }
  return data as T;
}

export const api = {
  getAuthStatus: () =>
    requestJson<{ authenticated: boolean; localDevHintPin: string | null }>('/api/auth/status'),

  login: (pin: string) =>
    requestJson<{ ok: boolean }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ pin })
    }),

  logout: () =>
    requestJson<{ ok: boolean }>('/api/auth/logout', {
      method: 'POST'
    }),

  getTodayBriefing: () => requestJson<TodayBriefingResponse>('/api/briefing/today'),

  regenerateBriefing: () =>
    requestJson<TodayBriefingResponse>('/api/briefing/regenerate', { method: 'POST' }),

  setWeatherPreset: (preset: WeatherOverridePreset) =>
    requestJson<TodayBriefingResponse>('/api/simulation/weather', {
      method: 'POST',
      body: JSON.stringify({ preset })
    }),

  upsertMit: (payload: { slot: 1 | 2 | 3; title: string; projectId?: string | null }) =>
    requestJson<{ ok: boolean; id: string }>('/api/mits', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),

  toggleMit: (id: string, status: 'todo' | 'done' | 'skipped') =>
    requestJson<{ ok: boolean }>(`/api/mits/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ status })
    }),

  deleteMit: (id: string) =>
    requestJson<{ ok: boolean }>(`/api/mits/${encodeURIComponent(id)}`, {
      method: 'DELETE'
    }),

  createProject: (payload: {
    domain: 'work' | 'content' | 'personal';
    title: string;
    notes?: string;
  }) =>
    requestJson<{ ok: boolean; id: string }>('/api/projects', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),

  updateProjectStatus: (
    id: string,
    status: 'active' | 'paused' | 'completed' | 'archived'
  ) =>
    requestJson<{ ok: boolean }>(`/api/projects/${encodeURIComponent(id)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status })
    }),

  addCalendarEvent: (payload: {
    timeSlot: string;
    privateTitle: string;
    sanitizedCategory:
      | 'work_meeting'
      | 'deep_work'
      | 'outdoor_errand'
      | 'social'
      | 'workout'
      | 'general';
    locationMode: 'indoor' | 'outdoor' | 'transit';
    formality: 'casual' | 'smart_casual' | 'formal' | 'sporty';
  }) =>
    requestJson<{ ok: boolean; id: string }>('/api/calendar/events', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),

  deleteCalendarEvent: (id: string) =>
    requestJson<{ ok: boolean }>(`/api/calendar/events/${encodeURIComponent(id)}`, {
      method: 'DELETE'
    }),

  getWardrobeItems: () => requestJson<{ items: WardrobeItem[] }>('/api/wardrobe/items'),

  seedStarterWardrobe: () =>
    requestJson<{ ok: boolean; count: number }>('/api/wardrobe/seed-demo', {
      method: 'POST'
    }),

  uploadWardrobeItem: (formData: FormData) =>
    requestJson<{
      ok: boolean;
      id: string;
      autoTag: { name: string; category: WardrobeCategory; colorPrimary: string };
    }>('/api/wardrobe/items', {
      method: 'POST',
      body: formData
    }),

  wearOutfit: (itemIds: string[], source: 'ai_pick' | 'deterministic_fallback' | 'manual') =>
    requestJson<{ ok: boolean; washUntilDateVn: string }>('/api/wardrobe/wear', {
      method: 'POST',
      body: JSON.stringify({ itemIds, source })
    }),

  markItemCleanEarly: (id: string) =>
    requestJson<{ ok: boolean }>(`/api/wardrobe/items/${encodeURIComponent(id)}/clean`, {
      method: 'PATCH'
    }),

  deleteWardrobeItem: (id: string) =>
    requestJson<{ ok: boolean }>(`/api/wardrobe/items/${encodeURIComponent(id)}`, {
      method: 'DELETE'
    }),

  // --- Phase 2A: Cooling Vault & Maintenance ---
  getProtectionOverview: () =>
    requestJson<{ cooling: CoolingVaultSummary; maintenance: MaintenanceAsset[] }>(
      '/api/protection/overview'
    ),

  seedProtectionDemo: () =>
    requestJson<{ ok: boolean }>('/api/protection/seed-demo', { method: 'POST' }),

  createCoolingItem: (payload: {
    title: string;
    category: CoolingCategory;
    priceVnd: number;
    sourceUrl?: string | null;
    isPlannedNeed?: boolean;
    notes?: string;
  }) =>
    requestJson<{ ok: boolean; id: string; coolingDays: number; unlockAt: string }>(
      '/api/cooling',
      {
        method: 'POST',
        body: JSON.stringify(payload)
      }
    ),

  resolveCoolingItem: (id: string, action: 'drop_save_money' | 'mark_purchased') =>
    requestJson<{ ok: boolean }>(`/api/cooling/${encodeURIComponent(id)}/resolve`, {
      method: 'POST',
      body: JSON.stringify({ action })
    }),

  deleteCoolingItem: (id: string) =>
    requestJson<{ ok: boolean }>(`/api/cooling/${encodeURIComponent(id)}`, {
      method: 'DELETE'
    }),

  createMaintenanceAsset: (payload: {
    name: string;
    category: MaintenanceCategory;
    intervalDays: number;
    lastServicedDateVn?: string;
    warrantyUntilDateVn?: string | null;
    notes?: string;
  }) =>
    requestJson<{ ok: boolean; id: string; nextDueDateVn: string }>('/api/maintenance', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),

  markMaintenanceServiced: (id: string) =>
    requestJson<{ ok: boolean; nextDueDateVn: string }>(
      `/api/maintenance/${encodeURIComponent(id)}/serviced`,
      { method: 'POST' }
    ),

  deleteMaintenanceAsset: (id: string) =>
    requestJson<{ ok: boolean }>(`/api/maintenance/${encodeURIComponent(id)}`, {
      method: 'DELETE'
    }),

  // --- Phase 2B: YouTube Pain Miner & Life-to-Content Bridge ---
  getContentOverview: () =>
    requestJson<{
      channels: YoutubeChannelItem[];
      signals: YoutubePainSignal[];
      ideas: ContentBridgeIdea[];
    }>('/api/content/overview'),

  seedContentDemo: () =>
    requestJson<{ ok: boolean }>('/api/content/seed-demo', { method: 'POST' }),

  addYoutubeChannel: (payload: { channelId: string; channelTitle: string; nicheTag?: string }) =>
    requestJson<{ ok: boolean; id: string }>('/api/content/channels', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),

  deleteYoutubeChannel: (id: string) =>
    requestJson<{ ok: boolean }>(`/api/content/channels/${encodeURIComponent(id)}`, {
      method: 'DELETE'
    }),

  syncYoutubeRss: () =>
    requestJson<{ ok: boolean; syncedVideos: number }>('/api/content/sync-rss', {
      method: 'POST'
    }),

  analyzeYoutubeVideo: (payload: {
    videoUrl: string;
    videoTitle?: string;
    estimatedMinutes?: number;
  }) =>
    requestJson<{ ok: boolean; signal: YoutubePainSignal }>('/api/content/analyze-video', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),

  generateContentBridge: (payload: {
    sourceType: ContentSourceType;
    sourceRefId?: string | null;
    sourceSummary: string;
    pillarIndex?: 0 | 1 | 2;
  }) =>
    requestJson<{ ok: boolean; idea: ContentBridgeIdea }>('/api/content/bridge', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),

  markIdeaCopiedToStudio: (id: string) =>
    requestJson<{ ok: boolean }>(`/api/content/ideas/${encodeURIComponent(id)}/copied`, {
      method: 'PATCH'
    }),

  // --- Phase 2C: Game Deal Radar VND ---
  getGames: () => requestJson<{ games: GameWatchItem[] }>('/api/games'),

  seedGamesDemo: () =>
    requestJson<{ ok: boolean }>('/api/games/seed-demo', { method: 'POST' }),

  addGameWatch: (payload: {
    title: string;
    steamAppId?: string | null;
    targetDiscountPct?: number;
  }) =>
    requestJson<{ ok: boolean; id: string }>('/api/games', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),

  checkGameDeals: (simulateFlashSale = false) =>
    requestJson<{ ok: boolean; checkedCount: number; dealHitCount: number }>(
      '/api/games/check-deals',
      {
        method: 'POST',
        body: JSON.stringify({ simulateFlashSale })
      }
    ),

  deleteGameWatch: (id: string) =>
    requestJson<{ ok: boolean }>(`/api/games/${encodeURIComponent(id)}`, {
      method: 'DELETE'
    }),

  sendFeedback: (payload: {
    domain: 'outfit' | 'content' | 'entertainment' | 'briefing';
    targetRefId?: string;
    vote: 1 | -1;
    reasonTag?: 'used_now' | 'too_hot' | 'wrong_style' | 'too_slow' | 'bored';
    context?: Record<string, unknown>;
  }) =>
    requestJson<{ ok: boolean }>('/api/feedback', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),

  saveWeeklyReview: (payload: {
    workedWell: string;
    blockedBy: string;
    changeOneThing: string;
    energyLevel: number;
  }) =>
    requestJson<{ ok: boolean; weekVn: string }>('/api/reviews/weekly', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),

  getProfileDna: () => requestJson<ProfileDna>('/api/profile-dna'),

  updateProfileDna: (dna: Omit<ProfileDna, 'updatedAt'>) =>
    requestJson<{ ok: boolean; updatedAt: string }>('/api/profile-dna', {
      method: 'PUT',
      body: JSON.stringify(dna)
    })
};
