import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { app } from '../src/server/index';
import type { Env } from '../src/server/env';
import { createSqliteDatabase } from '../src/server/db/sqlite-adapter';
import { DEFAULT_PROFILE_DNA, resetSchemaReadyFlagForTests } from '../src/server/db/bootstrap';
import { loginAsDevOwner } from './helpers/auth-session';
import {
  buildOpenMeteoUrlForCity,
  getCityWeatherCoords
} from '../src/server/domain/danang-weather';
import { classifyDaNangClimate } from '../src/server/domain/danang-outfit';
import { analyzeYoutubeVideoHooks } from '../src/server/ai/client';
import {
  buildSanitizedWardrobeTagPrompt,
  buildSanitizedYoutubeHookPrompt
} from '../src/server/privacy/airlock';
import { syncYoutubeRssSignals } from '../src/server/domain/content-engine';
import { addDaysVn, formatDdMmVn, getEffectiveReviewDateVn, getVnDateParts } from '../src/shared/date-vn';
import { shiftEndTimePreservingDuration } from '../src/shared/event-layout';
import { formatTaskPriorityLabel, reanchorScheduleToDate } from '../src/shared/nl-parse';
import {
  expandPlannerEventInRange,
  formatRecurrenceSummary
} from '../src/shared/recurrence';
import {
  buildTrackerStateFromDocs,
  calWeekDays,
  computeFundsState,
  getRoadmapBackbone,
  getRoadmapStartVn,
  isAfterPlan,
  isInPlan,
  planStatus,
  planWeeksCount,
  roadmapEndVn,
  weekOfPlanDay,
  weekSlots
} from '../src/shared/roadmap/logic';
import { normalizeVietnameseSearch } from '../src/client/lib/platform';
import { createTodayVnStore } from '../src/shared/today-vn-store';
import type { TodayBriefingResponse, WeatherSnapshot } from '../src/shared/types';

