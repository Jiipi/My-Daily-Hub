import * as v from 'valibot';
import {
  extractCanonicalYoutubeChannelId,
  isValidIsoDate,
  sanitizeHttpUrl
} from './url-safety';

export const IsoDateSchema = v.pipe(
  v.string(),
  v.regex(/^\d{4}-\d{2}-\d{2}$/),
  v.check((val) => isValidIsoDate(val), 'Ngày lịch không hợp lệ.')
);

export function isValidVnLocalDateTime(val: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(val)) return false;
  if (!isValidIsoDate(val.slice(0, 10))) return false;
  const hour = Number(val.slice(11, 13));
  const minute = Number(val.slice(14, 16));
  return hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59;
}

export const VnLocalDateTimeSchema = v.pipe(
  v.string(),
  v.regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/),
  v.check(
    (val) => isValidVnLocalDateTime(val),
    'Ngày giờ VN phải theo dạng YYYY-MM-DDTHH:mm hợp lệ (00:00–23:59).'
  )
);

const SafeOptionalHttpUrlSchema = v.optional(
  v.nullable(
    v.pipe(
      v.string(),
      v.trim(),
      v.maxLength(500),
      v.check(
        (val) => val === '' || sanitizeHttpUrl(val) !== null,
        'Đường dẫn phải bắt đầu bằng http:// hoặc https://'
      )
    )
  )
);

const AuthEmailSchema = v.pipe(
  v.string(),
  v.trim(),
  v.minLength(5),
  v.maxLength(160),
  v.check((val) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val), 'Địa chỉ email không hợp lệ.')
);

export const LoginAccountSchema = v.object({
  email: AuthEmailSchema,
  password: v.pipe(v.string(), v.minLength(6), v.maxLength(128))
});

export const SetupOwnerAccountSchema = v.object({
  displayName: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(80)),
  email: AuthEmailSchema,
  password: v.pipe(v.string(), v.minLength(8), v.maxLength(128))
});

export const UpdateAccountPasswordSchema = v.object({
  currentPassword: v.optional(v.pipe(v.string(), v.maxLength(128))),
  newPassword: v.pipe(v.string(), v.minLength(8), v.maxLength(128))
});

export const UpdateAccountProfileSchema = v.object({
  displayName: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(80))
});

export const UpsertMitSchema = v.object({
  slot: v.picklist([1, 2, 3]),
  title: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(160)),
  dateVn: v.optional(IsoDateSchema),
  projectId: v.optional(v.nullable(v.string())),
  taskId: v.optional(v.nullable(v.string())),
  preserveStatus: v.optional(v.boolean()),
  autoCreateTask: v.optional(v.boolean(), false)
});

export const ToggleMitSchema = v.object({
  status: v.picklist(['todo', 'done', 'skipped'])
});

export const CreateProjectWipSchema = v.object({
  domain: v.picklist(['work', 'content', 'personal']),
  title: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(120)),
  notes: v.optional(v.pipe(v.string(), v.maxLength(500)), '')
});

export const UpdateProjectStatusSchema = v.object({
  status: v.picklist(['active', 'paused', 'completed', 'archived'])
});

export const WearOutfitSchema = v.object({
  itemIds: v.pipe(v.array(v.string()), v.minLength(1), v.maxLength(6)),
  source: v.optional(v.picklist(['ai_pick', 'deterministic_fallback', 'manual']), 'ai_pick')
});

export const UpdateWardrobeItemSchema = v.object({
  name: v.optional(v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(120))),
  category: v.optional(v.picklist(['top', 'bottom', 'outerwear', 'shoes', 'onepiece', 'accessory'])),
  colorPrimary: v.optional(v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(40))),
  material: v.optional(v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(40))),
  waterSafe: v.optional(v.boolean()),
  hemClearance: v.optional(v.picklist(['high', 'normal', 'floor_drag'])),
  warmthLevel: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(5))),
  formality: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(5))),
  climateModes: v.optional(
    v.pipe(
      v.array(v.picklist(['cool_humid', 'dry_warm', 'extreme_heat', 'heavy_rain'])),
      v.minLength(1),
      v.maxLength(4)
    )
  )
});

export const ExtractWardrobeUrlSchema = v.object({
  url: v.pipe(v.string(), v.trim(), v.minLength(8), v.maxLength(2048))
});

export const CreateQuickWardrobeItemSchema = v.object({
  name: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(120)),
  category: v.picklist(['top', 'bottom', 'outerwear', 'shoes', 'onepiece', 'accessory']),
  colorPrimary: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(40)),
  swatchHex: v.pipe(v.string(), v.trim(), v.regex(/^#[0-9a-fA-F]{6}$/)),
  material: v.optional(v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(40)), 'cotton'),
  waterSafe: v.optional(v.boolean(), false),
  hemClearance: v.optional(v.picklist(['high', 'normal', 'floor_drag']), 'normal')
});

export const FeedbackSchema = v.object({
  domain: v.picklist(['outfit', 'content', 'entertainment', 'briefing']),
  targetRefId: v.optional(v.nullable(v.string())),
  vote: v.picklist([1, -1]),
  reasonTag: v.optional(
    v.picklist(['used_now', 'too_hot', 'wrong_style', 'too_slow', 'bored']),
    'used_now'
  ),
  context: v.optional(v.record(v.string(), v.unknown()), {})
});

export const WeeklyReviewSchema = v.object({
  weekVn: v.optional(v.pipe(v.string(), v.regex(/^\d{4}-W\d{2}$/))),
  workedWell: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(400)),
  blockedBy: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(400)),
  changeOneThing: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(300)),
  energyLevel: v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(5))
});

export const CalendarEventInputSchema = v.object({
  eventUid: v.optional(v.string()),
  timeSlot: v.pipe(v.string(), v.regex(/^\d{2}:\d{2}-\d{2}:\d{2}$/)),
  privateTitle: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(100)),
  sanitizedCategory: v.picklist([
    'work_meeting',
    'deep_work',
    'outdoor_errand',
    'social',
    'workout',
    'general'
  ]),
  locationMode: v.picklist(['indoor', 'outdoor', 'transit']),
  formality: v.picklist(['casual', 'smart_casual', 'formal', 'sporty'])
});

export const GasCalendarWebhookSchema = v.object({
  dateVn: IsoDateSchema,
  events: v.pipe(v.array(CalendarEventInputSchema), v.maxLength(30))
});

