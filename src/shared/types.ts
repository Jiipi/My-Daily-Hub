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
  type: 'game_deal' | 'cooling_expired' | 'maintenance_due';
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
  greeting: string;
  runtimeMode: {
    aiLive: boolean;
    mediaLive: boolean;
    itadLive: boolean;
    youtubeApiLive: boolean;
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
  createdAt: string;
  updatedAt: string;
}

export type CalendarItemSource = 'planner' | 'google' | 'task';

export interface UnifiedCalendarItem {
  id: string;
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
}

export interface Habit {
  id: string;
  name: string;
  color: EventColor;
  targetPerWeek: number; // 1..7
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

export type AccentPreset = 'cobalt' | 'emerald' | 'amber' | 'rose' | 'graphite';
export type ThemePreference = 'system' | 'light' | 'dark';
export type CalendarViewMode = 'day' | 'week' | 'month' | 'agenda';
export type ReducedMotionPreference = 'system' | 'always' | 'never';

export interface UserPreferences {
  theme: ThemePreference;
  accent: AccentPreset;
  weekStartsOn: 0 | 1;
  timeFormat: '24h' | '12h';
  defaultCalendarView: CalendarViewMode;
  reducedMotion: ReducedMotionPreference;
  showTemplateSchedule: boolean;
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
}

export interface TrackerAppsDoc {
  list: TrackerAppItem[];
}

export interface TrackerGrabRule {
  from: string; // YYYY-MM-DD
  days: number[]; // 0..6 (CN=0..T7=6)
}

export interface TrackerPrefsDoc {
  grab: TrackerGrabRule[];
  start: number;
  targets: {
    sg: number;
    pc: number;
    moto: number;
  };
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
