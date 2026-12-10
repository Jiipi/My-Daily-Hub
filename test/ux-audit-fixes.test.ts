import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { app } from '../src/server/index';
import type { Env } from '../src/server/env';
import { createSqliteDatabase } from '../src/server/db/sqlite-adapter';
import { DEFAULT_PROFILE_DNA, resetSchemaReadyFlagForTests } from '../src/server/db/bootstrap';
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
  calWeekDays,
  isAfterPlan,
  isInPlan,
  planStatus
} from '../src/shared/roadmap/logic';
import { normalizeVietnameseSearch } from '../src/client/lib/platform';
import { createTodayVnStore } from '../src/shared/today-vn-store';
import type { TodayBriefingResponse, WeatherSnapshot } from '../src/shared/types';

describe('UX Audit 5-Wave Regression Suite', () => {
  let closeDb: (() => void) | undefined;
  let env: Env;
  let cookie = '';

  beforeAll(async () => {
    resetSchemaReadyFlagForTests();
    const db = createSqliteDatabase(':memory:');
    closeDb = () => db.close();
    env = {
      DB: db,
      APP_ENV: 'development',
      PUBLIC_ORIGIN: 'https://hub.tranngochung.id.vn',
      APP_ACCESS_PIN: '2026'
    };

    const loginRes = await app.request(
      'http://localhost/api/auth/login',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: '2026' })
      },
      env
    );
    cookie = (loginRes.headers.get('set-cookie') ?? '').split(';')[0];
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
});