export const UpdateWeatherLocationSchema = v.object({
  locationName: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(80)),
  latitude: v.pipe(v.number(), v.finite(), v.minValue(-90), v.maxValue(90)),
  longitude: v.pipe(v.number(), v.finite(), v.minValue(-180), v.maxValue(180)),
  locationSource: v.optional(v.picklist(['preset', 'gps', 'search']), 'search'),
  city: v.optional(v.picklist(['danang', 'hcm']))
});

export const WeatherOverrideSchema = v.object({
  preset: v.picklist([
    'live',
    'heavy_rain_oct',
    'extreme_heat_jun',
    'cool_humid_dec',
    'dry_warm_mar'
  ])
});

export const ProfileDnaSchema = v.object({
  climatePrefs: v.object({
    city: v.optional(v.picklist(['danang', 'hcm']), 'danang'),
    locationName: v.optional(v.nullable(v.pipe(v.string(), v.trim(), v.maxLength(80)))),
    latitude: v.optional(v.nullable(v.pipe(v.number(), v.finite(), v.minValue(-90), v.maxValue(90)))),
    longitude: v.optional(v.nullable(v.pipe(v.number(), v.finite(), v.minValue(-180), v.maxValue(180)))),
    locationSource: v.optional(v.picklist(['preset', 'gps', 'search'])),
    commuteMode: v.picklist(['motorbike', 'car', 'walk_bus']),
    heatSensitivity: v.picklist(['normal', 'high_sweat', 'cold_sensitive']),
    preferWaterproofOuter: v.boolean()
  }),
  styleDna: v.object({
    archetype: v.picklist(['minimalist', 'smart_casual', 'streetwear', 'sporty']),
    favoriteColors: v.pipe(v.array(v.string()), v.maxLength(10)),
    neverWear: v.pipe(v.array(v.string()), v.maxLength(15))
  }),
  contentDna: v.object({
    mainPlatform: v.picklist(['youtube', 'tiktok', 'reels']),
    pillars: v.tuple([v.string(), v.string(), v.string()]),
    tone: v.pipe(v.string(), v.maxLength(160))
  }),
  boundaries: v.object({
    deepWorkWindow: v.pipe(v.string(), v.maxLength(40)),
    coolingTiersVnd: v.pipe(
      v.object({
        hours48Max: v.pipe(v.number(), v.minValue(10_000)),
        days7Max: v.pipe(v.number(), v.minValue(50_000)),
        days30Max: v.pipe(v.number(), v.minValue(100_000))
      }),
      v.check(
        (t) => t.hours48Max < t.days7Max && t.days7Max < t.days30Max,
        'Ngưỡng tiền làm nguội cần tăng dần (48h < 7 ngày < 30 ngày).'
      )
    )
  }),
  aiModels: v.object({
    fastModel: v.pipe(v.string(), v.minLength(3)),
    deepModel: v.pipe(v.string(), v.minLength(3)),
    fallbackModel: v.pipe(v.string(), v.minLength(3))
  })
});

// --- Phase 2 Validation Schemas ---

export const CreateCoolingItemSchema = v.object({
  title: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(160)),
  category: v.picklist(['clothing', 'figure_hobby', 'tech', 'game']),
  priceVnd: v.pipe(v.number(), v.minValue(1_000), v.maxValue(1_000_000_000)),
  sourceUrl: SafeOptionalHttpUrlSchema,
  isPlannedNeed: v.optional(v.boolean(), false),
  notes: v.optional(v.pipe(v.string(), v.maxLength(300)), '')
});

export const UpdateCoolingItemSchema = v.object({
  title: v.optional(v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(160))),
  category: v.optional(v.picklist(['clothing', 'figure_hobby', 'tech', 'game'])),
  priceVnd: v.optional(v.pipe(v.number(), v.minValue(1_000), v.maxValue(1_000_000_000))),
  sourceUrl: SafeOptionalHttpUrlSchema,
  isPlannedNeed: v.optional(v.boolean()),
  notes: v.optional(v.pipe(v.string(), v.maxLength(300)))
});

export const ResolveCoolingItemSchema = v.object({
  action: v.picklist(['drop_save_money', 'mark_purchased'])
});

export const CreateMaintenanceAssetSchema = v.object({
  name: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(120)),
  category: v.picklist(['hvac_air', 'motorbike_car', 'tech', 'home']),
  intervalDays: v.pipe(v.number(), v.integer(), v.minValue(7), v.maxValue(1095)),
  lastServicedDateVn: v.optional(IsoDateSchema),
  warrantyUntilDateVn: v.optional(v.nullable(IsoDateSchema)),
  notes: v.optional(v.pipe(v.string(), v.maxLength(300)), '')
});

export const UpdateMaintenanceAssetSchema = v.object({
  name: v.optional(v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(120))),
  category: v.optional(v.picklist(['hvac_air', 'motorbike_car', 'tech', 'home'])),
  intervalDays: v.optional(v.pipe(v.number(), v.integer(), v.minValue(7), v.maxValue(1095))),
  lastServicedDateVn: v.optional(IsoDateSchema),
  warrantyUntilDateVn: v.optional(v.nullable(IsoDateSchema)),
  notes: v.optional(v.pipe(v.string(), v.maxLength(300)))
});

export const AddGameWatchSchema = v.object({
  title: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(140)),
  steamAppId: v.optional(v.nullable(v.pipe(v.string(), v.trim(), v.regex(/^\d{1,10}$/)))),
  targetDiscountPct: v.optional(v.pipe(v.number(), v.integer(), v.minValue(10), v.maxValue(95)), 50)
});

export const UpdateGameWatchSchema = v.object({
  title: v.optional(v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(140))),
  steamAppId: v.optional(v.nullable(v.pipe(v.string(), v.trim(), v.regex(/^\d{1,10}$/)))),
  targetDiscountPct: v.optional(v.pipe(v.number(), v.integer(), v.minValue(10), v.maxValue(95))),
  status: v.optional(v.picklist(['watching', 'purchased', 'dropped']))
});

export const AddYoutubeChannelSchema = v.object({
  channelId: v.pipe(
    v.string(),
    v.trim(),
    v.minLength(2),
    v.maxLength(240),
    v.check(
      (val) =>
        extractCanonicalYoutubeChannelId(val) !== null ||
        /^@[A-Za-z0-9._-]{2,60}$/.test(val) ||
        /youtube\.com\/@[A-Za-z0-9._-]{2,60}/i.test(val),
      'Vui lòng nhập mã Channel ID (UC...) hoặc link/handle YouTube dạng @tenkenh.'
    )
  ),
  channelTitle: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(120)),
  nicheTag: v.optional(v.pipe(v.string(), v.trim(), v.maxLength(40)), 'chung')
});

