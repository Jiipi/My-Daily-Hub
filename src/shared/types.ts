import type { SupportedCity, WeatherLocationOption, WeatherLocationSource } from './city';

export type { SupportedCity, WeatherLocationOption, WeatherLocationSource };

export type DaNangClimateMode = 'cool_humid' | 'dry_warm' | 'extreme_heat' | 'heavy_rain';

export type WeatherOverridePreset =
  | 'live'
  | 'heavy_rain_oct'
  | 'extreme_heat_jun'
  | 'cool_humid_dec'
  | 'dry_warm_mar';

export interface HourlyRainWindow {
  hour: string;        // '14:00'
  tempC: number;
  rainProb: number;    // 0..100
  precipMm: number;
}

export interface WeatherSnapshot {
  tempCurrentC: number;
  tempMinC: number;
  tempMaxC: number;
  apparentTempC: number;
  humidityPct: number;
  maxRainProbPct: number;
  precipSumMm: number;
  uvIndexMax: number;
  peakRainHours: string[];
  hourlySample: HourlyRainWindow[];
  source: 'open_meteo_live' | 'simulated_preset' | 'fallback_seasonal';
  fetchedAt: string;
}

export interface ProfileDna {
  climatePrefs: {
    city?: SupportedCity;
    locationName?: string | null;
    latitude?: number | null;
    longitude?: number | null;
    locationSource?: WeatherLocationSource;
    commuteMode: 'motorbike' | 'car' | 'walk_bus';
    heatSensitivity: 'normal' | 'high_sweat' | 'cold_sensitive';
    preferWaterproofOuter: boolean;
  };
  styleDna: {
    archetype: 'minimalist' | 'smart_casual' | 'streetwear' | 'sporty';
    favoriteColors: string[];
    neverWear: string[];
  };
  contentDna: {
    mainPlatform: 'youtube' | 'tiktok' | 'reels';
    pillars: [string, string, string];
    tone: string;
  };
  boundaries: {
    deepWorkWindow: string;
    coolingTiersVnd: {
      hours48Max: number;
      days7Max: number;
      days30Max: number;
    };
  };
  aiModels: {
    fastModel: string;
    deepModel: string;
    fallbackModel: string;
  };
  updatedAt: string;
}

export type ProjectDomain = 'work' | 'content' | 'personal';
export type ProjectStatus = 'active' | 'paused' | 'completed' | 'archived';

