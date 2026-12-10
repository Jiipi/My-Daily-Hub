import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { app } from '../src/server/index';
import type { Env } from '../src/server/env';
import { createSqliteDatabase } from '../src/server/db/sqlite-adapter';
import { DEFAULT_PROFILE_DNA, resetSchemaReadyFlagForTests } from '../src/server/db/bootstrap';
import { applyMemoryDecay, loadMemoryOverview } from '../src/server/domain/memory-engine';
import { runNightlyMaintenanceJob } from '../src/server/domain/briefing-service';
import {
  filterTrendsByContentPillars,
  parseGoogleTrendsRss
} from '../src/server/domain/trends-retro';
import { buildSanitizedRuleDistillationPrompt } from '../src/server/privacy/airlock';
import { assertSafePublicHttpsUrl } from '../src/server/privacy/safe-fetch';
import { addDaysVn, getVnDateParts } from '../src/shared/date-vn';
import type {
  BacklogPickResult,
  ClosetGapAnalysis,
  ContentRetroSummary,
  EntertainmentBacklogOverview,
  FashionWeeklyDigest,
  MediaSearchResponse,
  MemoryDistillationResult,
  MemoryOverview,
  ProfileDna,
  PurchaseCheckResult,
  TodayBriefingResponse
} from '../src/shared/types';