export const AnalyzeYoutubeVideoSchema = v.object({
  videoUrl: v.pipe(v.string(), v.trim(), v.minLength(10), v.maxLength(300)),
  videoTitle: v.optional(v.pipe(v.string(), v.maxLength(200)), ''),
  estimatedMinutes: v.optional(v.pipe(v.number(), v.minValue(0), v.maxValue(600)), 10)
});

export const GenerateContentBridgeSchema = v.object({
  sourceType: v.picklist([
    'outfit',
    'mit',
    'game',
    'cooling_item',
    'maintenance',
    'youtube_signal',
    'custom'
  ]),
  sourceRefId: v.optional(v.nullable(v.string())),
  sourceSummary: v.pipe(v.string(), v.trim(), v.minLength(2), v.maxLength(400)),
  pillarIndex: v.optional(v.picklist([0, 1, 2]))
});

// --- Nhịp Planner, Tasks, Habits, Preferences & Tracker Schemas ---

export const EventColorSchema = v.picklist([
  'cobalt',
  'sage',
  'amber',
  'terracotta',
  'plum',
  'slate'
]);

export const CalendarCategorySchema = v.picklist([
  'work_meeting',
  'deep_work',
  'outdoor_errand',
  'social',
  'workout',
  'general'
]);

export const LocationModeSchema = v.picklist(['indoor', 'outdoor', 'transit']);
export const FormalityLevelSchema = v.picklist(['casual', 'smart_casual', 'formal', 'sporty']);

const RecurrenceDaysSchema = v.pipe(
  v.array(v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(6))),
  v.maxLength(7)
);

const RecurrenceExdatesSchema = v.pipe(v.array(IsoDateSchema), v.maxLength(365));

export const CreatePlannerEventSchema = v.pipe(
  v.object({
    title: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(160)),
    notes: v.optional(v.pipe(v.string(), v.maxLength(2000)), ''),
    startAt: VnLocalDateTimeSchema,
    endAt: VnLocalDateTimeSchema,
    allDay: v.optional(v.boolean(), false),
    color: v.optional(EventColorSchema, 'cobalt'),
    locationMode: v.optional(LocationModeSchema, 'indoor'),
    formality: v.optional(FormalityLevelSchema, 'casual'),
    category: v.optional(CalendarCategorySchema, 'general'),
    recurrenceDays: v.optional(v.nullable(RecurrenceDaysSchema), null),
    recurrenceUntil: v.optional(v.nullable(IsoDateSchema), null),
    recurrenceExdates: v.optional(RecurrenceExdatesSchema, [])
  }),
  v.check(
    (ev) => (ev.allDay ? ev.endAt >= ev.startAt : ev.endAt > ev.startAt),
    'Thời gian kết thúc phải sau thời gian bắt đầu.'
  )
);

export const UpdatePlannerEventSchema = v.pipe(
  v.object({
    title: v.optional(v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(160))),
    notes: v.optional(v.pipe(v.string(), v.maxLength(2000))),
    startAt: v.optional(VnLocalDateTimeSchema),
    endAt: v.optional(VnLocalDateTimeSchema),
    allDay: v.optional(v.boolean()),
    color: v.optional(EventColorSchema),
    locationMode: v.optional(LocationModeSchema),
    formality: v.optional(FormalityLevelSchema),
    category: v.optional(CalendarCategorySchema),
    recurrenceDays: v.optional(v.nullable(RecurrenceDaysSchema)),
    recurrenceUntil: v.optional(v.nullable(IsoDateSchema)),
    recurrenceExdates: v.optional(RecurrenceExdatesSchema)
  }),
  v.check((ev) => {
    if (ev.startAt !== undefined && ev.endAt !== undefined) {
      return ev.allDay === false ? ev.endAt > ev.startAt : ev.endAt >= ev.startAt;
    }
    return true;
  }, 'Thời gian kết thúc phải sau thời gian bắt đầu.')
);

export const TaskRecurrenceRuleSchema = v.picklist(['daily', 'weekdays', 'weekly', 'monthly']);

export const TaskSubtaskSchema = v.object({
  id: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(40)),
  title: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(200)),
  done: v.boolean()
});

export const CreateTaskSchema = v.pipe(
  v.object({
    title: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(200)),
    notes: v.optional(v.pipe(v.string(), v.maxLength(4000)), ''),
    projectId: v.optional(v.nullable(v.string()), null),
    dueDateVn: v.optional(v.nullable(IsoDateSchema), null),
    scheduledStart: v.optional(v.nullable(VnLocalDateTimeSchema), null),
    scheduledEnd: v.optional(v.nullable(VnLocalDateTimeSchema), null),
    priority: v.optional(v.picklist([0, 1, 2, 3]), 0),
    status: v.optional(v.picklist(['todo', 'done', 'archived']), 'todo'),
    sortOrder: v.optional(v.pipe(v.number(), v.finite())),
    recurrenceRule: v.optional(v.nullable(TaskRecurrenceRuleSchema), null),
    subtasks: v.optional(v.pipe(v.array(TaskSubtaskSchema), v.maxLength(30)), []),
    parseNaturalLanguage: v.optional(v.boolean(), false)
  }),
  v.check((t) => {
    const hasStart = t.scheduledStart !== null && t.scheduledStart !== undefined;
    const hasEnd = t.scheduledEnd !== null && t.scheduledEnd !== undefined;
    if (hasStart !== hasEnd) return false;
    if (hasStart && hasEnd) {
      return t.scheduledEnd! > t.scheduledStart!;
    }
    return true;
  }, 'Lịch thời gian của công việc cần đủ giờ bắt đầu và kết thúc (kết thúc sau bắt đầu).')
);

export const UpdateTaskSchema = v.pipe(
  v.object({
    title: v.optional(v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(200))),
    notes: v.optional(v.pipe(v.string(), v.maxLength(4000))),
    projectId: v.optional(v.nullable(v.string())),
    dueDateVn: v.optional(v.nullable(IsoDateSchema)),
    scheduledStart: v.optional(v.nullable(VnLocalDateTimeSchema)),
    scheduledEnd: v.optional(v.nullable(VnLocalDateTimeSchema)),
    priority: v.optional(v.picklist([0, 1, 2, 3])),
    status: v.optional(v.picklist(['todo', 'done', 'archived'])),
    sortOrder: v.optional(v.pipe(v.number(), v.finite())),
    recurrenceRule: v.optional(v.nullable(TaskRecurrenceRuleSchema)),
    subtasks: v.optional(v.pipe(v.array(TaskSubtaskSchema), v.maxLength(30)))
  }),
  v.check((t) => {
    if (typeof t.scheduledStart === 'string' && typeof t.scheduledEnd === 'string') {
      return t.scheduledEnd > t.scheduledStart;
    }
    return true;
  }, 'Giờ kết thúc phải sau giờ bắt đầu.')
);