describe('UX Audit 5-Wave Regression Suite', () => {
  let closeDb: (() => void) | undefined;
  let env: Env;
  let cookie = '';
  const authHeaders = (extra?: Record<string, string>): Record<string, string> => ({
    Cookie: cookie,
    ...(extra ?? {})
  });

  beforeAll(async () => {
    resetSchemaReadyFlagForTests();
    const db = createSqliteDatabase(':memory:');
    closeDb = () => db.close();
    env = {
      DB: db,
      APP_ENV: 'development',
      PUBLIC_ORIGIN: 'https://hub.tranngochung.id.vn'
    };
    cookie = await loginAsDevOwner(env);
  });

  afterAll(() => {
    vi.restoreAllMocks();
    closeDb?.();
  });

  it('Wave 1: deleting an MIT deletes its incomplete auto-created task, but preserves pre-existing or completed tasks', async () => {
    // 1. Auto-created incomplete task -> deleted together with MIT
    const createRes = await app.request(
      'http://localhost/api/mits',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({
          slot: 1,
          title: 'MIT tự tạo việc',
          dateVn: '2026-12-10',
          autoCreateTask: true
        })
      },
      env
    );
    expect(createRes.status).toBe(200);
    const created = (await createRes.json()) as { ok: boolean; id: string; taskId: string | null };
    expect(created.taskId).toMatch(/^task-mit-/);

    const delRes = await app.request(
      `http://localhost/api/mits/${encodeURIComponent(created.id)}`,
      {
        method: 'DELETE',
        headers: { Cookie: cookie }
      },
      env
    );
    expect(delRes.status).toBe(200);
    const deletedBody = (await delRes.json()) as {
      ok: boolean;
      deletedTask: boolean;
      deletedMit: { id: string; title: string } | null;
    };
    expect(deletedBody.deletedTask).toBe(true);
    expect(deletedBody.deletedMit?.title).toBe('MIT tự tạo việc');

    const orphan = await env.DB.prepare(`SELECT id FROM tasks WHERE id = ?`)
      .bind(created.taskId)
      .first<{ id: string }>();
    expect(orphan).toBeNull();

    // 2. Pre-existing task linked to MIT -> preserved when MIT is deleted
    const taskRes = await app.request(
      'http://localhost/api/tasks',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ title: 'Việc sẵn có trong Hộp thư' })
      },
      env
    );
    const existingTask = ((await taskRes.json()) as { task: { id: string } }).task;

    const linkedMitRes = await app.request(
      'http://localhost/api/mits',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({
          slot: 2,
          title: 'Việc sẵn có trong Hộp thư',
          dateVn: '2026-12-10',
          taskId: existingTask.id
        })
      },
      env
    );
    const linkedMit = (await linkedMitRes.json()) as { id: string };

    const delLinkedRes = await app.request(
      `http://localhost/api/mits/${encodeURIComponent(linkedMit.id)}`,
      {
        method: 'DELETE',
        headers: { Cookie: cookie }
      },
      env
    );
    const delLinkedBody = (await delLinkedRes.json()) as { deletedTask: boolean };
    expect(delLinkedBody.deletedTask).toBe(false);

    const stillExists = await env.DB.prepare(`SELECT id FROM tasks WHERE id = ?`)
      .bind(existingTask.id)
      .first<{ id: string }>();
    expect(stillExists?.id).toBe(existingTask.id);
  });

  it('Wave 1: attributes late-night review at 00:30 VN to previous day, and 04:05 VN to current day', () => {
    // 2026-12-11 00:30 VN = 2026-12-10T17:30:00Z
    const at0030Vn = new Date('2026-12-10T17:30:00.000Z');
    expect(getEffectiveReviewDateVn(at0030Vn)).toBe('2026-12-10');

    // 2026-12-11 03:59 VN = 2026-12-10T20:59:00Z
    const at0359Vn = new Date('2026-12-10T20:59:00.000Z');
    expect(getEffectiveReviewDateVn(at0359Vn)).toBe('2026-12-10');

    // 2026-12-11 04:05 VN = 2026-12-10T21:05:00Z
    const at0405Vn = new Date('2026-12-10T21:05:00.000Z');
    expect(getEffectiveReviewDateVn(at0405Vn)).toBe('2026-12-11');

    expect(formatDdMmVn('2026-12-10')).toBe('10/12');
  });

  it('Wave 1: shifting event start time preserves duration across normal and overnight boundaries', () => {
    // 09:00 -> 10:30 (90m), change start to 14:00 -> end becomes 15:30
    expect(shiftEndTimePreservingDuration('09:00', '10:30', '14:00')).toBe('15:30');
    // 22:00 -> 23:30 (90m), change start to 23:30 -> end becomes 01:00 (next day)
    expect(shiftEndTimePreservingDuration('22:00', '23:30', '23:30')).toBe('01:00');
    // Overnight 23:00 -> 00:30 (90m), change start to 20:00 -> end becomes 21:30
    expect(shiftEndTimePreservingDuration('23:00', '00:30', '20:00')).toBe('21:30');
  });

  it('Wave 1: wardrobe seed-demo returns explicit count property', async () => {
    const res = await app.request(
      'http://localhost/api/wardrobe/seed-demo',
      {
        method: 'POST',
        headers: { Cookie: cookie }
      },
      env
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; count: number; seeded: number };
    expect(body.ok).toBe(true);
    expect(body.count).toBe(10);
    expect(body.seeded).toBe(10);
  });

  it('Wave 1: post-Day-90 pure logic marks roadmap completed and calendar week grid stays tickable', () => {
    expect(isInPlan('2027-03-07')).toBe(true);
    expect(isAfterPlan('2027-03-07')).toBe(false);
    expect(planStatus('2027-03-07')).toBe('active');

    expect(isInPlan('2027-03-08')).toBe(false);
    expect(isAfterPlan('2027-03-08')).toBe(true);
    expect(planStatus('2027-03-08')).toBe('completed');

    const weekAfter = calWeekDays('2027-03-10');
    expect(weekAfter).toHaveLength(7);
    expect(weekAfter[0]).toBe('2027-03-08');
    expect(weekAfter[6]).toBe('2027-03-14');
  });

  it('Wave 2: never fabricates audience pain questions when YOUTUBE_API_KEY is absent and never fakes Agentic badge', async () => {
    // Add a YouTube channel
    await env.DB.prepare(
      `INSERT OR REPLACE INTO youtube_channels (id, channel_id, channel_title, niche_tag, created_at)
       VALUES ('yt-test-1', 'UC1234567890123456789012', 'Kênh Tech Thật', 'tech', ?)`
    )
      .bind(new Date().toISOString())
      .run();

    const sampleAtom = `<?xml version="1.0" encoding="UTF-8"?>
      <feed xmlns:yt="http://www.youtube.com/xml/schemas/2015">
        <entry>
          <yt:videoId>dQw4w9WgXcQ</yt:videoId>
          <title>Review bàn phím cơ 2026</title>
          <link rel="alternate" href="https://www.youtube.com/watch?v=dQw4w9WgXcQ" />
          <published>2026-12-10T01:00:00Z</published>
        </entry>
      </feed>`;

    const origFetch = globalThis.fetch;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('youtube.com/feeds/videos.xml')) {
        return new Response(sampleAtom, {
          status: 200,
          headers: { 'Content-Type': 'application/atom+xml' }
        });
      }
      return origFetch(input);
    });

    const syncRes = await syncYoutubeRssSignals(env);
    expect(syncRes.syncedVideos).toBeGreaterThanOrEqual(1);

    const savedRow = await env.DB.prepare(
      `SELECT video_id, pain_question FROM youtube_pain_signals WHERE video_id = 'dQw4w9WgXcQ'`
    ).first<{ video_id: string; pain_question: string | null }>();
    expect(savedRow?.video_id).toBe('dQw4w9WgXcQ');
    // Must be NULL (no fabricated "Khán giả quan tâm: ...") when YOUTUBE_API_KEY is missing!
    expect(savedRow?.pain_question).toBeNull();

    vi.restoreAllMocks();

    // Without GEMINI_API_KEY, hook analysis must set usedAgenticMode: false and isSample: true
    const prompt = buildSanitizedYoutubeHookPrompt({
      videoTitle: 'Video dài 15 phút test',
      dna: { ...DEFAULT_PROFILE_DNA, updatedAt: new Date().toISOString() }
    });
    const fallbackAnalysis = await analyzeYoutubeVideoHooks(
      env,
      prompt,
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      15,
      'Video dài 15 phút test',
      DEFAULT_PROFILE_DNA.aiModels.deepModel
    );
    expect(fallbackAnalysis.usedAgenticMode).toBe(false);
    expect(fallbackAnalysis.isSample).toBe(true);
  });

  it('Wave 3: resolves weather coordinates and climate rules per city (Da Nang vs TP.HCM without cold snap)', async () => {
    const dn = getCityWeatherCoords('danang');
    const hcm = getCityWeatherCoords('hcm');
    expect(dn.latitude).toBeCloseTo(16.0544, 3);
    expect(hcm.latitude).toBeCloseTo(10.7769, 3);
    expect(buildOpenMeteoUrlForCity('hcm')).toContain(`latitude=${hcm.latitude}`);
    expect(buildOpenMeteoUrlForCity('hcm')).toContain(`longitude=${hcm.longitude}`);

    const mildDecWeather: WeatherSnapshot = {
      tempCurrentC: 28,
      tempMinC: 24,
      tempMaxC: 31,
      apparentTempC: 30,
      humidityPct: 70,
      maxRainProbPct: 10,
      precipSumMm: 0,
      uvIndexMax: 7.5,
      peakRainHours: [],
      hourlySample: [],
      source: 'open_meteo_live',
      fetchedAt: new Date().toISOString()
    };

    // December: Da Nang triggers cool_humid season, while TP.HCM stays dry_warm (no winter cold snap!)
    expect(classifyDaNangClimate(mildDecWeather, 12, 'danang').mode).toBe('cool_humid');
    expect(classifyDaNangClimate(mildDecWeather, 12, 'hcm').mode).toBe('dry_warm');

    // Update Profile DNA to TP.HCM -> briefing reflects TP.HCM
    const putDnaRes = await app.request(
      'http://localhost/api/profile-dna',
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({
          ...DEFAULT_PROFILE_DNA,
          climatePrefs: {
            ...DEFAULT_PROFILE_DNA.climatePrefs,
            city: 'hcm'
          }
        })
      },
      env
    );
    expect(putDnaRes.status).toBe(200);

    // Use simulated preset so test is offline-deterministic
    await app.request(
      'http://localhost/api/simulation/weather',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ preset: 'dry_warm_mar' })
      },
      env
    );

    const briefRes = await app.request(
      'http://localhost/api/briefing/today',
      { headers: { Cookie: cookie } },
      env
    );
    expect(briefRes.status).toBe(200);
    const brief = (await briefRes.json()) as TodayBriefingResponse;
    expect(brief.city).toBe('hcm');
    expect(brief.cityName).toBe('TP.HCM');
    expect(brief.briefingHeadline).toContain('TP.HCM');

    // Wardrobe tagging AI prompt also reflects active city (never hardcodes Da Nang for TP.HCM)
    const hcmTagPrompt = buildSanitizedWardrobeTagPrompt('Áo polo', 'hcm');
    expect(hcmTagPrompt.systemInstruction).toContain('TP.HCM');
    expect(hcmTagPrompt.systemInstruction).not.toContain('Đà Nẵng');
  });

  it('Wave 4: wearing an outfit locks washable clothes but NEVER locks shoes/accessories, supports undo, and supports PATCH editing', async () => {
    // Seeded closet already exists from earlier test; verify wearing top + shoes
    const wearRes = await app.request(
      'http://localhost/api/wardrobe/wear',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({
          itemIds: ['seed-top-polo-navy', 'seed-shoes-sneaker-white'],
          source: 'deterministic_fallback'
        })
      },
      env
    );
    expect(wearRes.status).toBe(200);
    const wearBody = (await wearRes.json()) as {
      ok: boolean;
      wearLogId: string;
      washedCount: number;
    };
    expect(wearBody.wearLogId).toBeTruthy();
    expect(wearBody.washedCount).toBe(1);

    const topAfter = await env.DB.prepare(
      `SELECT wear_count, wash_until_date_vn FROM wardrobe_items WHERE id = 'seed-top-polo-navy'`
    ).first<{ wear_count: number; wash_until_date_vn: string | null }>();
    const shoesAfter = await env.DB.prepare(
      `SELECT wear_count, wash_until_date_vn FROM wardrobe_items WHERE id = 'seed-shoes-sneaker-white'`
    ).first<{ wear_count: number; wash_until_date_vn: string | null }>();

    expect(topAfter?.wear_count).toBe(1);
    expect(topAfter?.wash_until_date_vn).toBeTruthy();
    expect(shoesAfter?.wear_count).toBe(1);
    expect(shoesAfter?.wash_until_date_vn).toBeNull();

    // Undo wear decrements wear_count and unlocks wash
    const undoRes = await app.request(
      `http://localhost/api/wardrobe/wear/${encodeURIComponent(wearBody.wearLogId)}`,
      {
        method: 'DELETE',
        headers: { Cookie: cookie }
      },
      env
    );
    expect(undoRes.status).toBe(200);

    const topReverted = await env.DB.prepare(
      `SELECT wear_count, wash_until_date_vn FROM wardrobe_items WHERE id = 'seed-top-polo-navy'`
    ).first<{ wear_count: number; wash_until_date_vn: string | null }>();
    expect(topReverted?.wear_count).toBe(0);
    expect(topReverted?.wash_until_date_vn).toBeNull();

    // Edit wardrobe item name and category via PATCH /api/wardrobe/items/:id
    const patchRes = await app.request(
      'http://localhost/api/wardrobe/items/seed-top-polo-navy',
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({
          name: 'Áo Polo Thể Thao Navy (Đã sửa)',
          category: 'top',
          waterSafe: true
        })
      },
      env
    );
    expect(patchRes.status).toBe(200);
    const patched = await env.DB.prepare(
      `SELECT name FROM wardrobe_items WHERE id = 'seed-top-polo-navy'`
    ).first<{ name: string }>();
    expect(patched?.name).toBe('Áo Polo Thể Thao Navy (Đã sửa)');
  });

  it('Wave 5: accent-insensitive Vietnamese search matches accented and unaccented queries identically', () => {
    expect(normalizeVietnameseSearch('tạo việc')).toBe('tao viec');
    expect(normalizeVietnameseSearch('Đưa món vào Kho làm nguội')).toBe('dua mon vao kho lam nguoi');
    expect(normalizeVietnameseSearch('Lịch trình')).toBe('lich trinh');
  });

  it('Audit P0-1: POST /api/cooling/:id/credit-fund atomically credits tracker_docs once and rejects duplicates with 409', async () => {
    const createRes = await app.request(
      'http://localhost/api/cooling',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({
          title: 'Bàn phím cơ test cộng quỹ',
          category: 'tech',
          priceVnd: 450_000,
          isPlannedNeed: false
        })
      },
      env
    );
    expect(createRes.status).toBe(200);
    const { id } = (await createRes.json()) as { id: string };

    // Resolve as dropped_saved
    const resolveRes = await app.request(
      `http://localhost/api/cooling/${encodeURIComponent(id)}/resolve`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ action: 'drop_save_money' })
      },
      env
    );
    expect(resolveRes.status).toBe(200);

    const todayVn = getVnDateParts().dateVn;
    const beforeDoc = await env.DB.prepare(`SELECT data_json FROM tracker_docs WHERE id = ?`)
      .bind(`d-${todayVn}`)
      .first<{ data_json: string }>();
    const moneyBefore = beforeDoc ? Number((JSON.parse(beforeDoc.data_json) as { money?: number }).money ?? 0) : 0;

    // First credit succeeds
    const credit1 = await app.request(
      `http://localhost/api/cooling/${encodeURIComponent(id)}/credit-fund`,
      {
        method: 'POST',
        headers: { Cookie: cookie }
      },
      env
    );
    expect(credit1.status).toBe(200);
    const credit1Body = (await credit1.json()) as {
      ok: boolean;
      creditedAmountVnd: number;
      creditedToFundAt: string;
      nextMoneyVnd: number;
    };
    expect(credit1Body.creditedAmountVnd).toBe(450_000);
    expect(credit1Body.creditedToFundAt).toBeTruthy();
    expect(credit1Body.nextMoneyVnd).toBe(moneyBefore + 450_000);

    // Overview persists creditedToFundAt across reloads
    const overviewRes = await app.request(
      'http://localhost/api/protection/overview',
      { headers: { Cookie: cookie } },
      env
    );
    const overview = (await overviewRes.json()) as {
      cooling: { items: Array<{ id: string; creditedToFundAt: string | null }> };
    };
    expect(overview.cooling.items.find((i) => i.id === id)?.creditedToFundAt).toBeTruthy();

    // Second credit returns 409 and MUST NOT double-add money
    const credit2 = await app.request(
      `http://localhost/api/cooling/${encodeURIComponent(id)}/credit-fund`,
      {
        method: 'POST',
        headers: { Cookie: cookie }
      },
      env
    );
    expect(credit2.status).toBe(409);

    const afterDoc = await env.DB.prepare(`SELECT data_json FROM tracker_docs WHERE id = ?`)
      .bind(`d-${todayVn}`)
      .first<{ data_json: string }>();
    const moneyAfter = afterDoc ? Number((JSON.parse(afterDoc.data_json) as { money?: number }).money ?? 0) : 0;
    expect(moneyAfter).toBe(moneyBefore + 450_000);
  });

  it('Audit P0-2: deleting MIT preserves scheduled/edited auto-tasks and same-day standalone linked tasks', async () => {
    // (a) Auto-created task that user edited with notes/schedule must NOT be deleted
    const mitRes = await app.request(
      'http://localhost/api/mits',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({
          slot: 1,
          title: 'MIT đã xếp lịch',
          dateVn: '2026-12-11',
          autoCreateTask: true
        })
      },
      env
    );
    const mit = (await mitRes.json()) as { id: string; taskId: string };
    expect(mit.taskId).toMatch(/^task-mit-/);

    await app.request(
      `http://localhost/api/tasks/${encodeURIComponent(mit.taskId)}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({
          scheduledStart: '2026-12-11T09:00',
          scheduledEnd: '2026-12-11T10:30',
          notes: 'Ghi chú quan trọng không được mất'
        })
      },
      env
    );

    const delEditedRes = await app.request(
      `http://localhost/api/mits/${encodeURIComponent(mit.id)}`,
      { method: 'DELETE', headers: { Cookie: cookie } },
      env
    );
    const delEditedBody = (await delEditedRes.json()) as { deletedTask: boolean };
    expect(delEditedBody.deletedTask).toBe(false);

    const editedTaskRow = await env.DB.prepare(`SELECT id, notes FROM tasks WHERE id = ?`)
      .bind(mit.taskId)
      .first<{ id: string; notes: string }>();
    expect(editedTaskRow?.notes).toBe('Ghi chú quan trọng không được mất');

    // (b) Standalone task with dueDateVn === MIT date linked via taskId must NOT be deleted
    const sameDayTaskRes = await app.request(
      'http://localhost/api/tasks',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ title: 'Việc tự tạo cùng ngày', dueDateVn: '2026-12-11' })
      },
      env
    );
    const sameDayTask = ((await sameDayTaskRes.json()) as { task: { id: string } }).task;

    const linkedMitRes = await app.request(
      'http://localhost/api/mits',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({
          slot: 2,
          title: 'Việc tự tạo cùng ngày',
          dateVn: '2026-12-11',
          taskId: sameDayTask.id
        })
      },
      env
    );
    const linkedMit = (await linkedMitRes.json()) as { id: string };

    const delStandaloneRes = await app.request(
      `http://localhost/api/mits/${encodeURIComponent(linkedMit.id)}`,
      { method: 'DELETE', headers: { Cookie: cookie } },
      env
    );
    expect(((await delStandaloneRes.json()) as { deletedTask: boolean }).deletedTask).toBe(false);

    const standaloneStillThere = await env.DB.prepare(`SELECT id FROM tasks WHERE id = ?`)
      .bind(sameDayTask.id)
      .first<{ id: string }>();
    expect(standaloneStillThere?.id).toBe(sameDayTask.id);
  });

  it('Audit P0-3: wardrobe wear deduplicates itemIds and undo restores prior last_worn_date_vn & active wash lock', async () => {
    const todayVn = getVnDateParts().dateVn;
    const yesterdayVn = addDaysVn(todayVn, -1);
    const itemId = 'seed-bottom-chino-grey';

    // Simulate item was already worn yesterday (still within 3-day wash lock)
    await env.DB.prepare(
      `INSERT INTO outfit_wear_logs (id, date_vn, item_ids_json, climate_mode, source, created_at)
       VALUES ('wear-prev-day', ?, ?, 'dry_warm', 'manual', ?)`
    )
      .bind(yesterdayVn, JSON.stringify([itemId]), new Date(Date.now() - 86_400_000).toISOString())
      .run();
    await env.DB.prepare(
      `UPDATE wardrobe_items SET wear_count = 1, last_worn_date_vn = ?, wash_until_date_vn = ? WHERE id = ?`
    )
      .bind(yesterdayVn, addDaysVn(yesterdayVn, 3), itemId)
      .run();

    // Wear today with duplicate itemIds -> must count only once
    const wearRes = await app.request(
      'http://localhost/api/wardrobe/wear',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({
          itemIds: [itemId, itemId],
          source: 'manual'
        })
      },
      env
    );
    expect(wearRes.status).toBe(200);
    const wearBody = (await wearRes.json()) as { wearLogId: string; washedCount: number };
    expect(wearBody.washedCount).toBe(1);

    const afterWear = await env.DB.prepare(
      `SELECT wear_count, last_worn_date_vn, wash_until_date_vn FROM wardrobe_items WHERE id = ?`
    )
      .bind(itemId)
      .first<{ wear_count: number; last_worn_date_vn: string | null; wash_until_date_vn: string | null }>();
    expect(afterWear?.wear_count).toBe(2);
    expect(afterWear?.last_worn_date_vn).toBe(todayVn);

    // Undo today's wear -> restores yesterday's last_worn_date_vn and yesterday's still-active wash lock
    const undoRes = await app.request(
      `http://localhost/api/wardrobe/wear/${encodeURIComponent(wearBody.wearLogId)}`,
      { method: 'DELETE', headers: { Cookie: cookie } },
      env
    );
    expect(undoRes.status).toBe(200);

    const afterUndo = await env.DB.prepare(
      `SELECT wear_count, last_worn_date_vn, wash_until_date_vn FROM wardrobe_items WHERE id = ?`
    )
      .bind(itemId)
      .first<{ wear_count: number; last_worn_date_vn: string | null; wash_until_date_vn: string | null }>();
    expect(afterUndo?.wear_count).toBe(1);
    expect(afterUndo?.last_worn_date_vn).toBe(yesterdayVn);
    expect(afterUndo?.wash_until_date_vn).toBe(addDaysVn(yesterdayVn, 3));
  });

  it('Audit P1-2 & P1-4: singleton TodayVnStore notifies once on dirty rollover & reanchorScheduleToDate preserves overnight span', () => {
    let clockDate = '2026-12-10';
    let dirty = true;
    const notifications: Array<{ msg: string; id?: string; onClick?: () => void }> = [];
    const store = createTodayVnStore({
      getDateVn: () => clockDate,
      isDirty: () => dirty,
      onNotify: (msg, opts) => {
        notifications.push({ msg, id: opts?.id, onClick: opts?.action?.onClick });
      }
    });

    let sub1Calls = 0;
    let sub2Calls = 0;
    const unsub1 = store.subscribe(() => {
      sub1Calls++;
    });
    const unsub2 = store.subscribe(() => {
      sub2Calls++;
    });
    expect(store.getListenerCount()).toBe(2);

    // Midnight passes while form is dirty -> notifies once, neither subscriber updates yet
    clockDate = '2026-12-11';
    store.checkRollover();
    store.checkRollover();
    expect(store.getSnapshot()).toBe('2026-12-10');
    expect(notifications).toHaveLength(1);
    expect(notifications[0].id).toBe('vn-day-rollover');
    expect(sub1Calls).toBe(0);
    expect(sub2Calls).toBe(0);

    // Clicking the single toast CTA updates ALL subscribers atomically
    notifications[0].onClick?.();
    expect(store.getSnapshot()).toBe('2026-12-11');
    expect(sub1Calls).toBe(1);
    expect(sub2Calls).toBe(1);

    // Clean rollover next midnight auto-updates
    dirty = false;
    clockDate = '2026-12-12';
    store.checkRollover();
    expect(store.getSnapshot()).toBe('2026-12-12');

    unsub1();
    unsub2();
    expect(store.getListenerCount()).toBe(0);

    // Re-anchoring schedule preserves daytime & overnight offsets
    expect(
      reanchorScheduleToDate('2026-12-10T09:00', '2026-12-10T10:30', '2026-12-15')
    ).toEqual({
      scheduledStart: '2026-12-15T09:00',
      scheduledEnd: '2026-12-15T10:30'
    });
    expect(
      reanchorScheduleToDate('2026-12-10T23:30', '2026-12-11T00:30', '2026-12-15')
    ).toEqual({
      scheduledStart: '2026-12-15T23:30',
      scheduledEnd: '2026-12-16T00:30'
    });

    // Nhãn độ ưu tiên bằng tiếng Việt tự nhiên, không dùng P1/P2/P3 ngược thói quen
    expect(formatTaskPriorityLabel(0)).toBe('Thường');
    expect(formatTaskPriorityLabel(1)).toBe('Trung bình');
    expect(formatTaskPriorityLabel(2)).toBe('Cao');
    expect(formatTaskPriorityLabel(3)).toBe('Gấp');
  });

  it('Group 2.3: Savings fund withdrawals deduct spent cash from total and unlock next fund when goal is spent', async () => {
    const baseState = buildTrackerStateFromDocs({
      prefs: {
        grab: [{ from: '2000-01-01', days: [0, 2, 3, 6] }],
        start: 10_000_000,
        targets: { sg: 15_000_000, pc: 25_000_000, moto: 45_000_000 },
        withdrawals: [
          {
            id: 'wd-sg-1',
            date: '2026-12-10',
            amount: 15_000_000,
            fundId: 'sg',
            note: 'Đặt cọc trọ & vé vào Sài Gòn'
          }
        ]
      },
      'd-2026-12-09': { money: 10_000_000 }
    });

    const summary = computeFundsState(baseState);
    // Gross = 20M, withdrawn = 15M -> net cash remaining MUST be 5M (spent cash never counted in total!)
    expect(summary.gross).toBe(20_000_000);
    expect(summary.withdrawn).toBe(15_000_000);
    expect(summary.total).toBe(5_000_000);
    // Saigon fund was spent in full, so remaining 5M cash flows to PC fund
    expect(summary.funds[0]).toMatchObject({ id: 'sg', tg: 15_000_000, got: 0, spent: 15_000_000 });
    expect(summary.funds[1]).toMatchObject({ id: 'pc', tg: 25_000_000, got: 5_000_000, spent: 0 });
    expect(summary.current?.id).toBe('pc');
    expect(summary.funds.reduce((s, f) => s + f.got, 0) + summary.leftover).toBe(summary.total);

    // General withdrawal (no fundId) deducts directly from active fund cash
    const generalWithdrawState = buildTrackerStateFromDocs({
      prefs: {
        grab: [{ from: '2000-01-01', days: [0, 2, 3, 6] }],
        start: 10_000_000,
        targets: { sg: 15_000_000, pc: 25_000_000, moto: 0 },
        withdrawals: [
          { id: 'wd-gen-1', date: '2026-12-10', amount: 3_000_000, note: 'Sửa xe đột xuất' }
        ]
      }
    });
    const genSummary = computeFundsState(generalWithdrawState);
    expect(genSummary.total).toBe(7_000_000);
    expect(genSummary.funds[0]).toMatchObject({ id: 'sg', got: 7_000_000, spent: 0 });

    // API persistence via PUT /api/tracker/docs/prefs
    const putRes = await app.request(
      'http://localhost/api/tracker/docs/prefs',
      {
        method: 'PUT',
        headers: authHeaders({ 'content-type': 'application/json' }),
        body: JSON.stringify({
          grab: [{ from: '2000-01-01', days: [0, 2, 3, 6] }],
          start: 10_000_000,
          targets: { sg: 15_000_000, pc: 25_000_000, moto: 45_000_000 },
          withdrawals: [
            { id: 'wd-api-1', date: '2026-12-10', amount: 2_500_000, fundId: 'sg', note: 'Cọc phòng' }
          ]
        })
      },
      env
    );
    expect(putRes.status).toBe(200);
  });

  it('Group 2.2: Archived habits stay queryable via includeArchived=1 and restore cleanly via PATCH archivedAt=null', async () => {
    const createRes = await app.request(
      'http://localhost/api/habits',
      {
        method: 'POST',
        headers: authHeaders({ 'content-type': 'application/json' }),
        body: JSON.stringify({ name: 'Giãn cơ buổi sáng', color: 'sage', targetPerWeek: 5 })
      },
      env
    );
    expect(createRes.status).toBe(201);
    const { id: habitId } = (await createRes.json()) as { id: string };

    // Archive
    const archiveRes = await app.request(
      `http://localhost/api/habits/${habitId}`,
      { method: 'DELETE', headers: authHeaders() },
      env
    );
    expect(archiveRes.status).toBe(200);

    const activeRes = await app.request('http://localhost/api/habits', { headers: authHeaders() }, env);
    const activeBody = (await activeRes.json()) as { habits: Array<{ id: string }> };
    expect(activeBody.habits.some((h) => h.id === habitId)).toBe(false);

    const allRes = await app.request(
      'http://localhost/api/habits?includeArchived=1',
      { headers: authHeaders() },
      env
    );
    const allBody = (await allRes.json()) as { habits: Array<{ id: string; archivedAt: string | null }> };
    const archivedItem = allBody.habits.find((h) => h.id === habitId);
    expect(archivedItem).toBeTruthy();
    expect(archivedItem?.archivedAt).toBeTruthy();

    // Restore
    const restoreRes = await app.request(
      `http://localhost/api/habits/${habitId}`,
      {
        method: 'PATCH',
        headers: authHeaders({ 'content-type': 'application/json' }),
        body: JSON.stringify({ archivedAt: null })
      },
      env
    );
    expect(restoreRes.status).toBe(200);

    const afterRestoreRes = await app.request('http://localhost/api/habits', { headers: authHeaders() }, env);
    const afterRestoreBody = (await afterRestoreRes.json()) as { habits: Array<{ id: string; archivedAt: string | null }> };
    const restored = afterRestoreBody.habits.find((h) => h.id === habitId);
    expect(restored).toBeTruthy();
    expect(restored?.archivedAt).toBeNull();
  });

  it('Group 2.4b: Weekly recurring events expand across calendar range, skip single occurrences, and surface on Morning Briefing', async () => {
    // Pure expansion test (overnight Mon/Wed/Fri 23:30 -> 00:30 (+1), skipping Wed 2026-12-09)
    expect(formatRecurrenceSummary([1, 3, 5])).toBe('Hằng tuần · T2, T4, T6');
    const expanded = expandPlannerEventInRange(
      {
        id: 'ev-pure-rec',
        title: 'Stream đêm',
        notes: '',
        startAt: '2026-12-07T23:30',
        endAt: '2026-12-08T00:30',
        allDay: false,
        color: 'plum',
        locationMode: 'indoor',
        formality: 'casual',
        category: 'general',
        recurrenceDays: [1, 3, 5],
        recurrenceUntil: '2026-12-13',
        recurrenceExdates: ['2026-12-09'],
        createdAt: '',
        updatedAt: ''
      },
      '2026-12-07',
      '2026-12-13'
    );
    expect(expanded.map((o) => o.occurrenceDateVn)).toEqual(['2026-12-07', '2026-12-11']);
    expect(expanded[0].startAt).toBe('2026-12-07T23:30');
    expect(expanded[0].endAt).toBe('2026-12-08T00:30');

    // End-to-end API + Morning Briefing integration test
    const createRes = await app.request(
      'http://localhost/api/events',
      {
        method: 'POST',
        headers: authHeaders({ 'content-type': 'application/json' }),
        body: JSON.stringify({
          title: 'Tập gym lặp tuần',
          notes: 'Đẩy vai + lưng',
          startAt: '2026-12-07T16:30',
          endAt: '2026-12-07T18:00',
          allDay: false,
          color: 'sage',
          locationMode: 'indoor',
          formality: 'sporty',
          category: 'workout',
          recurrenceDays: [1, 3, 5],
          recurrenceUntil: '2026-12-20'
        })
      },
      env
    );
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as { id: string };

    // Range 2026-12-07..2026-12-13 (Mon..Sun) must contain 3 occurrences: Mon 07, Wed 09, Fri 11
    const calRes = await app.request(
      'http://localhost/api/calendar?from=2026-12-07&to=2026-12-13',
      { headers: authHeaders() },
      env
    );
    expect(calRes.status).toBe(200);
    const calBody = (await calRes.json()) as {
      items: Array<{ id: string; masterEventId?: string; occurrenceDateVn?: string; isRecurring?: boolean }>;
    };
    const gymItems = calBody.items.filter((it) => it.masterEventId === created.id);
    expect(gymItems.map((it) => it.occurrenceDateVn)).toEqual(['2026-12-07', '2026-12-09', '2026-12-11']);
    expect(gymItems.every((it) => it.isRecurring === true)).toBe(true);

    // Skip ONLY Wednesday 2026-12-09
    const skipRes = await app.request(
      `http://localhost/api/events/${created.id}?occurrenceDate=2026-12-09`,
      { method: 'DELETE', headers: authHeaders() },
      env
    );
    expect(skipRes.status).toBe(200);

    const calAfterSkip = await app.request(
      'http://localhost/api/calendar?from=2026-12-07&to=2026-12-13',
      { headers: authHeaders() },
      env
    );
    const calAfterSkipBody = (await calAfterSkip.json()) as {
      items: Array<{ masterEventId?: string; occurrenceDateVn?: string }>;
    };
    expect(
      calAfterSkipBody.items
        .filter((it) => it.masterEventId === created.id)
        .map((it) => it.occurrenceDateVn)
    ).toEqual(['2026-12-07', '2026-12-11']);

    // Morning Briefing on todayVn MUST include an active recurring event matching today's weekday
    const { dateVn: liveTodayVn, dayOfWeek: liveTodayDow } = getVnDateParts();
    const todaySeriesRes = await app.request(
      'http://localhost/api/events',
      {
        method: 'POST',
        headers: authHeaders({ 'content-type': 'application/json' }),
        body: JSON.stringify({
          title: 'Stream lặp hôm nay',
          notes: '',
          startAt: `${addDaysVn(liveTodayVn, -7)}T20:00`,
          endAt: `${addDaysVn(liveTodayVn, -7)}T22:00`,
          allDay: false,
          color: 'plum',
          locationMode: 'indoor',
          formality: 'casual',
          category: 'general',
          recurrenceDays: [liveTodayDow]
        })
      },
      env
    );
    expect(todaySeriesRes.status).toBe(201);
    const todaySeries = (await todaySeriesRes.json()) as { id: string };

    const briefingRes = await app.request(
      'http://localhost/api/briefing/today',
      { headers: authHeaders() },
      env
    );
    expect(briefingRes.status).toBe(200);
    const briefing = (await briefingRes.json()) as TodayBriefingResponse;
    expect(
      briefing.calendarEvents.some(
        (ev) => ev.privateTitle === 'Stream lặp hôm nay' && ev.timeSlot === '20:00-22:00'
      )
    ).toBe(true);

    // Delete both recurring series
    const delSeriesRes = await app.request(
      `http://localhost/api/events/${created.id}`,
      { method: 'DELETE', headers: authHeaders() },
      env
    );
    expect(delSeriesRes.status).toBe(200);
    const delTodaySeriesRes = await app.request(
      `http://localhost/api/events/${todaySeries.id}`,
      { method: 'DELETE', headers: authHeaders() },
      env
    );
    expect(delTodaySeriesRes.status).toBe(200);
  });

  it('Group 3.1: Custom 90-day roadmap start date and backbone goal recompute weeks dynamically and persist via prefs', async () => {
    // Cycle 2 starting Monday 2027-03-08 -> 90 days ends Saturday 2027-06-05 (13 weeks, offset=0)
    const cycle2Start = '2027-03-08';
    expect(roadmapEndVn(cycle2Start)).toBe('2027-06-05');
    expect(planWeeksCount(cycle2Start)).toBe(13);
    expect(isInPlan('2027-03-08', cycle2Start)).toBe(true);
    expect(weekOfPlanDay('2027-03-08', cycle2Start)).toBe(1);
    expect(weekSlots(1, cycle2Start)[0]).toBe('2027-03-08'); // Starts cleanly on Monday slot 0
    expect(isInPlan('2027-06-05', cycle2Start)).toBe(true);
    expect(isAfterPlan('2027-06-06', cycle2Start)).toBe(true);

    // Cycle starting Sunday 2027-03-14 -> offset=6 -> spans 14 calendar columns
    expect(planWeeksCount('2027-03-14')).toBe(14);
    expect(weekSlots(1, '2027-03-14')).toEqual([
      null,
      null,
      null,
      null,
      null,
      null,
      '2027-03-14'
    ]);

    const customState = buildTrackerStateFromDocs({
      prefs: {
        grab: [{ from: '2000-01-01', days: [0, 2, 3, 6] }],
        start: 0,
        targets: { sg: 0, pc: 0, moto: 0 },
        roadmapStartVn: cycle2Start,
        backboneGoal: 'Chu kỳ 2: thăng cấp backend & đạt 10k sub.'
      }
    });
    expect(getRoadmapStartVn(customState)).toBe(cycle2Start);
    expect(getRoadmapBackbone(customState)).toBe('Chu kỳ 2: thăng cấp backend & đạt 10k sub.');

    // Persist through PUT /api/tracker/docs/prefs
    const putRes = await app.request(
      'http://localhost/api/tracker/docs/prefs',
      {
        method: 'PUT',
        headers: authHeaders({ 'content-type': 'application/json' }),
        body: JSON.stringify({
          grab: [{ from: '2000-01-01', days: [0, 2, 3, 6] }],
          start: 0,
          targets: { sg: 15_000_000, pc: 25_000_000, moto: 45_000_000 },
          roadmapStartVn: cycle2Start,
          backboneGoal: 'Chu kỳ 2: thăng cấp backend & đạt 10k sub.'
        })
      },
      env
    );
    expect(putRes.status).toBe(200);
  });

  it('Đợt 3 UX Polish: supports PATCH editing for Cooling Vault, Maintenance, Game Watchlist, Social Posts & POST unified Stream downloads', async () => {
    // 1. Cooling Vault create + PATCH edit (recomputes coolingDays)
    const createCoolRes = await app.request(
      'http://localhost/api/cooling',
      {
        method: 'POST',
        headers: authHeaders({ 'content-type': 'application/json' }),
        body: JSON.stringify({
          title: 'Tai nghe kiểm âm',
          category: 'tech',
          priceVnd: 400_000,
          isPlannedNeed: false
        })
      },
      env
    );
    expect(createCoolRes.status).toBe(200);
    const createdCool = (await createCoolRes.json()) as { id: string; coolingDays: number };
    expect(createdCool.coolingDays).toBe(2);

    const patchCoolRes = await app.request(
      `http://localhost/api/cooling/${encodeURIComponent(createdCool.id)}`,
      {
        method: 'PATCH',
        headers: authHeaders({ 'content-type': 'application/json' }),
        body: JSON.stringify({
          title: 'Tai nghe kiểm âm Studio Pro',
          priceVnd: 1_500_000,
          notes: 'Đổi lên bản Pro'
        })
      },
      env
    );
    expect(patchCoolRes.status).toBe(200);
    const patchedCool = (await patchCoolRes.json()) as { ok: boolean; coolingDays: number };
    expect(patchedCool.ok).toBe(true);
    expect(patchedCool.coolingDays).toBe(7);

    // 2. Maintenance create + PATCH edit (recomputes nextDueDateVn)
    const createMaintRes = await app.request(
      'http://localhost/api/maintenance',
      {
        method: 'POST',
        headers: authHeaders({ 'content-type': 'application/json' }),
        body: JSON.stringify({
          name: 'Lọc gió xe máy',
          category: 'motorbike_car',
          intervalDays: 60,
          lastServicedDateVn: '2026-12-01'
        })
      },
      env
    );
    expect(createMaintRes.status).toBe(200);
    const createdMaint = (await createMaintRes.json()) as { id: string; nextDueDateVn: string };

    const patchMaintRes = await app.request(
      `http://localhost/api/maintenance/${encodeURIComponent(createdMaint.id)}`,
      {
        method: 'PATCH',
        headers: authHeaders({ 'content-type': 'application/json' }),
        body: JSON.stringify({
          name: 'Lọc gió & bugi xe máy',
          intervalDays: 90,
          lastServicedDateVn: '2026-12-01'
        })
      },
      env
    );
    expect(patchMaintRes.status).toBe(200);
    const patchedMaint = (await patchMaintRes.json()) as { ok: boolean; nextDueDateVn: string };
    expect(patchedMaint.nextDueDateVn).toBe('2027-03-01');

    // 3. Game Watchlist create + PATCH edit (updates title, appId, store_url, targetDiscountPct)
    const createGameRes = await app.request(
      'http://localhost/api/games',
      {
        method: 'POST',
        headers: authHeaders({ 'content-type': 'application/json' }),
        body: JSON.stringify({
          title: 'Elden Ring',
          steamAppId: '1245620',
          targetDiscountPct: 40
        })
      },
      env
    );
    expect(createGameRes.status).toBe(200);
    const createdGame = (await createGameRes.json()) as { id: string };

    const patchGameRes = await app.request(
      `http://localhost/api/games/${encodeURIComponent(createdGame.id)}`,
      {
        method: 'PATCH',
        headers: authHeaders({ 'content-type': 'application/json' }),
        body: JSON.stringify({
          title: 'Baldur’s Gate 3',
          steamAppId: '1086940',
          targetDiscountPct: 50
        })
      },
      env
    );
    expect(patchGameRes.status).toBe(200);
    const gamesListRes = await app.request(
      'http://localhost/api/games',
      { headers: authHeaders() },
      env
    );
    const gamesBody = (await gamesListRes.json()) as {
      games: Array<{ id: string; title: string; steamAppId: string | null; storeUrl: string | null; targetDiscountPct: number }>;
    };
    const updatedGame = gamesBody.games.find((g) => g.id === createdGame.id);
    expect(updatedGame?.title).toBe('Baldur’s Gate 3');
    expect(updatedGame?.steamAppId).toBe('1086940');
    expect(updatedGame?.storeUrl).toBe('https://store.steampowered.com/app/1086940');
    expect(updatedGame?.targetDiscountPct).toBe(50);

    // 4. Social post create + PATCH platform/title/tags edit
    const createPostRes = await app.request(
      'http://localhost/api/socials/posts',
      {
        method: 'POST',
        headers: authHeaders({ 'content-type': 'application/json' }),
        body: JSON.stringify({
          platform: 'youtube',
          title: 'Vlog Đà Nẵng bản nháp',
          status: 'drafting'
        })
      },
      env
    );
    expect(createPostRes.status).toBe(201);
    const createdPost = (await createPostRes.json()) as { post: { id: string } };

    const patchPostRes = await app.request(
      `http://localhost/api/socials/posts/${encodeURIComponent(createdPost.post.id)}`,
      {
        method: 'PATCH',
        headers: authHeaders({ 'content-type': 'application/json' }),
        body: JSON.stringify({
          platform: 'tiktok',
          title: 'Vlog Đà Nẵng bản chính thức',
          tags: ['danang', 'vlog']
        })
      },
      env
    );
    expect(patchPostRes.status).toBe(200);
    const patchedPost = (await patchPostRes.json()) as {
      post: { platform: string; title: string; tags: string[] };
    };
    expect(patchedPost.post.platform).toBe('tiktok');
    expect(patchedPost.post.title).toBe('Vlog Đà Nẵng bản chính thức');
    expect(patchedPost.post.tags).toEqual(['danang', 'vlog']);

    // 5. POST /api/stream/download/setup-bat with full unified draft (including unsaved overlay)
    const postBatRes = await app.request(
      'http://localhost/api/stream/download/setup-bat',
      {
        method: 'POST',
        headers: authHeaders({ 'content-type': 'application/json' }),
        body: JSON.stringify({
          activePlatform: 'youtube',
          encoder: 'nvenc',
          encoderQuality: 'balanced',
          scaleFilter: 'bicubic',
          overlayFps: 30,
          highPriority: true,
          resolution: '1080p',
          fps: 60,
          videoBitrateKbps: 6800,
          audioBitrateKbps: 160,
          customRtmpServer: '',
          micFilters: { rnnoise: true, noiseGate: true, compressor: true, limiter: true },
          scenes: { startingSoon: true, gameplayCam: true, justChatting: false, beRightBack: false },
          overlays: [
            {
              id: 'ov-unsaved',
              name: 'Unsaved Alert',
              kind: 'alert',
              url: 'https://streamelements.com/overlay/unsaved-test',
              width: 800,
              height: 450,
              enabled: true
            }
          ],
          notes: 'Test unified draft'
        })
      },
      env
    );
    expect(postBatRes.status).toBe(200);
    const batText = await postBatRes.text();
    const decodedPayloads = Array.from(
      batText.matchAll(/'([A-Za-z0-9+/=]{40,})'/g),
      (m) => Buffer.from(m[1], 'base64').toString('utf8')
    ).join('\n');
    expect(decodedPayloads).toContain('VBitrate=6800');
    expect(decodedPayloads).toContain('https://streamelements.com/overlay/unsaved-test');
  });

  it('Full-System Audit Bridges: Movies↔Picker mediaTypes, Cooling fundCredit, Socials↔Calendar 2-way sync, SavedLinks duplicate/restored list attach, Content delete & CV notes SQLite sync', async () => {
    // 1. Movies (saved_movies) ↔ Evening Picker (/api/entertainment/pick) with mediaTypes filter
    await app.request(
      'http://localhost/api/entertainment/backlog',
      {
        method: 'POST',
        headers: authHeaders({ 'content-type': 'application/json' }),
        body: JSON.stringify({
          title: 'Balatro Game Only',
          mediaType: 'game',
          durationBucket: '2h_plus',
          moodTag: 'engaging'
        })
      },
      env
    );

    const movieRes = await app.request(
      'http://localhost/api/movies',
      {
        method: 'POST',
        headers: authHeaders({ 'content-type': 'application/json' }),
        body: JSON.stringify({
          title: 'Dune Part Two IMAX',
          kind: 'movie',
          region: 'au_my',
          network: 'Rạp',
          watchStatus: 'want'
        })
      },
      env
    );
    expect(movieRes.status).toBe(201);

    const pickRes = await app.request(
      'http://localhost/api/entertainment/pick',
      {
        method: 'POST',
        headers: authHeaders({ 'content-type': 'application/json' }),
        body: JSON.stringify({
          durationBucket: '2h_plus',
          moodTag: 'engaging',
          mediaTypes: ['movie', 'anime']
        })
      },
      env
    );
    expect(pickRes.status).toBe(200);
    const pickBody = (await pickRes.json()) as {
      item: { id: string; title: string; mediaType: string } | null;
    };
    expect(pickBody.item).toBeTruthy();
    expect(pickBody.item?.mediaType).not.toBe('game');
    expect(pickBody.item?.title).toBe('Dune Part Two IMAX');

    // 2. Wealth credit-fund records fundCredit separately in tracker_docs
    const coolRes = await app.request(
      'http://localhost/api/cooling',
      {
        method: 'POST',
        headers: authHeaders({ 'content-type': 'application/json' }),
        body: JSON.stringify({
          title: 'Chuột gaming thử fundCredit',
          category: 'tech',
          priceVnd: 320_000,
          isPlannedNeed: false
        })
      },
      env
    );
    const coolItem = (await coolRes.json()) as { id: string };
    await app.request(
      `http://localhost/api/cooling/${encodeURIComponent(coolItem.id)}/resolve`,
      {
        method: 'POST',
        headers: authHeaders({ 'content-type': 'application/json' }),
        body: JSON.stringify({ action: 'drop_save_money' })
      },
      env
    );
    const creditRes = await app.request(
      `http://localhost/api/cooling/${encodeURIComponent(coolItem.id)}/credit-fund`,
      { method: 'POST', headers: authHeaders() },
      env
    );
    expect(creditRes.status).toBe(200);
    const todayVn = getVnDateParts().dateVn;
    const trackerRow = await env.DB.prepare(`SELECT data_json FROM tracker_docs WHERE id = ?`)
      .bind(`d-${todayVn}`)
      .first<{ data_json: string }>();
    const parsedDayDoc = JSON.parse(trackerRow!.data_json) as { money?: number; fundCredit?: number };
    expect(parsedDayDoc.fundCredit).toBeGreaterThanOrEqual(320_000);
    expect(parsedDayDoc.money).toBeGreaterThanOrEqual(parsedDayDoc.fundCredit!);

    // 3. Socials ↔ Calendar two-way event sync
    const socCreateRes = await app.request(
      'http://localhost/api/socials/posts',
      {
        method: 'POST',
        headers: authHeaders({ 'content-type': 'application/json' }),
        body: JSON.stringify({
          platform: 'youtube',
          title: 'Review góc làm việc',
          status: 'scheduled',
          scheduledDateVn: '2026-12-20',
          scheduledTime: '19:30'
        })
      },
      env
    );
    expect(socCreateRes.status).toBe(201);
    const socPostId = ((await socCreateRes.json()) as { post: { id: string } }).post.id;

    const push1Res = await app.request(
      `http://localhost/api/socials/posts/${encodeURIComponent(socPostId)}/push-calendar`,
      { method: 'POST', headers: authHeaders() },
      env
    );
    expect(push1Res.status).toBe(200);
    const { calendarEventId: evId1 } = (await push1Res.json()) as { calendarEventId: string };

    // Editing social post updates linked planner_events title & schedule
    const socPatchRes = await app.request(
      `http://localhost/api/socials/posts/${encodeURIComponent(socPostId)}`,
      {
        method: 'PATCH',
        headers: authHeaders({ 'content-type': 'application/json' }),
        body: JSON.stringify({
          title: 'Review góc làm việc v2',
          scheduledDateVn: '2026-12-21',
          scheduledTime: '20:15'
        })
      },
      env
    );
    expect(socPatchRes.status).toBe(200);
    const evAfterPatch = await env.DB.prepare(
      `SELECT title, start_at FROM planner_events WHERE id = ?`
    )
      .bind(evId1)
      .first<{ title: string; start_at: string }>();
    expect(evAfterPatch?.title).toContain('Review góc làm việc v2');
    expect(evAfterPatch?.start_at).toBe('2026-12-21T20:15');

    // Deleting calendar event from Calendar clears social_posts.calendar_event_id
    const delCalEventRes = await app.request(
      `http://localhost/api/events/${encodeURIComponent(evId1)}`,
      { method: 'DELETE', headers: authHeaders() },
      env
    );
    expect(delCalEventRes.status).toBe(200);
    const postAfterCalDel = await env.DB.prepare(
      `SELECT calendar_event_id FROM social_posts WHERE id = ?`
    )
      .bind(socPostId)
      .first<{ calendar_event_id: string | null }>();
    expect(postAfterCalDel?.calendar_event_id).toBeNull();

    // Re-pushing and deleting social post removes unshared planner_events row
    const push2Res = await app.request(
      `http://localhost/api/socials/posts/${encodeURIComponent(socPostId)}/push-calendar`,
      { method: 'POST', headers: authHeaders() },
      env
    );
    const { calendarEventId: evId2 } = (await push2Res.json()) as { calendarEventId: string };
    const delPostRes = await app.request(
      `http://localhost/api/socials/posts/${encodeURIComponent(socPostId)}`,
      { method: 'DELETE', headers: authHeaders() },
      env
    );
    expect(delPostRes.status).toBe(200);
    const evAfterPostDel = await env.DB.prepare(`SELECT id FROM planner_events WHERE id = ?`)
      .bind(evId2)
      .first<{ id: string }>();
    expect(evAfterPostDel).toBeNull();

    // 4. Saved Links attaches active listIds on duplicate AND soft-delete restore
    const list1Res = await app.request(
      'http://localhost/api/saved-link-lists',
      {
        method: 'POST',
        headers: authHeaders({ 'content-type': 'application/json' }),
        body: JSON.stringify({ name: 'Ý tưởng TikTok' })
      },
      env
    );
    expect(list1Res.status).toBe(201);
    const list1Id = ((await list1Res.json()) as { list: { id: string } }).list.id;

    const list2Res = await app.request(
      'http://localhost/api/saved-link-lists',
      {
        method: 'POST',
        headers: authHeaders({ 'content-type': 'application/json' }),
        body: JSON.stringify({ name: 'Dựng clip' })
      },
      env
    );
    expect(list2Res.status).toBe(201);
    const list2Id = ((await list2Res.json()) as { list: { id: string } }).list.id;

    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response('', { status: 404 }));
    try {
      const testUrl = 'https://www.tiktok.com/@creator/video/7440001112223334445';
      const save1Res = await app.request(
        'http://localhost/api/saved-links',
        {
          method: 'POST',
          headers: authHeaders({ 'content-type': 'application/json' }),
          body: JSON.stringify({ url: testUrl, titleHint: 'Clip setup bàn làm việc' })
        },
        env
      );
      expect(save1Res.status).toBe(201);
      const savedLinkId = ((await save1Res.json()) as { link: { id: string } }).link.id;

      // Saving duplicate while inside list1 attaches list1
      const dupSaveRes = await app.request(
        'http://localhost/api/saved-links',
        {
          method: 'POST',
          headers: authHeaders({ 'content-type': 'application/json' }),
          body: JSON.stringify({ url: testUrl, listIds: [list1Id] })
        },
        env
      );
      expect(dupSaveRes.status).toBe(200);
      const dupBody = (await dupSaveRes.json()) as {
        duplicate: boolean;
        link: { listIds: string[] };
      };
      expect(dupBody.duplicate).toBe(true);
      expect(dupBody.link.listIds).toContain(list1Id);

      // Soft-delete then re-save inside list2 restores AND attaches list2
      await app.request(
        `http://localhost/api/saved-links/${encodeURIComponent(savedLinkId)}`,
        { method: 'DELETE', headers: authHeaders() },
        env
      );
      const restoreSaveRes = await app.request(
        'http://localhost/api/saved-links',
        {
          method: 'POST',
          headers: authHeaders({ 'content-type': 'application/json' }),
          body: JSON.stringify({ url: testUrl, listIds: [list2Id] })
        },
        env
      );
      expect(restoreSaveRes.status).toBe(200);
      const restoreBody = (await restoreSaveRes.json()) as {
        restored: boolean;
        link: { listIds: string[] };
      };
      expect(restoreBody.restored).toBe(true);
      expect(restoreBody.link.listIds).toEqual(expect.arrayContaining([list1Id, list2Id]));
    } finally {
      fetchSpy.mockRestore();
    }

    // 5. Content ideas & signals DELETE + CV notes SQLite persistence
    const bridgeRes = await app.request(
      'http://localhost/api/content/bridge',
      {
        method: 'POST',
        headers: authHeaders({ 'content-type': 'application/json' }),
        body: JSON.stringify({
          sourceType: 'custom',
          sourceSummary: 'Nhật ký chạy xe ngày mưa Đà Nẵng và cách giữ đồ khô ráo'
        })
      },
      env
    );
    expect(bridgeRes.status).toBe(200);
    const ideaId = ((await bridgeRes.json()) as { idea: { id: string } }).idea.id;

    const delIdeaRes = await app.request(
      `http://localhost/api/content/ideas/${encodeURIComponent(ideaId)}`,
      { method: 'DELETE', headers: authHeaders() },
      env
    );
    expect(delIdeaRes.status).toBe(200);
    const ideaStillExists = await env.DB.prepare(
      `SELECT id FROM content_bridge_ideas WHERE id = ?`
    )
      .bind(ideaId)
      .first<{ id: string }>();
    expect(ideaStillExists).toBeNull();

    const analyzeRes = await app.request(
      'http://localhost/api/content/analyze-video',
      {
        method: 'POST',
        headers: authHeaders({ 'content-type': 'application/json' }),
        body: JSON.stringify({
          videoUrl: 'https://www.youtube.com/watch?v=jNQXAC9IVRw',
          videoTitle: 'Video Test Xoá',
          estimatedMinutes: 8
        })
      },
      env
    );
    expect(analyzeRes.status).toBe(200);
    const sigId = ((await analyzeRes.json()) as { signal: { id: string } }).signal.id;
    const delSigRes = await app.request(
      `http://localhost/api/content/signals/${encodeURIComponent(sigId)}`,
      { method: 'DELETE', headers: authHeaders() },
      env
    );
    expect(delSigRes.status).toBe(200);
    const sigStillExists = await env.DB.prepare(
      `SELECT id FROM youtube_pain_signals WHERE id = ?`
    )
      .bind(sigId)
      .first<{ id: string }>();
    expect(sigStillExists).toBeNull();

    // CV note persists inside tracker_docs SQLite ('apps') and /api/tracker/export
    const cvPutRes = await app.request(
      'http://localhost/api/tracker/docs/apps',
      {
        method: 'PUT',
        headers: authHeaders({ 'content-type': 'application/json' }),
        body: JSON.stringify({
          list: [
            {
              id: 'cv-sqlite-1',
              co: 'FPT Software Đà Nẵng',
              role: 'Fresher Backend',
              track: 'web',
              status: 'sent',
              date: '2026-12-16',
              note: 'JD: https://careers.fpt-software.com/jobs/123 - HR hẹn thứ 6'
            }
          ]
        })
      },
      env
    );
    expect(cvPutRes.status).toBe(200);
    const trackerGetRes = await app.request(
      'http://localhost/api/tracker/docs',
      { headers: authHeaders() },
      env
    );
    expect(trackerGetRes.status).toBe(200);
    const trackerDocsBody = (await trackerGetRes.json()) as {
      docs: { apps?: { list?: Array<{ id: string; note?: string }> } };
    };
    expect(trackerDocsBody.docs.apps?.list?.[0]?.note).toBe(
      'JD: https://careers.fpt-software.com/jobs/123 - HR hẹn thứ 6'
    );
  });

  it('FE Playbook 2026 Personalization: persists custom --user-accent hex & workspace density, and rejects invalid hex colors', async () => {
    const putPrefsRes = await app.request(
      'http://localhost/api/preferences',
      {
        method: 'PUT',
        headers: authHeaders({ 'content-type': 'application/json' }),
        body: JSON.stringify({
          accent: 'custom',
          customAccentHex: '#7c3aed',
          density: 'compact'
        })
      },
      env
    );
    expect(putPrefsRes.status).toBe(200);

    const getPrefsRes = await app.request(
      'http://localhost/api/preferences',
      { headers: authHeaders() },
      env
    );
    expect(getPrefsRes.status).toBe(200);
    const prefsBody = (await getPrefsRes.json()) as {
      accent: string;
      customAccentHex?: string | null;
      density?: string;
    };
    expect(prefsBody.accent).toBe('custom');
    expect(prefsBody.customAccentHex).toBe('#7c3aed');
    expect(prefsBody.density).toBe('compact');

    const badHexRes = await app.request(
      'http://localhost/api/preferences',
      {
        method: 'PUT',
        headers: authHeaders({ 'content-type': 'application/json' }),
        body: JSON.stringify({
          customAccentHex: 'javascript:alert(1)'
        })
      },
      env
    );
    expect(badHexRes.status).toBe(400);
  });
});
