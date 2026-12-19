import type {
  AuthSessionItem,
  AuthStatusResponse,
  AuthUserView,
  BacklogPickResult,
  CalendarCategory,
  ClosetGapAnalysis,
  ContentBridgeIdea,
  ContentRetroLog,
  ContentRetroSummary,
  ContentSourceType,
  CoolingCategory,
  CoolingVaultSummary,
  DaNangClimateMode,
  EntertainmentBacklogItem,
  EntertainmentBacklogOverview,
  EntertainmentBacklogStatus,
  EntertainmentDurationBucket,
  EntertainmentMediaType,
  EntertainmentMoodTag,
  EventColor,
  FashionWeeklyDigest,
  FocusSessionRecord,
  FocusSessionsSummaryResponse,
  FormalityLevel,
  GameWatchItem,
  GDriveAccountView,
  GDriveBrowseResponse,
  GDriveFileItem,
  GDriveOAuthConfigView,
  GenshinAccountView,
  GoogleTrendsVnDigest,
  Habit,
  HabitLog,
  LearnedRule,
  LearnedRuleDomain,
  LocationMode,
  MaintenanceAsset,
  MaintenanceCategory,
  MediaSearchResponse,
  MemoryDistillationResult,
  MemoryOverview,
  MovieKind,
  MovieRegion,
  MovieSearchCandidate,
  MovieWatchStatus,
  PlannerEvent,
  PlannerTask,
  PreparedVideoDownload,
  ProfileDna,
  ProjectDomain,
  ProjectStatus,
  ProjectWip,
  PurchaseCheckResult,
  SavedLink,
  SavedLinkList,
  SavedMovie,
  SocialAccountExtra,
  SocialAccountRole,
  SocialAccountStatus,
  SocialAccountView,
  SocialMetricSnapshot,
  SocialOverviewResponse,
  SocialPlatformId,
  SocialPostDetails,
  SocialPostFormat,
  SocialPostItem,
  SocialPostStatus,
  StreamBackupPlatform,
  StreamKitConfig,
  StreamObsBackup,
  TaskPriority,
  TaskRecurrenceRule,
  TaskStatus,
  TaskSubtask,
  TodayBriefingResponse,
  TrackerExportV2,
  TrackerImportResult,
  UnifiedCalendarItem,
  UserPreferences,
  WardrobeCategory,
  WardrobeItem,
  WardrobeUrlExtractResult,
  WeatherLocationOption,
  WeatherLocationSource,
  WeatherOverridePreset,
  YoutubeChannelItem,
  YoutubePainSignal
} from '../../shared/types';

let unauthorizedHandler: (() => void) | null = null;

