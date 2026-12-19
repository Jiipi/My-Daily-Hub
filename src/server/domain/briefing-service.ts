import type { Env } from '../env';
import type { HubDatabase } from '../db/sqlite-adapter';
import type {
  CalendarEventItem,
  ConditionalAlertCard,
  ContentBridgeIdea,
  ContentSourceType,
  DailyMit,
  ProfileDna,
  ProjectWip,
  SupportedCity,
  TodayBriefingResponse,
  WardrobeItem,
  WeatherOverridePreset,
  WeatherSnapshot,
  WeeklyReview
} from '../../shared/types';
import {
  getCityConfig,
  normalizeCity,
  resolveEffectiveLocation,
  type ResolvedWeatherLocation
} from '../../shared/city';
import {
  addDaysVn,
  computeIsoWeek,
  formatDdMmVn,
  getVnDateParts,
  isItemCleanOnDate
} from '../../shared/date-vn';
import {
  expandPlannerEventInRange,
  parseJsonRecurrenceDays,
  parseJsonRecurrenceExdates
} from '../../shared/recurrence';
import { DEFAULT_PROFILE_DNA } from '../db/bootstrap';
import { fetchDaNangWeather, getWeatherOverridePreset } from './danang-weather';
import { classifyDaNangClimate, filterAndBuildOutfits } from './danang-outfit';
import { loadCoolingVaultSummary, loadMaintenanceAssets } from './cooling-maintenance';
import { loadGameWatchlist, refreshGameDealsVnd } from './game-radar';
import { syncYoutubeRssSignals } from './content-engine';
import { loadActiveLearnedRulesByDomain, runWeeklyRuleDistillation } from './memory-engine';
import { purgeExpiredMediaLookupCache } from './entertainment-backlog';
import { loadOrRefreshWeeklyFashionDigest } from './wardrobe-intelligence';
import { cleanupOrphanVideoDownloads } from './video-download';
import { buildSanitizedBriefingPrompt } from '../privacy/airlock';
import { generateSanitizedBriefingLine } from '../ai/client';

const LIVE_WEATHER_TTL_MS = 2 * 60 * 60 * 1000;

export async function loadProfileDna(db: HubDatabase): Promise<ProfileDna> {
  const row = await db
    .prepare(
      `SELECT climate_prefs_json, style_dna_json, content_dna_json, boundaries_json, ai_models_json, updated_at
       FROM profile_dna WHERE id = 1`
    )
    .first<{
      climate_prefs_json: string;
      style_dna_json: string;
      content_dna_json: string;
      boundaries_json: string;
      ai_models_json: string;
      updated_at: string;
    }>();

  if (!row) {
    return {
      ...DEFAULT_PROFILE_DNA,
      updatedAt: new Date().toISOString()
    };
  }

  const parsedClimate = JSON.parse(row.climate_prefs_json) as ProfileDna['climatePrefs'];
  return {
    climatePrefs: {
      ...parsedClimate,
      city: normalizeCity(parsedClimate.city)
    },
    styleDna: JSON.parse(row.style_dna_json),
    contentDna: JSON.parse(row.content_dna_json),
    boundaries: JSON.parse(row.boundaries_json),
    aiModels: JSON.parse(row.ai_models_json),
    updatedAt: row.updated_at
  };
}

export async function loadAllWardrobeItems(
  db: HubDatabase,
  todayVn: string
): Promise<WardrobeItem[]> {
  const { results } = await db
    .prepare(
      `SELECT id, name, category, image_url, image_file_id, bg_removed, color_primary, material,
              warmth_level, water_safe, hem_clearance, formality, climate_modes_json, status,
              wash_until_date_vn, wear_count, last_worn_date_vn, created_at
       FROM wardrobe_items
       WHERE status = 'active'
       ORDER BY created_at DESC`
    )
    .all<{
      id: string;
      name: string;
      category: WardrobeItem['category'];
      image_url: string;
      image_file_id: string;
      bg_removed: number;
      color_primary: string;
      material: string;
      warmth_level: number;
      water_safe: number;
      hem_clearance: WardrobeItem['hemClearance'];
      formality: number;
      climate_modes_json: string;
      status: 'active' | 'archived';
      wash_until_date_vn: string | null;
      wear_count: number;
      last_worn_date_vn: string | null;
      created_at: string;
    }>();

  return results.map((r) => ({
    id: r.id,
    name: r.name,
    category: r.category,
    imageUrl: r.image_url,
    imageFileId: r.image_file_id,
    bgRemoved: r.bg_removed === 1,
    colorPrimary: r.color_primary,
    material: r.material,
    warmthLevel: r.warmth_level,
    waterSafe: r.water_safe === 1,
    hemClearance: r.hem_clearance,
    formality: r.formality,
    climateModes: JSON.parse(r.climate_modes_json),
    status: r.status,
    washUntilDateVn: r.wash_until_date_vn,
    isCleanToday: isItemCleanOnDate(r.wash_until_date_vn, todayVn),
    wearCount: r.wear_count,
    lastWornDateVn: r.last_worn_date_vn,
    createdAt: r.created_at
  }));
}

