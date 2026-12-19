import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { app } from '../src/server/index';
import type { Env } from '../src/server/env';
import { createSqliteDatabase } from '../src/server/db/sqlite-adapter';
import { resetSchemaReadyFlagForTests, DEFAULT_PROFILE_DNA } from '../src/server/db/bootstrap';
import { addDaysVn, getVnDateParts } from '../src/shared/date-vn';
import { buildSanitizedBriefingPrompt } from '../src/server/privacy/airlock';
import { computeHmacSha256Hex } from '../src/server/auth/webhook-hmac';
import type { AuthStatusResponse, TodayBriefingResponse } from '../src/shared/types';
import { seedOwnerAccount, TEST_DEV_EMAIL, TEST_DEV_PASSWORD } from './helpers/auth-session';

function makeMinimalWebpBytes(size = 64): Uint8Array {
  const buf = new Uint8Array(size);
  // 'RIFF'
  buf[0] = 0x52;
  buf[1] = 0x49;
  buf[2] = 0x46;
  buf[3] = 0x46;
  // 'WEBP'
  buf[8] = 0x57;
  buf[9] = 0x45;
  buf[10] = 0x42;
  buf[11] = 0x50;
  return buf;
}

describe('My Daily Hub — Core MVP Security, Privacy Airlock & Da Nang Domain Tests', () => {
  let closeDb: (() => void) | undefined;
  let env: Env;
  let sessionCookie = '';

  beforeAll(async () => {
    resetSchemaReadyFlagForTests();
    const db = createSqliteDatabase(':memory:');
    closeDb = () => db.close();
    env = {
      DB: db,
      APP_ENV: 'development',
      PUBLIC_ORIGIN: 'https://hub.tranngochung.id.vn',
      GAS_WEBHOOK_SECRET: 'test-gas-hmac-secret-999'
    };
  });

  afterAll(async () => {
    closeDb?.();
  });

  it('computes strict Asia/Ho_Chi_Minh date across the 22:50 UTC Sunday -> 05:50 AM Monday Cron boundary', () => {
    const sundayNightUtc = new Date('2026-12-06T22:50:00.000Z');
    const vn = getVnDateParts(sundayNightUtc);
    expect(vn.dateVn).toBe('2026-12-07');
    expect(vn.hour).toBe(5);
    expect(vn.minute).toBe(50);
    expect(vn.dayOfWeek).toBe(1);
  });

  it('enforces zero PII leakage (including non-query URLs & grouped card numbers) through SanitizedPrompt', () => {
    const prompt = buildSanitizedBriefingPrompt({
      dateVn: '2026-12-06',
      climateMode: 'heavy_rain',
      weather: {
        tempCurrentC: 24,
        tempMinC: 22,
        tempMaxC: 26,
        apparentTempC: 26,
        humidityPct: 90,
        maxRainProbPct: 85,
        precipSumMm: 25,
        uvIndexMax: 4,
        peakRainHours: ['17:00'],
        hourlySample: [],
        source: 'simulated_preset',
        fetchedAt: new Date().toISOString()
      },
      dna: { ...DEFAULT_PROFILE_DNA, updatedAt: new Date().toISOString() },
      calendarSlots: [
        {
          timeSlot: '14:00-15:00',
          privateTitle: 'Họp mật lương thưởng cùng Giám đốc Minh',
          sanitizedCategory: 'work_meeting',
          locationMode: 'indoor',
          formality: 'smart_casual'
        }
      ],
      mitTitles: [
        'Gọi 0905 123 456, gửi minh.boss@corp.vn, thẻ 4111 2222 3333 4444 tại 128 Nguyễn Văn Linh và tài liệu https://docs.google.com/document/d/1AbCdEfGhIjKlMnOp'
      ],
      learnedRules: []
    });

    expect(prompt.userText).not.toContain('Họp mật');
    expect(prompt.userText).not.toContain('Giám đốc Minh');
    expect(prompt.userText).not.toContain('0905 123 456');
    expect(prompt.userText).not.toContain('minh.boss@corp.vn');
    expect(prompt.userText).not.toContain('4111 2222 3333 4444');
    expect(prompt.userText).not.toContain('128 Nguyễn Văn Linh');
    expect(prompt.userText).not.toContain('1AbCdEfGhIjKlMnOp');
    expect(prompt.userText).toContain('work_meeting');
  });

  it('hides localDevDemoAccount and refuses legacy PIN login in production environment', async () => {
    const prodEnv: Env = {
      DB: env.DB,
      APP_ENV: 'production',
      PUBLIC_ORIGIN: 'https://hub.tranngochung.id.vn',
      OWNER_GOOGLE_EMAILS: 'owner@gmail.com'
    };

    const statusRes = await app.request('https://hub.tranngochung.id.vn/api/auth/status', undefined, prodEnv);
    expect(statusRes.status).toBe(200);
    const statusJson = (await statusRes.json()) as AuthStatusResponse;
    expect(statusJson.localDevDemoAccount).toBeNull();

    const prodLegacyPinAttempt = await app.request(
      'https://hub.tranngochung.id.vn/api/auth/login',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-real-ip': '203.0.113.10' },
        body: JSON.stringify({ pin: '2026' })
      },
      prodEnv
    );
    expect(prodLegacyPinAttempt.status).toBe(400);
  });

  it('sets Secure cookie when proxied over HTTPS via Nginx X-Forwarded-Proto', async () => {
    const prodDb = createSqliteDatabase(':memory:');
    try {
      await seedOwnerAccount(prodDb, {
        email: 'owner@hub.vn',
        password: 'ProdStrongPassword#9876',
        displayName: 'Owner Prod'
      });
      const prodEnv: Env = {
        DB: prodDb,
        APP_ENV: 'production',
        PUBLIC_ORIGIN: 'https://hub.tranngochung.id.vn'
      };

      const res = await app.request(
        'http://hub.tranngochung.id.vn/api/auth/login',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-real-ip': '203.0.113.77',
            'x-forwarded-proto': 'https'
          },
          body: JSON.stringify({ email: 'owner@hub.vn', password: 'ProdStrongPassword#9876' })
        },
        prodEnv
      );
      expect(res.status).toBe(200);
      const cookieHeader = res.headers.get('set-cookie') ?? '';
      expect(cookieHeader).toContain('HttpOnly');
      expect(cookieHeader).toContain('Secure');
      expect(cookieHeader).toContain('SameSite=Lax');
    } finally {
      prodDb.close();
    }
  });

  it('blocks unauthenticated API access, enforces 5-attempt login lockout, and unlocks with HttpOnly Lax cookie', async () => {
    const unauth = await app.request('http://localhost/api/briefing/today', undefined, env);
    expect(unauth.status).toBe(401);

    for (let i = 1; i <= 5; i++) {
      const bad = await app.request(
        'http://localhost/api/auth/login',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'cf-connecting-ip': '10.0.0.99' },
          body: JSON.stringify({ email: TEST_DEV_EMAIL, password: 'wrong-password' })
        },
        env
      );
      expect(bad.status).toBe(401);
    }

    const locked = await app.request(
      'http://localhost/api/auth/login',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'cf-connecting-ip': '10.0.0.99' },
        body: JSON.stringify({ email: TEST_DEV_EMAIL, password: TEST_DEV_PASSWORD })
      },
      env
    );
    expect(locked.status).toBe(429);

    const loginRes = await app.request(
      'http://localhost/api/auth/login',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'cf-connecting-ip': '127.0.0.1' },
        body: JSON.stringify({ email: TEST_DEV_EMAIL, password: TEST_DEV_PASSWORD })
      },
      env
    );
    expect(loginRes.status).toBe(200);
    const setCookie = loginRes.headers.get('set-cookie') ?? '';
    expect(setCookie).toContain('HttpOnly');
    expect(setCookie).toContain('SameSite=Lax');
    sessionCookie = setCookie.split(';')[0];
  });

  it('enforces hard WIP <= 3 guardrail via SQLite triggers on insert and re-activation', async () => {
    const third = await app.request(
      'http://localhost/api/projects',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: sessionCookie },
        body: JSON.stringify({ domain: 'personal', title: 'Dự án cá nhân thứ 3' })
      },
      env
    );
    expect(third.status).toBe(200);
    const { id: thirdId } = (await third.json()) as { id: string };

    const fourth = await app.request(
      'http://localhost/api/projects',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: sessionCookie },
        body: JSON.stringify({ domain: 'work', title: 'Dự án ôm đồm thứ 4' })
      },
      env
    );
    expect(fourth.status).toBe(409);
    const fourthBody = (await fourth.json()) as { error: string };
    expect(fourthBody.error).toBe('WIP_LIMIT_EXCEEDED');

    const pauseRes = await app.request(
      `http://localhost/api/projects/${thirdId}/status`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Cookie: sessionCookie },
        body: JSON.stringify({ status: 'paused' })
      },
      env
    );
    expect(pauseRes.status).toBe(200);

    const replacement = await app.request(
      'http://localhost/api/projects',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: sessionCookie },
        body: JSON.stringify({ domain: 'work', title: 'Dự án thay thế hợp lệ' })
      },
      env
    );
    expect(replacement.status).toBe(200);

    const unpauseBlocked = await app.request(
      `http://localhost/api/projects/${thirdId}/status`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Cookie: sessionCookie },
        body: JSON.stringify({ status: 'active' })
      },
      env
    );
    expect(unpauseBlocked.status).toBe(409);
  });

  it('rejects >250KB uploads, preserves auto-tag inference on auto fields, and serves WebP BLOBs with nosniff/CSP headers', async () => {
    const oversizedForm = new FormData();
    oversizedForm.append(
      'image',
      new File([makeMinimalWebpBytes(260 * 1024)], 'huge.webp', { type: 'image/webp' })
    );

    const tooBig = await app.request(
      'http://localhost/api/wardrobe/items',
      {
        method: 'POST',
        headers: { Cookie: sessionCookie },
        body: oversizedForm
      },
      env
    );
    expect(tooBig.status).toBe(413);

    const sampleBytes = makeMinimalWebpBytes(512);
    const validForm = new FormData();
    validForm.append('image', new File([sampleBytes], 'loafer.webp', { type: 'image/webp' }));
    validForm.append('name', 'Giày da lộn đi chơi');
    validForm.append('category', 'auto');
    validForm.append('material', 'auto');

    const okUpload = await app.request(
      'http://localhost/api/wardrobe/items',
      {
        method: 'POST',
        headers: { Cookie: sessionCookie },
        body: validForm
      },
      env
    );
    expect(okUpload.status).toBe(200);
    const uploadedJson = (await okUpload.json()) as {
      id: string;
      autoTag: { category: string; material: string };
    };
    expect(uploadedJson.autoTag.category).toBe('shoes');
    expect(uploadedJson.autoTag.material).toBe('suede');

    const listRes = await app.request(
      'http://localhost/api/wardrobe/items',
      { headers: { Cookie: sessionCookie } },
      env
    );
    const { items } = (await listRes.json()) as {
      items: Array<{ id: string; imageUrl: string; category: string; material: string }>;
    };
    const saved = items.find((i) => i.id === uploadedJson.id)!;
    expect(saved.category).toBe('shoes');
    expect(saved.material).toBe('suede');

    // Verify GET /api/media/:fileId BLOB round-trip & security headers
    const mediaRes = await app.request(`http://localhost${saved.imageUrl}`, { headers: { Cookie: sessionCookie } }, env);
    expect(mediaRes.status).toBe(200);
    expect(mediaRes.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(mediaRes.headers.get('Content-Security-Policy')).toContain('sandbox');
    const fetchedBuf = new Uint8Array(await mediaRes.arrayBuffer());
    expect(fetchedBuf.byteLength).toBe(512);
    expect(fetchedBuf[0]).toBe(0x52); // 'R'
    expect(fetchedBuf[8]).toBe(0x57); // 'W'
  });

  it('dynamically updates briefing headline when MITs are completed or overwritten', async () => {
    const initial = await app.request(
      'http://localhost/api/briefing/today',
      { headers: { Cookie: sessionCookie } },
      env
    );
    const b1 = (await initial.json()) as TodayBriefingResponse;
    expect(b1.mits.length).toBeGreaterThan(0);

    for (const mit of b1.mits) {
      await app.request(
        `http://localhost/api/mits/${mit.id}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', Cookie: sessionCookie },
          body: JSON.stringify({ status: 'done' })
        },
        env
      );
    }

    const afterDone = await app.request(
      'http://localhost/api/briefing/today',
      { headers: { Cookie: sessionCookie } },
      env
    );
    const b2 = (await afterDone.json()) as TodayBriefingResponse;
    expect(b2.briefingHeadline).toContain('hoàn tất trọn vẹn');

    // Overwriting slot 1 resets status back to 'todo'
    await app.request(
      'http://localhost/api/mits',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: sessionCookie },
        body: JSON.stringify({ slot: 1, title: 'MIT mới thay thế ô số 1' })
      },
      env
    );
    const afterOverwrite = await app.request(
      'http://localhost/api/briefing/today',
      { headers: { Cookie: sessionCookie } },
      env
    );
    const b3 = (await afterOverwrite.json()) as TodayBriefingResponse;
    const slot1 = b3.mits.find((m) => m.slot === 1)!;
    expect(slot1.status).toBe('todo');
    expect(b3.briefingHeadline).not.toContain('hoàn tất trọn vẹn');
  });

  it('filters out suede shoes & floor-dragging pants during Da Nang heavy rain and enforces 3-day laundry cooldown', async () => {
    const seedRes = await app.request(
      'http://localhost/api/wardrobe/seed-demo',
      { method: 'POST', headers: { Cookie: sessionCookie } },
      env
    );
    expect(seedRes.status).toBe(200);

    const rainRes = await app.request(
      'http://localhost/api/simulation/weather',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: sessionCookie },
        body: JSON.stringify({ preset: 'heavy_rain_oct' })
      },
      env
    );
    expect(rainRes.status).toBe(200);
    const briefing = (await rainRes.json()) as TodayBriefingResponse;
    expect(briefing.climate.mode).toBe('heavy_rain');
    expect(briefing.outfitPicks.length).toBeGreaterThan(0);

    for (const outfit of briefing.outfitPicks) {
      for (const item of outfit.items) {
        expect(item.material).not.toBe('suede');
        expect(item.hemClearance).not.toBe('floor_drag');
      }
    }

    const firstOutfitItems = briefing.outfitPicks[0].items;
    const firstOutfitIds = firstOutfitItems.map((i) => i.id);
    const washableFirstIds = firstOutfitItems
      .filter((i) => i.category !== 'shoes' && i.category !== 'accessory')
      .map((i) => i.id);
    const wearRes = await app.request(
      'http://localhost/api/wardrobe/wear',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: sessionCookie },
        body: JSON.stringify({ itemIds: firstOutfitIds, source: 'deterministic_fallback' })
      },
      env
    );
    expect(wearRes.status).toBe(200);
    const wearData = (await wearRes.json()) as { washUntilDateVn: string };
    expect(wearData.washUntilDateVn).toBe(addDaysVn(briefing.dateVn, 3));

    const refreshed = await app.request(
      'http://localhost/api/briefing/today',
      { headers: { Cookie: sessionCookie } },
      env
    );
    const nextBriefing = (await refreshed.json()) as TodayBriefingResponse;
    expect(nextBriefing.outfitPicks[0]?.isWornToday).toBe(true);
    const freshAlternatives = nextBriefing.outfitPicks.filter((o) => !o.isWornToday);
    expect(freshAlternatives.length).toBeGreaterThan(0);
    for (const outfit of freshAlternatives) {
      for (const item of outfit.items) {
        expect(washableFirstIds).not.toContain(item.id);
      }
    }
  });

  it('verifies UTF-8 HMAC-SHA256, 300s replay window, and atomic duplicate-UID handling on calendar webhook', async () => {
    const payload = JSON.stringify({
      dateVn: getVnDateParts().dateVn,
      events: [
        {
          eventUid: 'recurring-ev-same-uid',
          timeSlot: '09:00-10:00',
          privateTitle: 'Họp đầu tuần tại Đà Nẵng',
          sanitizedCategory: 'work_meeting',
          locationMode: 'indoor',
          formality: 'smart_casual'
        },
        {
          eventUid: 'recurring-ev-same-uid',
          timeSlot: '17:00-18:00',
          privateTitle: 'Chạy bộ dọc bờ sông Hàn',
          sanitizedCategory: 'workout',
          locationMode: 'outdoor',
          formality: 'sporty'
        }
      ]
    });

    const oldTs = String(Math.floor(Date.now() / 1000) - 600);
    const oldSig = await computeHmacSha256Hex(`${oldTs}.${payload}`, env.GAS_WEBHOOK_SECRET!);
    const replayAttempt = await app.request(
      'http://localhost/api/webhooks/calendar',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'X-Hub-Timestamp': oldTs,
          'X-Hub-Signature': oldSig
        },
        body: payload
      },
      env
    );
    expect(replayAttempt.status).toBe(401);

    const nowTs = String(Math.floor(Date.now() / 1000));
    const validSig = await computeHmacSha256Hex(`${nowTs}.${payload}`, env.GAS_WEBHOOK_SECRET!);
    const validWebhook = await app.request(
      'http://localhost/api/webhooks/calendar',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'X-Hub-Timestamp': nowTs,
          'X-Hub-Signature': validSig
        },
        body: payload
      },
      env
    );
    expect(validWebhook.status).toBe(200);
  });

  it('serves public Da Nang weather without PII and protects VPS Lộ trình 90 ngày SQLite backup behind PIN auth', async () => {
    const publicWeather = await app.request('https://hub.tranngochung.id.vn/api/weather/public', undefined, env);
    expect(publicWeather.status).toBe(200);
    const weatherJson = (await publicWeather.json()) as {
      dateVn: string;
      climateMode: string;
      tempCurrentC: number;
    };
    expect(weatherJson.dateVn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(['heavy_rain', 'extreme_heat', 'cool_humid', 'dry_warm']).toContain(weatherJson.climateMode);
    expect(typeof weatherJson.tempCurrentC).toBe('number');

    const unauthBackup = await app.request('http://localhost/api/tracker/backup', undefined, env);
    expect(unauthBackup.status).toBe(401);

    const invalidBackup = await app.request(
      'http://localhost/api/tracker/backup',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: sessionCookie },
        body: JSON.stringify({ app: 'other-app', days: {} })
      },
      env
    );
    expect(invalidBackup.status).toBe(400);

    const snapshot = {
      app: 'lo-trinh-90-ngay',
      version: 2,
      days: {
        '2026-12-09': { wake: true, deep: 3, content: 2, lang: true, money: 450000 }
      },
      road: { done: { 'w1-0': true } },
      apps: { list: [{ id: 'a1', co: 'Acme VN', role: 'Backend', track: 'web', date: '2026-12-09', status: 'sent' }] },
      prefs: { grab: [{ from: '2000-01-01', days: [0, 2, 3, 6] }], start: 0, targets: { sg: 15000000, pc: 0, moto: 0 } }
    };

    const saveRes = await app.request(
      'http://localhost/api/tracker/backup',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: sessionCookie },
        body: JSON.stringify(snapshot)
      },
      env
    );
    expect(saveRes.status).toBe(200);
    const saveJson = (await saveRes.json()) as { ok: boolean; dayCount: number; appCount: number };
    expect(saveJson.ok).toBe(true);
    expect(saveJson.dayCount).toBe(1);
    expect(saveJson.appCount).toBe(1);

    const loadRes = await app.request(
      'http://localhost/api/tracker/backup',
      { headers: { Cookie: sessionCookie } },
      env
    );
    expect(loadRes.status).toBe(200);
    const loadJson = (await loadRes.json()) as {
      exists: boolean;
      dayCount: number;
      appCount: number;
      payload: typeof snapshot;
    };
    expect(loadJson.exists).toBe(true);
    expect(loadJson.dayCount).toBe(1);
    expect(loadJson.appCount).toBe(1);
    expect(loadJson.payload.apps.list[0].co).toBe('Acme VN');
  });
});
