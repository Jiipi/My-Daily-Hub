import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { app } from '../src/server/index';
import type { Env } from '../src/server/env';
import { createSqliteDatabase } from '../src/server/db/sqlite-adapter';
import {
  DEFAULT_PROFILE_DNA,
  ensureDatabaseReady,
  resetSchemaReadyFlagForTests
} from '../src/server/db/bootstrap';
import { loginAsDevOwner } from './helpers/auth-session';
import { addDaysVn, getVnDateParts } from '../src/shared/date-vn';
import { templatePlanOfDay } from '../src/shared/roadmap/logic';
import { TRACKER_PREFS_DEFAULT } from '../src/shared/roadmap/plan';
import { buildSanitizedBriefingPrompt } from '../src/server/privacy/airlock';
import type {
  DailyMit,
  Habit,
  HabitLog,
  PlannerEvent,
  PlannerTask,
  ProjectWip,
  TodayBriefingResponse,
  UnifiedCalendarItem,
  UserPreferences
} from '../src/shared/types';

describe('Nhịp Phase 2 — Planner, Calendar, Tasks, MIT Sync, Habits, Projects & Preferences API', () => {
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

  it('migrates legacy daily_mits table without task_id cleanly and idempotently', async () => {
    const legacyDb = createSqliteDatabase(':memory:');
    try {
      await legacyDb
        .prepare(
          `CREATE TABLE projects_wip (
            id TEXT PRIMARY KEY,
            domain TEXT NOT NULL,
            title TEXT NOT NULL,
            status TEXT NOT NULL,
            notes TEXT,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
          )`
        )
        .run();
      await legacyDb
        .prepare(
          `CREATE TABLE daily_mits (
            id TEXT PRIMARY KEY,
            date_vn TEXT NOT NULL,
            slot INTEGER NOT NULL CHECK (slot IN (1, 2, 3)),
            project_id TEXT REFERENCES projects_wip(id) ON DELETE SET NULL,
            title TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'todo' CHECK (status IN ('todo', 'done', 'skipped')),
            completed_at TEXT,
            UNIQUE (date_vn, slot)
          )`
        )
        .run();

      await ensureDatabaseReady(legacyDb, false);
      const cols1 = await legacyDb
        .prepare(`PRAGMA table_info(daily_mits)`)
        .all<{ name: string }>();
      expect(cols1.results.some((c) => c.name === 'task_id')).toBe(true);

      // Re-run after clearing in-memory cache to verify PRAGMA guard skips duplicate ALTER TABLE
      resetSchemaReadyFlagForTests();
      await ensureDatabaseReady(legacyDb, false);
      const cols2 = await legacyDb
        .prepare(`PRAGMA table_info(daily_mits)`)
        .all<{ name: string }>();
      expect(cols2.results.filter((c) => c.name === 'task_id')).toHaveLength(1);
    } finally {
      legacyDb.close();
      resetSchemaReadyFlagForTests();
    }
  });

  it('requires PIN session auth for all new planner endpoints', async () => {
    const urls = [
      'http://localhost/api/calendar',
      'http://localhost/api/tasks',
      'http://localhost/api/projects',
      'http://localhost/api/habits',
      'http://localhost/api/habits/logs',
      'http://localhost/api/preferences'
    ];
    for (const url of urls) {
      const res = await app.request(url, undefined, env);
      expect(res.status).toBe(401);
    }
  });

  it('validates VN local datetimes strictly and supports Planner Events CRUD + briefing stale invalidation', async () => {
    const { dateVn } = getVnDateParts();

    // Prime today's briefing so status is non-stale
    const primeRes = await app.request(
      'http://localhost/api/briefing/today',
      { headers: { Cookie: cookie } },
      env
    );
    expect(primeRes.status).toBe(200);

    // Reject invalid calendar dates, out-of-range hours/minutes, and non-all-day endAt <= startAt
    const badPayloads = [
      { title: 'Invalid Feb 30', startAt: '2026-02-30T09:00', endAt: '2026-02-30T10:00' },
      { title: 'Hour 24', startAt: `${dateVn}T24:00`, endAt: `${dateVn}T23:59` },
      { title: 'Minute 60', startAt: `${dateVn}T09:60`, endAt: `${dateVn}T10:30` },
      { title: 'Equal non-all-day', startAt: `${dateVn}T10:00`, endAt: `${dateVn}T10:00`, allDay: false },
      { title: 'Reversed times', startAt: `${dateVn}T11:00`, endAt: `${dateVn}T10:00`, allDay: false }
    ];

    for (const bad of badPayloads) {
      const res = await app.request(
        'http://localhost/api/events',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Cookie: cookie },
          body: JSON.stringify(bad)
        },
        env
      );
      expect(res.status).toBe(400);
    }

    // All-day event allows endAt === startAt
    const allDayRes = await app.request(
      'http://localhost/api/events',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({
          title: 'Ngày nghỉ lễ cả ngày',
          startAt: `${dateVn}T00:00`,
          endAt: `${dateVn}T00:00`,
          allDay: true,
          color: 'sage'
        })
      },
      env
    );
    expect(allDayRes.status).toBe(201);
    const { event: allDayEvent } = (await allDayRes.json()) as { event: PlannerEvent };
    expect(allDayEvent.allDay).toBe(true);

    // Briefing should now be marked stale because event touches today
    const staleRow = await env.DB.prepare(
      `SELECT status FROM daily_briefings WHERE date_vn = ?`
    )
      .bind(dateVn)
      .first<{ status: string }>();
    expect(staleRow?.status).toBe('stale');

    // Moving an existing all-day event to another day with startAt === endAt without repeating allDay succeeds
    const nextDay = addDaysVn(dateVn, 1);
    const moveAllDay = await app.request(
      `http://localhost/api/events/${allDayEvent.id}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({
          startAt: `${nextDay}T00:00`,
          endAt: `${nextDay}T00:00`
        })
      },
      env
    );
    expect(moveAllDay.status).toBe(200);

    // Patching allDay from true -> false while startAt === endAt must fail with 400
    const badPatch = await app.request(
      `http://localhost/api/events/${allDayEvent.id}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ allDay: false })
      },
      env
    );
    expect(badPatch.status).toBe(400);

    // Valid PATCH updates event
    const okPatch = await app.request(
      `http://localhost/api/events/${allDayEvent.id}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({
          title: 'Buổi chiều làm việc sâu',
          allDay: false,
          startAt: `${dateVn}T14:00`,
          endAt: `${dateVn}T16:00`,
          color: 'plum'
        })
      },
      env
    );
    expect(okPatch.status).toBe(200);
    const { event: patched } = (await okPatch.json()) as { event: PlannerEvent };
    expect(patched.title).toBe('Buổi chiều làm việc sâu');
    expect(patched.color).toBe('plum');

    // Delete event
    const delRes = await app.request(
      `http://localhost/api/events/${allDayEvent.id}`,
      { method: 'DELETE', headers: { Cookie: cookie } },
      env
    );
    expect(delRes.status).toBe(200);

    const delAgain = await app.request(
      `http://localhost/api/events/${allDayEvent.id}`,
      { method: 'DELETE', headers: { Cookie: cookie } },
      env
    );
    expect(delAgain.status).toBe(404);
  });

  it('merges 3 sources (planner_events, Google calendar_day_context, scheduled tasks) in GET /api/calendar', async () => {
    const { dateVn } = getVnDateParts();
    const targetDay = addDaysVn(dateVn, 2);

    // Invalid date range rejected
    const badRange = await app.request(
      `http://localhost/api/calendar?from=${targetDay}&to=${dateVn}`,
      { headers: { Cookie: cookie } },
      env
    );
    expect(badRange.status).toBe(400);

    // 1. Planner event
    const evRes = await app.request(
      'http://localhost/api/events',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({
          title: 'Review kiến trúc Nhịp',
          startAt: `${targetDay}T10:30`,
          endAt: `${targetDay}T11:30`,
          color: 'cobalt',
          category: 'work_meeting'
        })
      },
      env
    );
    expect(evRes.status).toBe(201);
    const { id: evId } = (await evRes.json()) as { id: string };

    // 2. Google calendar_day_context row
    await env.DB.prepare(
      `INSERT INTO calendar_day_context
       (id, date_vn, event_uid, time_slot, private_title, sanitized_category, location_mode, formality, synced_at)
       VALUES (?, ?, ?, '08:00-09:00', 'Google Standup Riêng', 'work_meeting', 'indoor', 'smart_casual', ?)`
    )
      .bind('cal-google-test-1', targetDay, 'uid-google-1', new Date().toISOString())
      .run();

    // 3. Scheduled active task + archived scheduled task (must be excluded)
    const activeTaskRes = await app.request(
      'http://localhost/api/tasks',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({
          title: 'Viết API calendar hợp nhất',
          priority: 3,
          scheduledStart: `${targetDay}T14:00`,
          scheduledEnd: `${targetDay}T15:30`
        })
      },
      env
    );
    expect(activeTaskRes.status).toBe(201);
    const { id: scheduledTaskId } = (await activeTaskRes.json()) as { id: string };

    const archivedTaskRes = await app.request(
      'http://localhost/api/tasks',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({
          title: 'Việc đã lưu trữ không hiện lên lịch',
          status: 'archived',
          scheduledStart: `${targetDay}T16:00`,
          scheduledEnd: `${targetDay}T17:00`
        })
      },
      env
    );
    expect(archivedTaskRes.status).toBe(201);

    const calRes = await app.request(
      `http://localhost/api/calendar?from=${targetDay}&to=${targetDay}`,
      { headers: { Cookie: cookie } },
      env
    );
    expect(calRes.status).toBe(200);
    const { items } = (await calRes.json()) as { items: UnifiedCalendarItem[] };

    expect(items).toHaveLength(3);
    expect(items[0]).toMatchObject({
      id: 'cal-google-test-1',
      source: 'google',
      readonly: true,
      color: 'slate',
      startAt: `${targetDay}T08:00`,
      endAt: `${targetDay}T09:00`,
      title: 'Google Standup Riêng'
    });
    expect(items[1]).toMatchObject({
      id: evId,
      source: 'planner',
      readonly: false,
      color: 'cobalt',
      startAt: `${targetDay}T10:30`,
      endAt: `${targetDay}T11:30`
    });
    expect(items[2]).toMatchObject({
      id: scheduledTaskId,
      source: 'task',
      readonly: false,
      taskId: scheduledTaskId,
      taskStatus: 'todo',
      priority: 3,
      startAt: `${targetDay}T14:00`,
      endAt: `${targetDay}T15:30`
    });

    // Omitting from/to defaults to current VN week cleanly
    const defaultWeekRes = await app.request(
      'http://localhost/api/calendar',
      { headers: { Cookie: cookie } },
      env
    );
    expect(defaultWeekRes.status).toBe(200);
  });

  it('supports Tasks filters, atomic reorder, and bidirectional MIT <-> Task transaction sync', async () => {
    const { dateVn } = getVnDateParts();

    // Create inbox task (no dueDateVn, no projectId, no scheduledStart)
    const t1Res = await app.request(
      'http://localhost/api/tasks',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ title: 'Việc hộp thư đến #1', priority: 2 })
      },
      env
    );
    expect(t1Res.status).toBe(201);
    const { task: t1 } = (await t1Res.json()) as { task: PlannerTask };

    // Create dated task
    const t2Res = await app.request(
      'http://localhost/api/tasks',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({
          title: 'Việc trọng tâm liên kết MIT',
          dueDateVn: dateVn,
          priority: 3
        })
      },
      env
    );
    expect(t2Res.status).toBe(201);
    const { task: t2 } = (await t2Res.json()) as { task: PlannerTask };
    expect(t2.sortOrder).toBeGreaterThan(t1.sortOrder);

    // Filter inbox=1 should return t1 and exclude dated t2
    const inboxRes = await app.request(
      'http://localhost/api/tasks?inbox=1',
      { headers: { Cookie: cookie } },
      env
    );
    const { tasks: inboxTasks } = (await inboxRes.json()) as { tasks: PlannerTask[] };
    expect(inboxTasks.some((t) => t.id === t1.id)).toBe(true);
    expect(inboxTasks.some((t) => t.id === t2.id)).toBe(false);

    // Atomic reorder swaps t2 ahead of t1
    const reorderRes = await app.request(
      'http://localhost/api/tasks/reorder',
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({
          items: [
            { id: t2.id, sortOrder: 10 },
            { id: t1.id, sortOrder: 20 }
          ]
        })
      },
      env
    );
    expect(reorderRes.status).toBe(200);

    const orderedRes = await app.request(
      'http://localhost/api/tasks?status=todo',
      { headers: { Cookie: cookie } },
      env
    );
    const { tasks: orderedTasks } = (await orderedRes.json()) as { tasks: PlannerTask[] };
    const idx2 = orderedTasks.findIndex((t) => t.id === t2.id);
    const idx1 = orderedTasks.findIndex((t) => t.id === t1.id);
    expect(idx2).toBeGreaterThanOrEqual(0);
    expect(idx2).toBeLessThan(idx1);

    // Promote t2 to MIT slot 3 via POST /api/mits with taskId
    const mitRes = await app.request(
      'http://localhost/api/mits',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ slot: 3, title: t2.title, taskId: t2.id })
      },
      env
    );
    expect(mitRes.status).toBe(200);
    const { id: mitId } = (await mitRes.json()) as { id: string };

    // Verify GET /api/tasks exposes mitId and mitSlot
    const withMitRes = await app.request(
      `http://localhost/api/tasks?dueDateVn=${dateVn}`,
      { headers: { Cookie: cookie } },
      env
    );
    const { tasks: datedTasks } = (await withMitRes.json()) as { tasks: PlannerTask[] };
    const linkedTask = datedTasks.find((t) => t.id === t2.id)!;
    expect(linkedTask.mitId).toBe(mitId);
    expect(linkedTask.mitSlot).toBe(3);

    // Verify GET /api/briefing/today exposes taskId on DailyMit
    const briefingRes = await app.request(
      'http://localhost/api/briefing/today',
      { headers: { Cookie: cookie } },
      env
    );
    const briefing = (await briefingRes.json()) as TodayBriefingResponse;
    const slot3Mit = briefing.mits.find((m) => m.id === mitId)!;
    expect(slot3Mit.taskId).toBe(t2.id);
    expect(slot3Mit.status).toBe('todo');

    // 1. Task -> MIT sync (done)
    const taskDoneRes = await app.request(
      `http://localhost/api/tasks/${t2.id}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ status: 'done' })
      },
      env
    );
    expect(taskDoneRes.status).toBe(200);

    const mitAfterTaskDone = await env.DB.prepare(
      `SELECT status, completed_at FROM daily_mits WHERE id = ?`
    )
      .bind(mitId)
      .first<{ status: string; completed_at: string | null }>();
    expect(mitAfterTaskDone?.status).toBe('done');
    expect(mitAfterTaskDone?.completed_at).not.toBeNull();

    const briefingStatusAfterTaskDone = await env.DB.prepare(
      `SELECT status FROM daily_briefings WHERE date_vn = ?`
    )
      .bind(dateVn)
      .first<{ status: string }>();
    expect(briefingStatusAfterTaskDone?.status).toBe('stale');

    // 2. MIT -> Task sync (todo)
    const mitTodoRes = await app.request(
      `http://localhost/api/mits/${mitId}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ status: 'todo' })
      },
      env
    );
    expect(mitTodoRes.status).toBe(200);

    const taskAfterMitTodo = await env.DB.prepare(
      `SELECT status, completed_at FROM tasks WHERE id = ?`
    )
      .bind(t2.id)
      .first<{ status: string; completed_at: string | null }>();
    expect(taskAfterMitTodo?.status).toBe('todo');
    expect(taskAfterMitTodo?.completed_at).toBeNull();

    // 3. MIT -> Task sync (done)
    const mitDoneRes = await app.request(
      `http://localhost/api/mits/${mitId}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ status: 'done' })
      },
      env
    );
    expect(mitDoneRes.status).toBe(200);

    const taskAfterMitDone = await env.DB.prepare(
      `SELECT status, completed_at FROM tasks WHERE id = ?`
    )
      .bind(t2.id)
      .first<{ status: string; completed_at: string | null }>();
    expect(taskAfterMitDone?.status).toBe('done');
    expect(taskAfterMitDone?.completed_at).not.toBeNull();

    // 4. Delete task cleanly unlinks MIT task_id
    const delTaskRes = await app.request(
      `http://localhost/api/tasks/${t2.id}`,
      { method: 'DELETE', headers: { Cookie: cookie } },
      env
    );
    expect(delTaskRes.status).toBe(200);

    const mitAfterTaskDelete = await env.DB.prepare(
      `SELECT task_id FROM daily_mits WHERE id = ?`
    )
      .bind(mitId)
      .first<{ task_id: string | null }>();
    expect(mitAfterTaskDelete?.task_id).toBeNull();
  });

  it('merges planner_events into Morning Briefing alerts & outfit context while upholding Privacy Airlock zero-title-leakage', async () => {
    const { dateVn } = getVnDateParts();
    const secretTitle = 'Phỏng vấn bí mật CEO Tuấn 0905888999 tại 128 Nguyễn Văn Linh';

    // Simulate heavy rain (peak rain hours include 17:00)
    await app.request(
      'http://localhost/api/simulation/weather',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ preset: 'heavy_rain_oct' })
      },
      env
    );

    const createEvRes = await app.request(
      'http://localhost/api/events',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({
          title: secretTitle,
          startAt: `${dateVn}T17:00`,
          endAt: `${dateVn}T18:30`,
          color: 'terracotta',
          locationMode: 'outdoor',
          formality: 'formal',
          category: 'work_meeting'
        })
      },
      env
    );
    expect(createEvRes.status).toBe(201);
    const { id: plannerEvId } = (await createEvRes.json()) as { id: string };

    const briefingRes = await app.request(
      'http://localhost/api/briefing/today',
      { headers: { Cookie: cookie } },
      env
    );
    expect(briefingRes.status).toBe(200);
    const briefing = (await briefingRes.json()) as TodayBriefingResponse;

    // Merged calendarEvents contains the planner event (for owner UI & local alerts)
    const foundPlannerEv = briefing.calendarEvents.find((e) => e.id === plannerEvId);
    expect(foundPlannerEv).toBeDefined();
    expect(foundPlannerEv?.timeSlot).toBe('17:00-18:30');
    expect(foundPlannerEv?.sanitizedCategory).toBe('work_meeting');
    expect(foundPlannerEv?.locationMode).toBe('outdoor');
    expect(foundPlannerEv?.formality).toBe('formal');

    // Local alert reflects rain overlap with the planner event
    expect(briefing.calendarAlerts.some((a) => a.includes('17:00-18:30'))).toBe(true);

    // Privacy Airlock: buildSanitizedBriefingPrompt NEVER leaks privateTitle or title
    const prompt = buildSanitizedBriefingPrompt({
      dateVn,
      climateMode: briefing.climate.mode,
      weather: briefing.weather,
      dna: { ...DEFAULT_PROFILE_DNA, updatedAt: new Date().toISOString() },
      calendarSlots: briefing.calendarEvents.map((e) => ({
        timeSlot: e.timeSlot,
        privateTitle: e.privateTitle,
        title: e.privateTitle,
        sanitizedCategory: e.sanitizedCategory,
        locationMode: e.locationMode,
        formality: e.formality
      })),
      mitTitles: [],
      learnedRules: []
    });

    expect(prompt.userText).not.toContain('Phỏng vấn bí mật');
    expect(prompt.userText).not.toContain('CEO Tuấn');
    expect(prompt.userText).not.toContain('0905888999');
    expect(prompt.userText).not.toContain('128 Nguyễn Văn Linh');
    expect(prompt.userText).toContain('17:00-18:30');
    expect(prompt.userText).toContain('work_meeting');
  });

  it('supports Projects GET/PATCH/DELETE while enforcing SQLite WIP <= 3 limit (409)', async () => {
    const listBefore = await app.request(
      'http://localhost/api/projects',
      { headers: { Cookie: cookie } },
      env
    );
    expect(listBefore.status).toBe(200);
    const { projects: initialProjects } = (await listBefore.json()) as { projects: ProjectWip[] };

    // Fill active projects up to exactly 3
    let activeCount = initialProjects.filter((p) => p.status === 'active').length;
    const createdIds: string[] = [];
    while (activeCount < 3) {
      const res = await app.request(
        'http://localhost/api/projects',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Cookie: cookie },
          body: JSON.stringify({ domain: 'personal', title: `Active WIP #${activeCount + 1}` })
        },
        env
      );
      expect(res.status).toBe(200);
      const { id } = (await res.json()) as { id: string };
      createdIds.push(id);
      activeCount++;
    }

    const targetId = createdIds[0] ?? initialProjects[0].id;

    // Pause target project via PATCH /api/projects/:id and edit metadata
    const pauseRes = await app.request(
      `http://localhost/api/projects/${targetId}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({
          title: 'Dự án đã tạm dừng',
          notes: 'Cập nhật ghi chú',
          status: 'paused'
        })
      },
      env
    );
    expect(pauseRes.status).toBe(200);
    const { project: pausedProj } = (await pauseRes.json()) as { project: ProjectWip };
    expect(pausedProj.title).toBe('Dự án đã tạm dừng');
    expect(pausedProj.status).toBe('paused');

    // Create a replacement active project so active count is back to 3
    const replRes = await app.request(
      'http://localhost/api/projects',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ domain: 'work', title: 'Dự án thế chỗ #3' })
      },
      env
    );
    expect(replRes.status).toBe(200);
    const { id: replId } = (await replRes.json()) as { id: string };

    // Trying to re-activate pausedProj via PATCH /api/projects/:id MUST return 409 WIP_LIMIT_EXCEEDED
    const wipConflict = await app.request(
      `http://localhost/api/projects/${targetId}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ status: 'active' })
      },
      env
    );
    expect(wipConflict.status).toBe(409);
    const conflictBody = (await wipConflict.json()) as { error: string };
    expect(conflictBody.error).toBe('WIP_LIMIT_EXCEEDED');

    // DELETE project removes it cleanly
    const delProj = await app.request(
      `http://localhost/api/projects/${replId}`,
      { method: 'DELETE', headers: { Cookie: cookie } },
      env
    );
    expect(delProj.status).toBe(200);
  });

  it('supports Habits CRUD, soft-archive vs hard-delete, and Habit Logs upsert/delete', async () => {
    const { dateVn } = getVnDateParts();

    const createRes = await app.request(
      'http://localhost/api/habits',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ name: 'Đọc sách 20 phút', color: 'sage', targetPerWeek: 6 })
      },
      env
    );
    expect(createRes.status).toBe(201);
    const { habit } = (await createRes.json()) as { habit: Habit };
    expect(habit.targetPerWeek).toBe(6);

    // Update habit
    const patchRes = await app.request(
      `http://localhost/api/habits/${habit.id}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ name: 'Đọc sách kỹ thuật 30 phút', targetPerWeek: 5 })
      },
      env
    );
    expect(patchRes.status).toBe(200);
    const { habit: updatedHabit } = (await patchRes.json()) as { habit: Habit };
    expect(updatedHabit.name).toBe('Đọc sách kỹ thuật 30 phút');

    // Reject invalid log date and value > 100
    const badDateLog = await app.request(
      `http://localhost/api/habits/${habit.id}/logs/2026-02-31`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ value: 1 })
      },
      env
    );
    expect(badDateLog.status).toBe(400);

    const badValLog = await app.request(
      `http://localhost/api/habits/${habit.id}/logs/${dateVn}`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ value: 101 })
      },
      env
    );
    expect(badValLog.status).toBe(400);

    // Upsert log value = 1, then update to 2
    const putLog1 = await app.request(
      `http://localhost/api/habits/${habit.id}/logs/${dateVn}`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ value: 1 })
      },
      env
    );
    expect(putLog1.status).toBe(200);

    const putLog2 = await app.request(
      `http://localhost/api/habits/${habit.id}/logs/${dateVn}`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ value: 2 })
      },
      env
    );
    expect(putLog2.status).toBe(200);

    const logsRes = await app.request(
      `http://localhost/api/habits/logs?from=${dateVn}&to=${dateVn}`,
      { headers: { Cookie: cookie } },
      env
    );
    expect(logsRes.status).toBe(200);
    const { logs } = (await logsRes.json()) as { logs: HabitLog[] };
    expect(logs.find((l) => l.habitId === habit.id && l.dateVn === dateVn)?.value).toBe(2);

    // Setting value = 0 deletes the log row
    const clearLog = await app.request(
      `http://localhost/api/habits/${habit.id}/logs/${dateVn}`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ value: 0 })
      },
      env
    );
    expect(clearLog.status).toBe(200);
    const logsAfterClear = await app.request(
      `http://localhost/api/habits/logs?from=${dateVn}&to=${dateVn}`,
      { headers: { Cookie: cookie } },
      env
    );
    const { logs: clearedLogs } = (await logsAfterClear.json()) as { logs: HabitLog[] };
    expect(clearedLogs.some((l) => l.habitId === habit.id)).toBe(false);

    // Soft-archive by default
    const softDel = await app.request(
      `http://localhost/api/habits/${habit.id}`,
      { method: 'DELETE', headers: { Cookie: cookie } },
      env
    );
    expect(softDel.status).toBe(200);

    const activeListRes = await app.request(
      'http://localhost/api/habits',
      { headers: { Cookie: cookie } },
      env
    );
    const { habits: activeHabits } = (await activeListRes.json()) as { habits: Habit[] };
    expect(activeHabits.some((h) => h.id === habit.id)).toBe(false);

    const allListRes = await app.request(
      'http://localhost/api/habits?includeArchived=1',
      { headers: { Cookie: cookie } },
      env
    );
    const { habits: allHabits } = (await allListRes.json()) as { habits: Habit[] };
    const archivedHabit = allHabits.find((h) => h.id === habit.id)!;
    expect(archivedHabit.archivedAt).not.toBeNull();

    // Hard-delete removes habit completely
    const hardDel = await app.request(
      `http://localhost/api/habits/${habit.id}?hard=1`,
      { method: 'DELETE', headers: { Cookie: cookie } },
      env
    );
    expect(hardDel.status).toBe(200);

    const afterHardRes = await app.request(
      'http://localhost/api/habits?includeArchived=1',
      { headers: { Cookie: cookie } },
      env
    );
    const { habits: afterHard } = (await afterHardRes.json()) as { habits: Habit[] };
    expect(afterHard.some((h) => h.id === habit.id)).toBe(false);
  });

  it('serves clean UserPreferences defaults and persists validated updates', async () => {
    const getDef = await app.request(
      'http://localhost/api/preferences',
      { headers: { Cookie: cookie } },
      env
    );
    expect(getDef.status).toBe(200);
    const defPrefs = (await getDef.json()) as UserPreferences;
    expect(defPrefs).toEqual({
      theme: 'system',
      accent: 'coral',
      customAccentHex: '#cc785c',
      density: 'comfortable',
      pinnedNavIds: ['today', 'calendar', 'tasks', 'habits', 'wardrobe'],
      weekStartsOn: 1,
      timeFormat: '24h',
      defaultCalendarView: 'week',
      reducedMotion: 'system',
      showTemplateSchedule: false,
      roadmapModeEnabled: false,
      wallpaperEnabled: false,
      wallpaperUrl: null,
      wallpaperOpacity: 0.3
    });

    // Reject invalid accent preset
    const badPref = await app.request(
      'http://localhost/api/preferences',
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ accent: 'neon-rainbow' })
      },
      env
    );
    expect(badPref.status).toBe(400);

    // Update valid preferences
    const putPref = await app.request(
      'http://localhost/api/preferences',
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({
          theme: 'dark',
          accent: 'emerald',
          weekStartsOn: 0,
          defaultCalendarView: 'day',
          reducedMotion: 'always',
          showTemplateSchedule: true,
          roadmapModeEnabled: true
        })
      },
      env
    );
    expect(putPref.status).toBe(200);

    const getUpdated = await app.request(
      'http://localhost/api/preferences',
      { headers: { Cookie: cookie } },
      env
    );
    expect(getUpdated.status).toBe(200);
    const updatedPrefs = (await getUpdated.json()) as UserPreferences;
    expect(updatedPrefs).toEqual({
      theme: 'dark',
      accent: 'emerald',
      customAccentHex: '#cc785c',
      density: 'comfortable',
      pinnedNavIds: ['today', 'calendar', 'tasks', 'habits', 'wardrobe'],
      weekStartsOn: 0,
      timeFormat: '24h',
      defaultCalendarView: 'day',
      reducedMotion: 'always',
      showTemplateSchedule: true,
      roadmapModeEnabled: true,
      wallpaperEnabled: false,
      wallpaperUrl: null,
      wallpaperOpacity: 0.3
    });
  });

  it('computes real activityStreakDays & per-habit streaks and supports safe DELETE /api/mits/:id?keepTask=1', async () => {
    const { dateVn: todayVn } = getVnDateParts();
    const yesterdayVn = addDaysVn(todayVn, -1);
    const twoDaysAgoVn = addDaysVn(todayVn, -2);

    // 1. Create a habit and log 3 consecutive days (twoDaysAgo, yesterday, today)
    const createHabitRes = await app.request(
      'http://localhost/api/habits',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ name: 'Uống 2L nước', color: 'cobalt', targetPerWeek: 7 })
      },
      env
    );
    expect(createHabitRes.status).toBe(201);
    const { habit } = (await createHabitRes.json()) as { habit: Habit };

    for (const d of [twoDaysAgoVn, yesterdayVn, todayVn]) {
      const logRes = await app.request(
        `http://localhost/api/habits/${habit.id}/logs/${d}`,
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json', Cookie: cookie },
          body: JSON.stringify({ value: 1 })
        },
        env
      );
      expect(logRes.status).toBe(200);
    }

    const listRes = await app.request(
      'http://localhost/api/habits',
      { headers: { Cookie: cookie } },
      env
    );
    expect(listRes.status).toBe(200);
    const listBody = (await listRes.json()) as {
      habits: Habit[];
      activityStreakDays: number;
      habitStreaks: Record<string, number>;
    };
    expect(listBody.activityStreakDays).toBeGreaterThanOrEqual(3);
    expect(listBody.habitStreaks[habit.id]).toBe(3);

    // 2. DELETE /api/mits/:id?keepTask=1 unpins MIT without deleting auto-created task-mit-*
    const autoMitRes = await app.request(
      'http://localhost/api/mits',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({
          slot: 1,
          title: 'Việc giữ lại khi bỏ sao',
          dateVn: todayVn,
          autoCreateTask: true
        })
      },
      env
    );
    expect(autoMitRes.status).toBe(200);
    const autoMit = (await autoMitRes.json()) as { id: string; taskId: string };
    expect(autoMit.taskId).toBeTruthy();

    const unpinRes = await app.request(
      `http://localhost/api/mits/${encodeURIComponent(autoMit.id)}?keepTask=1`,
      { method: 'DELETE', headers: { Cookie: cookie } },
      env
    );
    expect(unpinRes.status).toBe(200);
    const unpinBody = (await unpinRes.json()) as { ok: boolean; deletedTask: boolean };
    expect(unpinBody.deletedTask).toBe(false);

    const taskStillExists = await env.DB.prepare(`SELECT id FROM tasks WHERE id = ?`)
      .bind(autoMit.taskId)
      .first<{ id: string }>();
    expect(taskStillExists?.id).toBe(autoMit.taskId);
  });

  it('supports custom wallpaper upload (magic-byte/size guard), toggle, opacity, replacement & delete', async () => {
    // 1×1 valid PNG bytes
    const validPng = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44,
      0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x06, 0x00, 0x00, 0x00, 0x1f,
      0x15, 0xc4, 0x89, 0x00, 0x00, 0x00, 0x0a, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9c, 0x63, 0x00,
      0x01, 0x00, 0x00, 0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4, 0x00, 0x00, 0x00, 0x00, 0x49,
      0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82
    ]);

    // Unauthenticated upload must fail with 401
    const unauthForm = new FormData();
    unauthForm.append('image', new File([validPng], 'bg.png', { type: 'image/png' }));
    const unauthRes = await app.request(
      'http://localhost/api/preferences/wallpaper',
      { method: 'POST', body: unauthForm },
      env
    );
    expect(unauthRes.status).toBe(401);

    // Invalid magic bytes (fake SVG/text) must fail with 400
    const badForm = new FormData();
    badForm.append('image', new File(['<svg></svg>'], 'evil.svg', { type: 'image/svg+xml' }));
    const badRes = await app.request(
      'http://localhost/api/preferences/wallpaper',
      { method: 'POST', headers: { Cookie: cookie }, body: badForm },
      env
    );
    expect(badRes.status).toBe(400);

    // Valid PNG upload enables wallpaper and serves blob via /api/media/*
    const form1 = new FormData();
    form1.append('image', new File([validPng], 'wall1.png', { type: 'image/png' }));
    const up1 = await app.request(
      'http://localhost/api/preferences/wallpaper',
      { method: 'POST', headers: { Cookie: cookie }, body: form1 },
      env
    );
    expect(up1.status).toBe(200);
    const up1Json = (await up1.json()) as { ok: boolean; preferences: UserPreferences };
    expect(up1Json.preferences.wallpaperEnabled).toBe(true);
    expect(up1Json.preferences.wallpaperUrl).toMatch(/^\/api\/media\/wallpaper-/);
    const firstUrl = up1Json.preferences.wallpaperUrl!;

    const media1 = await app.request(
      `http://localhost${firstUrl}`,
      { headers: { Cookie: cookie } },
      env
    );
    expect(media1.status).toBe(200);
    expect(media1.headers.get('content-type')).toBe('image/png');

    // Uploading a replacement deletes the old blob
    const form2 = new FormData();
    form2.append('image', new File([validPng], 'wall2.png', { type: 'image/png' }));
    const up2 = await app.request(
      'http://localhost/api/preferences/wallpaper',
      { method: 'POST', headers: { Cookie: cookie }, body: form2 },
      env
    );
    expect(up2.status).toBe(200);
    const up2Json = (await up2.json()) as { ok: boolean; preferences: UserPreferences };
    const secondUrl = up2Json.preferences.wallpaperUrl!;
    expect(secondUrl).not.toBe(firstUrl);

    const oldMedia = await app.request(
      `http://localhost${firstUrl}`,
      { headers: { Cookie: cookie } },
      env
    );
    expect(oldMedia.status).toBe(404);

    // Toggling off & adjusting opacity preserves wallpaperUrl
    const toggleOff = await app.request(
      'http://localhost/api/preferences',
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ wallpaperEnabled: false, wallpaperOpacity: 0.45 })
      },
      env
    );
    expect(toggleOff.status).toBe(200);
    const toggleJson = (await toggleOff.json()) as { preferences: UserPreferences };
    expect(toggleJson.preferences.wallpaperEnabled).toBe(false);
    expect(toggleJson.preferences.wallpaperOpacity).toBe(0.45);
    expect(toggleJson.preferences.wallpaperUrl).toBe(secondUrl);

    // Deleting wallpaper removes blob and resets state
    const delRes = await app.request(
      'http://localhost/api/preferences/wallpaper',
      { method: 'DELETE', headers: { Cookie: cookie } },
      env
    );
    expect(delRes.status).toBe(200);
    const delJson = (await delRes.json()) as { preferences: UserPreferences };
    expect(delJson.preferences.wallpaperEnabled).toBe(false);
    expect(delJson.preferences.wallpaperUrl).toBeNull();

    const deletedMedia = await app.request(
      `http://localhost${secondUrl}`,
      { headers: { Cookie: cookie } },
      env
    );
    expect(deletedMedia.status).toBe(404);
  });

  it('preserves completed MIT status when editing MIT title and syncs with already-completed linked task', async () => {
    const { dateVn } = getVnDateParts();
    const mitId = `mit-${dateVn}-2`;

    // 1. Create an unlinked MIT in slot 2 and mark it done
    const createMit = await app.request(
      'http://localhost/api/mits',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ slot: 2, title: 'Viết bài tổng kết tuần' })
      },
      env
    );
    expect(createMit.status).toBe(200);

    const markDone = await app.request(
      `http://localhost/api/mits/${mitId}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ status: 'done' })
      },
      env
    );
    expect(markDone.status).toBe(200);

    // 2. Edit the text of the completed MIT (with preserveStatus=true as MitBlock does) -> must remain 'done'
    const editMitTitle = await app.request(
      'http://localhost/api/mits',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({
          slot: 2,
          title: 'Viết bài tổng kết tuần (đã bổ sung ảnh)',
          preserveStatus: true
        })
      },
      env
    );
    expect(editMitTitle.status).toBe(200);

    const rowAfterEdit = await env.DB.prepare(
      `SELECT title, status, completed_at FROM daily_mits WHERE id = ?`
    )
      .bind(mitId)
      .first<{ title: string; status: string; completed_at: string | null }>();
    expect(rowAfterEdit?.title).toBe('Viết bài tổng kết tuần (đã bổ sung ảnh)');
    expect(rowAfterEdit?.status).toBe('done');
    expect(rowAfterEdit?.completed_at).toBeTruthy();

    // 3. Create a task that is ALREADY 'done', link MIT slot 3 to it -> MIT slot 3 must inherit 'done'
    const doneTaskRes = await app.request(
      'http://localhost/api/tasks',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ title: 'Task đã hoàn thành trước', status: 'done' })
      },
      env
    );
    expect(doneTaskRes.status).toBe(201);
    const { id: doneTaskId } = (await doneTaskRes.json()) as { id: string };

    const linkDoneTaskRes = await app.request(
      'http://localhost/api/mits',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({
          slot: 3,
          title: 'Task đã hoàn thành trước (đổi tiêu đề MIT)',
          taskId: doneTaskId
        })
      },
      env
    );
    expect(linkDoneTaskRes.status).toBe(200);

    const slot3Row = await env.DB.prepare(
      `SELECT status, task_id FROM daily_mits WHERE id = ?`
    )
      .bind(`mit-${dateVn}-3`)
      .first<{ status: string; task_id: string | null }>();
    expect(slot3Row?.task_id).toBe(doneTaskId);
    expect(slot3Row?.status).toBe('done');
  });

  it('scopes MITs by dateVn, supports autoCreateTask with 2-way title sync, and honors deepWorkWindow in templatePlanOfDay', async () => {
    const { dateVn } = getVnDateParts();
    const yesterdayVn = addDaysVn(dateVn, -1);

    // 1. Create today slot 1 with autoCreateTask: true
    const todayCreate = await app.request(
      'http://localhost/api/mits',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({
          slot: 1,
          title: 'Hoàn thiện bài demo Nhịp',
          dateVn,
          autoCreateTask: true
        })
      },
      env
    );
    expect(todayCreate.status).toBe(200);
    const todayBody = (await todayCreate.json()) as {
      ok: boolean;
      id: string;
      taskId: string | null;
      dateVn: string;
    };
    expect(todayBody.taskId).toBeTruthy();
    expect(todayBody.dateVn).toBe(dateVn);

    // Verify linked task was created for today
    const linkedTaskRow = await env.DB.prepare(
      `SELECT id, title, due_date_vn FROM tasks WHERE id = ?`
    )
      .bind(todayBody.taskId)
      .first<{ id: string; title: string; due_date_vn: string | null }>();
    expect(linkedTaskRow?.title).toBe('Hoàn thiện bài demo Nhịp');
    expect(linkedTaskRow?.due_date_vn).toBe(dateVn);

    // 2. Editing yesterday slot 1 MUST NOT overwrite today slot 1
    const yestCreate = await app.request(
      'http://localhost/api/mits',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({
          slot: 1,
          title: 'Việc trọng tâm hôm qua',
          dateVn: yesterdayVn
        })
      },
      env
    );
    expect(yestCreate.status).toBe(200);

    const yestListRes = await app.request(
      `http://localhost/api/mits?date=${yesterdayVn}`,
      { headers: { Cookie: cookie } },
      env
    );
    expect(yestListRes.status).toBe(200);
    const yestList = (await yestListRes.json()) as { dateVn: string; mits: DailyMit[] };
    expect(yestList.dateVn).toBe(yesterdayVn);
    expect(yestList.mits).toHaveLength(1);
    expect(yestList.mits[0].title).toBe('Việc trọng tâm hôm qua');

    const todayListRes = await app.request(
      `http://localhost/api/mits?date=${dateVn}`,
      { headers: { Cookie: cookie } },
      env
    );
    const todayList = (await todayListRes.json()) as { dateVn: string; mits: DailyMit[] };
    expect(todayList.mits.find((m) => m.slot === 1)?.title).toBe('Hoàn thiện bài demo Nhịp');

    // 3. 2-way title sync: PATCH /api/tasks/:id updates daily_mits.title, and POST /api/mits updates tasks.title
    const patchTaskRes = await app.request(
      `http://localhost/api/tasks/${todayBody.taskId}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ title: 'Hoàn thiện bài demo Nhịp v2' })
      },
      env
    );
    expect(patchTaskRes.status).toBe(200);

    const mitAfterTaskPatch = await env.DB.prepare(
      `SELECT title FROM daily_mits WHERE id = ?`
    )
      .bind(todayBody.id)
      .first<{ title: string }>();
    expect(mitAfterTaskPatch?.title).toBe('Hoàn thiện bài demo Nhịp v2');

    const editMitAgain = await app.request(
      'http://localhost/api/mits',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({
          slot: 1,
          dateVn,
          title: 'Hoàn thiện bài demo Nhịp v3',
          preserveStatus: true
        })
      },
      env
    );
    expect(editMitAgain.status).toBe(200);

    const taskAfterMitEdit = await env.DB.prepare(`SELECT title FROM tasks WHERE id = ?`)
      .bind(todayBody.taskId)
      .first<{ title: string }>();
    expect(taskAfterMitEdit?.title).toBe('Hoàn thiện bài demo Nhịp v3');

    // 3b. Clearing projectId to null on linked MIT clears tasks.project_id as well
    const projRes = await app.request(
      'http://localhost/api/projects',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ domain: 'work', title: 'Dự án đồng bộ MIT' })
      },
      env
    );
    expect(projRes.status).toBe(200);
    const { id: syncProjId } = (await projRes.json()) as { id: string };

    await app.request(
      'http://localhost/api/mits',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({
          slot: 1,
          dateVn,
          title: 'Hoàn thiện bài demo Nhịp v3',
          taskId: todayBody.taskId,
          projectId: syncProjId,
          preserveStatus: true
        })
      },
      env
    );
    const taskWithProj = await env.DB.prepare(`SELECT project_id FROM tasks WHERE id = ?`)
      .bind(todayBody.taskId)
      .first<{ project_id: string | null }>();
    expect(taskWithProj?.project_id).toBe(syncProjId);

    await app.request(
      'http://localhost/api/mits',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({
          slot: 1,
          dateVn,
          title: 'Hoàn thiện bài demo Nhịp v3',
          taskId: todayBody.taskId,
          projectId: null,
          preserveStatus: true
        })
      },
      env
    );
    const taskClearedProj = await env.DB.prepare(`SELECT project_id FROM tasks WHERE id = ?`)
      .bind(todayBody.taskId)
      .first<{ project_id: string | null }>();
    expect(taskClearedProj?.project_id).toBeNull();

    // 4. templatePlanOfDay honors valid custom deepWorkWindow and safely falls back on invalid/zero-lunch values
    const baseState = {
      days: {},
      road: { done: {} },
      apps: { list: [] },
      prefs: { ...TRACKER_PREFS_DEFAULT, grab: [{ from: '2026-01-01', days: [] }] }
    };
    const customBlocks = templatePlanOfDay(baseState, dateVn, '09:00 - 12:00');
    const dwBlock = customBlocks.find((b) => b.l.includes('Deep Work'));
    expect(dwBlock?.t).toBe('09:00');
    expect(dwBlock?.e).toBe('12:00');
    for (const blk of customBlocks) {
      if (blk.e) expect(blk.e > blk.t).toBe(true);
    }

    const zeroLunchBlocks = templatePlanOfDay(baseState, dateVn, '08:30 - 13:00');
    expect(zeroLunchBlocks.find((b) => b.l.includes('Deep Work'))?.e).toBe('11:30');

    const fallbackBlocks = templatePlanOfDay(baseState, dateVn, '16:00 - 10:00');
    const fallbackDw = fallbackBlocks.find((b) => b.l.includes('Deep Work'));
    expect(fallbackDw?.t).toBe('08:30');
    expect(fallbackDw?.e).toBe('11:30');
  });
});