export const ReorderTasksSchema = v.object({
  items: v.pipe(
    v.array(
      v.object({
        id: v.pipe(v.string(), v.minLength(1), v.maxLength(80)),
        sortOrder: v.pipe(v.number(), v.finite())
      })
    ),
    v.minLength(1),
    v.maxLength(500)
  )
});

export const UpdateProjectSchema = v.object({
  title: v.optional(v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(120))),
  domain: v.optional(v.picklist(['work', 'content', 'personal'])),
  notes: v.optional(v.pipe(v.string(), v.maxLength(500))),
  status: v.optional(v.picklist(['active', 'paused', 'completed', 'archived']))
});

export const CreateHabitSchema = v.object({
  name: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(120)),
  color: v.optional(EventColorSchema, 'cobalt'),
  targetPerWeek: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(7)), 5),
  dailyTarget: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(100)), 1),
  unitLabel: v.optional(v.pipe(v.string(), v.trim(), v.maxLength(24)), ''),
  sortOrder: v.optional(v.pipe(v.number(), v.finite()))
});

export const UpdateHabitSchema = v.object({
  name: v.optional(v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(120))),
  color: v.optional(EventColorSchema),
  targetPerWeek: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(7))),
  dailyTarget: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(100))),
  unitLabel: v.optional(v.pipe(v.string(), v.trim(), v.maxLength(24))),
  sortOrder: v.optional(v.pipe(v.number(), v.finite())),
  archivedAt: v.optional(v.nullable(v.string()))
});

export const PutHabitLogSchema = v.object({
  value: v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(100))
});

export const UserPreferencesSchema = v.object({
  theme: v.optional(v.picklist(['system', 'light', 'dark'])),
  accent: v.optional(v.picklist(['coral', 'cobalt', 'emerald', 'amber', 'rose', 'graphite', 'custom'])),
  customAccentHex: v.optional(
    v.nullable(v.pipe(v.string(), v.trim(), v.regex(/^#[0-9a-fA-F]{6}$/)))
  ),
  density: v.optional(v.picklist(['comfortable', 'compact'])),
  pinnedNavIds: v.optional(
    v.pipe(v.array(v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(32))), v.maxLength(12))
  ),
  weekStartsOn: v.optional(v.picklist([0, 1])),
  timeFormat: v.optional(v.picklist(['24h', '12h'])),
  defaultCalendarView: v.optional(v.picklist(['day', 'week', 'month', 'agenda'])),
  reducedMotion: v.optional(v.picklist(['system', 'always', 'never'])),
  showTemplateSchedule: v.optional(v.boolean()),
  roadmapModeEnabled: v.optional(v.boolean()),
  wallpaperEnabled: v.optional(v.boolean()),
  wallpaperOpacity: v.optional(v.pipe(v.number(), v.finite(), v.minValue(0.1), v.maxValue(0.65)))
});

export const CreateFocusSessionSchema = v.object({
  label: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(200)),
  durationMin: v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(480)),
  taskId: v.optional(v.nullable(v.pipe(v.string(), v.trim(), v.maxLength(80))), null),
  dateVn: v.optional(IsoDateSchema)
});

const TrackerDayDocEntries = {
  type: v.optional(v.picklist(['grab', 'free'])),
  wake: v.optional(v.boolean()),
  deep: v.optional(v.pipe(v.number(), v.finite(), v.minValue(0), v.maxValue(24))),
  commit: v.optional(v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(500))),
  content: v.optional(v.pipe(v.number(), v.finite(), v.minValue(0), v.maxValue(24))),
  stream: v.optional(v.boolean()),
  vlong: v.optional(v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(100))),
  vshort: v.optional(v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(100))),
  photo: v.optional(v.boolean()),
  lang: v.optional(v.boolean()),
  gym: v.optional(v.boolean()),
  money: v.optional(v.pipe(v.number(), v.finite(), v.minValue(0), v.maxValue(10_000_000_000))),
  fundCredit: v.optional(v.pipe(v.number(), v.finite(), v.minValue(0), v.maxValue(10_000_000_000))),
  sleep: v.optional(v.boolean()),
  r1: v.optional(v.pipe(v.string(), v.maxLength(1000))),
  r2: v.optional(v.pipe(v.string(), v.maxLength(1000))),
  r3: v.optional(v.pipe(v.string(), v.maxLength(1000)))
};

export const TrackerDayDocSchema = v.strictObject(TrackerDayDocEntries);

const TrackerRoadDocEntries = {
  done: v.record(v.pipe(v.string(), v.minLength(1), v.maxLength(32)), v.boolean())
};

export const TrackerRoadDocSchema = v.strictObject(TrackerRoadDocEntries);

const TrackerAppItemEntries = {
  id: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(64)),
  co: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(160)),
  role: v.optional(v.pipe(v.string(), v.maxLength(160)), ''),
  track: v.picklist(['web', 'devops', 'data', 'ai']),
  date: IsoDateSchema,
  status: v.picklist(['sent', 'reply', 'interview', 'offer', 'reject']),
  note: v.optional(v.pipe(v.string(), v.maxLength(300)))
};

export const TrackerAppItemSchema = v.strictObject(TrackerAppItemEntries);

export const TrackerAppsDocSchema = v.strictObject({
  list: v.pipe(v.array(TrackerAppItemSchema), v.maxLength(2000))
});

const TrackerGrabRuleEntries = {
  from: IsoDateSchema,
  days: v.pipe(
    v.array(v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(6))),
    v.maxLength(7)
  )
};

export const TrackerGrabRuleSchema = v.strictObject(TrackerGrabRuleEntries);

const TrackerFundWithdrawalEntries = {
  id: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(64)),
  date: IsoDateSchema,
  amount: v.pipe(v.number(), v.finite(), v.minValue(1), v.maxValue(100_000_000_000)),
  fundId: v.optional(v.picklist(['sg', 'pc', 'moto'])),
  note: v.optional(v.pipe(v.string(), v.maxLength(200)), '')
};