export function registerUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler;
}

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
    if (res.status === 401 && !url.startsWith('/api/auth/')) {
      unauthorizedHandler?.();
    }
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
  getAuthStatus: () => requestJson<AuthStatusResponse>('/api/auth/status'),

  loginAccount: (payload: { email: string; password: string }) =>
    requestJson<{ ok: boolean; user: AuthUserView }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),

  setupOwnerAccount: (payload: { displayName: string; email: string; password: string }) =>
    requestJson<{ ok: boolean; user: AuthUserView }>('/api/auth/setup', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),

  logout: () =>
    requestJson<{ ok: boolean }>('/api/auth/logout', {
      method: 'POST'
    }),

  getAuthSessions: () => requestJson<{ sessions: AuthSessionItem[] }>('/api/auth/sessions'),

  revokeAuthSession: (id: string) =>
    requestJson<{ ok: boolean; revokedCurrent: boolean }>(
      `/api/auth/sessions/${encodeURIComponent(id)}`,
      { method: 'DELETE' }
    ),

  revokeOtherAuthSessions: () =>
    requestJson<{ ok: boolean; revokedCount: number }>('/api/auth/sessions/revoke-others', {
      method: 'POST'
    }),

  updateAccountPassword: (payload: { currentPassword?: string; newPassword: string }) =>
    requestJson<{ ok: boolean; user: AuthUserView }>('/api/auth/password', {
      method: 'PUT',
      body: JSON.stringify(payload)
    }),

  updateAccountProfile: (payload: { displayName: string }) =>
    requestJson<{ ok: boolean; user: AuthUserView }>('/api/auth/profile', {
      method: 'PUT',
      body: JSON.stringify(payload)
    }),

  // --- Nhịp Planner APIs (Phase 2) ---
  getCalendar: (from?: string, to?: string) => {
    const qs = new URLSearchParams();
    if (from) qs.set('from', from);
    if (to) qs.set('to', to);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return requestJson<{ items: UnifiedCalendarItem[] }>(`/api/calendar${suffix}`);
  },

  createEvent: (payload: {
    title: string;
    notes?: string;
    startAt: string;
    endAt: string;
    allDay?: boolean;
    color?: EventColor;
    locationMode?: LocationMode;
    formality?: FormalityLevel;
    category?: CalendarCategory;
    recurrenceDays?: number[] | null;
    recurrenceUntil?: string | null;
    recurrenceExdates?: string[];
  }) =>
    requestJson<{ ok: boolean; event: PlannerEvent }>('/api/events', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),

  updateEvent: (
    id: string,
    payload: Partial<{
      title: string;
      notes: string;
      startAt: string;
      endAt: string;
      allDay: boolean;
      color: EventColor;
      locationMode: LocationMode;
      formality: FormalityLevel;
      category: CalendarCategory;
      recurrenceDays: number[] | null;
      recurrenceUntil: string | null;
      recurrenceExdates: string[];
    }>
  ) =>
    requestJson<{ ok: boolean; event: PlannerEvent }>(`/api/events/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload)
    }),

  deleteEvent: (id: string, occurrenceDate?: string) => {
    const qs = occurrenceDate ? `?occurrenceDate=${encodeURIComponent(occurrenceDate)}` : '';
    return requestJson<{ ok: boolean; skippedOccurrence?: string }>(
      `/api/events/${encodeURIComponent(id)}${qs}`,
      { method: 'DELETE' }
    );
  },

  getTasks: (filters?: {
    status?: TaskStatus;
    projectId?: string;
    dueDateVn?: string;
    inbox?: boolean;
    includeArchived?: boolean;
  }) => {
    const qs = new URLSearchParams();
    if (filters?.status) qs.set('status', filters.status);
    if (filters?.projectId) qs.set('projectId', filters.projectId);
    if (filters?.dueDateVn) qs.set('dueDateVn', filters.dueDateVn);
    if (filters?.inbox) qs.set('inbox', '1');
    if (filters?.includeArchived) qs.set('includeArchived', '1');
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return requestJson<{ tasks: PlannerTask[] }>(`/api/tasks${suffix}`);
  },

  createTask: (payload: {
    title: string;
    notes?: string;
    projectId?: string | null;
    dueDateVn?: string | null;
    scheduledStart?: string | null;
    scheduledEnd?: string | null;
    priority?: TaskPriority;
    sortOrder?: number;
    recurrenceRule?: TaskRecurrenceRule | null;
    subtasks?: TaskSubtask[];
  }) =>
    requestJson<{ ok: boolean; task: PlannerTask }>('/api/tasks', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),

  updateTask: (
    id: string,
    payload: Partial<{
      title: string;
      notes: string;
      projectId: string | null;
      dueDateVn: string | null;
      scheduledStart: string | null;
      scheduledEnd: string | null;
      priority: TaskPriority;
      status: TaskStatus;
      sortOrder: number;
      recurrenceRule: TaskRecurrenceRule | null;
      subtasks: TaskSubtask[];
    }>
  ) =>
    requestJson<{
      ok: boolean;
      task: PlannerTask;
      spawnedNextDueDateVn?: string;
      spawnedTaskId?: string;
    }>(`/api/tasks/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload)
    }),

  deleteTask: (id: string, options?: { clearMit?: boolean }) =>
    requestJson<{ ok: boolean }>(
      `/api/tasks/${encodeURIComponent(id)}${options?.clearMit ? '?clearMit=1' : ''}`,
      {
        method: 'DELETE'
      }
    ),

  reorderTasks: (items: Array<{ id: string; sortOrder: number }>) =>
    requestJson<{ ok: boolean }>('/api/tasks/reorder', {
      method: 'PATCH',
      body: JSON.stringify({ items })
    }),

  getProjects: () => requestJson<{ projects: ProjectWip[] }>('/api/projects'),

  updateProject: (
    id: string,
    payload: Partial<{ title: string; domain: ProjectDomain; notes: string; status: ProjectStatus }>
  ) =>
    requestJson<{ ok: boolean }>(`/api/projects/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload)
    }),

  deleteProject: (id: string) =>
    requestJson<{ ok: boolean }>(`/api/projects/${encodeURIComponent(id)}`, {
      method: 'DELETE'
    }),

  getHabits: (includeArchived = false) =>
    requestJson<{
      habits: Habit[];
      activityStreakDays?: number;
      habitStreaks?: Record<string, number>;
    }>(`/api/habits${includeArchived ? '?includeArchived=1' : ''}`),

  createHabit: (payload: {
    name: string;
    color?: EventColor;
    targetPerWeek?: number;
    dailyTarget?: number;
    unitLabel?: string | null;
    sortOrder?: number;
  }) =>
    requestJson<{ ok: boolean; habit: Habit }>('/api/habits', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),

  updateHabit: (
    id: string,
    payload: Partial<{
      name: string;
      color: EventColor;
      targetPerWeek: number;
      dailyTarget: number;
      unitLabel: string | null;
      sortOrder: number;
      archivedAt: string | null;
    }>
  ) =>
    requestJson<{ ok: boolean; habit: Habit }>(`/api/habits/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload)
    }),

  deleteHabit: (id: string, hard = false) =>
    requestJson<{ ok: boolean }>(
      `/api/habits/${encodeURIComponent(id)}${hard ? '?hard=1' : ''}`,
      { method: 'DELETE' }
    ),

  getHabitLogs: (from?: string, to?: string) => {
    const qs = new URLSearchParams();
    if (from) qs.set('from', from);
    if (to) qs.set('to', to);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return requestJson<{ logs: HabitLog[] }>(`/api/habits/logs${suffix}`);
  },

  upsertHabitLog: (habitId: string, dateVn: string, value: number) =>
    requestJson<{ ok: boolean }>(
      `/api/habits/${encodeURIComponent(habitId)}/logs/${encodeURIComponent(dateVn)}`,
      {
        method: 'PUT',
        body: JSON.stringify({ value })
      }
    ),

  getPreferences: () => requestJson<UserPreferences>('/api/preferences'),

  updatePreferences: (payload: Partial<UserPreferences>) =>
    requestJson<{ ok: boolean; preferences: UserPreferences; updatedAt: string }>('/api/preferences', {
      method: 'PUT',
      body: JSON.stringify(payload)
    }),

  uploadWallpaper: (image: Blob) => {
    const form = new FormData();
    const ext = image.type === 'image/png' ? 'png' : image.type === 'image/jpeg' ? 'jpg' : 'webp';
    form.append('image', image, `wallpaper.${ext}`);
    return requestJson<{ ok: boolean; preferences: UserPreferences; updatedAt: string }>(
      '/api/preferences/wallpaper',
      {
        method: 'POST',
        body: form
      }
    );
  },

  deleteWallpaper: () =>
    requestJson<{ ok: boolean; preferences: UserPreferences; updatedAt: string }>(
      '/api/preferences/wallpaper',
      {
        method: 'DELETE'
      }
    ),

  // --- Tracker SQLite Store ---
  getTrackerDocs: () =>
    requestJson<{
      docs: Record<string, unknown>;
      updatedAtById: Record<string, string>;
      totalBytes: number;
    }>('/api/tracker/docs'),

  putTrackerDoc: (id: string, data: unknown, baseUpdatedAt?: string | null) =>
    requestJson<{ ok: boolean; id: string; updatedAt: string; totalBytes?: number }>(
      `/api/tracker/docs/${encodeURIComponent(id)}`,
      {
        method: 'PUT',
        body: JSON.stringify(data),
        headers:
          baseUpdatedAt !== undefined
            ? { 'X-Base-Updated-At': baseUpdatedAt ?? 'NONE' }
            : undefined
      }
    ),

  importTrackerV2: (payload: unknown) =>
    requestJson<TrackerImportResult>('/api/tracker/import', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),

  exportTrackerV2: () => requestJson<TrackerExportV2>('/api/tracker/export'),

  getTrackerBackup: () =>
    requestJson<{ exists: boolean; payload: unknown }>('/api/tracker/backup'),

  // --- Existing Core Briefing, Wardrobe, Content, Wealth APIs ---
  getTodayBriefing: () => requestJson<TodayBriefingResponse>('/api/briefing/today'),

  regenerateBriefing: () =>
    requestJson<TodayBriefingResponse>('/api/briefing/regenerate', { method: 'POST' }),

  setWeatherPreset: (preset: WeatherOverridePreset) =>
    requestJson<TodayBriefingResponse>('/api/simulation/weather', {
      method: 'POST',
      body: JSON.stringify({ preset })
    }),

  getMitsByDate: (dateVn: string) =>
    requestJson<{ dateVn: string; mits: import('../../shared/types').DailyMit[] }>(
      `/api/mits?date=${encodeURIComponent(dateVn)}`
    ),

  upsertMit: (payload: {
    slot: 1 | 2 | 3;
    title: string;
    dateVn?: string;
    projectId?: string | null;
    taskId?: string | null;
    preserveStatus?: boolean;
    autoCreateTask?: boolean;
  }) =>
    requestJson<{ ok: boolean; id: string; taskId?: string | null; dateVn?: string }>('/api/mits', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),

  toggleMit: (id: string, status: 'todo' | 'done' | 'skipped') =>
    requestJson<{ ok: boolean }>(`/api/mits/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ status })
    }),

  deleteMit: (id: string, options?: { keepTask?: boolean }) =>
    requestJson<{
      ok: boolean;
      deletedTask?: boolean;
      deletedMit?: {
        id: string;
        dateVn: string;
        slot: 1 | 2 | 3;
        projectId: string | null;
        taskId: string | null;
        title: string;
        status: 'todo' | 'done' | 'skipped';
      } | null;
    }>(
      `/api/mits/${encodeURIComponent(id)}${options?.keepTask ? '?keepTask=1' : ''}`,
      {
        method: 'DELETE'
      }
    ),

  createProject: (payload: {
    domain: ProjectDomain;
    title: string;
    notes?: string;
  }) =>
    requestJson<{ ok: boolean; id: string }>('/api/projects', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),

  updateProjectStatus: (id: string, status: ProjectStatus) =>
    requestJson<{ ok: boolean }>(`/api/projects/${encodeURIComponent(id)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status })
    }),

  addCalendarEvent: (payload: {
    timeSlot: string;
    privateTitle: string;
    sanitizedCategory: CalendarCategory;
    locationMode: LocationMode;
    formality: FormalityLevel;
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

  clearStarterWardrobe: () =>
    requestJson<{ ok: boolean; deletedCount: number }>('/api/wardrobe/seed-demo', {
      method: 'DELETE'
    }),

  extractWardrobeUrl: (url: string) =>
    requestJson<WardrobeUrlExtractResult>('/api/wardrobe/extract-url', {
      method: 'POST',
      body: JSON.stringify({ url })
    }),

  createQuickWardrobeItem: (payload: {
    name: string;
    category: WardrobeCategory;
    colorPrimary: string;
    swatchHex: string;
    material?: string;
    waterSafe?: boolean;
    hemClearance?: 'high' | 'normal' | 'floor_drag';
  }) =>
    requestJson<{ ok: boolean; id: string; item: WardrobeItem }>('/api/wardrobe/items/quick', {
      method: 'POST',
      body: JSON.stringify(payload)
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
    requestJson<{
      ok: boolean;
      wearLogId?: string;
      washUntilDateVn: string;
      washedCount?: number;
    }>('/api/wardrobe/wear', {
      method: 'POST',
      body: JSON.stringify({ itemIds, source })
    }),

  undoWearOutfit: (wearLogId: string) =>
    requestJson<{ ok: boolean; revertedCount: number }>(
      `/api/wardrobe/wear/${encodeURIComponent(wearLogId)}`,
      {
        method: 'DELETE'
      }
    ),

  updateWardrobeItem: (
    id: string,
    payload: Partial<{
      name: string;
      category: WardrobeCategory;
      colorPrimary: string;
      material: string;
      waterSafe: boolean;
      hemClearance: 'high' | 'normal' | 'floor_drag';
      warmthLevel: number;
      formality: number;
      climateModes: DaNangClimateMode[];
    }>
  ) =>
    requestJson<{ ok: boolean; item: Partial<WardrobeItem> }>(
      `/api/wardrobe/items/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload)
      }
    ),

  replaceWardrobeItemImage: (id: string, formData: FormData) =>
    requestJson<{ ok: boolean; imageUrl: string; imageFileId: string }>(
      `/api/wardrobe/items/${encodeURIComponent(id)}/image`,
      {
        method: 'POST',
        body: formData
      }
    ),

  searchWeatherLocations: (q: string) =>
    requestJson<{ results: WeatherLocationOption[] }>(
      `/api/location/search?q=${encodeURIComponent(q)}`
    ),

  reverseWeatherLocation: (lat: number, lon: number) =>
    requestJson<{ location: WeatherLocationOption }>(
      `/api/location/reverse?lat=${encodeURIComponent(String(lat))}&lon=${encodeURIComponent(String(lon))}`
    ),

  updateWeatherLocation: (payload: {
    locationName: string;
    latitude: number;
    longitude: number;
    locationSource: WeatherLocationSource;
    city?: 'danang' | 'hcm';
  }) =>
    requestJson<{
      ok: true;
      location: {
        name: string;
        latitude: number;
        longitude: number;
        source: WeatherLocationSource;
        city: 'danang' | 'hcm';
      };
    }>('/api/location', {
      method: 'PUT',
      body: JSON.stringify(payload)
    }),

  markItemCleanEarly: (id: string) =>
    requestJson<{ ok: boolean }>(`/api/wardrobe/items/${encodeURIComponent(id)}/clean`, {
      method: 'PATCH'
    }),

  deleteWardrobeItem: (id: string) =>
    requestJson<{ ok: boolean }>(`/api/wardrobe/items/${encodeURIComponent(id)}`, {
      method: 'DELETE'
    }),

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

  creditCoolingItemToFund: (id: string) =>
    requestJson<{
      ok: boolean;
      creditedAmountVnd: number;
      creditedToFundAt: string;
      nextMoneyVnd: number;
    }>(`/api/cooling/${encodeURIComponent(id)}/credit-fund`, {
      method: 'POST'
    }),

  deleteCoolingItem: (id: string) =>
    requestJson<{ ok: boolean }>(`/api/cooling/${encodeURIComponent(id)}`, {
      method: 'DELETE'
    }),

  updateCoolingItem: (
    id: string,
    payload: {
      title?: string;
      category?: CoolingCategory;
      priceVnd?: number;
      sourceUrl?: string | null;
      isPlannedNeed?: boolean;
      notes?: string;
    }
  ) =>
    requestJson<{ ok: boolean; coolingDays: number; unlockAt: string }>(
      `/api/cooling/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload)
      }
    ),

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

  updateMaintenanceAsset: (
    id: string,
    payload: {
      name?: string;
      category?: MaintenanceCategory;
      intervalDays?: number;
      lastServicedDateVn?: string;
      warrantyUntilDateVn?: string | null;
      notes?: string;
    }
  ) =>
    requestJson<{ ok: boolean; nextDueDateVn: string }>(
      `/api/maintenance/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload)
      }
    ),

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

  deleteContentIdea: (id: string) =>
    requestJson<{ ok: boolean }>(`/api/content/ideas/${encodeURIComponent(id)}`, {
      method: 'DELETE'
    }),

  deleteYoutubeSignal: (id: string) =>
    requestJson<{ ok: boolean }>(`/api/content/signals/${encodeURIComponent(id)}`, {
      method: 'DELETE'
    }),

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

  updateGameWatch: (
    id: string,
    payload: {
      title?: string;
      steamAppId?: string | null;
      targetDiscountPct?: number;
      status?: 'watching' | 'purchased' | 'dropped';
    }
  ) =>
    requestJson<{ ok: boolean }>(`/api/games/${encodeURIComponent(id)}`, {
      method: 'PATCH',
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
    weekVn?: string;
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
    }),

  // --- Phase 3: Tier-3 AI Memory ---
  getMemoryOverview: () => requestJson<MemoryOverview>('/api/memory/rules'),

  createLearnedRule: (payload: {
    domain: LearnedRuleDomain;
    ruleText: string;
    pinnedByUser?: boolean;
  }) =>
    requestJson<{ ok: true; rule: LearnedRule }>('/api/memory/rules', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),

  updateLearnedRule: (
    id: string,
    payload: {
      ruleText?: string;
      domain?: LearnedRuleDomain;
      pinnedByUser?: boolean;
      active?: boolean;
      confirmNow?: boolean;
    }
  ) =>
    requestJson<{ ok: true; rule: LearnedRule }>(`/api/memory/rules/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload)
    }),

  deleteLearnedRule: (id: string) =>
    requestJson<{ ok: true }>(`/api/memory/rules/${encodeURIComponent(id)}`, {
      method: 'DELETE'
    }),

  distillMemoryRules: () =>
    requestJson<MemoryDistillationResult>('/api/memory/distill', {
      method: 'POST'
    }),

  // --- Phase 3: Entertainment Backlog (<= 20) ---
  getEntertainmentBacklog: () =>
    requestJson<EntertainmentBacklogOverview>('/api/entertainment/backlog'),

  seedEntertainmentBacklog: () =>
    requestJson<{ ok: true; seeded: number; overview: EntertainmentBacklogOverview }>(
      '/api/entertainment/backlog/seed-demo',
      { method: 'POST' }
    ),

  addEntertainmentItem: (payload: {
    title: string;
    mediaType: EntertainmentMediaType;
    durationBucket: EntertainmentDurationBucket;
    moodTag: EntertainmentMoodTag;
    posterUrl?: string | null;
    externalSource?: string | null;
    externalId?: string | null;
    notes?: string;
  }) =>
    requestJson<{ ok: true; item: EntertainmentBacklogItem }>('/api/entertainment/backlog', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),

  updateEntertainmentStatus: (id: string, status: EntertainmentBacklogStatus) =>
    requestJson<{ ok: true; item: EntertainmentBacklogItem }>(
      `/api/entertainment/backlog/${encodeURIComponent(id)}/status`,
      {
        method: 'PATCH',
        body: JSON.stringify({ status })
      }
    ),

  deleteEntertainmentItem: (id: string) =>
    requestJson<{ ok: true }>(`/api/entertainment/backlog/${encodeURIComponent(id)}`, {
      method: 'DELETE'
    }),

  pickEntertainmentItem: (payload: {
    durationBucket: EntertainmentDurationBucket;
    moodTag: EntertainmentMoodTag;
    excludeIds?: string[];
    mediaTypes?: EntertainmentMediaType[];
  }) =>
    requestJson<BacklogPickResult>('/api/entertainment/pick', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),

  searchExternalMedia: (q: string, type: EntertainmentMediaType) =>
    requestJson<MediaSearchResponse>(
      `/api/entertainment/search?q=${encodeURIComponent(q)}&type=${encodeURIComponent(type)}`
    ),

  // --- Phase 3: Wardrobe Intelligence & Weekly Fashion Digest ---
  getWardrobeGaps: () => requestJson<ClosetGapAnalysis>('/api/wardrobe/gaps'),

  checkWardrobePurchase: (payload: {
    name: string;
    category: WardrobeCategory;
    colorPrimary: string;
    material?: string;
    warmthLevel?: number;
    waterSafe?: boolean;
    hemClearance?: 'high' | 'normal' | 'floor_drag';
    formality?: number;
    climateModes?: DaNangClimateMode[];
  }) =>
    requestJson<PurchaseCheckResult>('/api/wardrobe/purchase-check', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),

  getFashionWeeklyDigest: () => requestJson<FashionWeeklyDigest>('/api/wardrobe/fashion-digest'),

  refreshFashionWeeklyDigest: () =>
    requestJson<FashionWeeklyDigest>('/api/wardrobe/fashion-digest/refresh', {
      method: 'POST'
    }),

  // --- Phase 3: Google Trends VN & 48h Content Retro ---
  getGoogleTrendsVn: () => requestJson<GoogleTrendsVnDigest>('/api/content/trends-vn'),

  refreshGoogleTrendsVn: () =>
    requestJson<GoogleTrendsVnDigest>('/api/content/trends-vn/refresh', {
      method: 'POST'
    }),

  getContentRetroSummary: () => requestJson<ContentRetroSummary>('/api/content/retro'),

  createContentRetroLog: (payload: {
    ideaId?: string | null;
    title: string;
    platform: 'youtube' | 'tiktok' | 'reels';
    ctrPct: number;
    retention30sPct: number;
    lessonLearned: string;
    publishedDateVn?: string;
  }) =>
    requestJson<{ ok: true; log: ContentRetroLog }>('/api/content/retro', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),

  deleteContentRetroLog: (id: string) =>
    requestJson<{ ok: true }>(`/api/content/retro/${encodeURIComponent(id)}`, {
      method: 'DELETE'
    }),

  // --- Đã lưu: kho link YouTube / Facebook / TikTok ---
  getSavedLinks: () => requestJson<{ links: SavedLink[]; lists: SavedLinkList[] }>('/api/saved-links'),

  createSavedLink: (payload: { url: string; titleHint?: string; note?: string | null; listIds?: string[] }) =>
    requestJson<{ ok: true; duplicate: boolean; restored?: boolean; link: SavedLink }>('/api/saved-links', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),

  updateSavedLink: (
    id: string,
    payload: {
      title?: string;
      note?: string | null;
      isFavorite?: boolean;
      listIds?: string[];
      markUnread?: boolean;
    }
  ) =>
    requestJson<{ ok: true; link: SavedLink }>(`/api/saved-links/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload)
    }),

  deleteSavedLink: (id: string) =>
    requestJson<{ ok: true }>(`/api/saved-links/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  restoreSavedLink: (id: string) =>
    requestJson<{ ok: true; link: SavedLink }>(`/api/saved-links/${encodeURIComponent(id)}/restore`, {
      method: 'POST'
    }),

  markSavedLinkOpened: (id: string) =>
    requestJson<{ ok: true }>(`/api/saved-links/${encodeURIComponent(id)}/opened`, {
      method: 'POST',
      keepalive: true
    }),

  prepareVideoDownload: (payload: { url: string; savedLinkId?: string; titleHint?: string }) =>
    requestJson<PreparedVideoDownload>('/api/video/prepare', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),

  refreshSavedLink: (id: string) =>
    requestJson<{ ok: true; link: SavedLink }>(`/api/saved-links/${encodeURIComponent(id)}/refresh`, {
      method: 'POST'
    }),

  uploadSavedLinkThumbnail: (id: string, image: Blob) => {
    const form = new FormData();
    form.append('image', image, 'cover.webp');
    return requestJson<{ ok: true; link: SavedLink }>(`/api/saved-links/${encodeURIComponent(id)}/thumbnail`, {
      method: 'POST',
      body: form
    });
  },

  removeSavedLinkThumbnail: (id: string) =>
    requestJson<{ ok: true; link: SavedLink }>(`/api/saved-links/${encodeURIComponent(id)}/thumbnail`, {
      method: 'DELETE'
    }),

  createSavedLinkList: (name: string) =>
    requestJson<{ ok: true; list: SavedLinkList; lists: SavedLinkList[] }>('/api/saved-link-lists', {
      method: 'POST',
      body: JSON.stringify({ name })
    }),

  renameSavedLinkList: (id: string, name: string) =>
    requestJson<{ ok: true; lists: SavedLinkList[] }>(`/api/saved-link-lists/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ name })
    }),

  deleteSavedLinkList: (id: string) =>
    requestJson<{ ok: true; lists: SavedLinkList[] }>(`/api/saved-link-lists/${encodeURIComponent(id)}`, {
      method: 'DELETE'
    }),

  // --- Trạm Stream Tiệm Net (OBS Portable Setup & Backup) ---
  getStreamKit: () =>
    requestJson<{ config: StreamKitConfig; backups: StreamObsBackup[] }>('/api/stream'),

  updateStreamKitConfig: (config: Omit<StreamKitConfig, 'updatedAt'>) =>
    requestJson<{ ok: true; config: StreamKitConfig }>('/api/stream/config', {
      method: 'PUT',
      body: JSON.stringify(config)
    }),

  uploadStreamObsBackup: (payload: {
    file: File;
    name: string;
    platform: StreamBackupPlatform;
    note?: string;
    isDefault?: boolean;
  }) => {
    const form = new FormData();
    form.append('file', payload.file);
    form.append('name', payload.name);
    form.append('platform', payload.platform);
    if (payload.note) form.append('note', payload.note);
    if (payload.isDefault) form.append('isDefault', 'true');
    return requestJson<{ ok: true; backup: StreamObsBackup | null; backups: StreamObsBackup[] }>(
      '/api/stream/backups',
      {
        method: 'POST',
        body: form
      }
    );
  },

  updateStreamObsBackup: (
    id: string,
    patch: { name?: string; platform?: StreamBackupPlatform; note?: string | null; isDefault?: boolean }
  ) =>
    requestJson<{ ok: true; backup: StreamObsBackup | null; backups: StreamObsBackup[] }>(
      `/api/stream/backups/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(patch)
      }
    ),

  deleteStreamObsBackup: (id: string) =>
    requestJson<{ ok: true; backups: StreamObsBackup[] }>(
      `/api/stream/backups/${encodeURIComponent(id)}`,
      { method: 'DELETE' }
    ),

  // --- Tủ Phim (lưu poster phim theo Quốc gia & Đài truyền hình / Nền tảng) ---
  getSavedMovies: () =>
    requestJson<{ movies: SavedMovie[] }>('/api/movies'),

  searchMovieCatalog: (query: string) =>
    requestJson<{ results: MovieSearchCandidate[]; source: string }>(
      `/api/movies/search?q=${encodeURIComponent(query)}`
    ),

  createSavedMovie: (payload: {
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
  }) =>
    requestJson<{
      ok: true;
      duplicate: boolean;
      restored: boolean;
      movie: SavedMovie;
    }>('/api/movies', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),

  updateSavedMovie: (
    id: string,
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
    }
  ) =>
    requestJson<{ ok: true; movie: SavedMovie }>(`/api/movies/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch)
    }),

  deleteSavedMovie: (id: string) =>
    requestJson<{ ok: true }>(`/api/movies/${encodeURIComponent(id)}`, {
      method: 'DELETE'
    }),

  restoreSavedMovie: (id: string) =>
    requestJson<{ ok: true; movie: SavedMovie }>(`/api/movies/${encodeURIComponent(id)}/restore`, {
      method: 'POST'
    }),

  uploadSavedMoviePoster: (id: string, image: Blob) => {
    const form = new FormData();
    form.append('image', image, 'poster.webp');
    return requestJson<{ ok: true; movie: SavedMovie }>(
      `/api/movies/${encodeURIComponent(id)}/poster`,
      {
        method: 'POST',
        body: form
      }
    );
  },

  removeSavedMoviePoster: (id: string) =>
    requestJson<{ ok: true; movie: SavedMovie }>(
      `/api/movies/${encodeURIComponent(id)}/poster`,
      {
        method: 'DELETE'
      }
    ),

  // --- Genshin Impact (HoYoLAB Battle Chronicle) ---
  getGenshinAccounts: () =>
    requestJson<{ accounts: GenshinAccountView[] }>('/api/genshin/accounts'),

  connectGenshinAccount: (payload: {
    label?: string;
    cookieRaw?: string;
    ltuidV2?: string;
    ltokenV2?: string;
    ltmidV2?: string;
    cookieTokenV2?: string;
    preferredUid?: string;
  }) =>
    requestJson<{ ok: true; importedCount: number; accounts: GenshinAccountView[] }>(
      '/api/genshin/accounts',
      {
        method: 'POST',
        body: JSON.stringify(payload)
      }
    ),

  syncGenshinAccount: (id: string, force = false) =>
    requestJson<{ ok: true; throttled: boolean; account: GenshinAccountView }>(
      `/api/genshin/accounts/${encodeURIComponent(id)}/sync${force ? '?force=1' : ''}`,
      { method: 'POST' }
    ),

  updateGenshinAccount: (
    id: string,
    patch: {
      label?: string;
      cookieRaw?: string;
      ltuidV2?: string;
      ltokenV2?: string;
      ltmidV2?: string;
      cookieTokenV2?: string;
    }
  ) =>
    requestJson<{ ok: true; account: GenshinAccountView }>(
      `/api/genshin/accounts/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(patch)
      }
    ),

  deleteGenshinAccount: (id: string) =>
    requestJson<{ ok: true }>(`/api/genshin/accounts/${encodeURIComponent(id)}`, {
      method: 'DELETE'
    }),

  // --- Google Drive đa tài khoản (OAuth2 drive.metadata.readonly) ---
  getGDriveOverview: () =>
    requestJson<{ oauth: GDriveOAuthConfigView; accounts: GDriveAccountView[] }>(
      '/api/gdrive/overview'
    ),

  saveGDriveOAuthConfig: (payload: { clientId: string; clientSecret?: string }) =>
    requestJson<{ ok: true; oauth: GDriveOAuthConfigView }>('/api/gdrive/oauth/config', {
      method: 'PUT',
      body: JSON.stringify(payload)
    }),

  startGDriveOAuth: () =>
    requestJson<{ ok: true; authUrl: string }>('/api/gdrive/oauth/start', {
      method: 'POST'
    }),

  syncAllGDriveAccounts: () =>
    requestJson<{ ok: true; accounts: GDriveAccountView[] }>('/api/gdrive/accounts/sync-all', {
      method: 'POST'
    }),

  syncGDriveAccount: (id: string) =>
    requestJson<{ ok: true; account: GDriveAccountView }>(
      `/api/gdrive/accounts/${encodeURIComponent(id)}/sync`,
      { method: 'POST' }
    ),

  browseGDriveFolder: (accountId: string, folderId = 'root', pageToken?: string | null) => {
    const q = new URLSearchParams({ folderId });
    if (pageToken) q.set('pageToken', pageToken);
    return requestJson<GDriveBrowseResponse>(
      `/api/gdrive/accounts/${encodeURIComponent(accountId)}/files?${q.toString()}`
    );
  },

  getGDriveHeavyFiles: (mode: 'heavy' | 'trash', accountId = 'all') =>
    requestJson<{
      mode: 'heavy' | 'trash';
      items: GDriveFileItem[];
      failedAccountsCount?: number;
      failedAccounts?: Array<{ id: string; email: string; message: string }>;
    }>(
      `/api/gdrive/heavy-files?mode=${encodeURIComponent(mode)}&accountId=${encodeURIComponent(accountId)}`
    ),

  updateGDriveAccountLabel: (id: string, label: string | null) =>
    requestJson<{ ok: true; account: GDriveAccountView }>(
      `/api/gdrive/accounts/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ label })
      }
    ),

  deleteGDriveAccount: (id: string) =>
    requestJson<{ ok: true }>(`/api/gdrive/accounts/${encodeURIComponent(id)}`, {
      method: 'DELETE'
    }),

  // --- Quản lý 10 Nền tảng Mạng xã hội (/socials) ---
  getSocialsOverview: () => requestJson<SocialOverviewResponse>('/api/socials/overview'),

  createSocialAccount: (payload: {
    platform: SocialPlatformId;
    displayName: string;
    handle?: string;
    profileUrl?: string | null;
    studioUrl?: string | null;
    avatarUrl?: string | null;
    role?: SocialAccountRole;
    status?: SocialAccountStatus;
    bioNote?: string;
    postingCadenceDays?: number;
    monthlyGoalLabel?: string | null;
    monthlyGoalTarget?: number | null;
    metricPrimary?: number;
    metricSecondary?: number;
    metricTertiary?: number;
    credential?: string | null;
  }) =>
    requestJson<{ account: SocialAccountView }>('/api/socials/accounts', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),

  updateSocialAccount: (
    id: string,
    payload: {
      displayName?: string;
      handle?: string;
      profileUrl?: string | null;
      studioUrl?: string | null;
      avatarUrl?: string | null;
      role?: SocialAccountRole;
      status?: SocialAccountStatus;
      bioNote?: string;
      postingCadenceDays?: number;
      monthlyGoalLabel?: string | null;
      monthlyGoalTarget?: number | null;
      metricPrimary?: number;
      metricSecondary?: number;
      metricTertiary?: number;
      credential?: string | null;
      clearCredential?: boolean;
      lastPostAt?: string | null;
      extraKit?: Pick<
        SocialAccountExtra,
        | 'weeklyTargetPosts'
        | 'bestPostTimes'
        | 'pillars'
        | 'hashtagSets'
        | 'ctaTemplate'
        | 'quickLinks'
      >;
    }
  ) =>
    requestJson<{ account: SocialAccountView }>(`/api/socials/accounts/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload)
    }),

  upsertSocialSnapshot: (
    accountId: string,
    payload: {
      dateVn?: string;
      metricPrimary: number;
      metricSecondary?: number;
      metricTertiary?: number;
      note?: string | null;
    }
  ) =>
    requestJson<{ ok: boolean; snapshot: SocialMetricSnapshot; account: SocialAccountView }>(
      `/api/socials/accounts/${encodeURIComponent(accountId)}/snapshots`,
      {
        method: 'POST',
        body: JSON.stringify(payload)
      }
    ),

  deleteSocialSnapshot: (snapshotId: string) =>
    requestJson<{ ok: true }>(`/api/socials/snapshots/${encodeURIComponent(snapshotId)}`, {
      method: 'DELETE'
    }),

  deleteSocialAccount: (id: string) =>
    requestJson<{ ok: true }>(`/api/socials/accounts/${encodeURIComponent(id)}`, {
      method: 'DELETE'
    }),

  syncSocialAccount: (id: string) =>
    requestJson<{ ok: boolean; message: string; account: SocialAccountView }>(
      `/api/socials/accounts/${encodeURIComponent(id)}/sync`,
      { method: 'POST' }
    ),

  syncAllSocialAccounts: () =>
    requestJson<{
      ok: boolean;
      totalAttempted: number;
      syncedCount: number;
      failedCount: number;
      results: Array<{
        accountId: string;
        displayName: string;
        platform: SocialPlatformId;
        ok: boolean;
        message: string;
      }>;
    }>('/api/socials/sync-all', { method: 'POST' }),

  batchSaveSocialSnapshots: (payload: {
    dateVn?: string;
    entries: Array<{
      accountId: string;
      metricPrimary: number;
      metricSecondary?: number;
      metricTertiary?: number;
      note?: string | null;
    }>;
  }) =>
    requestJson<{ ok: boolean; dateVn: string; updatedCount: number }>(
      '/api/socials/snapshots/batch',
      {
        method: 'POST',
        body: JSON.stringify(payload)
      }
    ),

  createSocialPost: (payload: {
    accountId?: string | null;
    platform: SocialPlatformId;
    title: string;
    format?: SocialPostFormat;
    status?: SocialPostStatus;
    scheduledDateVn?: string | null;
    scheduledTime?: string | null;
    postUrl?: string | null;
    captionDraft?: string;
    tags?: string[];
    details?: SocialPostDetails;
    sourceIdeaId?: string | null;
    pushToCalendar?: boolean;
  }) =>
    requestJson<{ post: SocialPostItem }>('/api/socials/posts', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),

  createSocialCampaign: (payload: {
    title: string;
    captionDraft?: string;
    scheduledDateVn?: string | null;
    scheduledTime?: string | null;
    status?: SocialPostStatus;
    platforms: SocialPlatformId[];
    tags?: string[];
    details?: SocialPostDetails;
    perPlatformOverrides?: Partial<
      Record<SocialPlatformId, { captionDraft?: string; format?: SocialPostFormat }>
    >;
    sourceIdeaId?: string | null;
    pushToCalendar?: boolean;
  }) =>
    requestJson<{ campaignGroupId: string; posts: SocialPostItem[] }>('/api/socials/campaigns', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),

  updateSocialPost: (
    id: string,
    payload: {
      platform?: SocialPlatformId;
      accountId?: string | null;
      title?: string;
      format?: SocialPostFormat;
      status?: SocialPostStatus;
      scheduledDateVn?: string | null;
      scheduledTime?: string | null;
      postUrl?: string | null;
      captionDraft?: string;
      tags?: string[];
      details?: SocialPostDetails;
      views?: number;
      likes?: number;
      comments?: number;
      shares?: number;
    }
  ) =>
    requestJson<{ post: SocialPostItem }>(`/api/socials/posts/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload)
    }),

  deleteSocialPost: (id: string) =>
    requestJson<{ ok: true }>(`/api/socials/posts/${encodeURIComponent(id)}`, {
      method: 'DELETE'
    }),

  pushSocialPostToCalendar: (id: string) =>
    requestJson<{ ok: boolean; calendarEventId: string; dateVn: string }>(
      `/api/socials/posts/${encodeURIComponent(id)}/push-calendar`,
      { method: 'POST' }
    ),

  notifyDiscordSocialPost: (id: string, payload: { discordAccountId?: string; customMessage?: string } = {}) =>
    requestJson<{ ok: boolean; message: string }>(
      `/api/socials/posts/${encodeURIComponent(id)}/notify-discord`,
      {
        method: 'POST',
        body: JSON.stringify(payload)
      }
    ),

  getFocusSessions: (params?: { from?: string; to?: string }) => {
    const qs = new URLSearchParams();
    if (params?.from) qs.set('from', params.from);
    if (params?.to) qs.set('to', params.to);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return requestJson<FocusSessionsSummaryResponse>(`/api/focus-sessions${suffix}`);
  },

  recordFocusSession: (payload: {
    label: string;
    durationMin: number;
    taskId?: string | null;
    dateVn?: string;
  }) =>
    requestJson<{ ok: boolean; session: FocusSessionRecord }>('/api/focus-sessions', {
      method: 'POST',
      body: JSON.stringify(payload)
    })
};
