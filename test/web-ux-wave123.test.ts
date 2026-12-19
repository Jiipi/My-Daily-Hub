import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { app } from '../src/server/index';
import type { Env } from '../src/server/env';
import { createSqliteDatabase } from '../src/server/db/sqlite-adapter';
import { resetSchemaReadyFlagForTests } from '../src/server/db/bootstrap';
import { loginAsDevOwner } from './helpers/auth-session';
import { addDaysVn, getVnDateParts, isoToDateVn } from '../src/shared/date-vn';
import type {
  FocusSessionsSummaryResponse,
  PlannerTask,
  UserPreferences
} from '../src/shared/types';

describe('Wave 1–3 Web UX Upgrades — Focus Sessions, VN Date Normalization & Coral/Pinned Preferences', () => {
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

  it('isoToDateVn converts UTC timestamps across midnight UTC+7 accurately and passes through YYYY-MM-DD', () => {
    // 18:30 UTC on Dec 16 == 01:30 VN on Dec 17
    expect(isoToDateVn('2026-12-16T18:30:00.000Z')).toBe('2026-12-17');
    // 16:59:59 UTC on Dec 16 == 23:59:59 VN on Dec 16
    expect(isoToDateVn('2026-12-16T16:59:59.000Z')).toBe('2026-12-16');
    // Plain YYYY-MM-DD passthrough
    expect(isoToDateVn('2026-12-17')).toBe('2026-12-17');
  });

  it('defaults preferences to coral editorial theme with pinnedNavIds and persists updates', async () => {
    const getRes = await app.request(
      'http://localhost/api/preferences',
      { headers: { Cookie: cookie } },
      env
    );
    expect(getRes.status).toBe(200);
    const initial = (await getRes.json()) as UserPreferences;
    expect(initial.accent).toBe('coral');
    expect(initial.customAccentHex).toBe('#cc785c');
    expect(initial.pinnedNavIds).toEqual([
      'today',
      'calendar',
      'tasks',
      'habits',
      'wardrobe'
    ]);

    const putRes = await app.request(
      'http://localhost/api/preferences',
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({
          pinnedNavIds: ['today', 'tasks', 'saved', 'content'],
          reducedMotion: 'always'
        })
      },
      env
    );
    expect(putRes.status).toBe(200);
    const updated = (await putRes.json()) as { preferences: UserPreferences };
    expect(updated.preferences.pinnedNavIds).toEqual(['today', 'tasks', 'saved', 'content']);
    expect(updated.preferences.reducedMotion).toBe('always');
  });

  it('records and aggregates Deep Work focus sessions by date and taskId and rejects invalid payloads', async () => {
    const todayVn = getVnDateParts().dateVn;
    const twoDaysAgoVn = addDaysVn(todayVn, -2);

    // Create a real task to link focus sessions against
    const taskRes = await app.request(
      'http://localhost/api/tasks',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({
          title: 'Viết đặc tả hệ thống Nhịp',
          dueDateVn: todayVn,
          priority: 2
        })
      },
      env
    );
    expect(taskRes.status).toBe(201);
    const { task } = (await taskRes.json()) as { task: PlannerTask };

    // Reject invalid duration (0 min)
    const badRes = await app.request(
      'http://localhost/api/focus-sessions',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ label: 'Invalid', durationMin: 0 })
      },
      env
    );
    expect(badRes.status).toBe(400);

    // Record 25m today linked to task
    const s1 = await app.request(
      'http://localhost/api/focus-sessions',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({
          label: task.title,
          durationMin: 25,
          taskId: task.id,
          dateVn: todayVn
        })
      },
      env
    );
    expect(s1.status).toBe(201);

    // Record 45m two days ago linked to same task
    const s2 = await app.request(
      'http://localhost/api/focus-sessions',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({
          label: task.title,
          durationMin: 45,
          taskId: task.id,
          dateVn: twoDaysAgoVn
        })
      },
      env
    );
    expect(s2.status).toBe(201);

    // Record 15m today unlinked (non-existent taskId gets safely nulled)
    const s3 = await app.request(
      'http://localhost/api/focus-sessions',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({
          label: 'Đọc tài liệu ngắn',
          durationMin: 15,
          taskId: 'non-existent-task-id',
          dateVn: todayVn
        })
      },
      env
    );
    expect(s3.status).toBe(201);
    const s3Json = (await s3.json()) as { session: { taskId: string | null } };
    expect(s3Json.session.taskId).toBeNull();

    // Query aggregated summary
    const summaryRes = await app.request(
      `http://localhost/api/focus-sessions?from=${addDaysVn(todayVn, -6)}&to=${todayVn}`,
      { headers: { Cookie: cookie } },
      env
    );
    expect(summaryRes.status).toBe(200);
    const summary = (await summaryRes.json()) as FocusSessionsSummaryResponse;
    expect(summary.todayMinutes).toBe(40); // 25 + 15
    expect(summary.weekMinutes).toBe(85); // 25 + 45 + 15
    expect(summary.minutesByDate[todayVn]).toBe(40);
    expect(summary.minutesByDate[twoDaysAgoVn]).toBe(45);
    expect(summary.minutesByTaskId[task.id]).toBe(70); // 25 + 45
    expect(summary.sessions.length).toBe(3);
  });
});