export const TrackerFundWithdrawalSchema = v.strictObject(TrackerFundWithdrawalEntries);

export const TrackerPrefsDocSchema = v.strictObject({
  grab: v.pipe(v.array(TrackerGrabRuleSchema), v.minLength(1), v.maxLength(365)),
  start: v.optional(v.pipe(v.number(), v.finite(), v.minValue(0), v.maxValue(100_000_000_000)), 0),
  targets: v.strictObject({
    sg: v.optional(v.pipe(v.number(), v.finite(), v.minValue(0), v.maxValue(100_000_000_000)), 0),
    pc: v.optional(v.pipe(v.number(), v.finite(), v.minValue(0), v.maxValue(100_000_000_000)), 0),
    moto: v.optional(v.pipe(v.number(), v.finite(), v.minValue(0), v.maxValue(100_000_000_000)), 0)
  }),
  withdrawals: v.optional(v.pipe(v.array(TrackerFundWithdrawalSchema), v.maxLength(500))),
  roadmapStartVn: v.optional(IsoDateSchema),
  backboneGoal: v.optional(v.pipe(v.string(), v.trim(), v.maxLength(400)))
});

// Import schema uses lenient v.object() at every nesting level so unknown extra fields in backup JSON files are safely stripped
export const TrackerImportSchema = v.object({
  app: v.literal('lo-trinh-90-ngay'),
  version: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(10))),
  exportedAt: v.optional(v.string()),
  days: v.record(IsoDateSchema, v.object(TrackerDayDocEntries)),
  road: v.optional(v.object(TrackerRoadDocEntries)),
  apps: v.optional(
    v.object({
      list: v.pipe(v.array(v.object(TrackerAppItemEntries)), v.maxLength(2000))
    })
  ),
  prefs: v.optional(
    v.object({
      grab: v.pipe(v.array(v.object(TrackerGrabRuleEntries)), v.minLength(1), v.maxLength(365)),
      start: v.optional(
        v.pipe(v.number(), v.finite(), v.minValue(0), v.maxValue(100_000_000_000)),
        0
      ),
      targets: v.object({
        sg: v.optional(
          v.pipe(v.number(), v.finite(), v.minValue(0), v.maxValue(100_000_000_000)),
          0
        ),
        pc: v.optional(
          v.pipe(v.number(), v.finite(), v.minValue(0), v.maxValue(100_000_000_000)),
          0
        ),
        moto: v.optional(
          v.pipe(v.number(), v.finite(), v.minValue(0), v.maxValue(100_000_000_000)),
          0
        )
      }),
      withdrawals: v.optional(
        v.pipe(v.array(v.object(TrackerFundWithdrawalEntries)), v.maxLength(500))
      ),
      roadmapStartVn: v.optional(IsoDateSchema),
      backboneGoal: v.optional(v.pipe(v.string(), v.trim(), v.maxLength(400)))
    })
  )
});

// --- Phase 3 Schemas ---

export const LearnedRuleDomainSchema = v.picklist([
  'outfit',
  'content',
  'entertainment',
  'general'
]);

export const CreateLearnedRuleSchema = v.object({
  domain: LearnedRuleDomainSchema,
  ruleText: v.pipe(v.string(), v.trim(), v.minLength(4), v.maxLength(240)),
  pinnedByUser: v.optional(v.boolean(), true)
});

export const UpdateLearnedRuleSchema = v.object({
  ruleText: v.optional(v.pipe(v.string(), v.trim(), v.minLength(4), v.maxLength(240))),
  domain: v.optional(LearnedRuleDomainSchema),
  pinnedByUser: v.optional(v.boolean()),
  active: v.optional(v.boolean()),
  confirmNow: v.optional(v.boolean())
});

export const EntertainmentMediaTypeSchema = v.picklist(['movie', 'anime', 'game']);
export const EntertainmentDurationBucketSchema = v.picklist(['30m', '60m', '2h_plus']);
export const EntertainmentMoodTagSchema = v.picklist(['chill', 'engaging']);

export const CreateBacklogItemSchema = v.object({
  title: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(160)),
  mediaType: EntertainmentMediaTypeSchema,
  durationBucket: EntertainmentDurationBucketSchema,
  moodTag: EntertainmentMoodTagSchema,
  posterUrl: SafeOptionalHttpUrlSchema,
  externalSource: v.optional(v.nullable(v.pipe(v.string(), v.maxLength(40)))),
  externalId: v.optional(v.nullable(v.pipe(v.string(), v.maxLength(80)))),
  notes: v.optional(v.pipe(v.string(), v.maxLength(300)), '')
});

export const UpdateBacklogStatusSchema = v.object({
  status: v.picklist(['queued', 'completed', 'dropped'])
});

export const PickBacklogSchema = v.object({
  durationBucket: EntertainmentDurationBucketSchema,
  moodTag: EntertainmentMoodTagSchema,
  excludeIds: v.optional(v.pipe(v.array(v.string()), v.maxLength(25)), []),
  mediaTypes: v.optional(
    v.pipe(v.array(v.picklist(['movie', 'anime', 'game'])), v.maxLength(3))
  )
});

export const PurchaseCheckSchema = v.object({
  name: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(120)),
  category: v.picklist(['top', 'bottom', 'outerwear', 'shoes', 'onepiece', 'accessory']),
  colorPrimary: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(40)),
  material: v.optional(v.pipe(v.string(), v.trim(), v.maxLength(30)), 'cotton'),
  warmthLevel: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(5)), 2),
  waterSafe: v.optional(v.boolean(), false),
  hemClearance: v.optional(v.picklist(['high', 'normal', 'floor_drag']), 'normal'),
  formality: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(5)), 3),
  climateModes: v.optional(
    v.array(v.picklist(['cool_humid', 'dry_warm', 'extreme_heat', 'heavy_rain'])),
    ['dry_warm']
  )
});

export const CreateContentRetroSchema = v.object({
  ideaId: v.optional(v.nullable(v.pipe(v.string(), v.maxLength(80)))),
  title: v.pipe(v.string(), v.trim(), v.minLength(2), v.maxLength(180)),
  platform: v.picklist(['youtube', 'tiktok', 'reels']),
  ctrPct: v.pipe(v.number(), v.finite(), v.minValue(0), v.maxValue(100)),
  retention30sPct: v.pipe(v.number(), v.finite(), v.minValue(0), v.maxValue(100)),
  lessonLearned: v.pipe(v.string(), v.trim(), v.minLength(3), v.maxLength(360)),
  publishedDateVn: v.optional(IsoDateSchema)
});