export function buildCalendarWeatherAlerts(
  events: CalendarEventItem[],
  weather: WeatherSnapshot,
  commuteMode: ProfileDna['climatePrefs']['commuteMode'],
  cityOrLocation: SupportedCity | ResolvedWeatherLocation = 'danang'
): string[] {
  const cityName =
    typeof cityOrLocation === 'object' && cityOrLocation !== null
      ? cityOrLocation.name
      : getCityConfig(cityOrLocation).name;
  const alerts: string[] = [];

  for (const ev of events) {
    const startHour = Number(ev.timeSlot.slice(0, 2));
    const isOutdoorOrTransit = ev.locationMode === 'outdoor' || ev.locationMode === 'transit';
    const hitsRainPeak = weather.peakRainHours.some(
      (h) => Math.abs(Number(h.slice(0, 2)) - startHour) <= 1
    );

    if (hitsRainPeak && (isOutdoorOrTransit || commuteMode === 'motorbike')) {
      alerts.push(
        `Khung ${ev.timeSlot} (${ev.privateTitle}) trùng giờ mưa lớn tại ${cityName} — chủ động mang áo mưa gọn và đi sớm 10 phút.`
      );
    } else if (
      isOutdoorOrTransit &&
      startHour >= 10 &&
      startHour <= 15 &&
      weather.uvIndexMax >= 8
    ) {
      alerts.push(
        `Lịch ${ev.timeSlot} (${ev.privateTitle}) rơi vào đỉnh UV (${weather.uvIndexMax}) — nhớ khoác áo chống nắng & kính râm.`
      );
    }
  }

  if (alerts.length === 0 && weather.maxRainProbPct >= 65 && commuteMode === 'motorbike') {
    alerts.push(
      `Hôm nay xác suất mưa tại ${cityName} lên tới ${weather.maxRainProbPct}% — kiểm tra sẵn áo mưa trong cốp xe máy trước khi đi.`
    );
  }

  return alerts.slice(0, 2);
}

function buildDeterministicBriefingHeadline(params: {
  cityName: string;
  mitCount: number;
  doneMitCount: number;
  climateLabel: string;
  weather: WeatherSnapshot;
  eventCount: number;
}): string {
  const { cityName, mitCount, doneMitCount, climateLabel, weather, eventCount } = params;
  const mitPhrase =
    mitCount === 0
      ? 'Chốt ngay 1–3 việc trọng tâm (MIT) để giữ ngày làm việc sắc nét'
      : doneMitCount === mitCount
        ? `Tuyệt vời, bạn đã hoàn tất trọn vẹn ${mitCount}/${mitCount} việc trọng tâm hôm nay`
        : `Tập trung dứt điểm ${mitCount - doneMitCount}/${mitCount} việc trọng tâm hôm nay`;

  const schedPhrase = eventCount > 0 ? `kết hợp ${eventCount} mốc lịch trình` : 'lịch hôm nay khá thoáng';
  return `${cityName} đang ở chế độ ${climateLabel} (${weather.tempCurrentC}°C, mưa tối đa ${weather.maxRainProbPct}%) — ${schedPhrase}. ${mitPhrase}.`;
}

function formatVndShort(vnd: number): string {
  return `${vnd.toLocaleString('vi-VN')}₫`;
}

function plannerEventToCalendarItem(
  row: {
    id: string;
    title: string;
    start_at: string;
    end_at: string;
    all_day: number;
    category: CalendarEventItem['sanitizedCategory'];
    location_mode: CalendarEventItem['locationMode'];
    formality: CalendarEventItem['formality'];
  },
  dateVn: string
): CalendarEventItem {
  let timeSlot: string;
  if (row.all_day === 1) {
    timeSlot = '00:00-23:59';
  } else {
    const startDate = row.start_at.slice(0, 10);
    const endDate = row.end_at.slice(0, 10);
    const effStart = startDate < dateVn ? '00:00' : row.start_at.slice(11, 16);
    const effEnd = endDate > dateVn ? '23:59' : row.end_at.slice(11, 16);
    timeSlot = `${effStart}-${effEnd}`;
  }

  return {
    id: row.id,
    dateVn,
    eventUid: `planner-${row.id}`,
    timeSlot,
    privateTitle: row.title || 'Lịch cá nhân',
    sanitizedCategory: row.category,
    locationMode: row.location_mode,
    formality: row.formality
  };
}

