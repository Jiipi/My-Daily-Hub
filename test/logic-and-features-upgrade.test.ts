import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { app } from '../src/server/index';
import type { Env } from '../src/server/env';
import { createSqliteDatabase } from '../src/server/db/sqlite-adapter';
import { resetSchemaReadyFlagForTests } from '../src/server/db/bootstrap';
import { loginAsDevOwner } from './helpers/auth-session';
import { addDaysVn, getVnDateParts } from '../src/shared/date-vn';
import type {
  Habit,
  PlannerTask,
  SavedLink,
  SavedMovie,
  SocialPostItem,
  TodayBriefingResponse
} from '../src/shared/types';

function getMondayOfWeekVn(dateVn: string): string {
  const [y, m, d] = dateVn.split('-').map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  const offset = dow === 0 ? -6 : 1 - dow;
  return addDaysVn(dateVn, offset);
}

describe('Phase 3 — Logic Fixes & 5 Cross-Module Features Upgrade', () => {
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
      PUBLIC_ORIGIN: 'https://hub.tranngochung.id.vn'
    };
    cookie = await loginAsDevOwner(env);
  });

  afterAll(() => {
    closeDb?.();
  });

  it('spawns next recurring task occurrence idempotently with reset subtasks & shifted schedule', async () => {
    const todayVn = getVnDateParts().dateVn;
    const tomorrowVn = addDaysVn(todayVn, 1);

    const createRes = await app.request(
      'http://localhost/api/tasks',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({
          title: 'Kiểm tra log máy chủ',
          dueDateVn: todayVn,
          scheduledStart: `${todayVn}T09:00`,
          scheduledEnd: `${todayVn}T10:00`,
          recurrenceRule: 'daily',
          subtasks: [
            { id: 's1', title: 'Xem lỗi 5xx', done: true },
            { id: 's2', title: 'Kiểm tra ổ đĩa', done: false }
          ]
        })
      },
      env
    );
    expect(createRes.status).toBe(201);
    const { task } = (await createRes.json()) as { task: PlannerTask };
    expect(task.recurrenceRule).toBe('daily');
    expect(task.subtasks).toHaveLength(2);

    // Complete task -> must spawn tomorrow's occurrence with reset subtasks
    const doneRes = await app.request(
      `http://localhost/api/tasks/${task.id}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ status: 'done' })
      },
      env
    );
    expect(doneRes.status).toBe(200);
    const doneBody = (await doneRes.json()) as {
      ok: boolean;
      task: PlannerTask;
      spawnedNextDueDateVn?: string;
      spawnedTaskId?: string;
    };
    expect(doneBody.spawnedNextDueDateVn).toBe(tomorrowVn);
    expect(doneBody.spawnedTaskId).toBeTruthy();

    // Uncheck & re-complete -> idempotent (no duplicate spawned task!)
    await app.request(
      `http://localhost/api/tasks/${task.id}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ status: 'todo' })
      },
      env
    );
    const redoneRes = await app.request(
      `http://localhost/api/tasks/${task.id}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ status: 'done' })
      },
      env
    );
    const redoneBody = (await redoneRes.json()) as { spawnedNextDueDateVn?: string };
    expect(redoneBody.spawnedNextDueDateVn).toBeUndefined();

    const listRes = await app.request(
      'http://localhost/api/tasks?status=todo',
      { headers: { Cookie: cookie } },
      env
    );
    const { tasks } = (await listRes.json()) as { tasks: PlannerTask[] };
    const spawnedMatches = tasks.filter(
      (t) => t.title === 'Kiểm tra log máy chủ' && t.dueDateVn === tomorrowVn
    );
    expect(spawnedMatches).toHaveLength(1);
    expect(spawnedMatches[0].scheduledStart).toBe(`${tomorrowVn}T09:00`);
    expect(spawnedMatches[0].scheduledEnd).toBe(`${tomorrowVn}T10:00`);
    expect(spawnedMatches[0].subtasks?.every((s) => s.done === false)).toBe(true);

    // Monthly clamping: 2026-01-31 -> 2026-02-28
    const monthlyRes = await app.request(
      'http://localhost/api/tasks',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({
          title: 'Đóng tiền điện tháng',
          dueDateVn: '2026-01-31',
          recurrenceRule: 'monthly'
        })
      },
      env
    );
    const { task: monthlyTask } = (await monthlyRes.json()) as { task: PlannerTask };
    const monthlyDone = await app.request(
      `http://localhost/api/tasks/${monthlyTask.id}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ status: 'done' })
      },
      env
    );
    const monthlyBody = (await monthlyDone.json()) as { spawnedNextDueDateVn?: string };
    expect(monthlyBody.spawnedNextDueDateVn).toBe('2026-02-28');
  });

  it('tracks quantitative habits dailyTarget and preserves weekly-target streak across rest days', async () => {
    const todayVn = getVnDateParts().dateVn;
    const currentMon = getMondayOfWeekVn(todayVn);
    const prevMon = addDaysVn(currentMon, -7);

    const createRes = await app.request(
      'http://localhost/api/habits',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({
          name: 'Uống nước đủ cốc',
          color: 'cobalt',
          targetPerWeek: 3,
          dailyTarget: 8,
          unitLabel: 'cốc'
        })
      },
      env
    );
    expect(createRes.status).toBe(201);
    const { habit } = (await createRes.json()) as { habit: Habit };
    expect(habit.dailyTarget).toBe(8);
    expect(habit.unitLabel).toBe('cốc');

    // Partial log (4/8) does NOT complete habit day
    await app.request(
      `http://localhost/api/habits/${habit.id}/logs/${todayVn}`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ value: 4 })
      },
      env
    );
    const afterPartial = (await (
      await app.request('http://localhost/api/habits', { headers: { Cookie: cookie } }, env)
    ).json()) as { habitStreaks: Record<string, number> };
    expect(afterPartial.habitStreaks[habit.id]).toBe(0);

    // Complete 3 non-consecutive days in previous calendar week (Mon, Wed, Fri)
    for (const offset of [0, 2, 4]) {
      await app.request(
        `http://localhost/api/habits/${habit.id}/logs/${addDaysVn(prevMon, offset)}`,
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json', Cookie: cookie },
          body: JSON.stringify({ value: 8 })
        },
        env
      );
    }

    // Weekly streak is 1 even before current week finishes!
    const afterPrevWeek = (await (
      await app.request('http://localhost/api/habits', { headers: { Cookie: cookie } }, env)
    ).json()) as { habitStreaks: Record<string, number> };
    expect(afterPrevWeek.habitStreaks[habit.id]).toBe(1);
  });

  it('merges note on duplicate saved link and supports markUnread', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response('not found', { status: 404 }));

    try {
      const first = await app.request(
        'http://localhost/api/saved-links',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Cookie: cookie },
          body: JSON.stringify({
            url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
            note: 'Ghi chú đầu tiên'
          })
        },
        env
      );
      expect(first.status).toBe(201);
      const { link } = (await first.json()) as { link: SavedLink };

      // Mark opened
      await app.request(
        `http://localhost/api/saved-links/${link.id}/opened`,
        { method: 'POST', headers: { Cookie: cookie } },
        env
      );

      // Re-save duplicate with second note -> must merge both notes
      const dup = await app.request(
        'http://localhost/api/saved-links',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Cookie: cookie },
          body: JSON.stringify({
            url: 'https://youtu.be/dQw4w9WgXcQ?si=tracking',
            note: 'Ghi chú bổ sung'
          })
        },
        env
      );
      const dupBody = (await dup.json()) as { duplicate: boolean; link: SavedLink };
      expect(dupBody.duplicate).toBe(true);
      expect(dupBody.link.note).toContain('Ghi chú đầu tiên');
      expect(dupBody.link.note).toContain('Ghi chú bổ sung');

      // Mark unread clears lastOpenedAt
      const unreadRes = await app.request(
        `http://localhost/api/saved-links/${link.id}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', Cookie: cookie },
          body: JSON.stringify({ markUnread: true })
        },
        env
      );
      expect(unreadRes.status).toBe(200);
      const unreadBody = (await unreadRes.json()) as { link: SavedLink };
      expect(unreadBody.link.lastOpenedAt).toBeNull();
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it('keeps worn outfit visible on Today briefing and emits Genshin/GDrive/CV Smart Alerts', async () => {
    const todayVn = getVnDateParts().dateVn;
    const nowIso = new Date().toISOString();

    // Seed starter wardrobe & mark today's suggested outfit as worn
    await app.request(
      'http://localhost/api/wardrobe/seed-demo',
      { method: 'POST', headers: { Cookie: cookie } },
      env
    );

    // Seed live alert triggers for Genshin (>=180 resin), GDrive (>=90% quota), and CV (>10 days sent)
    await env.DB.batch([
      env.DB.prepare(
        `INSERT OR REPLACE INTO genshin_accounts
         (id, label, game_uid, region, region_name, nickname, level, cookie_cipher, daily_note_json, created_at, updated_at)
         VALUES ('gs-test', 'Main', '800000001', 'os_asia', 'Asia', 'Traveler', 60, 'enc', ?, ?, ?)`
      ).bind(
        JSON.stringify({
          currentResin: 192,
          maxResin: 200,
          resinRecoverySec: 3840,
          resinFullAt: new Date(Date.now() + 3840_000).toISOString(),
          finishedTasks: 2,
          totalTasks: 4,
          isExtraTaskRewardReceived: false,
          currentHomeCoin: 1200,
          maxHomeCoin: 2400,
          homeCoinRecoverySec: 40000,
          homeCoinFullAt: new Date(Date.now() + 40000_000).toISOString(),
          remainResinDiscountNum: 3,
          resinDiscountNumLimit: 3,
          transformer: { obtained: true, ready: false, recoveryText: '2 ngày' },
          expeditions: [],
          fetchedAt: nowIso
        }),
        nowIso,
        nowIso
      ),
      env.DB.prepare(
        `INSERT OR REPLACE INTO gdrive_accounts
         (id, email, display_name, label, refresh_token_cipher, quota_limit_bytes, quota_usage_bytes, quota_drive_bytes, quota_trash_bytes, sync_status, created_at, updated_at)
         VALUES ('gd-test', 'backup@example.com', 'Backup', 'Kho Video', 'enc', 15000000000, 14200000000, 13000000000, 500000000, 'ok', ?, ?)`
      ).bind(nowIso, nowIso),
      env.DB.prepare(
        `INSERT OR REPLACE INTO tracker_docs (id, data_json, updated_at) VALUES ('apps', ?, ?)`
      ).bind(
        JSON.stringify({
          list: [
            {
              id: 'cv-stale-1',
              co: 'TechCorp VN',
              role: 'Backend Dev',
              track: 'web',
              date: addDaysVn(todayVn, -14),
              status: 'sent'
            }
          ]
        }),
        nowIso
      ),
      env.DB.prepare(`UPDATE daily_briefings SET status = 'stale' WHERE date_vn = ?`).bind(todayVn)
    ]);

    const firstBriefingRes = await app.request(
      'http://localhost/api/briefing/today',
      { headers: { Cookie: cookie } },
      env
    );
    expect(firstBriefingRes.status).toBe(200);
    const firstBriefing = (await firstBriefingRes.json()) as TodayBriefingResponse;

    const alertTypes = new Set(firstBriefing.conditionalCards.map((c) => c.type));
    expect(alertTypes.has('genshin_resin')).toBe(true);
    expect(alertTypes.has('gdrive_quota')).toBe(true);
    expect(alertTypes.has('cv_followup')).toBe(true);

    // Wear today's recommended outfit -> briefing must STILL show that worn outfit with isWornToday = true!
    const topPick = firstBriefing.outfitPicks[0];
    expect(topPick).toBeDefined();
    const wornIds = topPick.items.map((i) => i.id);
    expect(wornIds.length).toBeGreaterThanOrEqual(2);

    const wearRes = await app.request(
      'http://localhost/api/wardrobe/wear',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ itemIds: wornIds, source: 'deterministic_fallback' })
      },
      env
    );
    expect(wearRes.status).toBe(200);

    const afterWearBriefingRes = await app.request(
      'http://localhost/api/briefing/today',
      { headers: { Cookie: cookie } },
      env
    );
    const afterWearBriefing = (await afterWearBriefingRes.json()) as TodayBriefingResponse;
    const wornPick = afterWearBriefing.outfitPicks.find((p) => p.isWornToday);
    expect(wornPick).toBeDefined();
    expect(wornPick!.items.map((i) => i.id).sort()).toEqual([...wornIds].sort());
  });

  it('handles social post midnight wrap, campaign reschedule detach, and calendar reverse sync', async () => {
    const todayVn = getVnDateParts().dateVn;
    const tomorrowVn = addDaysVn(todayVn, 1);

    // 1. Midnight wrap: 23:58 -> next day 00:58 (end_at > start_at)
    const latePostRes = await app.request(
      'http://localhost/api/socials/posts',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({
          platform: 'tiktok',
          title: 'Clip đăng khuya',
          status: 'scheduled',
          scheduledDateVn: todayVn,
          scheduledTime: '23:58',
          pushToCalendar: true
        })
      },
      env
    );
    expect(latePostRes.status).toBe(201);
    const { post: latePost } = (await latePostRes.json()) as { post: SocialPostItem };
    expect(latePost.calendarEventId).toBeTruthy();

    const evRow = await env.DB.prepare(`SELECT start_at, end_at FROM planner_events WHERE id = ?`)
      .bind(latePost.calendarEventId!)
      .first<{ start_at: string; end_at: string }>();
    expect(evRow?.start_at).toBe(`${todayVn}T23:58`);
    expect(evRow?.end_at).toBe(`${tomorrowVn}T00:58`);
    expect(evRow!.end_at > evRow!.start_at).toBe(true);

    // 2. Campaign 1->2 detach on single post reschedule + reverse sync from PATCH /events/:id
    const campRes = await app.request(
      'http://localhost/api/socials/campaigns',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({
          title: 'Chiến dịch ra mắt',
          status: 'scheduled',
          scheduledDateVn: todayVn,
          scheduledTime: '19:00',
          platforms: ['youtube', 'tiktok'],
          pushToCalendar: true
        })
      },
      env
    );
    expect(campRes.status).toBe(201);
    const { posts: campPosts } = (await campRes.json()) as { posts: SocialPostItem[] };
    expect(campPosts).toHaveLength(2);
    const sharedEvId = campPosts[0].calendarEventId!;
    expect(campPosts[1].calendarEventId).toBe(sharedEvId);

    const reschedRes = await app.request(
      `http://localhost/api/socials/posts/${campPosts[0].id}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ scheduledTime: '20:30' })
      },
      env
    );
    const { post: detachedPost } = (await reschedRes.json()) as { post: SocialPostItem };
    expect(detachedPost.calendarEventId).toBeTruthy();
    expect(detachedPost.calendarEventId).not.toBe(sharedEvId);

    // Move detached event on Calendar -> must reverse-sync back to social_posts!
    const moveEvRes = await app.request(
      `http://localhost/api/events/${detachedPost.calendarEventId!}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({
          startAt: `${tomorrowVn}T15:00`,
          endAt: `${tomorrowVn}T16:00`
        })
      },
      env
    );
    expect(moveEvRes.status).toBe(200);

    const syncedPostRow = await env.DB.prepare(
      `SELECT scheduled_date_vn, scheduled_time FROM social_posts WHERE id = ?`
    )
      .bind(campPosts[0].id)
      .first<{ scheduled_date_vn: string; scheduled_time: string }>();
    expect(syncedPostRow?.scheduled_date_vn).toBe(tomorrowVn);
    expect(syncedPostRow?.scheduled_time).toBe('15:00');
  });

  it('rolls back tracker fundCredit on DELETE /api/cooling/:id, allows public GDrive OAuth callback, and cleans movie/game edits', async () => {
    const todayVn = getVnDateParts().dateVn;

    // 1. Cooling vault fundCredit rollback
    const coolCreate = await app.request(
      'http://localhost/api/cooling',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({
          title: 'Bàn phím cơ dự phòng',
          category: 'tech',
          priceVnd: 500000,
          isPlannedNeed: true
        })
      },
      env
    );
    const { id: coolId } = (await coolCreate.json()) as { id: string };

    await app.request(
      `http://localhost/api/cooling/${coolId}/resolve`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ action: 'drop_save_money' })
      },
      env
    );
    const creditRes = await app.request(
      `http://localhost/api/cooling/${coolId}/credit-fund`,
      { method: 'POST', headers: { Cookie: cookie } },
      env
    );
    expect(creditRes.status).toBe(200);

    const docBefore = await env.DB.prepare(`SELECT data_json FROM tracker_docs WHERE id = ?`)
      .bind(`d-${todayVn}`)
      .first<{ data_json: string }>();
    const parsedBefore = JSON.parse(docBefore!.data_json) as { money: number; fundCredit: number };
    expect(parsedBefore.fundCredit).toBeGreaterThanOrEqual(500000);

    const delCool = await app.request(
      `http://localhost/api/cooling/${coolId}`,
      { method: 'DELETE', headers: { Cookie: cookie } },
      env
    );
    expect(delCool.status).toBe(200);

    const docAfter = await env.DB.prepare(`SELECT data_json FROM tracker_docs WHERE id = ?`)
      .bind(`d-${todayVn}`)
      .first<{ data_json: string }>();
    const parsedAfter = JSON.parse(docAfter!.data_json) as { money: number; fundCredit: number };
    expect(parsedAfter.fundCredit).toBe(parsedBefore.fundCredit - 500000);
    expect(parsedAfter.money).toBe(parsedBefore.money - 500000);

    // 2. Public GDrive OAuth callback works without session cookie (returns 302 redirect, not 401)
    const oauthCbRes = await app.request(
      'http://localhost/api/gdrive/oauth/callback?state=invalid_state_test&code=dummy',
      { method: 'GET' },
      env
    );
    expect(oauthCbRes.status).toBe(302);
    expect(oauthCbRes.headers.get('location')).toContain('/drive?oauth_error=invalid_state');

    // 3. Movies manual edit normalizes network & recomputes canonical_key
    const movCreate = await app.request(
      'http://localhost/api/movies',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({
          title: 'Phim Gốc',
          year: 2024,
          kind: 'series',
          region: 'han_quoc',
          network: 'tvn'
        })
      },
      env
    );
    const { movie } = (await movCreate.json()) as { movie: SavedMovie };
    const movPatch = await app.request(
      `http://localhost/api/movies/${movie.id}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({
          title: 'Phim Đã Đổi Tên',
          year: 2025,
          network: 'netflix'
        })
      },
      env
    );
    const { movie: updatedMovie } = (await movPatch.json()) as { movie: SavedMovie };
    expect(updatedMovie.network).toBe('Netflix');
    expect(updatedMovie.canonicalKey).not.toBe(movie.canonicalKey);

    // 4. PATCH /api/games/:id resets stale price & historical_low when steamAppId changes
    await app.request(
      'http://localhost/api/games/seed-demo',
      { method: 'POST', headers: { Cookie: cookie } },
      env
    );
    const gamePatch = await app.request(
      'http://localhost/api/games/game-hades2',
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ steamAppId: '999999' })
      },
      env
    );
    expect(gamePatch.status).toBe(200);
    const gameRow = await env.DB.prepare(
      `SELECT steam_appid, current_price_vnd, historical_low_vnd, discount_pct FROM game_watchlist WHERE id = 'game-hades2'`
    ).first<{
      steam_appid: string;
      current_price_vnd: number | null;
      historical_low_vnd: number | null;
      discount_pct: number;
    }>();
    expect(gameRow?.steam_appid).toBe('999999');
    expect(gameRow?.current_price_vnd).toBeNull();
    expect(gameRow?.historical_low_vnd).toBeNull();
    expect(gameRow?.discount_pct).toBe(0);
  });
});