// ─── Đã lưu: kho link YouTube / Facebook / TikTok ───────────────────────────
const SavedLinkNoteSchema = v.nullable(v.pipe(v.string(), v.trim(), v.maxLength(280)));
const SavedLinkListIdsSchema = v.pipe(v.array(v.pipe(v.string(), v.maxLength(80))), v.maxLength(20));

export const CreateSavedLinkSchema = v.object({
  url: v.pipe(v.string(), v.trim(), v.minLength(4), v.maxLength(2048)),
  /** Tên gợi ý (vd. tiêu đề tab từ nút dấu trang), chỉ dùng khi không lấy được tên từ nền tảng */
  titleHint: v.optional(v.pipe(v.string(), v.trim(), v.maxLength(300))),
  note: v.optional(SavedLinkNoteSchema),
  listIds: v.optional(SavedLinkListIdsSchema)
});

export const UpdateSavedLinkSchema = v.object({
  title: v.optional(v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(200))),
  note: v.optional(SavedLinkNoteSchema),
  isFavorite: v.optional(v.boolean()),
  listIds: v.optional(SavedLinkListIdsSchema),
  markUnread: v.optional(v.boolean())
});

export const SavedLinkListNameSchema = v.object({
  name: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(40))
});

// ─── Trạm Stream Tiệm Net (OBS Portable Setup & Backup) ─────────────────────
export const StreamPlatformSchema = v.picklist(['youtube', 'facebook', 'tiktok']);
export const StreamBackupPlatformSchema = v.picklist(['youtube', 'facebook', 'tiktok', 'all']);
export const StreamEncoderSchema = v.picklist(['nvenc', 'nvenc_hevc', 'nvenc_av1', 'amd', 'x264']);
export const StreamEncoderQualitySchema = v.picklist(['performance', 'balanced', 'quality']);
export const StreamScaleFilterSchema = v.picklist(['bicubic', 'lanczos']);
export const StreamResolutionSchema = v.picklist(['720p', '1080p', '1440p', '2160p']);
export const StreamOverlayKindSchema = v.picklist(['alert', 'chat', 'donate', 'custom']);

const SafeRtmpServerSchema = v.pipe(
  v.string(),
  v.trim(),
  v.maxLength(300),
  v.check((val) => {
    if (!val) return true;
    try {
      const u = new URL(val);
      return u.protocol === 'rtmp:' || u.protocol === 'rtmps:';
    } catch {
      return false;
    }
  }, 'Địa chỉ máy chủ RTMP phải bắt đầu bằng rtmp:// hoặc rtmps://')
);

const SafeOverlayUrlSchema = v.pipe(
  v.string(),
  v.trim(),
  v.minLength(8),
  v.maxLength(1000),
  v.check((val) => {
    try {
      const u = new URL(val);
      return u.protocol === 'https:' || u.protocol === 'http:';
    } catch {
      return false;
    }
  }, 'Link overlay phải bắt đầu bằng https:// hoặc http://')
);

export const StreamOverlayItemSchema = v.object({
  id: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(64)),
  name: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(60)),
  kind: StreamOverlayKindSchema,
  url: SafeOverlayUrlSchema,
  width: v.pipe(v.number(), v.integer(), v.minValue(100), v.maxValue(3840)),
  height: v.pipe(v.number(), v.integer(), v.minValue(60), v.maxValue(2160)),
  enabled: v.boolean()
});

export const StreamKitConfigSchema = v.object({
  activePlatform: StreamPlatformSchema,
  encoder: StreamEncoderSchema,
  resolution: StreamResolutionSchema,
  fps: v.picklist([30, 60]),
  videoBitrateKbps: v.pipe(v.number(), v.integer(), v.minValue(1500), v.maxValue(35000)),
  audioBitrateKbps: v.picklist([128, 160, 192]),
  encoderQuality: v.optional(StreamEncoderQualitySchema, 'balanced'),
  scaleFilter: v.optional(StreamScaleFilterSchema, 'bicubic'),
  overlayFps: v.optional(v.picklist([30, 60]), 30),
  highPriority: v.optional(v.boolean(), true),
  customRtmpServer: v.optional(SafeRtmpServerSchema, ''),
  micFilters: v.object({
    rnnoise: v.boolean(),
    noiseGate: v.boolean(),
    compressor: v.boolean(),
    limiter: v.boolean()
  }),
  scenes: v.object({
    startingSoon: v.boolean(),
    gameplayCam: v.boolean(),
    justChatting: v.boolean(),
    beRightBack: v.boolean()
  }),
  overlays: v.pipe(v.array(StreamOverlayItemSchema), v.maxLength(12)),
  notes: v.optional(v.pipe(v.string(), v.trim(), v.maxLength(500)), '')
});

export const UpdateStreamBackupSchema = v.object({
  name: v.optional(v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(80))),
  platform: v.optional(StreamBackupPlatformSchema),
  note: v.optional(v.nullable(v.pipe(v.string(), v.trim(), v.maxLength(240)))),
  isDefault: v.optional(v.boolean())
});

// ─── Tủ Phim Đã Lưu (Quốc gia, Truyền hình / Nền tảng & Poster 2:3) ──────────
export const MovieRegionSchema = v.picklist([
  'han_quoc',
  'trung_quoc',
  'viet_nam',
  'au_my',
  'nhat_ban',
  'thai_lan',
  'khac'
]);
export const MovieKindSchema = v.picklist(['movie', 'series', 'anime']);
export const MovieWatchStatusSchema = v.picklist(['want', 'watching', 'watched']);

const OptionalMovieYearSchema = v.optional(
  v.nullable(v.pipe(v.number(), v.integer(), v.minValue(1900), v.maxValue(2100)))
);
const OptionalMovieNoteSchema = v.optional(
  v.nullable(v.pipe(v.string(), v.trim(), v.maxLength(400)))
);

export const CreateSavedMovieSchema = v.object({
  externalSource: v.optional(v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(40)), 'manual'),
  externalId: v.optional(v.nullable(v.pipe(v.string(), v.trim(), v.maxLength(80)))),
  title: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(200)),
  originalTitle: v.optional(v.nullable(v.pipe(v.string(), v.trim(), v.maxLength(200)))),
  year: OptionalMovieYearSchema,
  kind: v.optional(MovieKindSchema, 'series'),
  region: v.optional(MovieRegionSchema, 'khac'),
  network: v.optional(v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(80)), 'Khác'),
  posterUrl: SafeOptionalHttpUrlSchema,
  watchStatus: v.optional(MovieWatchStatusSchema, 'want'),
  isFavorite: v.optional(v.boolean(), false),
  note: OptionalMovieNoteSchema
});