export interface ProjectWip {
  id: string;
  domain: ProjectDomain;
  title: string;
  status: ProjectStatus;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface DailyMit {
  id: string;
  dateVn: string;
  slot: 1 | 2 | 3;
  projectId: string | null;
  projectTitle?: string | null;
  projectDomain?: ProjectDomain | null;
  taskId?: string | null;
  title: string;
  status: 'todo' | 'done' | 'skipped';
  completedAt: string | null;
}

export interface WeeklyReview {
  weekVn: string;
  workedWell: string;
  blockedBy: string;
  changeOneThing: string;
  energyLevel: number;
  createdAt: string;
}

export type CalendarCategory =
  | 'work_meeting'
  | 'deep_work'
  | 'outdoor_errand'
  | 'social'
  | 'workout'
  | 'general';

export type LocationMode = 'indoor' | 'outdoor' | 'transit';
export type FormalityLevel = 'casual' | 'smart_casual' | 'formal' | 'sporty';

export interface CalendarEventItem {
  id: string;
  dateVn: string;
  eventUid: string;
  timeSlot: string;
  privateTitle: string;
  sanitizedCategory: CalendarCategory;
  locationMode: LocationMode;
  formality: FormalityLevel;
}

export type WardrobeCategory = 'top' | 'bottom' | 'outerwear' | 'shoes' | 'onepiece' | 'accessory';

export interface WardrobeItem {
  id: string;
  name: string;
  category: WardrobeCategory;
  imageUrl: string;
  imageFileId: string;
  bgRemoved: boolean;
  colorPrimary: string;
  material: string;
  warmthLevel: number; // 1..5
  waterSafe: boolean;
  hemClearance: 'high' | 'normal' | 'floor_drag';
  formality: number;   // 1..5
  climateModes: DaNangClimateMode[];
  status: 'active' | 'archived';
  washUntilDateVn: string | null;
  isCleanToday: boolean;
  wearCount: number;
  lastWornDateVn: string | null;
  createdAt: string;
}

export interface OutfitCandidate {
  id: string;
  title: string;
  reason: string;
  climateBadge: string;
  items: WardrobeItem[];
  source: 'ai_pick' | 'deterministic_fallback';
  isWornToday: boolean;
}

export interface WardrobeUrlExtractResult {
  title: string;
  imageDataUrl: string | null;
  sourceHost: string;
  guessed: {
    category: WardrobeCategory;
    colorPrimary: string;
    material: string;
    waterSafe: boolean;
    hemClearance: 'high' | 'normal' | 'floor_drag';
  };
}

// --- Phase 2 Domain Types ---

export type CoolingCategory = 'clothing' | 'figure_hobby' | 'tech' | 'game';
export type CoolingStatus = 'cooling' | 'ready_to_decide' | 'dropped_saved' | 'purchased';

export interface CoolingVaultItem {
  id: string;
  title: string;
  category: CoolingCategory;
  priceVnd: number;
  sourceUrl: string | null;
  isPlannedNeed: boolean;
  coolingDays: number;
  unlockAt: string;
  isExpiredNow: boolean;
  remainingLabel: string;
  crossCheckHint: string;
  status: CoolingStatus;
  notes: string;
  resolvedAt: string | null;
  creditedToFundAt?: string | null;
  createdAt: string;
}

export interface CoolingVaultSummary {
  items: CoolingVaultItem[];
  totalSavedVnd: number;
  activeCoolingCount: number;
  expiredReadyCount: number;
}

export type MaintenanceCategory = 'hvac_air' | 'motorbike_car' | 'tech' | 'home';

export interface MaintenanceAsset {
  id: string;
  name: string;
  category: MaintenanceCategory;
  intervalDays: number;
  lastServicedDateVn: string;
  nextDueDateVn: string;
  daysUntilDue: number;
  isDueSoonOrOverdue: boolean;
  warrantyUntilDateVn: string | null;
  notes: string;
  status: 'active' | 'archived';
  createdAt: string;
}

export interface GameWatchItem {
  id: string;
  title: string;
  steamAppId: string | null;
  itadUuid: string | null;
  targetDiscountPct: number;
  currentPriceVnd: number | null;
  regularPriceVnd: number | null;
  discountPct: number;
  historicalLowVnd: number | null;
  isHistoricalLow: boolean;
  meetsTargetAlert: boolean;
  storeUrl: string | null;
  lastCheckedAt: string | null;
  status: 'watching' | 'purchased' | 'dropped';
  createdAt: string;
}

export interface YoutubeChannelItem {
  id: string;
  channelId: string;
  channelTitle: string;
  nicheTag: string;
  lastSyncedAt: string | null;
}

export interface YoutubeHookAnalysis {
  openingHook3s: string;
  retentionStructure: string[];
  audiencePainExtracted: string;
  personalAdaptationAngle: string;
  usedAgenticMode: boolean;
  isSample?: boolean;
}

export interface YoutubePainSignal {
  id: string;
  videoId: string;
  videoTitle: string;
  videoUrl: string;
  channelTitle: string;
  publishedAt: string;
  painQuestion: string | null;
  hookAnalysis: YoutubeHookAnalysis | null;
}

export type ContentSourceType =
  | 'outfit'
  | 'mit'
  | 'game'
  | 'cooling_item'
  | 'maintenance'
  | 'youtube_signal'
  | 'custom';

export interface ContentBridgeIdea {
  id: string;
  dateVn: string;
  sourceType: ContentSourceType;
  sourceRefId: string | null;
  sourceSummary: string;
  pillar: string;
  hooks3s: [string, string, string];
  outline3Points: [string, string, string];
  status: 'draft' | 'copied_to_studio' | 'archived';
  createdAt: string;
}

export interface ConditionalAlertCard {
  id: string;
  type:
    | 'game_deal'
    | 'cooling_expired'
    | 'maintenance_due'
    | 'retro_due'
    | 'genshin_resin'
    | 'gdrive_quota'
    | 'cv_followup';
  refId: string;
  title: string;
  subtitle: string;
  badgeText: string;
  actionLabel: string;
}

export interface TodayBriefingResponse {
  dateVn: string;
  isoWeekVn: string;
  isSunday: boolean;
  showWeeklyReviewCard?: boolean;
  weeklyReviewWeekVn?: string;
  city?: SupportedCity;
  cityName?: string;
  location?: {
    name: string;
    latitude: number;
    longitude: number;
    source: WeatherLocationSource;
  };
  greeting: string;
  runtimeMode: {
    aiLive: boolean;
    mediaLive: boolean;
    itadLive: boolean;
    youtubeApiLive: boolean;
    tmdbLive?: boolean;
    weatherOverride: WeatherOverridePreset;
  };
  climate: {
    mode: DaNangClimateMode;
    label: string;
    summary: string;
    maintenanceTip: string;
    hardFilterRulesApplied: string[];
  };
  weather: WeatherSnapshot;
  briefingHeadline: string;
  calendarAlerts: string[];
  calendarEvents: CalendarEventItem[];
  mits: DailyMit[];
  activeProjects: ProjectWip[];
  allProjects: ProjectWip[];
  outfitPicks: OutfitCandidate[];
  wardrobeStats: {
    totalActive: number;
    cleanCount: number;
    washingCount: number;
    wornTodayCount: number;
  };
  todayContentSpotlight: ContentBridgeIdea | null;
  phase2Stats: {
    totalSavedVnd: number;
    activeCoolingCount: number;
    watchingGamesCount: number;
    dealHitCount: number;
    maintenanceCount: number;
    dueMaintenanceCount: number;
  };
  weeklyReview: WeeklyReview | null;
  conditionalCards: ConditionalAlertCard[];
  generatedAt: string;
}

// --- Nhịp Planner, Tasks, Habits, Preferences & Tracker Types ---

export type EventColor = 'cobalt' | 'sage' | 'amber' | 'terracotta' | 'plum' | 'slate';

export interface PlannerEvent {
  id: string;
  title: string;
  notes: string;
  startAt: string; // VN local YYYY-MM-DDTHH:mm
  endAt: string;   // VN local YYYY-MM-DDTHH:mm
  allDay: boolean;
  color: EventColor;
  locationMode: LocationMode;
  formality: FormalityLevel;
  category: CalendarCategory;
  recurrenceDays?: number[] | null;     // 0=CN..6=T7 (weekly repeat)
  recurrenceUntil?: string | null;      // YYYY-MM-DD inclusive
  recurrenceExdates?: string[];         // skipped occurrence dates YYYY-MM-DD
  createdAt: string;
  updatedAt: string;
}

export type CalendarItemSource = 'planner' | 'google' | 'task';

export interface UnifiedCalendarItem {
  id: string;
  masterEventId?: string;
  occurrenceDateVn?: string;
  masterStartDateVn?: string;
  isRecurring?: boolean;
  recurrenceDays?: number[] | null;
  recurrenceUntil?: string | null;
  recurrenceExdates?: string[];
  source: CalendarItemSource;
  readonly: boolean;
  title: string;
  notes: string;
  startAt: string; // VN local YYYY-MM-DDTHH:mm
  endAt: string;   // VN local YYYY-MM-DDTHH:mm
  allDay: boolean;
  color: EventColor;
  locationMode: LocationMode;
  formality: FormalityLevel;
  category: CalendarCategory;
  taskId?: string;
  taskStatus?: TaskStatus;
  priority?: TaskPriority;
  projectId?: string | null;
  eventUid?: string;
}

export type TaskPriority = 0 | 1 | 2 | 3;
export type TaskStatus = 'todo' | 'done' | 'archived';
export type TaskRecurrenceRule = 'daily' | 'weekdays' | 'weekly' | 'monthly';

export interface TaskSubtask {
  id: string;
  title: string;
  done: boolean;
}

export interface PlannerTask {
  id: string;
  title: string;
  notes: string;
  projectId: string | null;
  dueDateVn: string | null;
  scheduledStart: string | null;
  scheduledEnd: string | null;
  priority: TaskPriority;
  status: TaskStatus;
  sortOrder: number;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
  mitId?: string | null;
  mitSlot?: 1 | 2 | 3 | null;
  recurrenceRule?: TaskRecurrenceRule | null;
  subtasks?: TaskSubtask[];
}

export interface Habit {
  id: string;
  name: string;
  color: EventColor;
  targetPerWeek: number; // 1..7
  dailyTarget?: number;  // 1 = tick nhị phân, >1 = đếm định lượng trong ngày
  unitLabel?: string | null;
  sortOrder: number;
  archivedAt: string | null;
  createdAt: string;
}

export interface HabitLog {
  habitId: string;
  dateVn: string;
  value: number;
  updatedAt: string;
}

export interface HabitsListResponse {
  habits: Habit[];
  activityStreakDays?: number;
  habitStreaks?: Record<string, number>;
}

export type AccentPreset = 'coral' | 'cobalt' | 'emerald' | 'amber' | 'rose' | 'graphite' | 'custom';
export type ThemePreference = 'system' | 'light' | 'dark';
export type CalendarViewMode = 'day' | 'week' | 'month' | 'agenda';
export type ReducedMotionPreference = 'system' | 'always' | 'never';
export type WorkspaceDensity = 'comfortable' | 'compact';

export interface UserPreferences {
  theme: ThemePreference;
  accent: AccentPreset;
  customAccentHex?: string | null;
  density?: WorkspaceDensity;
  pinnedNavIds?: string[];
  weekStartsOn: 0 | 1;
  timeFormat: '24h' | '12h';
  defaultCalendarView: CalendarViewMode;
  reducedMotion: ReducedMotionPreference;
  showTemplateSchedule: boolean;
  roadmapModeEnabled: boolean;
  wallpaperEnabled: boolean;
  wallpaperUrl: string | null;
  wallpaperOpacity: number;
}

export interface FocusSessionRecord {
  id: string;
  dateVn: string;
  taskId: string | null;
  label: string;
  durationMin: number;
  completedAt: string;
}

export interface FocusSessionsSummaryResponse {
  sessions: FocusSessionRecord[];
  todayMinutes: number;
  weekMinutes: number;
  minutesByDate: Record<string, number>;
  minutesByTaskId: Record<string, number>;
}

export interface TrackerDayDoc {
  type?: 'grab' | 'free';
  wake?: boolean;
  deep?: number;
  commit?: number;
  content?: number;
  stream?: boolean;
  vlong?: number;
  vshort?: number;
  photo?: boolean;
  lang?: boolean;
  gym?: boolean;
  money?: number;
  fundCredit?: number;
  sleep?: boolean;
  r1?: string;
  r2?: string;
  r3?: string;
}

export interface TrackerRoadDoc {
  done: Record<string, boolean>;
}

export type TrackerAppTrack = 'web' | 'devops' | 'data' | 'ai';
export type TrackerAppStatus = 'sent' | 'reply' | 'interview' | 'offer' | 'reject';

export interface TrackerAppItem {
  id: string;
  co: string;
  role: string;
  track: TrackerAppTrack;
  date: string; // YYYY-MM-DD
  status: TrackerAppStatus;
  note?: string;
}

export interface TrackerAppsDoc {
  list: TrackerAppItem[];
}

export interface TrackerGrabRule {
  from: string; // YYYY-MM-DD
  days: number[]; // 0..6 (CN=0..T7=6)
}

export type TrackerFundId = 'sg' | 'pc' | 'moto';

export interface TrackerFundWithdrawal {
  id: string;
  date: string; // YYYY-MM-DD
  amount: number; // VND (> 0)
  fundId?: TrackerFundId;
  note: string;
}

export interface TrackerPrefsDoc {
  grab: TrackerGrabRule[];
  start: number;
  targets: {
    sg: number;
    pc: number;
    moto: number;
  };
  withdrawals?: TrackerFundWithdrawal[];
  roadmapStartVn?: string;
  backboneGoal?: string;
}

export type TrackerDocPayload =
  | TrackerDayDoc
  | TrackerRoadDoc
  | TrackerAppsDoc
  | TrackerPrefsDoc;

export interface TrackerDocsResponse {
  docs: Record<string, TrackerDocPayload>;
  updatedAtById: Record<string, string>;
  totalBytes: number;
}

export interface TrackerExportV2 {
  app: 'lo-trinh-90-ngay';
  version: 2;
  exportedAt: string;
  days: Record<string, TrackerDayDoc>;
  road: TrackerRoadDoc;
  apps: TrackerAppsDoc;
  prefs: TrackerPrefsDoc;
}

export interface TrackerImportResult {
  ok: true;
  importedDays: number;
  overwrittenDays: number;
  appCount: number;
}

// --- Phase 3: Tier-3 AI Memory, Entertainment Backlog, Wardrobe Intelligence, Google Trends VN & 48h Retro ---

export type LearnedRuleDomain = 'outfit' | 'content' | 'entertainment' | 'general';

export interface LearnedRule {
  id: string;
  domain: LearnedRuleDomain;
  ruleText: string;
  weight: number;
  pinnedByUser: boolean;
  active: boolean;
  lastConfirmedAt: string;
  createdAt: string;
  updatedAt: string;
  daysSinceConfirmed: number;
  isDecayCandidate: boolean;
}

export interface MemoryOverview {
  rules: LearnedRule[];
  activeCount: number;
  maxActiveRules: 20;
  undistilledFeedbackCount: number;
  decayCandidatesCount: number;
  lastDistilledAt: string | null;
}

export interface MemoryDistillationResult {
  ok: true;
  distilledFeedbackCount: number;
  addedRulesCount: number;
  decayedRulesCount: number;
  usedLiveAi: boolean;
  overview: MemoryOverview;
}

export type EntertainmentMediaType = 'movie' | 'anime' | 'game';
export type EntertainmentDurationBucket = '30m' | '60m' | '2h_plus';
export type EntertainmentMoodTag = 'chill' | 'engaging';
export type EntertainmentBacklogStatus = 'queued' | 'completed' | 'dropped';

export interface EntertainmentBacklogItem {
  id: string;
  title: string;
  mediaType: EntertainmentMediaType;
  durationBucket: EntertainmentDurationBucket;
  moodTag: EntertainmentMoodTag;
  posterUrl: string | null;
  externalSource: string | null;
  externalId: string | null;
  notes: string;
  status: EntertainmentBacklogStatus;
  completedAt: string | null;
  createdAt: string;
}

export interface EntertainmentBacklogOverview {
  items: EntertainmentBacklogItem[];
  queuedCount: number;
  completedCount: number;
  maxQueued: 20;
}

export interface BacklogPickResult {
  item: EntertainmentBacklogItem | null;
  matchQuality: 'exact' | 'close_fallback' | 'empty';
  reason: string;
  remainingMatches: number;
}

export interface MediaSearchCandidate {
  externalSource: 'anilist' | 'tmdb' | 'local_simulation';
  externalId: string;
  title: string;
  mediaType: EntertainmentMediaType;
  suggestedDuration: EntertainmentDurationBucket;
  suggestedMood: EntertainmentMoodTag;
  posterUrl: string | null;
  subtitle: string;
}

export interface MediaSearchResponse {
  results: MediaSearchCandidate[];
  source: 'anilist' | 'tmdb' | 'cache' | 'local_simulation';
  attribution: string | null;
}

export interface ClimateCoverageStat {
  mode: DaNangClimateMode;
  label: string;
  tops: number;
  bottoms: number;
  outerwear: number;
  shoes: number;
  waterSafeCount: number;
  estimatedOutfitCombos: number;
  status: 'solid' | 'thin' | 'missing';
}

export interface UnwornWardrobeHint {
  id: string;
  name: string;
  category: WardrobeCategory;
  colorPrimary: string;
  wearCount: number;
  lastWornDateVn: string | null;
  daysUnworn: number | null;
}

export interface ClosetGapAnalysis {
  totalActiveItems: number;
  coverageByClimate: ClimateCoverageStat[];
  unwornItems: UnwornWardrobeHint[];
  gapWarnings: string[];
}

export interface PurchaseCheckResult {
  duplicateRisk: 'high' | 'medium' | 'low';
  similarOwnedItems: Array<{
    id: string;
    name: string;
    colorPrimary: string;
    material: string;
    wearCount: number;
  }>;
  beforeCombos: number;
  afterCombos: number;
  unlockedCombosDelta: number;
  climateModesImproved: DaNangClimateMode[];
  recommendation: 'skip_duplicate' | 'cool_down_first' | 'fills_real_gap';
  verdict: string;
}

export interface FashionTrendFormula {
  id: string;
  trendTitle: string;
  sourceLabel: string;
  sourceUrl: string | null;
  danangAdaptation: string;
  matchedClosetItems: Array<{
    id: string;
    name: string;
    category: WardrobeCategory;
    colorPrimary: string;
  }>;
  antiShoppingTip: string;
}

export interface FashionWeeklyDigest {
  periodKey: string;
  source: 'rss_live' | 'curated_local';
  generatedAt: string;
  formulas: FashionTrendFormula[];
}

export interface GoogleTrendNicheItem {
  id: string;
  title: string;
  approxTraffic: string;
  matchedPillar: string;
  newsTitle: string | null;
  newsUrl: string | null;
  suggestedAngle: string;
  publishedAt: string;
}

export interface GoogleTrendsVnDigest {
  dateVn: string;
  source: 'google_trends_rss' | 'local_simulation';
  generatedAt: string;
  trends: GoogleTrendNicheItem[];
}

export interface ContentRetroLog {
  id: string;
  ideaId: string | null;
  title: string;
  platform: 'youtube' | 'tiktok' | 'reels';
  ctrPct: number;
  retention30sPct: number;
  lessonLearned: string;
  publishedDateVn: string;
  createdAt: string;
}

export interface ContentRetroSummary {
  logs: ContentRetroLog[];
  totalLogs: number;
  avgCtrPct: number;
  avgRetention30sPct: number;
  bestRetentionTitle: string | null;
}

// ─── Đã lưu: kho link đa nền tảng (YT / FB / TikTok / IG / Threads / X / Reddit / Pinterest) ──
export type SavedLinkPlatform =
  | 'youtube'
  | 'facebook'
  | 'tiktok'
  | 'instagram'
  | 'threads'
  | 'x'
  | 'reddit'
  | 'pinterest'
  | 'other';
export type SavedLinkThumbnailSource = 'auto' | 'manual' | 'none';
export type SavedLinkMetaStatus = 'ok' | 'partial' | 'failed';

export interface SavedLink {
  id: string;
  platform: SavedLinkPlatform;
  url: string;
  canonicalKey: string;
  externalId: string | null;
  title: string;
  authorName: string | null;
  note: string | null;
  thumbnailUrl: string | null;
  thumbnailSource: SavedLinkThumbnailSource;
  isFavorite: boolean;
  metaStatus: SavedLinkMetaStatus;
  listIds: string[];
  createdAt: string;
  updatedAt: string;
  lastOpenedAt: string | null;
}

export interface SavedLinkList {
  id: string;
  name: string;
  sortOrder: number;
  linkCount: number;
  createdAt: string;
}

export interface PreparedVideoDownload {
  ok: true;
  downloadUrl: string;
  fileName: string;
  title: string;
  platform: SavedLinkPlatform;
  sizeBytes: number | null;
  engine: 'yt-dlp' | 'direct';
}

// ─── Trạm Stream Tiệm Net (OBS Portable Setup & Backup) ─────────────────────
export type StreamPlatform = 'youtube' | 'facebook' | 'tiktok';
export type StreamBackupPlatform = StreamPlatform | 'all';
export type StreamEncoder = 'nvenc' | 'nvenc_hevc' | 'nvenc_av1' | 'amd' | 'x264';
export type StreamEncoderQuality = 'performance' | 'balanced' | 'quality';
export type StreamScaleFilter = 'bicubic' | 'lanczos';
export type StreamResolution = '720p' | '1080p' | '1440p' | '2160p';
export type StreamOverlayKind = 'alert' | 'chat' | 'donate' | 'custom';

export interface StreamOverlayItem {
  id: string;
  name: string;
  kind: StreamOverlayKind;
  url: string;
  width: number;
  height: number;
  enabled: boolean;
}

export interface StreamKitConfig {
  activePlatform: StreamPlatform;
  encoder: StreamEncoder;
  resolution: StreamResolution;
  fps: 30 | 60;
  videoBitrateKbps: number;
  audioBitrateKbps: 128 | 160 | 192;
  encoderQuality: StreamEncoderQuality;
  scaleFilter: StreamScaleFilter;
  overlayFps: 30 | 60;
  highPriority: boolean;
  customRtmpServer: string;
  micFilters: {
    rnnoise: boolean;
    noiseGate: boolean;
    compressor: boolean;
    limiter: boolean;
  };
  scenes: {
    startingSoon: boolean;
    gameplayCam: boolean;
    justChatting: boolean;
    beRightBack: boolean;
  };
  overlays: StreamOverlayItem[];
  notes: string;
  updatedAt: string;
}

export interface StreamObsBackup {
  id: string;
  name: string;
  platform: StreamBackupPlatform;
  note: string | null;
  fileName: string;
  sizeBytes: number;
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
}

// ─── Tủ Phim Đã Lưu (Quốc gia, Truyền hình / Nền tảng & Poster 2:3) ──────────
export type MovieRegion =
  | 'han_quoc'
  | 'trung_quoc'
  | 'viet_nam'
  | 'au_my'
  | 'nhat_ban'
  | 'thai_lan'
  | 'khac';

export type MovieKind = 'movie' | 'series' | 'anime';
export type MovieWatchStatus = 'want' | 'watching' | 'watched';
export type MoviePosterSource = 'auto' | 'manual' | 'none';

export interface SavedMovie {
  id: string;
  externalSource: string;
  externalId: string | null;
  canonicalKey: string;
  title: string;
  originalTitle: string | null;
  year: number | null;
  kind: MovieKind;
  region: MovieRegion;
  network: string;
  posterUrl: string | null;
  posterSource: MoviePosterSource;
  watchStatus: MovieWatchStatus;
  isFavorite: boolean;
  note: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface MovieSearchCandidate {
  externalSource: string;
  externalId: string;
  title: string;
  originalTitle: string | null;
  year: number | null;
  kind: MovieKind;
  region: MovieRegion;
  network: string;
  posterUrl: string | null;
  subtitle: string | null;
}

// ─── Genshin Impact (HoYoLAB Battle Chronicle: Nhựa, Ủy thác & Nhân vật) ─────
export type GenshinSyncStatus =
  | 'ok'
  | 'cookie_expired'
  | 'verification_required'
  | 'private_chronicle'
  | 'error';

export type GenshinElement =
  | 'Pyro'
  | 'Hydro'
  | 'Anemo'
  | 'Electro'
  | 'Dendro'
  | 'Cryo'
  | 'Geo'
  | 'Other';

export interface GenshinExpeditionItem {
  avatarSideIcon: string | null;
  status: 'Ongoing' | 'Finished';
  remainedSec: number;
  finishAt: string | null;
}

export interface GenshinDailyNoteSnapshot {
  currentResin: number;
  maxResin: number;
  resinRecoverySec: number;
  resinFullAt: string | null;
  finishedTasks: number;
  totalTasks: number;
  isExtraTaskRewardReceived: boolean;
  currentHomeCoin: number;
  maxHomeCoin: number;
  homeCoinRecoverySec: number;
  homeCoinFullAt: string | null;
  remainResinDiscountNum: number;
  resinDiscountNumLimit: number;
  currentExpeditionNum: number;
  maxExpeditionNum: number;
  expeditions: GenshinExpeditionItem[];
  transformer: {
    obtained: boolean;
    ready: boolean;
    recoveryLabel: string;
  };
  fetchedAt: string;
}

export interface GenshinOverviewStats {
  activeDays: number;
  achievements: number;
  avatarsCount: number;
  spiralAbyss: string;
  theaterProgress: string | null;
  luxuriousChests: number;
  preciousChests: number;
}

export interface GenshinCharacterWeapon {
  name: string;
  rarity: number;
  level: number;
  refinement: number;
  icon: string | null;
}

export interface GenshinCharacterItem {
  id: number;
  name: string;
  element: GenshinElement;
  rarity: number;
  level: number;
  fetter: number;
  constellation: number;
  icon: string | null;
  weapon: GenshinCharacterWeapon | null;
}

export interface GenshinAccountView {
  id: string;
  label: string;
  gameUid: string;
  region: string;
  regionName: string;
  nickname: string;
  level: number;
  cookieHint: string;
  dailyNote: GenshinDailyNoteSnapshot | null;
  stats: GenshinOverviewStats | null;
  characters: GenshinCharacterItem[];
  syncStatus: GenshinSyncStatus;
  syncMessage: string | null;
  lastSyncedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

// ─── Quản lý nhiều tài khoản Google Drive (OAuth2 drive.metadata.readonly) ───
export type GDriveSyncStatus = 'ok' | 'token_expired' | 'error';

export interface GDriveOAuthConfigView {
  configured: boolean;
  source: 'env' | 'db' | 'none';
  clientId: string;
  redirectUri: string;
}

export interface GDriveAccountView {
  id: string;
  email: string;
  displayName: string;
  avatarUrl: string | null;
  label: string | null;
  quotaLimitBytes: number | null;
  quotaUsageBytes: number;
  quotaDriveBytes: number;
  quotaTrashBytes: number;
  quotaOtherBytes: number;
  syncStatus: GDriveSyncStatus;
  syncMessage: string | null;
  lastSyncedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface GDriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  isFolder: boolean;
  sizeBytes: number;
  modifiedTime: string | null;
  webViewLink: string | null;
  accountId: string;
  accountEmail: string;
  accountLabel: string | null;
}

export interface GDriveBrowseResponse {
  accountId: string;
  folderId: string;
  items: GDriveFileItem[];
  nextPageToken: string | null;
}

// ─── Quản lý Chi tiết 10 Nền tảng Mạng xã hội (/socials) ─────────────────────
export type SocialPlatformId =
  | 'youtube'
  | 'tiktok'
  | 'facebook'
  | 'instagram'
  | 'discord'
  | 'threads'
  | 'linkedin'
  | 'reddit'
  | 'github'
  | 'pinterest';

export type SocialAccountRole = 'primary' | 'secondary' | 'page' | 'community' | 'portfolio';
export type SocialAccountStatus = 'active' | 'growing' | 'paused' | 'archived';
export type SocialSyncMode = 'manual' | 'public_api' | 'token_api' | 'webhook';
export type SocialPostStatus = 'idea' | 'drafting' | 'scheduled' | 'published' | 'archived';
export type SocialPostFormat =
  | 'video'
  | 'short'
  | 'reel'
  | 'post'
  | 'thread'
  | 'pin'
  | 'repo'
  | 'announcement';

export interface SocialExtraFeedItem {
  title: string;
  url: string;
  subtitle?: string | null;
  thumbnailUrl?: string | null;
  publishedAt?: string | null;
  metricLabel?: string | null;
  viewsCount?: number | null;
  likesCount?: number | null;
  commentsCount?: number | null;
}

export interface SocialHashtagSet {
  id: string;
  name: string;
  tags: string;
}

export interface SocialQuickLink {
  label: string;
  url: string;
}

export interface SocialAccountExtra {
  bio?: string | null;
  channelId?: string | null;
  recentItems?: SocialExtraFeedItem[];
  languages?: string[];
  languagesPct?: Array<{ name: string; pct: number }>;
  totalForks?: number | null;
  followingCount?: number | null;
  websiteUrl?: string | null;
  location?: string | null;
  company?: string | null;
  accountCreatedAt?: string | null;
  serverName?: string | null;
  // Bộ công cụ & Chiến lược riêng từng kênh (Channel Kit)
  weeklyTargetPosts?: number | null;
  bestPostTimes?: string[];
  pillars?: string[];
  hashtagSets?: SocialHashtagSet[];
  ctaTemplate?: string | null;
  quickLinks?: SocialQuickLink[];
}

export interface SocialPostChecklistItem {
  id: string;
  label: string;
  done: boolean;
}

export interface SocialPostDetails {
  hook?: string;
  scriptOutline?: string;
  checklist?: SocialPostChecklistItem[];
  referenceUrl?: string | null;
  notes?: string;
}

export interface SocialAccountView {
  id: string;
  platform: SocialPlatformId;
  displayName: string;
  handle: string;
  profileUrl: string;
  studioUrl: string | null;
  avatarUrl: string | null;
  role: SocialAccountRole;
  status: SocialAccountStatus;
  bioNote: string;
  postingCadenceDays: number;
  monthlyGoalLabel: string | null;
  monthlyGoalTarget: number | null;
  metricPrimary: number;
  metricSecondary: number;
  metricTertiary: number;
  deltaPrimary7d: number | null;
  extra: SocialAccountExtra;
  syncMode: SocialSyncMode;
  hasCredential: boolean;
  credentialHint: string | null;
  lastSyncedAt: string | null;
  lastSyncError: string | null;
  lastPostAt: string | null;
  daysSinceLastPost: number | null;
  isStaleToPost: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface SocialMetricSnapshot {
  id: string;
  accountId: string;
  dateVn: string;
  metricPrimary: number;
  metricSecondary: number;
  metricTertiary: number;
  source: 'manual' | 'sync';
  note: string | null;
  createdAt: string;
}

export interface SocialPostItem {
  id: string;
  campaignGroupId: string | null;
  accountId: string | null;
  platform: SocialPlatformId;
  title: string;
  format: SocialPostFormat;
  status: SocialPostStatus;
  scheduledDateVn: string | null;
  scheduledTime: string | null;
  publishedAt: string | null;
  postUrl: string | null;
  thumbnailUrl: string | null;
  captionDraft: string;
  tags: string[];
  details: SocialPostDetails;
  views: number;
  likes: number;
  comments: number;
  shares: number;
  sourceIdeaId: string | null;
  calendarEventId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SocialOverviewResponse {
  accounts: SocialAccountView[];
  snapshotsByAccount: Record<string, SocialMetricSnapshot[]>;
  posts: SocialPostItem[];
  summary: {
    totalAccounts: number;
    coveredPlatforms: number;
    totalPrimaryReach: number;
    totalDelta7d: number;
    scheduledPostsCount: number;
    publishedThisWeekCount: number;
    staleAccountsCount: number;
  };
}

// ─── Hệ thống Xác thực Tài khoản (Google OAuth 2.0 + Email/Mật khẩu) ─────────
export type AuthLoginMethod = 'google' | 'password';

export interface AuthUserView {
  id: string;
  email: string;
  displayName: string;
  avatarUrl: string | null;
  googleLinked: boolean;
  hasPassword: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

export interface AuthSessionItem {
  id: string;
  loginMethod: AuthLoginMethod;
  userAgent: string;
  ipHint: string;
  createdAt: string;
  lastSeenAt: string;
  expiresAt: string;
  isCurrent: boolean;
}

export interface AuthStatusResponse {
  authenticated: boolean;
  user: AuthUserView | null;
  googleEnabled: boolean;
  passwordEnabled: boolean;
  needsInitialSetup: boolean;
  localDevDemoAccount: { email: string; password: string } | null;
}

