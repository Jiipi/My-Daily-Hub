import * as v from 'valibot';
import {
  extractCanonicalYoutubeChannelId,
  isValidIsoDate,
  sanitizeHttpUrl
} from './url-safety';

const IsoDateSchema = v.pipe(
  v.string(),
  v.regex(/^\d{4}-\d{2}-\d{2}$/),
  v.check((val) => isValidIsoDate(val), 'Ngày lịch không hợp lệ.')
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

export const LoginPinSchema = v.object({
  pin: v.pipe(v.string(), v.minLength(4), v.maxLength(64))
});

export const UpsertMitSchema = v.object({
  slot: v.picklist([1, 2, 3]),
  title: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(160)),
  projectId: v.optional(v.nullable(v.string()))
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

export const AddGameWatchSchema = v.object({
  title: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(140)),
  steamAppId: v.optional(v.nullable(v.pipe(v.string(), v.trim(), v.regex(/^\d{1,10}$/)))),
  targetDiscountPct: v.optional(v.pipe(v.number(), v.integer(), v.minValue(10), v.maxValue(95)), 50)
});

export const AddYoutubeChannelSchema = v.object({
  channelId: v.pipe(
    v.string(),
    v.trim(),
    v.check(
      (val) => extractCanonicalYoutubeChannelId(val) !== null,
      'Vui lòng nhập mã Channel ID chuẩn (bắt đầu bằng UC + 22 ký tự, hoặc link youtube.com/channel/UC...).'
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