export const UpdateSavedMovieSchema = v.object({
  title: v.optional(v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(200))),
  originalTitle: v.optional(v.nullable(v.pipe(v.string(), v.trim(), v.maxLength(200)))),
  year: OptionalMovieYearSchema,
  kind: v.optional(MovieKindSchema),
  region: v.optional(MovieRegionSchema),
  network: v.optional(v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(80))),
  watchStatus: v.optional(MovieWatchStatusSchema),
  isFavorite: v.optional(v.boolean()),
  note: OptionalMovieNoteSchema
});

// ─── Genshin Impact (HoYoLAB Battle Chronicle) ───────────────────────────────
export const ConnectGenshinAccountSchema = v.object({
  label: v.optional(v.pipe(v.string(), v.trim(), v.maxLength(60))),
  cookieRaw: v.optional(v.pipe(v.string(), v.trim(), v.maxLength(8192))),
  ltuidV2: v.optional(v.pipe(v.string(), v.trim(), v.maxLength(80))),
  ltokenV2: v.optional(v.pipe(v.string(), v.trim(), v.maxLength(512))),
  ltmidV2: v.optional(v.pipe(v.string(), v.trim(), v.maxLength(160))),
  cookieTokenV2: v.optional(v.pipe(v.string(), v.trim(), v.maxLength(512))),
  preferredUid: v.optional(v.pipe(v.string(), v.trim(), v.maxLength(20)))
});

export const UpdateGenshinAccountSchema = v.object({
  label: v.optional(v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(60))),
  cookieRaw: v.optional(v.pipe(v.string(), v.trim(), v.maxLength(8192))),
  ltuidV2: v.optional(v.pipe(v.string(), v.trim(), v.maxLength(80))),
  ltokenV2: v.optional(v.pipe(v.string(), v.trim(), v.maxLength(512))),
  ltmidV2: v.optional(v.pipe(v.string(), v.trim(), v.maxLength(160))),
  cookieTokenV2: v.optional(v.pipe(v.string(), v.trim(), v.maxLength(512)))
});

// ─── Quản lý nhiều tài khoản Google Drive ────────────────────────────────────
export const SaveGDriveOAuthConfigSchema = v.object({
  clientId: v.pipe(v.string(), v.trim(), v.minLength(10), v.maxLength(240)),
  clientSecret: v.optional(v.pipe(v.string(), v.trim(), v.maxLength(240)))
});

export const UpdateGDriveAccountSchema = v.object({
  label: v.nullable(v.pipe(v.string(), v.trim(), v.maxLength(60)))
});

// ─── Quản lý 10 Nền tảng Mạng xã hội (/socials) ──────────────────────────────
export const SocialPlatformIdSchema = v.picklist([
  'youtube',
  'tiktok',
  'facebook',
  'instagram',
  'discord',
  'threads',
  'linkedin',
  'reddit',
  'github',
  'pinterest'
]);
export const SocialAccountRoleSchema = v.picklist([
  'primary',
  'secondary',
  'page',
  'community',
  'portfolio'
]);
export const SocialAccountStatusSchema = v.picklist([
  'active',
  'growing',
  'paused',
  'archived'
]);
export const SocialPostStatusSchema = v.picklist([
  'idea',
  'drafting',
  'scheduled',
  'published',
  'archived'
]);
export const SocialPostFormatSchema = v.picklist([
  'video',
  'short',
  'reel',
  'post',
  'thread',
  'pin',
  'repo',
  'announcement'
]);

const NonNegIntSchema = v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(2_000_000_000));
const OptionalSocialTimeSchema = v.optional(
  v.nullable(
    v.pipe(
      v.string(),
      v.trim(),
      v.check((val) => val === '' || /^([01]\d|2[0-3]):[0-5]\d$/.test(val), 'Giờ phải dạng HH:mm')
    )
  )
);

export const CreateSocialAccountSchema = v.object({
  platform: SocialPlatformIdSchema,
  displayName: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(120)),
  handle: v.optional(v.pipe(v.string(), v.trim(), v.maxLength(120)), ''),
  profileUrl: SafeOptionalHttpUrlSchema,
  studioUrl: SafeOptionalHttpUrlSchema,
  avatarUrl: SafeOptionalHttpUrlSchema,
  role: v.optional(SocialAccountRoleSchema, 'primary'),
  status: v.optional(SocialAccountStatusSchema, 'active'),
  bioNote: v.optional(v.pipe(v.string(), v.trim(), v.maxLength(600)), ''),
  postingCadenceDays: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(90)), 7),
  monthlyGoalLabel: v.optional(v.nullable(v.pipe(v.string(), v.trim(), v.maxLength(80)))),
  monthlyGoalTarget: v.optional(v.nullable(NonNegIntSchema)),
  metricPrimary: v.optional(NonNegIntSchema, 0),
  metricSecondary: v.optional(NonNegIntSchema, 0),
  metricTertiary: v.optional(NonNegIntSchema, 0),
  credential: v.optional(v.nullable(v.pipe(v.string(), v.trim(), v.maxLength(1024))))
});

export const SocialChannelKitSchema = v.object({
  weeklyTargetPosts: v.optional(v.nullable(v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(50)))),
  bestPostTimes: v.optional(
    v.pipe(
      v.array(v.pipe(v.string(), v.trim(), v.regex(/^([01]\d|2[0-3]):[0-5]\d$/))),
      v.maxLength(8)
    )
  ),
  pillars: v.optional(
    v.pipe(v.array(v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(80))), v.maxLength(10))
  ),
  hashtagSets: v.optional(
    v.pipe(
      v.array(
        v.object({
          id: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(60)),
          name: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(60)),
          tags: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(600))
        })
      ),
      v.maxLength(15)
    )
  ),
  ctaTemplate: v.optional(v.nullable(v.pipe(v.string(), v.trim(), v.maxLength(600)))),
  quickLinks: v.optional(
    v.pipe(
      v.array(
        v.object({
          label: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(60)),
          url: v.pipe(
            v.string(),
            v.trim(),
            v.maxLength(500),
            v.check((val) => /^https?:\/\//i.test(val), 'Link phải bắt đầu bằng http:// hoặc https://')
          )
        })
      ),
      v.maxLength(10)
    )
  )
});

