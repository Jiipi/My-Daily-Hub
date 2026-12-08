import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { app } from '../src/server/index';
import type { Env } from '../src/server/env';
import { createSqliteDatabase } from '../src/server/db/sqlite-adapter';
import { DEFAULT_PROFILE_DNA, resetSchemaReadyFlagForTests } from '../src/server/db/bootstrap';
import { normalizeSteamPriceVnd } from '../src/server/domain/game-radar';
import { parseYoutubeAtomFeed } from '../src/server/domain/content-engine';
import { buildSanitizedContentBridgePrompt } from '../src/server/privacy/airlock';
import { addDaysVn, getVnDateParts } from '../src/shared/date-vn';
import type {
  CoolingVaultSummary,
  MaintenanceAsset,
  TodayBriefingResponse
} from '../src/shared/types';

describe('My Daily Hub — Phase 2 (Creative Engine, Game Radar VND & Financial Protection) Tests', () => {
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

  afterAll(async () => {
    closeDb?.();
  });

  it('applies 48h / 7d / 30d / 60d cooling-off tiers, planned-need bypass, and accumulates Money Saved', async () => {
    const t48h = await app.request(
      'http://localhost/api/cooling',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ title: 'Ốp điện thoại', category: 'tech', priceVnd: 250_000 })
      },
      env
    );
    expect(((await t48h.json()) as { coolingDays: number }).coolingDays).toBe(2);

    const t7d = await app.request(
      'http://localhost/api/cooling',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ title: 'Mô hình RG Gundam', category: 'figure_hobby', priceVnd: 1_200_000 })
      },
      env
    );
    const { id: gundamId, coolingDays: d7 } = (await t7d.json()) as {
      id: string;
      coolingDays: number;
    };
    expect(d7).toBe(7);

    const t30d = await app.request(
      'http://localhost/api/cooling',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ title: 'Tai nghe chống ồn', category: 'tech', priceVnd: 4_800_000 })
      },
      env
    );
    expect(((await t30d.json()) as { coolingDays: number }).coolingDays).toBe(30);

    const t60d = await app.request(
      'http://localhost/api/cooling',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ title: 'Màn hình 4K OLED', category: 'tech', priceVnd: 18_500_000 })
      },
      env
    );
    expect(((await t60d.json()) as { coolingDays: number }).coolingDays).toBe(60);

    const planned = await app.request(
      'http://localhost/api/cooling',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({
          title: 'Áo mưa bộ Givi (đã lên kế hoạch)',
          category: 'clothing',
          priceVnd: 750_000,
          isPlannedNeed: true
        })
      },
      env
    );
    expect(((await planned.json()) as { coolingDays: number }).coolingDays).toBe(0);

    // Reject javascript: XSS URI in sourceUrl
    const xssCooling = await app.request(
      'http://localhost/api/cooling',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({
          title: 'Link độc hại',
          category: 'tech',
          priceVnd: 600_000,
          sourceUrl: 'javascript:alert(1)'
        })
      },
      env
    );
    expect(xssCooling.status).toBe(400);

    // Block premature mark_purchased while item is actively cooling (COOLING_LOCK_ACTIVE)
    const prematureBuy = await app.request(
      `http://localhost/api/cooling/${gundamId}/resolve`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ action: 'mark_purchased' })
      },
      env
    );
    expect(prematureBuy.status).toBe(409);

    // Drop impulse buy -> adds 1,200,000 VND into totalSavedVnd
    const dropRes = await app.request(
      `http://localhost/api/cooling/${gundamId}/resolve`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ action: 'drop_save_money' })
      },
      env
    );
    expect(dropRes.status).toBe(200);

    // Prevent double-resolving an already resolved item
    const doubleDrop = await app.request(
      `http://localhost/api/cooling/${gundamId}/resolve`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ action: 'drop_save_money' })
      },
      env
    );
    expect(doubleDrop.status).toBe(409);

    const overviewRes = await app.request(
      'http://localhost/api/protection/overview',
      { headers: { Cookie: cookie } },
      env
    );
    const { cooling } = (await overviewRes.json()) as { cooling: CoolingVaultSummary };
    expect(cooling.totalSavedVnd).toBe(1_200_000);
  });

  it('enforces hard <= 25 core maintenance assets SQLite trigger and rolls due dates forward on service', async () => {
    const { dateVn } = getVnDateParts();
    let firstAssetId = '';

    for (let i = 1; i <= 25; i++) {
      const res = await app.request(
        'http://localhost/api/maintenance',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Cookie: cookie },
          body: JSON.stringify({
            name: `Thiết bị cốt lõi #${i}`,
            category: 'hvac_air',
            intervalDays: 90,
            lastServicedDateVn: addDaysVn(dateVn, -88) // Due in 2 days -> triggers conditional alert!
          })
        },
        env
      );
      expect(res.status).toBe(200);
      if (i === 1) {
        firstAssetId = ((await res.json()) as { id: string }).id;
      }
    }

    // 26th active device MUST be blocked with 409 MAINTENANCE_LIMIT_EXCEEDED
    const blocked26th = await app.request(
      'http://localhost/api/maintenance',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({
          name: 'Dây cáp lặt vặt thứ 26',
          category: 'home',
          intervalDays: 30
        })
      },
      env
    );
    expect(blocked26th.status).toBe(409);

    // Servicing asset #1 rolls nextDueDateVn to todayVn + 90 days
    const serviceRes = await app.request(
      `http://localhost/api/maintenance/${firstAssetId}/serviced`,
      { method: 'POST', headers: { Cookie: cookie } },
      env
    );
    expect(serviceRes.status).toBe(200);
    const { nextDueDateVn } = (await serviceRes.json()) as { nextDueDateVn: string };
    expect(nextDueDateVn).toBe(addDaysVn(dateVn, 90));

    const overviewRes = await app.request(
      'http://localhost/api/protection/overview',
      { headers: { Cookie: cookie } },
      env
    );
    const { maintenance } = (await overviewRes.json()) as { maintenance: MaintenanceAsset[] };
    expect(maintenance.length).toBe(25);
  });

  it('normalizes Steam VND ×100 integer prices and surfaces historical-low game alerts on Morning Briefing', async () => {
    expect(normalizeSteamPriceVnd(15_000_000)).toBe(150_000);
    expect(normalizeSteamPriceVnd(9_750_000)).toBe(97_500);

    await app.request(
      'http://localhost/api/games/seed-demo',
      { method: 'POST', headers: { Cookie: cookie } },
      env
    );

    const checkRes = await app.request(
      'http://localhost/api/games/check-deals',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ simulateFlashSale: true })
      },
      env
    );
    expect(checkRes.status).toBe(200);
    const checkStats = (await checkRes.json()) as { dealHitCount: number };
    expect(checkStats.dealHitCount).toBeGreaterThan(0);

    const briefingRes = await app.request(
      'http://localhost/api/briefing/today',
      { headers: { Cookie: cookie } },
      env
    );
    const briefing = (await briefingRes.json()) as TodayBriefingResponse;
    expect(briefing.conditionalCards.some((c) => c.type === 'game_deal')).toBe(true);
    expect(briefing.conditionalCards.some((c) => c.type === 'cooling_expired')).toBe(true);
    expect(briefing.conditionalCards.some((c) => c.type === 'maintenance_due')).toBe(true);
  });

  it('parses YouTube Atom RSS, blocks non-YouTube URLs, coarsens exact VND in Privacy Airlock, and generates Content Bridge ideas', async () => {
    const sampleAtom = `<?xml version="1.0" encoding="UTF-8"?>
      <feed xmlns:yt="http://www.youtube.com/xml/schemas/2015">
        <author><name>Kênh Công Nghệ &amp; Đời Sống</name></author>
        <entry>
          <yt:videoId>dQw4w9WgXcQ</yt:videoId>
          <title>Review máy hút ẩm Đà Nẵng mùa mưa</title>
          <published>2026-12-06T08:00:00+00:00</published>
        </entry>
      </feed>`;
    const entries = parseYoutubeAtomFeed(sampleAtom, 'Fallback');
    expect(entries).toHaveLength(1);
    expect(entries[0].videoId).toBe('dQw4w9WgXcQ');
    expect(entries[0].channelTitle).toBe('Kênh Công Nghệ & Đời Sống');

    // Privacy Airlock must coarsen exact VND amounts across ₫, đ, đồng, vnđ without scrubbing 'điểm'/'đơn'
    const bridgePrompt = buildSanitizedContentBridgePrompt({
      sourceType: 'cooling_item',
      sourceSummary:
        'Suýt mua bàn phím giá 4.850.000₫ (ship 25.000đ, cọc 1.200.000 đồng) đạt 500 điểm của shop 0905123456',
      dna: { ...DEFAULT_PROFILE_DNA, updatedAt: new Date().toISOString() },
      selectedPillar: DEFAULT_PROFILE_DNA.contentDna.pillars[1]
    });
    expect(bridgePrompt.userText).not.toContain('4.850.000');
    expect(bridgePrompt.userText).not.toContain('25.000');
    expect(bridgePrompt.userText).not.toContain('1.200.000');
    expect(bridgePrompt.userText).not.toContain('0905123456');
    expect(bridgePrompt.userText).toContain('[mức 2-10tr]');
    expect(bridgePrompt.userText).toContain('500 điểm');

    // Reject private/non-YouTube URL
    const badVideo = await app.request(
      'http://localhost/api/content/analyze-video',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ videoUrl: 'https://internal.corp.local/secret.mp4' })
      },
      env
    );
    expect(badVideo.status).toBe(400);

    // Valid public YouTube URL succeeds
    const okVideo = await app.request(
      'http://localhost/api/content/analyze-video',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({
          videoUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
          videoTitle: 'Setup góc làm việc mùa mưa Đà Nẵng',
          estimatedMinutes: 12
        })
      },
      env
    );
    expect(okVideo.status).toBe(200);

    // Generate Life-to-Content Bridge idea -> populates todayContentSpotlight on Morning Briefing
    const bridgeRes = await app.request(
      'http://localhost/api/content/bridge',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({
          sourceType: 'outfit',
          sourceSummary: 'Phối đồ chống mưa Đà Nẵng đi xe máy không bẩn gấu quần'
        })
      },
      env
    );
    expect(bridgeRes.status).toBe(200);

    const briefingRes = await app.request(
      'http://localhost/api/briefing/today',
      { headers: { Cookie: cookie } },
      env
    );
    const briefing = (await briefingRes.json()) as TodayBriefingResponse;
    expect(briefing.todayContentSpotlight).not.toBeNull();
    expect(briefing.todayContentSpotlight?.hooks3s).toHaveLength(3);
  });
});