describe('My Daily Hub — Phase 3 (Tier-3 AI Memory, Backlog <=20, Closet Gap, Trends VN & 48h Retro)', () => {
  let closeDb: (() => void) | undefined;
  let env: Env;
  let cookie = '';

  const sampleDna: ProfileDna = {
    ...DEFAULT_PROFILE_DNA,
    updatedAt: new Date().toISOString()
  };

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
    closeDb?.();
  });

  it('enforces <= 20 queued items in entertainment_backlog via INSERT and UPDATE triggers, and blocks unsafe poster URLs', async () => {
    // Reject javascript: poster URL
    const xssRes = await app.request(
      'http://localhost/api/entertainment/backlog',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({
          title: 'XSS Movie',
          mediaType: 'movie',
          durationBucket: '2h_plus',
          moodTag: 'chill',
          posterUrl: 'javascript:alert(1)'
        })
      },
      env
    );
    expect(xssRes.status).toBe(400);

    // Insert 20 queued items
    let firstId = '';
    for (let i = 1; i <= 20; i++) {
      const res = await app.request(
        'http://localhost/api/entertainment/backlog',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Cookie: cookie },
          body: JSON.stringify({
            title: `Tựa giải trí #${i}`,
            mediaType: i % 3 === 0 ? 'movie' : i % 2 === 0 ? 'game' : 'anime',
            durationBucket: i % 3 === 0 ? '2h_plus' : i % 2 === 0 ? '60m' : '30m',
            moodTag: i % 2 === 0 ? 'engaging' : 'chill'
          })
        },
        env
      );
      expect(res.status).toBe(200);
      if (i === 1) {
        firstId = ((await res.json()) as { item: { id: string } }).item.id;
      }
    }

    // 21st queued item must be blocked by SQLite trigger (409)
    const overflowRes = await app.request(
      'http://localhost/api/entertainment/backlog',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({
          title: 'Tựa thứ 21 vượt trần',
          mediaType: 'anime',
          durationBucket: '30m',
          moodTag: 'chill'
        })
      },
      env
    );
    expect(overflowRes.status).toBe(409);
    expect(((await overflowRes.json()) as { error: string }).error).toBe('BACKLOG_LIMIT_EXCEEDED');

    // Mark #1 completed -> now 19 queued -> add #21 -> back to 20 queued
    const completeRes = await app.request(
      `http://localhost/api/entertainment/backlog/${firstId}/status`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ status: 'completed' })
      },
      env
    );
    expect(completeRes.status).toBe(200);

    const add21Res = await app.request(
      'http://localhost/api/entertainment/backlog',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({
          title: 'Tựa thay thế hợp lệ',
          mediaType: 'anime',
          durationBucket: '30m',
          moodTag: 'chill'
        })
      },
      env
    );
    expect(add21Res.status).toBe(200);

    // Attempt to restore #1 back to queued -> must trigger BEFORE UPDATE guard (409)
    const restoreOverflow = await app.request(
      `http://localhost/api/entertainment/backlog/${firstId}/status`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ status: 'queued' })
      },
      env
    );
    expect(restoreOverflow.status).toBe(409);
    expect(((await restoreOverflow.json()) as { error: string }).error).toBe(
      'BACKLOG_LIMIT_EXCEEDED'
    );

    // Clean backlog for subsequent picker test
    await env.DB.prepare(`DELETE FROM entertainment_backlog`).run();
  });

  it('picks 1 decisive entertainment item by duration + mood and serves 5-minute SQLite media cache', async () => {
    const seedRes = await app.request(
      'http://localhost/api/entertainment/backlog/seed-demo',
      { method: 'POST', headers: { Cookie: cookie } },
      env
    );
    expect(seedRes.status).toBe(200);

    const listRes = await app.request(
      'http://localhost/api/entertainment/backlog',
      { headers: { Cookie: cookie } },
      env
    );
    const list = (await listRes.json()) as EntertainmentBacklogOverview;
    expect(list.queuedCount).toBe(6);

    const pickRes = await app.request(
      'http://localhost/api/entertainment/pick',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ durationBucket: '30m', moodTag: 'chill' })
      },
      env
    );
    const pick = (await pickRes.json()) as BacklogPickResult;
    expect(pick.matchQuality).toBe('exact');
    expect(pick.item?.title).toContain('Frieren');

    // Exclude first pick -> returns another non-null option cleanly
    const pickNextRes = await app.request(
      'http://localhost/api/entertainment/pick',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({
          durationBucket: '30m',
          moodTag: 'chill',
          excludeIds: [pick.item!.id]
        })
      },
      env
    );
    const pickNext = (await pickNextRes.json()) as BacklogPickResult;
    expect(pickNext.item).not.toBeNull();
    expect(pickNext.item?.id).not.toBe(pick.item?.id);

    // Populate 5-minute cache -> verify cache hit without outbound call
    const futureIso = new Date(Date.now() + 5 * 60 * 1000).toISOString();
    await env.DB.prepare(
      `INSERT OR REPLACE INTO media_lookup_cache (cache_key, payload_json, expires_at)
       VALUES ('anime:frieren', ?, ?)`
    )
      .bind(
        JSON.stringify({
          results: [
            {
              externalSource: 'anilist',
              externalId: '154587',
              title: 'Frieren: Beyond Journey’s End',
              mediaType: 'anime',
              suggestedDuration: '30m',
              suggestedMood: 'chill',
              posterUrl: 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/medium/frieren.jpg',
              subtitle: '28 tập · 24 phút/tập · ★ 91%'
            }
          ],
          attribution: 'Nguồn metadata Anime: AniList GraphQL (cache 5 phút)'
        }),
        futureIso
      )
      .run();

    const searchRes = await app.request(
      'http://localhost/api/entertainment/search?q=Frieren&type=anime',
      { headers: { Cookie: cookie } },
      env
    );
    const searchData = (await searchRes.json()) as MediaSearchResponse;
    expect(searchData.source).toBe('cache');
    expect(searchData.results[0].externalId).toBe('154587');
  });

  it('computes Da Nang closet gaps, pre-buy duplicate risk (+N outfit combos), and anti-shopping weekly fashion digest', async () => {
    const seedCloset = await app.request(
      'http://localhost/api/wardrobe/seed-demo',
      { method: 'POST', headers: { Cookie: cookie } },
      env
    );
    expect(seedCloset.status).toBe(200);

    const gapsRes = await app.request(
      'http://localhost/api/wardrobe/gaps',
      { headers: { Cookie: cookie } },
      env
    );
    const gaps = (await gapsRes.json()) as ClosetGapAnalysis;
    expect(gaps.totalActiveItems).toBeGreaterThanOrEqual(10);
    expect(gaps.coverageByClimate).toHaveLength(4);
    expect(gaps.unwornItems.length).toBeGreaterThan(0);

    // Check duplicate black cotton tee
    const dupCheckRes = await app.request(
      'http://localhost/api/wardrobe/purchase-check',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({
          name: 'Áo thun đen basic mới',
          category: 'top',
          colorPrimary: 'Đen',
          material: 'cotton',
          warmthLevel: 2,
          waterSafe: false,
          climateModes: ['dry_warm', 'extreme_heat']
        })
      },
      env
    );
    const dupCheck = (await dupCheckRes.json()) as PurchaseCheckResult;
    expect(dupCheck.similarOwnedItems.length).toBeGreaterThanOrEqual(1);
    expect(['high', 'medium']).toContain(dupCheck.duplicateRisk);

    // Check genuinely new waterproof synthetic sneaker in unique color -> zero duplicate & unlocks combos
    const gapFillRes = await app.request(
      'http://localhost/api/wardrobe/purchase-check',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({
          name: 'Giày Thể Thao Chống Nước Xám Ghi',
          category: 'shoes',
          colorPrimary: 'Xám Ghi',
          material: 'synthetic',
          warmthLevel: 2,
          waterSafe: true,
          climateModes: ['dry_warm', 'cool_humid', 'heavy_rain']
        })
      },
      env
    );
    const gapFill = (await gapFillRes.json()) as PurchaseCheckResult;
    expect(gapFill.duplicateRisk).toBe('low');
    expect(gapFill.unlockedCombosDelta).toBeGreaterThan(0);
    expect(gapFill.afterCombos).toBeGreaterThan(gapFill.beforeCombos);

    // Weekly fashion digest maps trends directly to owned closet items
    const digestRes = await app.request(
      'http://localhost/api/wardrobe/fashion-digest',
      { headers: { Cookie: cookie } },
      env
    );
    const digest = (await digestRes.json()) as FashionWeeklyDigest;
    expect(digest.formulas).toHaveLength(3);
    expect(digest.formulas[0].matchedClosetItems.length).toBeGreaterThan(0);
  });

  it('parses Google Trends VN RSS safely, caps niche trends to <= 2, and tracks 48h content retro metrics', async () => {
    const sampleRss = `<?xml version="1.0" encoding="UTF-8"?>
      <rss version="2.0" xmlns:ht="https://trends.google.com/trending/rss">
        <channel>
          <item>
            <title>Gemini AI &amp; công cụ làm việc</title>
            <ht:approx_traffic>50K+</ht:approx_traffic>
            <ht:news_item_title>Người trẻ tối ưu góc làm việc bằng AI</ht:news_item_title>
            <ht:news_item_url>https://vnexpress.net/ai-work-demo</ht:news_item_url>
            <pubDate>Thu, 10 Dec 2026 07:00:00 +0700</pubDate>
          </item>
          <item>
            <title>Thời tiết Đà Nẵng mưa lớn</title>
            <ht:approx_traffic>20K+</ht:approx_traffic>
            <ht:news_item_title>Dự báo mưa miền Trung tuần này</ht:news_item_title>
            <ht:news_item_url>javascript:alert(99)</ht:news_item_url>
          </item>
          <item>
            <title>Steam Sale game indie VND</title>
            <ht:approx_traffic>10K+</ht:approx_traffic>
            <ht:news_item_title>Top game giảm sâu</ht:news_item_title>
            <ht:news_item_url>https://store.steampowered.com/</ht:news_item_url>
          </item>
          <item>
            <title>Bóng đá ngoại hạng Anh đêm qua</title>
            <ht:approx_traffic>200K+</ht:approx_traffic>
            <ht:news_item_title>Kết quả trận đấu</ht:news_item_title>
          </item>
        </channel>
      </rss>`;

    const parsed = parseGoogleTrendsRss(sampleRss);
    expect(parsed).toHaveLength(4);
    expect(parsed[0].title).toBe('Gemini AI & công cụ làm việc');
    expect(parsed[0].newsUrl).toBe('https://vnexpress.net/ai-work-demo');
    // Malicious javascript: URL stripped to null
    expect(parsed[1].newsUrl).toBeNull();

    // Strict max-2 cap & niche filter
    const filtered = filterTrendsByContentPillars(parsed, sampleDna);
    expect(filtered.length).toBeLessThanOrEqual(2);
    expect(filtered.length).toBe(2);
    expect(filtered.some((t) => t.title.includes('Bóng đá'))).toBe(false);

    // 48h Content Retro logs & averages + PII scrub
    const log1 = await app.request(
      'http://localhost/api/content/retro',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({
          title: 'Setup chống ẩm mùa mưa Đà Nẵng',
          platform: 'youtube',
          ctrPct: 8.0,
          retention30sPct: 68.0,
          lessonLearned:
            'Đưa cảnh kết quả lên 3 giây đầu tăng giữ chân; liên hệ test@example.com giá 2.500.000₫'
        })
      },
      env
    );
    expect(log1.status).toBe(200);

    const log2 = await app.request(
      'http://localhost/api/content/retro',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({
          title: '3 việc trọng tâm buổi sáng',
          platform: 'tiktok',
          ctrPct: 4.0,
          retention30sPct: 52.0,
          lessonLearned: 'Cắt gọn đoạn mở đầu dưới 2 giây giúp người xem không lướt qua.'
        })
      },
      env
    );
    expect(log2.status).toBe(200);

    const summaryRes = await app.request(
      'http://localhost/api/content/retro',
      { headers: { Cookie: cookie } },
      env
    );
    const summary = (await summaryRes.json()) as ContentRetroSummary;
    expect(summary.totalLogs).toBe(2);
    expect(summary.avgCtrPct).toBe(6);
    expect(summary.avgRetention30sPct).toBe(60);
    expect(summary.bestRetentionTitle).toBe('Setup chống ẩm mùa mưa Đà Nẵng');
    const scrubbedLesson = summary.logs.find((l) => l.title.includes('Setup'))?.lessonLearned ?? '';
    expect(scrubbedLesson).not.toContain('test@example.com');
    expect(scrubbedLesson).not.toContain('2.500.000₫');
  });

  it('scrubs PII in rule distillation prompts, distills feedback + retro logs, applies 90-day decay protecting pinned rules, and enforces <= 20 active rules', async () => {
    // 1. Privacy Airlock test on distillation prompt
    const prompt = buildSanitizedRuleDistillationPrompt({
      feedbackSummary: [
        {
          domain: 'outfit',
          vote: -1,
          reasonTag: 'too_hot',
          count: 3,
          sampleNote: 'Gửi user@gmail.com SĐT 0905123456 số nhà 45 Lê Duẩn giá 3.200.000₫'
        }
      ],
      retroLessons: [
        {
          platform: 'youtube',
          ctrPct: 7.2,
          retention30sPct: 64,
          lessonLearned: 'Xem link https://private.internal/doc chuyển 1.800.000đ'
        }
      ],
      existingActiveRules: []
    });
    expect(prompt.userText).not.toContain('user@gmail.com');
    expect(prompt.userText).not.toContain('0905123456');
    expect(prompt.userText).not.toContain('3.200.000₫');
    expect(prompt.userText).not.toContain('https://private.internal/doc');
    expect(prompt.userText).not.toContain('1.800.000đ');

    // 2. Submit feedback & run distillation endpoint
    await app.request(
      'http://localhost/api/feedback',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({
          domain: 'outfit',
          vote: -1,
          reasonTag: 'too_hot',
          context: { climateMode: 'extreme_heat' }
        })
      },
      env
    );
    await app.request(
      'http://localhost/api/feedback',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({
          domain: 'entertainment',
          vote: -1,
          reasonTag: 'too_slow'
        })
      },
      env
    );

    const distillRes = await app.request(
      'http://localhost/api/memory/distill',
      { method: 'POST', headers: { Cookie: cookie } },
      env
    );
    expect(distillRes.status).toBe(200);
    const distilled = (await distillRes.json()) as MemoryDistillationResult;
    expect(distilled.distilledFeedbackCount).toBeGreaterThanOrEqual(2);
    expect(distilled.addedRulesCount).toBeGreaterThanOrEqual(2);
    expect(distilled.overview.undistilledFeedbackCount).toBe(0);

    // 3. Test 90-day decay: pinned rule stays 1.0, unpinned rule decays and flags isDecayCandidate
    const oldDateIso = new Date(Date.now() - 105 * 86_400_000).toISOString();
    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO learned_rules
         (id, domain, rule_text, weight, pinned_by_user, active, last_confirmed_at, created_at, updated_at)
         VALUES ('rule-old-unpinned', 'outfit', 'Quy tắc cũ chưa ghim quá 90 ngày', 1.0, 0, 1, ?, ?, ?)`
      ).bind(oldDateIso, oldDateIso, oldDateIso),
      env.DB.prepare(
        `INSERT INTO learned_rules
         (id, domain, rule_text, weight, pinned_by_user, active, last_confirmed_at, created_at, updated_at)
         VALUES ('rule-old-pinned', 'general', 'Quy tắc đã ghim cố định cần bảo vệ', 1.0, 1, 1, ?, ?, ?)`
      ).bind(oldDateIso, oldDateIso, oldDateIso)
    ]);

    const decayRes = await applyMemoryDecay(env.DB);
    expect(decayRes.decayedRuleIds).toContain('rule-old-unpinned');
    expect(decayRes.decayedRuleIds).not.toContain('rule-old-pinned');

    const afterDecay = await loadMemoryOverview(env.DB);
    const unpinnedRule = afterDecay.rules.find((r) => r.id === 'rule-old-unpinned');
    const pinnedRule = afterDecay.rules.find((r) => r.id === 'rule-old-pinned');
    expect(unpinnedRule?.weight).toBeLessThan(1.0);
    expect(unpinnedRule?.isDecayCandidate).toBe(true);
    expect(pinnedRule?.weight).toBe(1.0);
    expect(pinnedRule?.isDecayCandidate).toBe(false);

    // 1-tap confirm resets weight to 1.0 and clears decay flag
    const confirmRes = await app.request(
      'http://localhost/api/memory/rules/rule-old-unpinned',
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ confirmNow: true })
      },
      env
    );
    expect(confirmRes.status).toBe(200);
    const confirmedRule = ((await confirmRes.json()) as { rule: { weight: number; isDecayCandidate: boolean } }).rule;
    expect(confirmedRule.weight).toBe(1.0);
    expect(confirmedRule.isDecayCandidate).toBe(false);

    // 4. Enforce <= 20 active rules SQLite trigger
    const currentRes = await app.request(
      'http://localhost/api/memory/rules',
      { headers: { Cookie: cookie } },
      env
    );
    const current = (await currentRes.json()) as MemoryOverview;
    const needed = 20 - current.activeCount;
    let lastAddedId = '';
    for (let i = 0; i < needed; i++) {
      const r = await app.request(
        'http://localhost/api/memory/rules',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Cookie: cookie },
          body: JSON.stringify({
            domain: 'general',
            ruleText: `Quy tắc kiểm thử số ${i + 1} để chạm mốc 20`,
            pinnedByUser: false
          })
        },
        env
      );
      expect(r.status).toBe(200);
      lastAddedId = ((await r.json()) as { rule: { id: string } }).rule.id;
    }

    // 21st active rule must return 409 LEARNED_RULES_LIMIT_EXCEEDED
    const rule21Res = await app.request(
      'http://localhost/api/memory/rules',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({
          domain: 'general',
          ruleText: 'Quy tắc thứ 21 vượt trần bộ nhớ AI',
          pinnedByUser: false
        })
      },
      env
    );
    expect(rule21Res.status).toBe(409);
    expect(((await rule21Res.json()) as { error: string }).error).toBe(
      'LEARNED_RULES_LIMIT_EXCEEDED'
    );

    // Deactivate 1, add 1, then try reactivating the deactivated one -> 409 via UPDATE trigger
    await app.request(
      `http://localhost/api/memory/rules/${lastAddedId}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ active: false })
      },
      env
    );
    const replacementRes = await app.request(
      'http://localhost/api/memory/rules',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({
          domain: 'general',
          ruleText: 'Quy tắc thay thế suất thứ 20 hợp lệ',
          pinnedByUser: false
        })
      },
      env
    );
    expect(replacementRes.status).toBe(200);

    const reactivateRes = await app.request(
      `http://localhost/api/memory/rules/${lastAddedId}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ active: true })
      },
      env
    );
    expect(reactivateRes.status).toBe(409);
    expect(((await reactivateRes.json()) as { error: string }).error).toBe(
      'LEARNED_RULES_LIMIT_EXCEEDED'
    );
  });

  it('hardens security & edge cases: 401 auth on Phase 3 routes, SSRF private-IP rejection, heavy_rain outerwear delta, unaccented Vietnamese đ color match, idempotent retro distillation, and dynamic fashion digest', async () => {
    // 1. Unauthenticated requests to Phase 3 endpoints must return 401
    for (const path of [
      '/api/memory/rules',
      '/api/entertainment/backlog',
      '/api/wardrobe/gaps',
      '/api/wardrobe/fashion-digest',
      '/api/content/trends-vn',
      '/api/content/retro'
    ]) {
      const unauth = await app.request(`http://localhost${path}`, {}, env);
      expect(unauth.status).toBe(401);
    }

    // 2. SSRF guard rejects loopback, private IPv4/IPv6, link-local metadata, http://, and .internal
    for (const badUrl of [
      'http://example.com/rss.xml',
      'https://127.0.0.1/rss.xml',
      'https://localhost:3100/api/health',
      'https://169.254.169.254/latest/meta-data/',
      'https://192.168.1.10/feed.xml',
      'https://10.0.0.5/feed.xml',
      'https://[::1]/feed.xml',
      'https://internal.service.local/rss'
    ]) {
      expect(await assertSafePublicHttpsUrl(badUrl)).toBeNull();
    }

    // 3. Unaccented Vietnamese 'Den' matches closet item 'Đen', and heavy_rain outerwear unlocks combos
    await env.DB.prepare(`DELETE FROM wardrobe_items WHERE category = 'outerwear'`).run();
    const gapsNoOuterRes = await app.request(
      'http://localhost/api/wardrobe/gaps',
      { headers: { Cookie: cookie } },
      env
    );
    const gapsNoOuter = (await gapsNoOuterRes.json()) as ClosetGapAnalysis;
    expect(gapsNoOuter.gapWarnings.some((w) => w.includes('áo khoác'))).toBe(true);

    const rainOuterCheckRes = await app.request(
      'http://localhost/api/wardrobe/purchase-check',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({
          name: 'Áo Khoác Chống Mưa Xanh Navy',
          category: 'outerwear',
          colorPrimary: 'Xanh Navy',
          material: 'waterproof',
          warmthLevel: 2,
          waterSafe: true,
          climateModes: ['heavy_rain', 'cool_humid']
        })
      },
      env
    );
    const rainOuterCheck = (await rainOuterCheckRes.json()) as PurchaseCheckResult;
    expect(rainOuterCheck.unlockedCombosDelta).toBeGreaterThan(0);
    expect(rainOuterCheck.climateModesImproved).toContain('heavy_rain');

    const unaccentedDupRes = await app.request(
      'http://localhost/api/wardrobe/purchase-check',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({
          name: 'Ao thun den tron',
          category: 'top',
          colorPrimary: 'Den',
          material: 'cotton',
          warmthLevel: 2,
          waterSafe: false,
          climateModes: ['dry_warm']
        })
      },
      env
    );
    const unaccentedDup = (await unaccentedDupRes.json()) as PurchaseCheckResult;
    expect(unaccentedDup.duplicateRisk).toBe('high');
    expect(unaccentedDup.similarOwnedItems.some((i) => i.colorPrimary === 'Đen')).toBe(true);

    // 4. Weekly fashion digest dynamically reflects closet changes even when week row is already cached
    await env.DB.prepare(`DELETE FROM trend_digests WHERE digest_type = 'fashion_weekly'`).run();
    await env.DB.prepare(`DELETE FROM wardrobe_items`).run();
    const emptyDigestRes = await app.request(
      'http://localhost/api/wardrobe/fashion-digest',
      { headers: { Cookie: cookie } },
      env
    );
    const emptyDigest = (await emptyDigestRes.json()) as FashionWeeklyDigest;
    expect(emptyDigest.formulas[0].matchedClosetItems).toHaveLength(0);

    await app.request(
      'http://localhost/api/wardrobe/seed-demo',
      { method: 'POST', headers: { Cookie: cookie } },
      env
    );
    const populatedDigestRes = await app.request(
      'http://localhost/api/wardrobe/fashion-digest',
      { headers: { Cookie: cookie } },
      env
    );
    const populatedDigest = (await populatedDigestRes.json()) as FashionWeeklyDigest;
    expect(populatedDigest.formulas[0].matchedClosetItems.length).toBeGreaterThan(0);

    // 5. Idempotent re-distillation: retro logs already marked distilled_at are NOT re-distilled
    const secondDistillRes = await app.request(
      'http://localhost/api/memory/distill',
      { method: 'POST', headers: { Cookie: cookie } },
      env
    );
    expect(secondDistillRes.status).toBe(200);
    const secondDistill = (await secondDistillRes.json()) as MemoryDistillationResult;
    expect(secondDistill.distilledFeedbackCount).toBe(0);
    expect(secondDistill.addedRulesCount).toBe(0);

    // 6. Nightly maintenance job runs cleanly and records system_job_runs without wiping last_ok_at
    await runNightlyMaintenanceJob(env);
    const jobRow = await env.DB.prepare(
      `SELECT last_status, last_ok_at FROM system_job_runs WHERE job_name = 'nightly_maintenance_cron'`
    ).first<{ last_status: string; last_ok_at: string | null }>();
    expect(jobRow?.last_status).toBe('ok');
    expect(jobRow?.last_ok_at).toBeTruthy();
  });

  it('surfaces retro_due conditional alert for 48h+ copied content ideas and clears it after logging 48h retro', async () => {
    const { dateVn } = getVnDateParts();
    const twoDaysAgo = addDaysVn(dateVn, -2);
    const ideaId = 'idea-retro-due-test';

    // Clean any previous retro logs & copied ideas so we isolate this alert cleanly
    await env.DB.prepare(`DELETE FROM content_retro_logs`).run();
    await env.DB.prepare(`DELETE FROM content_bridge_ideas`).run();
    await env.DB.prepare(`DELETE FROM tracker_docs WHERE id = ?`).bind(`d-${twoDaysAgo}`).run();

    await env.DB.prepare(
      `INSERT INTO content_bridge_ideas
       (id, date_vn, source_type, source_ref_id, source_summary, pillar, hooks_json, outline_json, status, created_at)
       VALUES (?, ?, 'custom', NULL, 'Review setup chống ẩm Đà Nẵng', 'Công nghệ', '["Hook 1"]', '["Ý 1"]', 'copied_to_studio', ?)`
    )
      .bind(ideaId, twoDaysAgo, new Date().toISOString())
      .run();

    // Mark briefing stale and fetch today's briefing
    await env.DB.prepare(`UPDATE daily_briefings SET status = 'stale' WHERE date_vn = ?`)
      .bind(dateVn)
      .run();
    const beforeRes = await app.request(
      'http://localhost/api/briefing/today',
      { headers: { Cookie: cookie } },
      env
    );
    expect(beforeRes.status).toBe(200);
    const beforeData = (await beforeRes.json()) as TodayBriefingResponse;
    expect(beforeData.conditionalCards.some((a) => a.type === 'retro_due')).toBe(true);

    // Log 48h retro tied to ideaId
    const logRes = await app.request(
      'http://localhost/api/content/retro',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({
          ideaId,
          title: 'Review setup chống ẩm Đà Nẵng',
          platform: 'youtube',
          ctrPct: 7.4,
          retention30sPct: 65,
          lessonLearned: 'Mở đầu bằng cảnh đo độ ẩm thật tăng giữ chân rõ rệt.'
        })
      },
      env
    );
    expect(logRes.status).toBe(200);

    // Re-fetch today's briefing -> retro_due alert must disappear
    const afterRes = await app.request(
      'http://localhost/api/briefing/today',
      { headers: { Cookie: cookie } },
      env
    );
    expect(afterRes.status).toBe(200);
    const afterData = (await afterRes.json()) as TodayBriefingResponse;
    expect(afterData.conditionalCards.some((a) => a.type === 'retro_due')).toBe(false);
  });
});