export const SocialPostChecklistItemSchema = v.object({
  id: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(60)),
  label: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(140)),
  done: v.boolean()
});

export const SocialPostDetailsSchema = v.object({
  hook: v.optional(v.pipe(v.string(), v.trim(), v.maxLength(400))),
  scriptOutline: v.optional(v.pipe(v.string(), v.trim(), v.maxLength(4000))),
  checklist: v.optional(v.pipe(v.array(SocialPostChecklistItemSchema), v.maxLength(20))),
  referenceUrl: SafeOptionalHttpUrlSchema,
  notes: v.optional(v.pipe(v.string(), v.trim(), v.maxLength(2000)))
});

export const UpdateSocialAccountSchema = v.object({
  displayName: v.optional(v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(120))),
  handle: v.optional(v.pipe(v.string(), v.trim(), v.maxLength(120))),
  profileUrl: SafeOptionalHttpUrlSchema,
  studioUrl: SafeOptionalHttpUrlSchema,
  avatarUrl: SafeOptionalHttpUrlSchema,
  role: v.optional(SocialAccountRoleSchema),
  status: v.optional(SocialAccountStatusSchema),
  bioNote: v.optional(v.pipe(v.string(), v.trim(), v.maxLength(600))),
  postingCadenceDays: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(90))),
  monthlyGoalLabel: v.optional(v.nullable(v.pipe(v.string(), v.trim(), v.maxLength(80)))),
  monthlyGoalTarget: v.optional(v.nullable(NonNegIntSchema)),
  metricPrimary: v.optional(NonNegIntSchema),
  metricSecondary: v.optional(NonNegIntSchema),
  metricTertiary: v.optional(NonNegIntSchema),
  credential: v.optional(v.nullable(v.pipe(v.string(), v.trim(), v.maxLength(1024)))),
  clearCredential: v.optional(v.boolean()),
  lastPostAt: v.optional(v.nullable(v.pipe(v.string(), v.maxLength(40)))),
  extraKit: v.optional(SocialChannelKitSchema)
});

export const CreateSingleSocialSnapshotSchema = v.object({
  dateVn: v.optional(IsoDateSchema),
  metricPrimary: NonNegIntSchema,
  metricSecondary: v.optional(NonNegIntSchema),
  metricTertiary: v.optional(NonNegIntSchema),
  note: v.optional(v.nullable(v.pipe(v.string(), v.trim(), v.maxLength(200))))
});

export const BatchSocialSnapshotsSchema = v.object({
  dateVn: v.optional(IsoDateSchema),
  entries: v.pipe(
    v.array(
      v.object({
        accountId: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(80)),
        metricPrimary: NonNegIntSchema,
        metricSecondary: v.optional(NonNegIntSchema),
        metricTertiary: v.optional(NonNegIntSchema),
        note: v.optional(v.nullable(v.pipe(v.string(), v.trim(), v.maxLength(200))))
      })
    ),
    v.minLength(1),
    v.maxLength(50)
  )
});

export const CreateSocialPostSchema = v.object({
  accountId: v.optional(v.nullable(v.pipe(v.string(), v.maxLength(80)))),
  platform: SocialPlatformIdSchema,
  title: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(180)),
  format: v.optional(SocialPostFormatSchema),
  status: v.optional(SocialPostStatusSchema, 'idea'),
  scheduledDateVn: v.optional(v.nullable(IsoDateSchema)),
  scheduledTime: OptionalSocialTimeSchema,
  postUrl: SafeOptionalHttpUrlSchema,
  captionDraft: v.optional(v.pipe(v.string(), v.trim(), v.maxLength(5000)), ''),
  tags: v.optional(v.pipe(v.array(v.pipe(v.string(), v.trim(), v.maxLength(32))), v.maxLength(15)), []),
  details: v.optional(SocialPostDetailsSchema),
  sourceIdeaId: v.optional(v.nullable(v.pipe(v.string(), v.maxLength(80)))),
  pushToCalendar: v.optional(v.boolean(), false)
});

export const CreateSocialCampaignSchema = v.object({
  title: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(180)),
  captionDraft: v.optional(v.pipe(v.string(), v.trim(), v.maxLength(5000)), ''),
  scheduledDateVn: v.optional(v.nullable(IsoDateSchema)),
  scheduledTime: OptionalSocialTimeSchema,
  status: v.optional(SocialPostStatusSchema, 'idea'),
  platforms: v.pipe(v.array(SocialPlatformIdSchema), v.minLength(1), v.maxLength(10)),
  tags: v.optional(v.pipe(v.array(v.pipe(v.string(), v.trim(), v.maxLength(32))), v.maxLength(15)), []),
  details: v.optional(SocialPostDetailsSchema),
  perPlatformOverrides: v.optional(
    v.record(
      SocialPlatformIdSchema,
      v.object({
        captionDraft: v.optional(v.pipe(v.string(), v.trim(), v.maxLength(5000))),
        format: v.optional(SocialPostFormatSchema)
      })
    )
  ),
  sourceIdeaId: v.optional(v.nullable(v.pipe(v.string(), v.maxLength(80)))),
  pushToCalendar: v.optional(v.boolean(), false)
});

export const UpdateSocialPostSchema = v.object({
  platform: v.optional(SocialPlatformIdSchema),
  accountId: v.optional(v.nullable(v.pipe(v.string(), v.maxLength(80)))),
  title: v.optional(v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(180))),
  format: v.optional(SocialPostFormatSchema),
  status: v.optional(SocialPostStatusSchema),
  scheduledDateVn: v.optional(v.nullable(IsoDateSchema)),
  scheduledTime: OptionalSocialTimeSchema,
  postUrl: SafeOptionalHttpUrlSchema,
  captionDraft: v.optional(v.pipe(v.string(), v.trim(), v.maxLength(5000))),
  tags: v.optional(v.pipe(v.array(v.pipe(v.string(), v.trim(), v.maxLength(32))), v.maxLength(15))),
  details: v.optional(SocialPostDetailsSchema),
  views: v.optional(NonNegIntSchema),
  likes: v.optional(NonNegIntSchema),
  comments: v.optional(NonNegIntSchema),
  shares: v.optional(NonNegIntSchema)
});

export const NotifyDiscordPostSchema = v.object({
  discordAccountId: v.optional(v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(80))),
  customMessage: v.optional(v.pipe(v.string(), v.trim(), v.maxLength(400)))
});