export async function buildTodayBriefing(
  env: Env,
  options: { forceRegenerate?: boolean } = {}
): Promise<TodayBriefingResponse> {
  const db = env.DB;
  const vnNow = getVnDateParts();
  const { dateVn, month, hour, dayOfWeek, isoWeekVn } = vnNow;
  // Thứ Hai kiểm tra rà soát của tuần vừa kết thúc (Chủ nhật hôm qua) để nhắc làm bù nếu quên
  const yesterdayVn = addDaysVn(dateVn, -1);
  const [yy, ym, yd] = yesterdayVn.split('-').map(Number);
  const prevIsoWeekVn = computeIsoWeek(yy, ym, yd);
  const weeklyReviewTargetWeek = dayOfWeek === 1 ? prevIsoWeekVn : isoWeekVn;

  const [
    dna,
    weatherPreset,
    wardrobeItems,
    projectRows,
    mitRows,
    calRows,
    plannerEventRows,
    scheduledTaskRows,
    reviewRow,
    wornLogs,
    negFeedback,
    maintenanceAssets,
    watchedGames,
    latestIdeaRow,
    genshinRows,
    gdriveRows,
    appsTrackerRow
  ] = await Promise.all([
    loadProfileDna(db),
    getWeatherOverridePreset(db),
    loadAllWardrobeItems(db, dateVn),
    db
      .prepare(
        `SELECT id, domain, title, status, notes, created_at, updated_at
         FROM projects_wip
         WHERE status != 'archived'
         ORDER BY CASE status WHEN 'active' THEN 0 WHEN 'paused' THEN 1 ELSE 2 END, updated_at DESC`
      )
      .all<{
        id: string;
        domain: ProjectWip['domain'];
        title: string;
        status: ProjectWip['status'];
        notes: string | null;
        created_at: string;
        updated_at: string;
      }>(),
    db
      .prepare(
        `SELECT m.id, m.date_vn, m.slot, m.project_id, m.task_id, m.title, m.status, m.completed_at,
                p.title AS project_title, p.domain AS project_domain
         FROM daily_mits m
         LEFT JOIN projects_wip p ON p.id = m.project_id
         WHERE m.date_vn = ?
         ORDER BY m.slot ASC`
      )
      .bind(dateVn)
      .all<{
        id: string;
        date_vn: string;
        slot: 1 | 2 | 3;
        project_id: string | null;
        task_id: string | null;
        title: string;
        status: DailyMit['status'];
        completed_at: string | null;
        project_title: string | null;
        project_domain: ProjectWip['domain'] | null;
      }>(),
    db
      .prepare(
        `SELECT id, date_vn, event_uid, time_slot, private_title, sanitized_category, location_mode, formality
         FROM calendar_day_context
         WHERE date_vn = ?
         ORDER BY time_slot ASC`
      )
      .bind(dateVn)
      .all<{
        id: string;
        date_vn: string;
        event_uid: string;
        time_slot: string;
        private_title: string | null;
        sanitized_category: CalendarEventItem['sanitizedCategory'];
        location_mode: CalendarEventItem['locationMode'];
        formality: CalendarEventItem['formality'];
      }>(),
    db
      .prepare(
        `SELECT id, title, start_at, end_at, all_day, category, location_mode, formality,
                recurrence_days_json, recurrence_until, recurrence_exdates_json
         FROM planner_events
         WHERE (recurrence_days_json IS NULL AND substr(start_at, 1, 10) <= ? AND substr(end_at, 1, 10) >= ?)
            OR (recurrence_days_json IS NOT NULL AND substr(start_at, 1, 10) <= ? AND (recurrence_until IS NULL OR recurrence_until >= ?))
         ORDER BY start_at ASC`
      )
      .bind(dateVn, dateVn, dateVn, addDaysVn(dateVn, -1))
      .all<{
        id: string;
        title: string;
        start_at: string;
        end_at: string;
        all_day: number;
        category: CalendarEventItem['sanitizedCategory'];
        location_mode: CalendarEventItem['locationMode'];
        formality: CalendarEventItem['formality'];
        recurrence_days_json: string | null;
        recurrence_until: string | null;
        recurrence_exdates_json: string | null;
      }>(),
    db
      .prepare(
        `SELECT id, title, scheduled_start, scheduled_end
         FROM tasks
         WHERE status != 'archived'
           AND scheduled_start IS NOT NULL
           AND scheduled_end IS NOT NULL
           AND substr(scheduled_start, 1, 10) <= ?
           AND substr(scheduled_end, 1, 10) >= ?
         ORDER BY scheduled_start ASC`
      )
      .bind(dateVn, dateVn)
      .all<{
        id: string;
        title: string;
        scheduled_start: string;
        scheduled_end: string;
      }>(),
    db
      .prepare(
        `SELECT week_vn, worked_well, blocked_by, change_one_thing, energy_level, created_at
         FROM weekly_reviews WHERE week_vn = ?`
      )
      .bind(weeklyReviewTargetWeek)
      .first<{
        week_vn: string;
        worked_well: string;
        blocked_by: string;
        change_one_thing: string;
        energy_level: number;
        created_at: string;
      }>(),
    db
      .prepare(`SELECT item_ids_json FROM outfit_wear_logs WHERE date_vn = ?`)
      .bind(dateVn)
      .all<{ item_ids_json: string }>(),
    db
      .prepare(
        `SELECT target_ref_id, context_json FROM ai_feedback_events
         WHERE domain = 'outfit' AND vote = -1`
      )
      .all<{ target_ref_id: string | null; context_json: string }>(),
    loadMaintenanceAssets(db, dateVn),
    loadGameWatchlist(db),
    db
      .prepare(
        `SELECT id, date_vn, source_type, source_ref_id, source_summary, pillar, hooks_json, outline_json, status, created_at
         FROM content_bridge_ideas
         WHERE date_vn = ? AND status != 'archived'
         ORDER BY created_at DESC LIMIT 1`
      )
      .bind(dateVn)
      .first<{
        id: string;
        date_vn: string;
        source_type: ContentSourceType;
        source_ref_id: string | null;
        source_summary: string;
        pillar: string;
        hooks_json: string;
        outline_json: string;
        status: 'draft' | 'copied_to_studio' | 'archived';
        created_at: string;
      }>(),
    db
      .prepare(`SELECT id, label, nickname, daily_note_json FROM genshin_accounts`)
      .all<{ id: string; label: string; nickname: string; daily_note_json: string | null }>(),
    db
      .prepare(
        `SELECT id, email, label, quota_limit_bytes, quota_usage_bytes, sync_status FROM gdrive_accounts`
      )
      .all<{
        id: string;
        email: string;
        label: string | null;
        quota_limit_bytes: number;
        quota_usage_bytes: number;
        sync_status: string;
      }>(),
    db
      .prepare(`SELECT data_json FROM tracker_docs WHERE id = 'apps'`)
      .first<{ data_json: string }>()
  ]);

  const coolingSummary = await loadCoolingVaultSummary(db, wardrobeItems.length);

  const googleEvents: CalendarEventItem[] = calRows.results.map((c) => ({
    id: c.id,
    dateVn: c.date_vn,
    eventUid: c.event_uid,
    timeSlot: c.time_slot,
    privateTitle: c.private_title || 'Lịch cá nhân',
    sanitizedCategory: c.sanitized_category,
    locationMode: c.location_mode,
    formality: c.formality
  }));

  const plannerEvents: CalendarEventItem[] = plannerEventRows.results.flatMap((ev) => {
    const recurrenceDays = parseJsonRecurrenceDays(ev.recurrence_days_json);
    const recurrenceExdates = parseJsonRecurrenceExdates(ev.recurrence_exdates_json);
    const expanded = expandPlannerEventInRange(
      {
        id: ev.id,
        title: ev.title,
        notes: '',
        startAt: ev.start_at,
        endAt: ev.end_at,
        allDay: ev.all_day === 1,
        color: 'cobalt',
        locationMode: ev.location_mode,
        formality: ev.formality,
        category: ev.category,
        recurrenceDays: recurrenceDays.length > 0 ? recurrenceDays : null,
        recurrenceUntil: ev.recurrence_until,
        recurrenceExdates,
        createdAt: '',
        updatedAt: ''
      },
      dateVn,
      dateVn
    );
    return expanded.map((occ) =>
      plannerEventToCalendarItem(
        {
          id: occ.id,
          title: occ.title,
          start_at: occ.startAt,
          end_at: occ.endAt,
          all_day: occ.allDay ? 1 : 0,
          category: occ.category,
          location_mode: occ.locationMode,
          formality: occ.formality
        },
        dateVn
      )
    );
  });

  const scheduledTaskEvents: CalendarEventItem[] = scheduledTaskRows.results.map((t) =>
    plannerEventToCalendarItem(
      {
        id: `task-${t.id}`,
        title: t.title,
        start_at: t.scheduled_start,
        end_at: t.scheduled_end,
        all_day: 0,
        category: 'deep_work',
        location_mode: 'indoor',
        formality: 'casual'
      },
      dateVn
    )
  );

  const calendarEvents: CalendarEventItem[] = [
    ...googleEvents,
    ...plannerEvents,
    ...scheduledTaskEvents
  ].sort((a, b) => a.timeSlot.localeCompare(b.timeSlot) || a.id.localeCompare(b.id));

  const calendarHash = JSON.stringify(
    calendarEvents.map((e) => `${e.timeSlot}:${e.sanitizedCategory}:${e.locationMode}:${e.formality}`)
  );

  let cachedBriefing = !options.forceRegenerate
    ? await db
        .prepare(
          `SELECT status, weather_json, calendar_hash, briefing_note_json, conditional_cards_json, generated_at
           FROM daily_briefings WHERE date_vn = ?`
        )
        .bind(dateVn)
        .first<{
          status: string;
          weather_json: string;
          calendar_hash: string;
          briefing_note_json: string;
          conditional_cards_json: string;
          generated_at: string;
        }>()
    : null;

  const activeLocation = resolveEffectiveLocation(dna.climatePrefs);
  const activeCity = activeLocation.city;

  let weather: WeatherSnapshot | null = null;
  let reuseCachedWeather = false;

  if (cachedBriefing) {
    try {
      const parsedWeather = JSON.parse(cachedBriefing.weather_json) as WeatherSnapshot;
      const noteMeta = JSON.parse(cachedBriefing.briefing_note_json) as {
        headline?: string;
        weatherPreset?: WeatherOverridePreset;
        city?: SupportedCity;
        locationKey?: string;
      };
      const fetchedMs = Date.parse(parsedWeather.fetchedAt);
      const weatherAgeMs = Date.now() - fetchedMs;
      const presetMismatch = noteMeta.weatherPreset !== weatherPreset;
      const locationMismatch = noteMeta.locationKey
        ? noteMeta.locationKey !== activeLocation.locationKey
        : normalizeCity(noteMeta.city) !== activeCity;
      const liveExpired =
        weatherPreset === 'live' &&
        (parsedWeather.source === 'fallback_seasonal' ||
          !Number.isFinite(fetchedMs) ||
          weatherAgeMs < 0 ||
          weatherAgeMs > LIVE_WEATHER_TTL_MS);

      if (!presetMismatch && !locationMismatch && !liveExpired) {
        weather = parsedWeather;
        reuseCachedWeather = true;
      }
    } catch {
      weather = null;
    }
  }

  const canUseCachedBriefing =
    Boolean(cachedBriefing) &&
    reuseCachedWeather &&
    cachedBriefing!.status !== 'stale' &&
    cachedBriefing!.calendar_hash === calendarHash;

  if (!canUseCachedBriefing) {
    cachedBriefing = null;
  }

  if (!weather) {
    weather = await fetchDaNangWeather(weatherPreset, activeLocation);
  }

  const climateInfo = classifyDaNangClimate(weather, month, activeLocation);

  const wornTodayItemIds = new Set<string>();
  for (const row of wornLogs.results) {
    for (const id of JSON.parse(row.item_ids_json) as string[]) {
      wornTodayItemIds.add(id);
    }
  }

  const negativeItemIds = new Set<string>();
  for (const row of negFeedback.results) {
    try {
      const ctx = JSON.parse(row.context_json) as { climateMode?: string; itemIds?: string[] };
      if (ctx.climateMode && ctx.climateMode !== climateInfo.mode) continue;
      if (Array.isArray(ctx.itemIds)) {
        for (const id of ctx.itemIds) negativeItemIds.add(id);
      } else if (row.target_ref_id) {
        negativeItemIds.add(row.target_ref_id);
      }
    } catch {
      if (row.target_ref_id) negativeItemIds.add(row.target_ref_id);
    }
  }

  const learnedOutfitRules = await loadActiveLearnedRulesByDomain(db, ['outfit'], 6);

  const { outfitPicks, hardFilterRulesApplied } = filterAndBuildOutfits({
    allItems: wardrobeItems,
    todayVn: dateVn,
    climateMode: climateInfo.mode,
    weather,
    dna,
    calendarEvents,
    negativeItemIds,
    wornTodayItemIds,
    learnedOutfitRules: learnedOutfitRules.map((r) => r.ruleText)
  });

  const mits: DailyMit[] = mitRows.results.map((m) => ({
    id: m.id,
    dateVn: m.date_vn,
    slot: m.slot,
    projectId: m.project_id,
    projectTitle: m.project_title,
    projectDomain: m.project_domain,
    taskId: m.task_id,
    title: m.title,
    status: m.status,
    completedAt: m.completed_at
  }));

  // --- Xây dựng các Thẻ Cảnh Báo Có Điều Kiện ("Im lặng mặc định": chỉ bật khi có sự kiện thật) ---
  const conditionalCards: ConditionalAlertCard[] = [];

  for (const g of watchedGames.filter((x) => x.meetsTargetAlert).slice(0, 2)) {
    conditionalCards.push({
      id: `alert-game-${g.id}`,
      type: 'game_deal',
      refId: g.id,
      title: `Giảm giá game: ${g.title}`,
      subtitle: `${g.currentPriceVnd !== null ? formatVndShort(g.currentPriceVnd) : ''} (-${g.discountPct}%)${g.isHistoricalLow ? ' · Giá thấp nhất từ trước tới nay' : ''}`,
      badgeText: g.isHistoricalLow ? 'Giá đáy' : `-${g.discountPct}%`,
      actionLabel: 'Xem giá game'
    });
  }

  for (const cItem of coolingSummary.items.filter((x) => x.status === 'ready_to_decide').slice(0, 2)) {
    conditionalCards.push({
      id: `alert-cool-${cItem.id}`,
      type: 'cooling_expired',
      refId: cItem.id,
      title: `Hết hạn làm nguội: ${cItem.title} (${formatVndShort(cItem.priceVnd)})`,
      subtitle: cItem.crossCheckHint,
      badgeText: cItem.isPlannedNeed ? 'Đã lên kế hoạch' : `Qua ${cItem.coolingDays} ngày`,
      actionLabel: 'Chốt giữ / mua'
    });
  }

  const dueAssets = maintenanceAssets.filter((a) => a.isDueSoonOrOverdue);
  for (const asset of dueAssets.slice(0, 2)) {
    conditionalCards.push({
      id: `alert-maint-${asset.id}`,
      type: 'maintenance_due',
      refId: asset.id,
      title: `Đến hạn bảo dưỡng: ${asset.name}`,
      subtitle:
        asset.daysUntilDue < 0
          ? `Đã quá hạn ${Math.abs(asset.daysUntilDue)} ngày (hạn ${formatDdMmVn(asset.nextDueDateVn)})`
          : `Còn ${asset.daysUntilDue} ngày tới hạn (${formatDdMmVn(asset.nextDueDateVn)})`,
      badgeText: asset.daysUntilDue <= 0 ? 'Quá hạn' : `Còn ${asset.daysUntilDue} ngày`,
      actionLabel: 'Đã bảo dưỡng'
    });
  }

  // Nhắc ghi Nhật ký 48h sau khi đăng video (từ dàn ý đã copy sang Gemini Notebook 2–7 ngày trước mà chưa có retro log)
  const twoDaysAgoVn = addDaysVn(dateVn, -2);
  const sevenDaysAgoVn = addDaysVn(dateVn, -7);
  const pendingRetroIdea = await db
    .prepare(
      `SELECT c.id, c.source_summary, c.date_vn
       FROM content_bridge_ideas c
       LEFT JOIN content_retro_logs r ON r.idea_id = c.id
       WHERE c.status = 'copied_to_studio'
         AND c.date_vn BETWEEN ? AND ?
         AND r.id IS NULL
       ORDER BY c.date_vn DESC LIMIT 1`
    )
    .bind(sevenDaysAgoVn, twoDaysAgoVn)
    .first<{ id: string; source_summary: string; date_vn: string }>();

  if (pendingRetroIdea) {
    conditionalCards.push({
      id: `alert-retro-${pendingRetroIdea.id}`,
      type: 'retro_due',
      refId: pendingRetroIdea.id,
      title: `Đủ 48h ghi Nhật ký video: ${pendingRetroIdea.source_summary.slice(0, 56)}`,
      subtitle: `Dàn ý đã xuất ngày ${formatDdMmVn(pendingRetroIdea.date_vn)} — nhập CTR & giữ chân 30s để rút kinh nghiệm`,
      badgeText: 'Nhật ký 48h',
      actionLabel: 'Ghi kết quả 48h'
    });
  } else {
    // Hoặc kiểm tra ngày 2 hôm trước có tick đăng Video dài / Short trên Lộ trình mà chưa ghi retro log nào từ hôm đó
    const postedDoc = await db
      .prepare(`SELECT data_json FROM tracker_docs WHERE id = ?`)
      .bind(`d-${twoDaysAgoVn}`)
      .first<{ data_json: string }>();
    if (postedDoc) {
      try {
        const parsedDay = JSON.parse(postedDoc.data_json) as { vlong?: number; vshort?: number };
        const postedCount = (Number(parsedDay.vlong) || 0) + (Number(parsedDay.vshort) || 0);
        if (postedCount > 0) {
          const retroSince = await db
            .prepare(`SELECT id FROM content_retro_logs WHERE published_date_vn >= ? LIMIT 1`)
            .bind(twoDaysAgoVn)
            .first<{ id: string }>();
          if (!retroSince) {
            conditionalCards.push({
              id: `alert-retro-day-${twoDaysAgoVn}`,
              type: 'retro_due',
              refId: twoDaysAgoVn,
              title: `Đủ 48h cho ${postedCount} video đã đăng ngày ${formatDdMmVn(twoDaysAgoVn)}`,
              subtitle: 'Ghi 3 con số CTR · 30s · 1 bài học để rút kinh nghiệm cho kênh',
              badgeText: 'Nhật ký 48h',
              actionLabel: 'Ghi kết quả 48h'
            });
          }
        }
      } catch {
        // Bỏ qua nếu JSON tracker bất thường
      }
    }
  }

  // --- Cảnh báo Thông minh Đa phân hệ (Genshin Nhựa tràn · Google Drive đầy/hết hạn · CV quá 10 ngày) ---
  let genshinAlertsAdded = 0;
  for (const acc of genshinRows.results) {
    if (genshinAlertsAdded >= 2 || !acc.daily_note_json) continue;
    try {
      const note = JSON.parse(acc.daily_note_json) as {
        currentResin?: number;
        maxResin?: number;
        fetchedAt?: string;
        transformer?: { obtained?: boolean; ready?: boolean };
      };
      const maxResin = Math.max(160, Number(note.maxResin) || 200);
      const baseResin = Number(note.currentResin) || 0;
      const fetchedMs = note.fetchedAt ? Date.parse(note.fetchedAt) : NaN;
      const gained = Number.isFinite(fetchedMs)
        ? Math.floor(Math.max(0, Date.now() - fetchedMs) / (8 * 60 * 1000))
        : 0;
      const liveResin = Math.min(maxResin, baseResin + gained);
      const transformerReady = Boolean(note.transformer?.obtained && note.transformer?.ready);
      const accountName = acc.label || acc.nickname || 'Genshin';

      if (liveResin >= 180 || transformerReady) {
        genshinAlertsAdded++;
        const parts: string[] = [];
        if (liveResin >= 180) parts.push(`Nhựa ~${liveResin}/${maxResin}`);
        if (transformerReady) parts.push('Máy Biến Đổi đã sẵn sàng');
        conditionalCards.push({
          id: `alert-genshin-${acc.id}`,
          type: 'genshin_resin',
          refId: acc.id,
          title: `Genshin (${accountName}): ${liveResin >= maxResin ? 'Nhựa đã đầy!' : parts[0]}`,
          subtitle: parts.join(' · ') + ' — vào xả nhựa kẻo phí hồi phục.',
          badgeText: liveResin >= maxResin ? 'Đầy nhựa' : `${liveResin}/${maxResin}`,
          actionLabel: 'Mở Genshin'
        });
      }
    } catch {
      // bỏ qua JSON lỗi
    }
  }

  let gdriveAlertsAdded = 0;
  for (const gd of gdriveRows.results) {
    if (gdriveAlertsAdded >= 2) continue;
    const isExpired = gd.sync_status === 'token_expired';
    const pct =
      gd.quota_limit_bytes > 0
        ? Math.round((gd.quota_usage_bytes / gd.quota_limit_bytes) * 100)
        : 0;
    const isFull = pct >= 90;
    if (isExpired || isFull) {
      gdriveAlertsAdded++;
      const name = gd.label || gd.email;
      conditionalCards.push({
        id: `alert-gdrive-${gd.id}`,
        type: 'gdrive_quota',
        refId: gd.id,
        title: isExpired
          ? `Google Drive (${name}): Hết hạn kết nối`
          : `Google Drive (${name}): Đã dùng ${pct}% dung lượng`,
        subtitle: isExpired
          ? 'Bấm nối lại OAuth để tiếp tục theo dõi dung lượng và dọn tệp nặng.'
          : 'Mở tab Top tệp nặng hoặc Thùng rác để giải phóng bộ nhớ.',
        badgeText: isExpired ? 'Hết hạn token' : `${pct}% đầy`,
        actionLabel: 'Mở Drive'
      });
    }
  }

  if (appsTrackerRow?.data_json) {
    try {
      const parsedApps = JSON.parse(appsTrackerRow.data_json) as {
        list?: Array<{ id?: string; co?: string; date?: string; status?: string }>;
      };
      const staleCutoff = addDaysVn(dateVn, -10);
      const staleApps = (parsedApps.list ?? []).filter(
        (a) => a.status === 'sent' && typeof a.date === 'string' && a.date <= staleCutoff
      );
      if (staleApps.length > 0) {
        const firstCo = staleApps[0]?.co || 'công ty';
        conditionalCards.push({
          id: `alert-cv-followup-${staleApps.length}`,
          type: 'cv_followup',
          refId: staleApps[0]?.id ?? 'apps',
          title: `Có ${staleApps.length} CV gửi quá 10 ngày chưa phản hồi`,
          subtitle:
            staleApps.length === 1
              ? `Hồ sơ tại ${firstCo} đã gửi từ ${formatDdMmVn(staleApps[0].date!)} — cân nhắc gửi mail hỏi thăm hoặc cập nhật trạng thái.`
              : `Gồm ${firstCo} và ${staleApps.length - 1} nơi khác — rà soát để hỏi thăm hoặc đóng đơn cũ.`,
          badgeText: `${staleApps.length} CV chờ`,
          actionLabel: 'Rà soát CV'
        });
      }
    } catch {
      // bỏ qua JSON lỗi
    }
  }

  const liveDeterministicLine = buildDeterministicBriefingHeadline({
    cityName: activeLocation.name,
    mitCount: mits.length,
    doneMitCount: mits.filter((m) => m.status === 'done').length,
    climateLabel: climateInfo.label,
    weather,
    eventCount: calendarEvents.length
  });

  let briefingHeadline: string;
  let generatedAt: string;

  if (cachedBriefing) {
    if (cachedBriefing.status === 'ready') {
      const noteObj = JSON.parse(cachedBriefing.briefing_note_json) as { headline?: string };
      briefingHeadline = noteObj.headline || liveDeterministicLine;
    } else {
      briefingHeadline = liveDeterministicLine;
    }
    generatedAt = cachedBriefing.generated_at;
  } else {
    let aiHeadline: string | null = null;
    if (env.GEMINI_API_KEY?.trim()) {
      const learnedRows = await db
        .prepare(
          `SELECT rule_text FROM learned_rules
           WHERE active = 1
           ORDER BY pinned_by_user DESC, weight DESC, updated_at DESC
           LIMIT 12`
        )
        .all<{ rule_text: string }>();

      const safePrompt = buildSanitizedBriefingPrompt({
        dateVn,
        climateMode: climateInfo.mode,
        weather,
        dna,
        calendarSlots: calendarEvents.map((e) => ({
          timeSlot: e.timeSlot,
          sanitizedCategory: e.sanitizedCategory,
          locationMode: e.locationMode,
          formality: e.formality
        })),
        mitTitles: mits.map((m) => m.title),
        learnedRules: learnedRows.results.map((r) => r.rule_text)
      });

      const aiRes = await generateSanitizedBriefingLine(env, safePrompt, dna.aiModels.deepModel);
      aiHeadline = aiRes?.headline ?? null;
    }

    briefingHeadline = aiHeadline ?? liveDeterministicLine;
    generatedAt = new Date().toISOString();
    const status = aiHeadline ? 'ready' : 'degraded_no_ai';

    await db
      .prepare(
        `INSERT OR REPLACE INTO daily_briefings
         (date_vn, status, climate_mode, weather_json, calendar_hash, outfit_picks_json, briefing_note_json, conditional_cards_json, generated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        dateVn,
        status,
        climateInfo.mode,
        JSON.stringify(weather),
        calendarHash,
        JSON.stringify(outfitPicks.map((o) => o.id)),
        JSON.stringify({
          headline: briefingHeadline,
          weatherPreset,
          city: activeCity,
          locationKey: activeLocation.locationKey
        }),
        JSON.stringify(conditionalCards),
        generatedAt
      )
      .run();
  }

  const allProjects: ProjectWip[] = projectRows.results.map((p) => ({
    id: p.id,
    domain: p.domain,
    title: p.title,
    status: p.status,
    notes: p.notes ?? '',
    createdAt: p.created_at,
    updatedAt: p.updated_at
  }));

  const activeProjects = allProjects.filter((p) => p.status === 'active');
  const cleanCount = wardrobeItems.filter((i) => i.isCleanToday).length;

  const greeting =
    hour < 11
      ? `Chào buổi sáng tại ${activeLocation.name}`
      : hour < 14
        ? `Nhịp nghỉ trưa tại ${activeLocation.name}`
        : hour < 18
          ? 'Buổi chiều tập trung'
          : 'Buổi tối thư giãn';

  const weeklyReview: WeeklyReview | null = reviewRow
    ? {
        weekVn: reviewRow.week_vn,
        workedWell: reviewRow.worked_well,
        blockedBy: reviewRow.blocked_by,
        changeOneThing: reviewRow.change_one_thing,
        energyLevel: reviewRow.energy_level,
        createdAt: reviewRow.created_at
      }
    : null;

  const todayContentSpotlight: ContentBridgeIdea | null = latestIdeaRow
    ? {
        id: latestIdeaRow.id,
        dateVn: latestIdeaRow.date_vn,
        sourceType: latestIdeaRow.source_type,
        sourceRefId: latestIdeaRow.source_ref_id,
        sourceSummary: latestIdeaRow.source_summary,
        pillar: latestIdeaRow.pillar,
        hooks3s: JSON.parse(latestIdeaRow.hooks_json),
        outline3Points: JSON.parse(latestIdeaRow.outline_json),
        status: latestIdeaRow.status,
        createdAt: latestIdeaRow.created_at
      }
    : null;

  const showWeeklyReviewCard = dayOfWeek === 0 || (dayOfWeek === 1 && !weeklyReview);

  return {
    dateVn,
    isoWeekVn,
    isSunday: dayOfWeek === 0,
    showWeeklyReviewCard,
    weeklyReviewWeekVn: weeklyReviewTargetWeek,
    city: activeLocation.city,
    cityName: activeLocation.name,
    location: {
      name: activeLocation.name,
      latitude: activeLocation.latitude,
      longitude: activeLocation.longitude,
      source: activeLocation.source
    },
    greeting,
    runtimeMode: {
      aiLive: Boolean(env.GEMINI_API_KEY?.trim()),
      mediaLive: Boolean(env.IMAGEKIT_PRIVATE_KEY?.trim() && env.IMAGEKIT_URL_ENDPOINT?.trim()),
      itadLive: Boolean(env.ITAD_API_KEY?.trim()),
      youtubeApiLive: Boolean(env.YOUTUBE_API_KEY?.trim()),
      tmdbLive: Boolean(env.TMDB_API_KEY?.trim()),
      weatherOverride: weatherPreset
    },
    climate: {
      mode: climateInfo.mode,
      label: climateInfo.label,
      summary: climateInfo.summary,
      maintenanceTip: climateInfo.maintenanceTip,
      hardFilterRulesApplied
    },
    weather,
    briefingHeadline,
    calendarAlerts: buildCalendarWeatherAlerts(
      calendarEvents,
      weather,
      dna.climatePrefs.commuteMode,
      activeLocation
    ),
    calendarEvents,
    mits,
    activeProjects,
    allProjects,
    outfitPicks,
    wardrobeStats: {
      totalActive: wardrobeItems.length,
      cleanCount,
      washingCount: wardrobeItems.length - cleanCount,
      wornTodayCount: wornTodayItemIds.size
    },
    todayContentSpotlight,
    phase2Stats: {
      totalSavedVnd: coolingSummary.totalSavedVnd,
      activeCoolingCount: coolingSummary.activeCoolingCount,
      watchingGamesCount: watchedGames.length,
      dealHitCount: watchedGames.filter((g) => g.meetsTargetAlert).length,
      maintenanceCount: maintenanceAssets.length,
      dueMaintenanceCount: dueAssets.length
    },
    weeklyReview,
    conditionalCards,
    generatedAt
  };
}

export async function runMorningCronPipeline(env: Env): Promise<TodayBriefingResponse | null> {
  const start = Date.now();
  const nowIso = new Date(start).toISOString();
  try {
    await refreshGameDealsVnd(env);
    const briefing = await buildTodayBriefing(env, { forceRegenerate: true });
    await env.DB.prepare(
      `INSERT OR REPLACE INTO system_job_runs
       (job_name, last_run_at, last_ok_at, last_status, duration_ms, error_msg)
       VALUES ('morning_briefing_cron', ?, ?, 'ok', ?, NULL)`
    )
      .bind(nowIso, nowIso, Date.now() - start)
      .run();
    return briefing;
  } catch (err) {
    await env.DB.prepare(
      `INSERT OR REPLACE INTO system_job_runs
       (job_name, last_run_at, last_ok_at, last_status, duration_ms, error_msg)
       VALUES ('morning_briefing_cron', ?, NULL, 'error', ?, ?)`
    )
      .bind(nowIso, Date.now() - start, err instanceof Error ? err.message : String(err))
      .run();
    return null;
  }
}

export async function runNightlyMaintenanceJob(env: Env): Promise<void> {
  const start = Date.now();
  const nowIso = new Date(start).toISOString();
  const { dayOfWeek } = getVnDateParts();
  const errors: string[] = [];

  const runIsolated = async (label: string, fn: () => Promise<unknown>): Promise<void> => {
    try {
      await fn();
    } catch (err) {
      errors.push(`${label}: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  await runIsolated('session_cleanup', () =>
    env.DB.batch([
      env.DB.prepare(`DELETE FROM sessions WHERE expires_at <= ?`).bind(nowIso),
      env.DB.prepare(`DELETE FROM auth_rate_limits WHERE window_expires_at <= ?`).bind(nowIso)
    ])
  );

  await runIsolated('media_cache_cleanup', () => purgeExpiredMediaLookupCache(env.DB));
  await runIsolated('video_download_cleanup', () => cleanupOrphanVideoDownloads());
  await runIsolated('youtube_rss_sync', () => syncYoutubeRssSignals(env));

  // Điểm tin thời trang cuối tuần (Thứ 7 / Chủ Nhật) ánh xạ thẳng vào đồ sẵn có
  if (dayOfWeek === 6 || dayOfWeek === 0) {
    await runIsolated('fashion_weekly_digest', () => loadOrRefreshWeeklyFashionDigest(env, true));
  }

  // Chưng cất Tầng 3 Bộ nhớ AI + phân rã 90 ngày định kỳ Chủ Nhật
  if (dayOfWeek === 0) {
    await runIsolated('weekly_memory_distillation', async () => {
      const dna = await loadProfileDna(env.DB);
      await runWeeklyRuleDistillation(env, { fastModel: dna.aiModels.fastModel });
    });
  }

  const lastStatus = errors.length === 0 ? 'ok' : 'partial_error';
  const errorMsg = errors.length === 0 ? null : errors.join(' | ').slice(0, 600);

  await env.DB.prepare(
    `INSERT INTO system_job_runs
     (job_name, last_run_at, last_ok_at, last_status, duration_ms, error_msg)
     VALUES ('nightly_maintenance_cron', ?, ?, ?, ?, ?)
     ON CONFLICT(job_name) DO UPDATE SET
       last_run_at = excluded.last_run_at,
       last_ok_at = CASE
         WHEN excluded.last_status = 'ok' THEN excluded.last_ok_at
         ELSE system_job_runs.last_ok_at
       END,
       last_status = excluded.last_status,
       duration_ms = excluded.duration_ms,
       error_msg = excluded.error_msg`
  )
    .bind(nowIso, errors.length === 0 ? nowIso : null, lastStatus, Date.now() - start, errorMsg)
    .run();
}
