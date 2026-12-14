import { Hono } from 'hono';
import * as v from 'valibot';
import type { Env } from '../env';
import type { HubPreparedStatement } from '../db/sqlite-adapter';
import {
  deleteStoredMedia,
  MAX_WALLPAPER_IMAGE_BYTES,
  storeWallpaperImage
} from '../storage/media-store';
import { addDaysVn, getVnDateParts } from '../../shared/date-vn';
import {
  expandPlannerEventInRange,
  normalizeRecurrenceDays,
  normalizeRecurrenceExdates,
  parseJsonRecurrenceDays,
  parseJsonRecurrenceExdates,
  plannerEventTouchesDateVn
} from '../../shared/recurrence';
import { isValidIsoDate } from '../../shared/url-safety';
import {
  CreateHabitSchema,
  CreatePlannerEventSchema,
  CreateTaskSchema,
  PutHabitLogSchema,
  ReorderTasksSchema,
  UpdateHabitSchema,
  UpdatePlannerEventSchema,
  UpdateProjectSchema,
  UpdateTaskSchema,
  UserPreferencesSchema
} from '../../shared/schemas';
import type {
  CalendarCategory,
  EventColor,
  FormalityLevel,
  Habit,
  HabitLog,
  LocationMode,
  PlannerEvent,
  PlannerTask,
  ProjectDomain,
  ProjectStatus,
  ProjectWip,
  TaskPriority,
  TaskStatus,
  UnifiedCalendarItem,
  UserPreferences
} from '../../shared/types';

export const DEFAULT_USER_PREFERENCES: UserPreferences = {
  theme: 'system',
  accent: 'cobalt',
  weekStartsOn: 1,
  timeFormat: '24h',
  defaultCalendarView: 'week',
  reducedMotion: 'system',
  showTemplateSchedule: true,
  wallpaperEnabled: false,
  wallpaperUrl: null,
  wallpaperOpacity: 0.3
};

interface PlannerEventRow {
  id: string;
  title: string;
  notes: string;
  start_at: string;
  end_at: string;
  all_day: number;
  color: EventColor;
  location_mode: LocationMode;
  formality: FormalityLevel;
  category: CalendarCategory;
  recurrence_days_json: string | null;
  recurrence_until: string | null;
  recurrence_exdates_json: string | null;
  created_at: string;
  updated_at: string;
}

function mapPlannerEvent(row: PlannerEventRow): PlannerEvent {
  const recurrenceDays = parseJsonRecurrenceDays(row.recurrence_days_json);
  const recurrenceExdates = parseJsonRecurrenceExdates(row.recurrence_exdates_json);
  return {
    id: row.id,
    title: row.title,
    notes: row.notes,
    startAt: row.start_at,
    endAt: row.end_at,
    allDay: row.all_day === 1,
    color: row.color,
    locationMode: row.location_mode,
    formality: row.formality,
    category: row.category,
    recurrenceDays: recurrenceDays.length > 0 ? recurrenceDays : null,
    recurrenceUntil: recurrenceDays.length > 0 ? row.recurrence_until : null,
    recurrenceExdates,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

interface GoogleCalendarRow {
  id: string;
  date_vn: string;
  event_uid: string;
  time_slot: string;
  private_title: string | null;
  sanitized_category: CalendarCategory;
  location_mode: LocationMode;
  formality: FormalityLevel;
}

interface TaskRow {
  id: string;
  title: string;
  notes: string;
  project_id: string | null;
  due_date_vn: string | null;
  scheduled_start: string | null;
  scheduled_end: string | null;
  priority: TaskPriority;
  status: TaskStatus;
  sort_order: number;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
  mit_id?: string | null;
  mit_slot?: 1 | 2 | 3 | null;
}

interface ProjectRow {
  id: string;
  domain: ProjectDomain;
  title: string;
  status: ProjectStatus;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

interface HabitRow {
  id: string;
  name: string;
  color: EventColor;
  target_per_week: number;
  sort_order: number;
  archived_at: string | null;
  created_at: string;
}

interface HabitLogRow {
  habit_id: string;
  date_vn: string;
  value: number;
  updated_at: string;
}

function getCurrentVnWeekRange(): { from: string; to: string } {
  const { dateVn, dayOfWeek } = getVnDateParts();
  const offsetToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
  const from = addDaysVn(dateVn, offsetToMonday);
  const to = addDaysVn(from, 6);
  return { from, to };
}

function resolveDateRangeParams(
  rawFrom: string | undefined,
  rawTo: string | undefined
): { ok: true; from: string; to: string } | { ok: false; message: string } {
  const defaults = getCurrentVnWeekRange();
  let from: string;
  let to: string;

  if (!rawFrom && !rawTo) {
    from = defaults.from;
    to = defaults.to;
  } else if (rawFrom && !rawTo) {
    if (!isValidIsoDate(rawFrom)) {
      return { ok: false, message: 'Tham số from phải theo dạng YYYY-MM-DD hợp lệ.' };
    }
    from = rawFrom;
    to = addDaysVn(rawFrom, 6);
  } else if (!rawFrom && rawTo) {
    if (!isValidIsoDate(rawTo)) {
      return { ok: false, message: 'Tham số to phải theo dạng YYYY-MM-DD hợp lệ.' };
    }
    to = rawTo;
    from = addDaysVn(rawTo, -6);
  } else {
    if (!isValidIsoDate(rawFrom!) || !isValidIsoDate(rawTo!)) {
      return { ok: false, message: 'Tham số from và to phải theo dạng YYYY-MM-DD hợp lệ.' };
    }
    from = rawFrom!;
    to = rawTo!;
  }

  if (from > to) {
    return { ok: false, message: 'Ngày bắt đầu (from) không được sau ngày kết thúc (to).' };
  }

  return { ok: true, from, to };
}

function parseTimeSlotToRange(
  dateVn: string,
  timeSlot: string
): { startAt: string; endAt: string } {
  const match = timeSlot.match(/^(\d{2}:\d{2})-(\d{2}:\d{2})$/);
  if (!match) {
    return { startAt: `${dateVn}T09:00`, endAt: `${dateVn}T10:00` };
  }
  const [, startHm, endHm] = match;
  return {
    startAt: `${dateVn}T${startHm}`,
    endAt: `${dateVn}T${endHm}`
  };
}

function mapTask(row: TaskRow): PlannerTask {
  return {
    id: row.id,
    title: row.title,
    notes: row.notes,
    projectId: row.project_id,
    dueDateVn: row.due_date_vn,
    scheduledStart: row.scheduled_start,
    scheduledEnd: row.scheduled_end,
    priority: row.priority,
    status: row.status,
    sortOrder: row.sort_order,
    completedAt: row.completed_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    mitId: row.mit_id ?? null,
    mitSlot: row.mit_slot ?? null
  };
}

function mapProject(row: ProjectRow): ProjectWip {
  return {
    id: row.id,
    domain: row.domain,
    title: row.title,
    status: row.status,
    notes: row.notes ?? '',
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function mapHabit(row: HabitRow): Habit {
  return {
    id: row.id,
    name: row.name,
    color: row.color,
    targetPerWeek: row.target_per_week,
    sortOrder: row.sort_order,
    archivedAt: row.archived_at,
    createdAt: row.created_at
  };
}

function mapHabitLog(row: HabitLogRow): HabitLog {
  return {
    habitId: row.habit_id,
    dateVn: row.date_vn,
    value: row.value,
    updatedAt: row.updated_at
  };
}

function taskPriorityColor(priority: TaskPriority): EventColor {
  if (priority === 3) return 'terracotta';
  if (priority === 2) return 'amber';
  return 'cobalt';
}

function isForeignKeyError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return msg.includes('FOREIGN KEY constraint failed');
}

export const plannerRoutes = new Hono<{ Bindings: Env }>();

// --- 1. Unified 3-Source Calendar Feed ---
plannerRoutes.get('/calendar', async (c) => {
  const range = resolveDateRangeParams(c.req.query('from'), c.req.query('to'));
  if (!range.ok) {
    return c.json({ error: 'INVALID_DATE_RANGE', message: range.message }, 400);
  }

  const { from, to } = range;
  const rangeStart = `${from}T00:00`;
  const rangeEnd = `${to}T23:59`;
  const lookbackDate = addDaysVn(from, -1);

  const [plannerRes, googleRes, scheduledTasksRes] = await Promise.all([
    c.env.DB.prepare(
      `SELECT id, title, notes, start_at, end_at, all_day, color,
              location_mode, formality, category,
              recurrence_days_json, recurrence_until, recurrence_exdates_json,
              created_at, updated_at
       FROM planner_events
       WHERE (recurrence_days_json IS NULL AND start_at <= ? AND end_at >= ?)
          OR (recurrence_days_json IS NOT NULL AND substr(start_at, 1, 10) <= ? AND (recurrence_until IS NULL OR recurrence_until >= ?))
       ORDER BY start_at ASC, end_at ASC`
    )
      .bind(rangeEnd, rangeStart, to, lookbackDate)
      .all<PlannerEventRow>(),
    c.env.DB.prepare(
      `SELECT id, date_vn, event_uid, time_slot, private_title,
              sanitized_category, location_mode, formality
       FROM calendar_day_context
       WHERE date_vn BETWEEN ? AND ?
       ORDER BY date_vn ASC, time_slot ASC`
    )
      .bind(from, to)
      .all<GoogleCalendarRow>(),
    c.env.DB.prepare(
      `SELECT id, title, notes, project_id, due_date_vn, scheduled_start, scheduled_end,
              priority, status, sort_order, completed_at, created_at, updated_at
       FROM tasks
       WHERE status != 'archived'
         AND scheduled_start IS NOT NULL
         AND scheduled_end IS NOT NULL
         AND scheduled_start <= ?
         AND scheduled_end >= ?
       ORDER BY scheduled_start ASC, scheduled_end ASC`
    )
      .bind(rangeEnd, rangeStart)
      .all<TaskRow>()
  ]);

  const items: UnifiedCalendarItem[] = [];

  for (const row of plannerRes.results) {
    const mapped = mapPlannerEvent(row);
    const expanded = expandPlannerEventInRange(mapped, from, to);
    items.push(...expanded);
  }

  for (const row of googleRes.results) {
    const { startAt, endAt } = parseTimeSlotToRange(row.date_vn, row.time_slot);
    items.push({
      id: row.id,
      source: 'google',
      readonly: true,
      title: row.private_title || 'Lịch Google',
      notes: '',
      startAt,
      endAt,
      allDay: false,
      color: 'slate',
      locationMode: row.location_mode,
      formality: row.formality,
      category: row.sanitized_category,
      eventUid: row.event_uid
    });
  }

  for (const row of scheduledTasksRes.results) {
    items.push({
      id: row.id,
      source: 'task',
      readonly: false,
      title: row.title,
      notes: row.notes,
      startAt: row.scheduled_start!,
      endAt: row.scheduled_end!,
      allDay: false,
      color: taskPriorityColor(row.priority),
      locationMode: 'indoor',
      formality: 'casual',
      category: 'deep_work',
      taskId: row.id,
      taskStatus: row.status,
      priority: row.priority,
      projectId: row.project_id
    });
  }

  items.sort(
    (a, b) =>
      a.startAt.localeCompare(b.startAt) ||
      a.endAt.localeCompare(b.endAt) ||
      a.id.localeCompare(b.id)
  );

  return c.json({ items, from, to });
});

// --- 2. Planner Events CRUD ---
plannerRoutes.post('/events', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = v.safeParse(CreatePlannerEventSchema, body);
  if (!parsed.success) {
    return c.json(
      {
        error: 'INVALID_EVENT',
        message: 'Dữ liệu sự kiện không hợp lệ. Giờ phải theo dạng YYYY-MM-DDTHH:mm và kết thúc sau bắt đầu.'
      },
      400
    );
  }

  const input = parsed.output;
  const id = `ev-${crypto.randomUUID().slice(0, 10)}`;
  const nowIso = new Date().toISOString();
  const { dateVn } = getVnDateParts();

  const recurrenceDays = normalizeRecurrenceDays(input.recurrenceDays);
  const recurrenceDaysJson = recurrenceDays.length > 0 ? JSON.stringify(recurrenceDays) : null;
  const recurrenceUntil =
    recurrenceDays.length > 0 && input.recurrenceUntil ? input.recurrenceUntil : null;
  const recurrenceExdates =
    recurrenceDays.length > 0 ? normalizeRecurrenceExdates(input.recurrenceExdates) : [];
  const recurrenceExdatesJson =
    recurrenceExdates.length > 0 ? JSON.stringify(recurrenceExdates) : null;

  const event: PlannerEvent = {
    id,
    title: input.title,
    notes: input.notes,
    startAt: input.startAt,
    endAt: input.endAt,
    allDay: input.allDay,
    color: input.color,
    locationMode: input.locationMode,
    formality: input.formality,
    category: input.category,
    recurrenceDays: recurrenceDays.length > 0 ? recurrenceDays : null,
    recurrenceUntil,
    recurrenceExdates,
    createdAt: nowIso,
    updatedAt: nowIso
  };

  const stmts: HubPreparedStatement[] = [
    c.env.DB.prepare(
      `INSERT INTO planner_events
       (id, title, notes, start_at, end_at, all_day, color, location_mode, formality, category,
        recurrence_days_json, recurrence_until, recurrence_exdates_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(
      id,
      input.title,
      input.notes,
      input.startAt,
      input.endAt,
      input.allDay ? 1 : 0,
      input.color,
      input.locationMode,
      input.formality,
      input.category,
      recurrenceDaysJson,
      recurrenceUntil,
      recurrenceExdatesJson,
      nowIso,
      nowIso
    )
  ];

  if (plannerEventTouchesDateVn(event, dateVn)) {
    stmts.push(
      c.env.DB.prepare(`UPDATE daily_briefings SET status = 'stale' WHERE date_vn = ?`).bind(dateVn)
    );
  }

  await c.env.DB.batch(stmts);

  return c.json({ ok: true, id, event }, 201);
});

plannerRoutes.patch('/events/:id', async (c) => {
  const id = c.req.param('id');
  const existing = await c.env.DB.prepare(
    `SELECT id, title, notes, start_at, end_at, all_day, color,
            location_mode, formality, category,
            recurrence_days_json, recurrence_until, recurrence_exdates_json,
            created_at, updated_at
     FROM planner_events WHERE id = ?`
  )
    .bind(id)
    .first<PlannerEventRow>();

  if (!existing) {
    return c.json({ error: 'NOT_FOUND', message: 'Không tìm thấy sự kiện.' }, 404);
  }

  const body = await c.req.json().catch(() => null);
  const parsed = v.safeParse(UpdatePlannerEventSchema, body);
  if (!parsed.success) {
    return c.json(
      { error: 'INVALID_EVENT', message: 'Dữ liệu cập nhật sự kiện không hợp lệ.' },
      400
    );
  }

  const input = parsed.output;
  const existingMapped = mapPlannerEvent(existing);
  const nextTitle = input.title ?? existing.title;
  const nextNotes = input.notes ?? existing.notes;
  const nextStartAt = input.startAt ?? existing.start_at;
  const nextEndAt = input.endAt ?? existing.end_at;
  const nextAllDay = input.allDay !== undefined ? input.allDay : existing.all_day === 1;
  const nextColor = input.color ?? existing.color;
  const nextLocationMode = input.locationMode ?? existing.location_mode;
  const nextFormality = input.formality ?? existing.formality;
  const nextCategory = input.category ?? existing.category;

  const nextRecurrenceDays =
    input.recurrenceDays !== undefined
      ? normalizeRecurrenceDays(input.recurrenceDays)
      : existingMapped.recurrenceDays ?? [];
  const isRecurringAfter = nextRecurrenceDays.length > 0;
  const nextRecurrenceUntil = !isRecurringAfter
    ? null
    : input.recurrenceUntil !== undefined
      ? input.recurrenceUntil
      : existing.recurrence_until;
  const nextRecurrenceExdates = !isRecurringAfter
    ? []
    : input.recurrenceExdates !== undefined
      ? normalizeRecurrenceExdates(input.recurrenceExdates)
      : existingMapped.recurrenceExdates ?? [];

  const rangeValid = nextAllDay ? nextEndAt >= nextStartAt : nextEndAt > nextStartAt;
  if (!rangeValid) {
    return c.json(
      { error: 'INVALID_TIME_RANGE', message: 'Thời gian kết thúc phải sau thời gian bắt đầu.' },
      400
    );
  }

  const nowIso = new Date().toISOString();
  const { dateVn } = getVnDateParts();

  const event: PlannerEvent = {
    id,
    title: nextTitle,
    notes: nextNotes,
    startAt: nextStartAt,
    endAt: nextEndAt,
    allDay: nextAllDay,
    color: nextColor,
    locationMode: nextLocationMode,
    formality: nextFormality,
    category: nextCategory,
    recurrenceDays: isRecurringAfter ? nextRecurrenceDays : null,
    recurrenceUntil: nextRecurrenceUntil,
    recurrenceExdates: nextRecurrenceExdates,
    createdAt: existing.created_at,
    updatedAt: nowIso
  };

  const affectsToday =
    plannerEventTouchesDateVn(existingMapped, dateVn) ||
    plannerEventTouchesDateVn(event, dateVn);

  const stmts: HubPreparedStatement[] = [
    c.env.DB.prepare(
      `UPDATE planner_events
       SET title = ?, notes = ?, start_at = ?, end_at = ?, all_day = ?,
           color = ?, location_mode = ?, formality = ?, category = ?,
           recurrence_days_json = ?, recurrence_until = ?, recurrence_exdates_json = ?,
           updated_at = ?
       WHERE id = ?`
    ).bind(
      nextTitle,
      nextNotes,
      nextStartAt,
      nextEndAt,
      nextAllDay ? 1 : 0,
      nextColor,
      nextLocationMode,
      nextFormality,
      nextCategory,
      isRecurringAfter ? JSON.stringify(nextRecurrenceDays) : null,
      nextRecurrenceUntil,
      nextRecurrenceExdates.length > 0 ? JSON.stringify(nextRecurrenceExdates) : null,
      nowIso,
      id
    )
  ];

  if (affectsToday) {
    stmts.push(
      c.env.DB.prepare(`UPDATE daily_briefings SET status = 'stale' WHERE date_vn = ?`).bind(dateVn)
    );
  }

  await c.env.DB.batch(stmts);

  return c.json({ ok: true, event });
});

plannerRoutes.delete('/events/:id', async (c) => {
  const id = c.req.param('id');
  const occurrenceDate = c.req.query('occurrenceDate')?.trim();
  const existing = await c.env.DB.prepare(
    `SELECT id, title, notes, start_at, end_at, all_day, color,
            location_mode, formality, category,
            recurrence_days_json, recurrence_until, recurrence_exdates_json,
            created_at, updated_at
     FROM planner_events WHERE id = ?`
  )
    .bind(id)
    .first<PlannerEventRow>();

  if (!existing) {
    return c.json({ error: 'NOT_FOUND', message: 'Không tìm thấy sự kiện.' }, 404);
  }

  const existingMapped = mapPlannerEvent(existing);
  const { dateVn } = getVnDateParts();

  if (occurrenceDate) {
    if (!isValidIsoDate(occurrenceDate)) {
      return c.json({ error: 'INVALID_DATE', message: 'Ngày buổi lặp không hợp lệ.' }, 400);
    }
    if (existingMapped.recurrenceDays && existingMapped.recurrenceDays.length > 0) {
      const nextExdates = normalizeRecurrenceExdates([
        ...(existingMapped.recurrenceExdates ?? []),
        occurrenceDate
      ]);
      const nowIso = new Date().toISOString();
      const stmts: HubPreparedStatement[] = [
        c.env.DB.prepare(
          `UPDATE planner_events SET recurrence_exdates_json = ?, updated_at = ? WHERE id = ?`
        ).bind(JSON.stringify(nextExdates), nowIso, id)
      ];
      if (occurrenceDate === dateVn || plannerEventTouchesDateVn(existingMapped, dateVn)) {
        stmts.push(
          c.env.DB.prepare(`UPDATE daily_briefings SET status = 'stale' WHERE date_vn = ?`).bind(
            dateVn
          )
        );
      }
      await c.env.DB.batch(stmts);
      return c.json({
        ok: true,
        skippedOccurrence: occurrenceDate,
        event: { ...existingMapped, recurrenceExdates: nextExdates, updatedAt: nowIso }
      });
    }
  }

  const stmts: HubPreparedStatement[] = [
    c.env.DB.prepare(`DELETE FROM planner_events WHERE id = ?`).bind(id)
  ];

  if (plannerEventTouchesDateVn(existingMapped, dateVn)) {
    stmts.push(
      c.env.DB.prepare(`UPDATE daily_briefings SET status = 'stale' WHERE date_vn = ?`).bind(dateVn)
    );
  }

  await c.env.DB.batch(stmts);
  return c.json({ ok: true });
});

// --- 3. Tasks CRUD & Reorder ---
plannerRoutes.get('/tasks', async (c) => {
  const { dateVn } = getVnDateParts();
  const status = c.req.query('status');
  const projectId = c.req.query('projectId');
  const dueDateVn = c.req.query('dueDateVn');
  const inbox = c.req.query('inbox');
  const includeArchived = c.req.query('includeArchived');

  const conditions: string[] = [];
  const params: unknown[] = [dateVn];

  if (status) {
    if (status === 'all') {
      // no status filter
    } else if (status === 'todo' || status === 'done' || status === 'archived') {
      conditions.push(`t.status = ?`);
      params.push(status);
    } else {
      return c.json({ error: 'INVALID_FILTER', message: 'Trạng thái công việc không hợp lệ.' }, 400);
    }
  } else if (includeArchived !== '1' && includeArchived !== 'true') {
    conditions.push(`t.status != 'archived'`);
  }

  if (projectId) {
    conditions.push(`t.project_id = ?`);
    params.push(projectId);
  }

  if (dueDateVn) {
    if (!isValidIsoDate(dueDateVn)) {
      return c.json({ error: 'INVALID_FILTER', message: 'Ngày dueDateVn không hợp lệ.' }, 400);
    }
    conditions.push(`t.due_date_vn = ?`);
    params.push(dueDateVn);
  }

  if (inbox === '1' || inbox === 'true') {
    conditions.push(`t.due_date_vn IS NULL AND t.project_id IS NULL AND t.scheduled_start IS NULL`);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const { results } = await c.env.DB.prepare(
    `SELECT t.id, t.title, t.notes, t.project_id, t.due_date_vn,
            t.scheduled_start, t.scheduled_end, t.priority, t.status,
            t.sort_order, t.completed_at, t.created_at, t.updated_at,
            m.id AS mit_id, m.slot AS mit_slot
     FROM tasks t
     LEFT JOIN daily_mits m ON m.task_id = t.id AND m.date_vn = ?
     ${whereClause}
     ORDER BY
       CASE t.status WHEN 'todo' THEN 0 WHEN 'done' THEN 1 ELSE 2 END,
       t.sort_order ASC,
       t.created_at DESC,
       m.slot ASC`
  )
    .bind(...params)
    .all<TaskRow>();

  const seen = new Set<string>();
  const tasks: PlannerTask[] = [];
  for (const row of results) {
    if (seen.has(row.id)) continue;
    seen.add(row.id);
    tasks.push(mapTask(row));
  }

  return c.json({ tasks });
});

plannerRoutes.post('/tasks', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = v.safeParse(CreateTaskSchema, body);
  if (!parsed.success) {
    return c.json(
      { error: 'INVALID_TASK', message: 'Dữ liệu công việc không hợp lệ.' },
      400
    );
  }

  const input = parsed.output;
  const id = `task-${crypto.randomUUID().slice(0, 10)}`;
  const nowIso = new Date().toISOString();
  const normalizedProjectId = input.projectId ? input.projectId.trim() || null : null;

  let sortOrder = input.sortOrder;
  if (sortOrder === undefined) {
    const maxRow = await c.env.DB.prepare(
      `SELECT COALESCE(MAX(sort_order), 0) AS max_order FROM tasks`
    ).first<{ max_order: number }>();
    sortOrder = (maxRow?.max_order ?? 0) + 1000;
  }

  const completedAt = input.status === 'done' ? nowIso : null;

  try {
    await c.env.DB.prepare(
      `INSERT INTO tasks
       (id, title, notes, project_id, due_date_vn, scheduled_start, scheduled_end,
        priority, status, sort_order, completed_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(
        id,
        input.title,
        input.notes,
        normalizedProjectId,
        input.dueDateVn,
        input.scheduledStart,
        input.scheduledEnd,
        input.priority,
        input.status,
        sortOrder,
        completedAt,
        nowIso,
        nowIso
      )
      .run();
  } catch (err) {
    if (isForeignKeyError(err)) {
      return c.json(
        { error: 'INVALID_PROJECT_ID', message: 'Dự án liên kết không tồn tại.' },
        400
      );
    }
    throw err;
  }

  const task: PlannerTask = {
    id,
    title: input.title,
    notes: input.notes,
    projectId: normalizedProjectId,
    dueDateVn: input.dueDateVn,
    scheduledStart: input.scheduledStart,
    scheduledEnd: input.scheduledEnd,
    priority: input.priority,
    status: input.status,
    sortOrder,
    completedAt,
    createdAt: nowIso,
    updatedAt: nowIso,
    mitId: null,
    mitSlot: null
  };

  return c.json({ ok: true, id, task }, 201);
});

// Registered BEFORE PATCH /tasks/:id so 'reorder' is never captured as :id
plannerRoutes.patch('/tasks/reorder', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = v.safeParse(ReorderTasksSchema, body);
  if (!parsed.success) {
    return c.json(
      { error: 'INVALID_REORDER', message: 'Danh sách sắp xếp công việc không hợp lệ.' },
      400
    );
  }

  const nowIso = new Date().toISOString();
  const stmts = parsed.output.items.map((item) =>
    c.env.DB.prepare(`UPDATE tasks SET sort_order = ?, updated_at = ? WHERE id = ?`).bind(
      item.sortOrder,
      nowIso,
      item.id
    )
  );

  await c.env.DB.batch(stmts);
  return c.json({ ok: true, updated: parsed.output.items.length });
});

plannerRoutes.patch('/tasks/:id', async (c) => {
  const id = c.req.param('id');
  const existing = await c.env.DB.prepare(
    `SELECT id, title, notes, project_id, due_date_vn, scheduled_start, scheduled_end,
            priority, status, sort_order, completed_at, created_at, updated_at
     FROM tasks WHERE id = ?`
  )
    .bind(id)
    .first<TaskRow>();

  if (!existing) {
    return c.json({ error: 'NOT_FOUND', message: 'Không tìm thấy công việc.' }, 404);
  }

  const body = await c.req.json().catch(() => null);
  const parsed = v.safeParse(UpdateTaskSchema, body);
  if (!parsed.success) {
    return c.json(
      { error: 'INVALID_TASK', message: 'Dữ liệu cập nhật công việc không hợp lệ.' },
      400
    );
  }

  const input = parsed.output;
  const nextTitle = input.title ?? existing.title;
  const nextNotes = input.notes ?? existing.notes;
  const nextProjectId =
    input.projectId !== undefined ? (input.projectId ? input.projectId.trim() || null : null) : existing.project_id;
  const nextDueDateVn = input.dueDateVn !== undefined ? input.dueDateVn : existing.due_date_vn;
  const nextScheduledStart =
    input.scheduledStart !== undefined ? input.scheduledStart : existing.scheduled_start;
  const nextScheduledEnd =
    input.scheduledEnd !== undefined ? input.scheduledEnd : existing.scheduled_end;

  if ((nextScheduledStart === null) !== (nextScheduledEnd === null)) {
    return c.json(
      {
        error: 'INVALID_SCHEDULE',
        message: 'Cần cung cấp đầy đủ giờ bắt đầu và kết thúc khi xếp lịch công việc.'
      },
      400
    );
  }

  if (nextScheduledStart !== null && nextScheduledEnd !== null && nextScheduledEnd <= nextScheduledStart) {
    return c.json(
      { error: 'INVALID_TIME_RANGE', message: 'Giờ kết thúc phải sau giờ bắt đầu.' },
      400
    );
  }

  const nextPriority = input.priority ?? existing.priority;
  const nextStatus = input.status ?? existing.status;
  const nextSortOrder = input.sortOrder ?? existing.sort_order;
  const statusChanged = input.status !== undefined && input.status !== existing.status;

  const nowIso = new Date().toISOString();
  const { dateVn } = getVnDateParts();

  let nextCompletedAt = existing.completed_at;
  if (statusChanged && nextStatus === 'done') {
    nextCompletedAt = nowIso;
  } else if (statusChanged && nextStatus === 'todo') {
    nextCompletedAt = null;
  }

  const stmts: HubPreparedStatement[] = [
    c.env.DB.prepare(
      `UPDATE tasks
       SET title = ?, notes = ?, project_id = ?, due_date_vn = ?,
           scheduled_start = ?, scheduled_end = ?, priority = ?, status = ?,
           sort_order = ?, completed_at = ?, updated_at = ?
       WHERE id = ?`
    ).bind(
      nextTitle,
      nextNotes,
      nextProjectId,
      nextDueDateVn,
      nextScheduledStart,
      nextScheduledEnd,
      nextPriority,
      nextStatus,
      nextSortOrder,
      nextCompletedAt,
      nowIso,
      id
    )
  ];

  if (statusChanged && (nextStatus === 'done' || nextStatus === 'todo')) {
    stmts.push(
      c.env.DB.prepare(
        `UPDATE daily_mits SET status = ?, completed_at = ?, title = ?, project_id = ? WHERE task_id = ? AND date_vn >= ?`
      ).bind(nextStatus, nextCompletedAt, nextTitle, nextProjectId, id, dateVn),
      c.env.DB.prepare(`UPDATE daily_briefings SET status = 'stale' WHERE date_vn = ?`).bind(dateVn)
    );
  } else if (statusChanged && nextStatus === 'archived') {
    stmts.push(
      c.env.DB.prepare(`UPDATE daily_mits SET task_id = NULL WHERE task_id = ? AND date_vn >= ?`).bind(
        id,
        dateVn
      ),
      c.env.DB.prepare(`UPDATE daily_briefings SET status = 'stale' WHERE date_vn = ?`).bind(dateVn)
    );
  } else if (nextTitle !== existing.title || nextProjectId !== existing.project_id) {
    stmts.push(
      c.env.DB.prepare(
        `UPDATE daily_mits SET title = ?, project_id = ? WHERE task_id = ? AND date_vn >= ?`
      ).bind(nextTitle, nextProjectId, id, dateVn),
      c.env.DB.prepare(`UPDATE daily_briefings SET status = 'stale' WHERE date_vn = ?`).bind(dateVn)
    );
  }

  try {
    await c.env.DB.batch(stmts);
  } catch (err) {
    if (isForeignKeyError(err)) {
      return c.json(
        { error: 'INVALID_PROJECT_ID', message: 'Dự án liên kết không tồn tại.' },
        400
      );
    }
    throw err;
  }

  const mitLink = await c.env.DB.prepare(
    `SELECT id, slot FROM daily_mits WHERE task_id = ? AND date_vn = ? ORDER BY slot ASC LIMIT 1`
  )
    .bind(id, dateVn)
    .first<{ id: string; slot: 1 | 2 | 3 }>();

  const task: PlannerTask = {
    id,
    title: nextTitle,
    notes: nextNotes,
    projectId: nextProjectId,
    dueDateVn: nextDueDateVn,
    scheduledStart: nextScheduledStart,
    scheduledEnd: nextScheduledEnd,
    priority: nextPriority,
    status: nextStatus,
    sortOrder: nextSortOrder,
    completedAt: nextCompletedAt,
    createdAt: existing.created_at,
    updatedAt: nowIso,
    mitId: mitLink?.id ?? null,
    mitSlot: mitLink?.slot ?? null
  };

  return c.json({ ok: true, task });
});

plannerRoutes.delete('/tasks/:id', async (c) => {
  const id = c.req.param('id');
  const existing = await c.env.DB.prepare(`SELECT id FROM tasks WHERE id = ?`)
    .bind(id)
    .first<{ id: string }>();

  if (!existing) {
    return c.json({ error: 'NOT_FOUND', message: 'Không tìm thấy công việc.' }, 404);
  }

  const { dateVn } = getVnDateParts();
  await c.env.DB.batch([
    c.env.DB.prepare(`UPDATE daily_mits SET task_id = NULL WHERE task_id = ?`).bind(id),
    c.env.DB.prepare(`DELETE FROM tasks WHERE id = ?`).bind(id),
    c.env.DB.prepare(`UPDATE daily_briefings SET status = 'stale' WHERE date_vn = ?`).bind(dateVn)
  ]);

  return c.json({ ok: true });
});

// --- 4. Projects List, Update & Delete (POST /projects & PATCH /projects/:id/status live in server/index.ts) ---
plannerRoutes.get('/projects', async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT id, domain, title, status, notes, created_at, updated_at
     FROM projects_wip
     ORDER BY
       CASE status WHEN 'active' THEN 0 WHEN 'paused' THEN 1 WHEN 'completed' THEN 2 ELSE 3 END,
       updated_at DESC`
  ).all<ProjectRow>();

  return c.json({ projects: results.map(mapProject) });
});

plannerRoutes.patch('/projects/:id', async (c) => {
  const id = c.req.param('id');
  const existing = await c.env.DB.prepare(
    `SELECT id, domain, title, status, notes, created_at, updated_at
     FROM projects_wip WHERE id = ?`
  )
    .bind(id)
    .first<ProjectRow>();

  if (!existing) {
    return c.json({ error: 'NOT_FOUND', message: 'Không tìm thấy dự án.' }, 404);
  }

  const body = await c.req.json().catch(() => null);
  const parsed = v.safeParse(UpdateProjectSchema, body);
  if (!parsed.success) {
    return c.json({ error: 'INVALID_PROJECT', message: 'Dữ liệu dự án không hợp lệ.' }, 400);
  }

  const input = parsed.output;
  const nextTitle = input.title ?? existing.title;
  const nextDomain = input.domain ?? existing.domain;
  const nextNotes = input.notes !== undefined ? input.notes : (existing.notes ?? '');
  const nextStatus = input.status ?? existing.status;
  const nowIso = new Date().toISOString();
  const { dateVn } = getVnDateParts();

  try {
    await c.env.DB.batch([
      c.env.DB.prepare(
        `UPDATE projects_wip
         SET title = ?, domain = ?, notes = ?, status = ?, updated_at = ?
         WHERE id = ?`
      ).bind(nextTitle, nextDomain, nextNotes, nextStatus, nowIso, id),
      c.env.DB.prepare(`UPDATE daily_briefings SET status = 'stale' WHERE date_vn = ?`).bind(dateVn)
    ]);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('WIP_LIMIT_EXCEEDED')) {
      return c.json(
        {
          error: 'WIP_LIMIT_EXCEEDED',
          message:
            'Khóa WIP đang chặn ở mức tối đa 3 dự án mở cùng lúc. Hãy tạm dừng hoặc hoàn thành 1 dự án khác trước.'
        },
        409
      );
    }
    throw err;
  }

  const project: ProjectWip = {
    id,
    domain: nextDomain,
    title: nextTitle,
    status: nextStatus,
    notes: nextNotes,
    createdAt: existing.created_at,
    updatedAt: nowIso
  };

  return c.json({ ok: true, project });
});

plannerRoutes.delete('/projects/:id', async (c) => {
  const id = c.req.param('id');
  const existing = await c.env.DB.prepare(`SELECT id FROM projects_wip WHERE id = ?`)
    .bind(id)
    .first<{ id: string }>();

  if (!existing) {
    return c.json({ error: 'NOT_FOUND', message: 'Không tìm thấy dự án.' }, 404);
  }

  const { dateVn } = getVnDateParts();
  await c.env.DB.batch([
    c.env.DB.prepare(`DELETE FROM projects_wip WHERE id = ?`).bind(id),
    c.env.DB.prepare(`UPDATE daily_briefings SET status = 'stale' WHERE date_vn = ?`).bind(dateVn)
  ]);

  return c.json({ ok: true });
});

// --- 5. Habits & Habit Logs ---
plannerRoutes.get('/habits/logs', async (c) => {
  const range = resolveDateRangeParams(c.req.query('from'), c.req.query('to'));
  if (!range.ok) {
    return c.json({ error: 'INVALID_DATE_RANGE', message: range.message }, 400);
  }

  const { results } = await c.env.DB.prepare(
    `SELECT habit_id, date_vn, value, updated_at
     FROM habit_logs
     WHERE date_vn BETWEEN ? AND ?
     ORDER BY date_vn ASC, habit_id ASC`
  )
    .bind(range.from, range.to)
    .all<HabitLogRow>();

  return c.json({
    logs: results.map(mapHabitLog),
    from: range.from,
    to: range.to
  });
});

plannerRoutes.get('/habits', async (c) => {
  const includeArchived = c.req.query('includeArchived');
  const sql =
    includeArchived === '1' || includeArchived === 'true'
      ? `SELECT id, name, color, target_per_week, sort_order, archived_at, created_at
         FROM habits
         ORDER BY sort_order ASC, created_at ASC`
      : `SELECT id, name, color, target_per_week, sort_order, archived_at, created_at
         FROM habits
         WHERE archived_at IS NULL
         ORDER BY sort_order ASC, created_at ASC`;

  const { results } = await c.env.DB.prepare(sql).all<HabitRow>();
  return c.json({ habits: results.map(mapHabit) });
});

plannerRoutes.post('/habits', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = v.safeParse(CreateHabitSchema, body);
  if (!parsed.success) {
    return c.json(
      { error: 'INVALID_HABIT', message: 'Tên thói quen, màu sắc hoặc mục tiêu/tuần (1–7) không hợp lệ.' },
      400
    );
  }

  const input = parsed.output;
  const id = `hab-${crypto.randomUUID().slice(0, 10)}`;
  const nowIso = new Date().toISOString();

  let sortOrder = input.sortOrder;
  if (sortOrder === undefined) {
    const maxRow = await c.env.DB.prepare(
      `SELECT COALESCE(MAX(sort_order), 0) AS max_order FROM habits`
    ).first<{ max_order: number }>();
    sortOrder = (maxRow?.max_order ?? 0) + 1000;
  }

  await c.env.DB.prepare(
    `INSERT INTO habits (id, name, color, target_per_week, sort_order, archived_at, created_at)
     VALUES (?, ?, ?, ?, ?, NULL, ?)`
  )
    .bind(id, input.name, input.color, input.targetPerWeek, sortOrder, nowIso)
    .run();

  const habit: Habit = {
    id,
    name: input.name,
    color: input.color,
    targetPerWeek: input.targetPerWeek,
    sortOrder,
    archivedAt: null,
    createdAt: nowIso
  };

  return c.json({ ok: true, id, habit }, 201);
});

plannerRoutes.patch('/habits/:id', async (c) => {
  const id = c.req.param('id');
  const existing = await c.env.DB.prepare(
    `SELECT id, name, color, target_per_week, sort_order, archived_at, created_at
     FROM habits WHERE id = ?`
  )
    .bind(id)
    .first<HabitRow>();

  if (!existing) {
    return c.json({ error: 'NOT_FOUND', message: 'Không tìm thấy thói quen.' }, 404);
  }

  const body = await c.req.json().catch(() => null);
  const parsed = v.safeParse(UpdateHabitSchema, body);
  if (!parsed.success) {
    return c.json(
      { error: 'INVALID_HABIT', message: 'Dữ liệu cập nhật thói quen không hợp lệ.' },
      400
    );
  }

  const input = parsed.output;
  const nextName = input.name ?? existing.name;
  const nextColor = input.color ?? existing.color;
  const nextTargetPerWeek = input.targetPerWeek ?? existing.target_per_week;
  const nextSortOrder = input.sortOrder ?? existing.sort_order;
  const nextArchivedAt = input.archivedAt !== undefined ? input.archivedAt : existing.archived_at;

  await c.env.DB.prepare(
    `UPDATE habits
     SET name = ?, color = ?, target_per_week = ?, sort_order = ?, archived_at = ?
     WHERE id = ?`
  )
    .bind(nextName, nextColor, nextTargetPerWeek, nextSortOrder, nextArchivedAt, id)
    .run();

  const habit: Habit = {
    id,
    name: nextName,
    color: nextColor,
    targetPerWeek: nextTargetPerWeek,
    sortOrder: nextSortOrder,
    archivedAt: nextArchivedAt,
    createdAt: existing.created_at
  };

  return c.json({ ok: true, habit });
});

plannerRoutes.delete('/habits/:id', async (c) => {
  const id = c.req.param('id');
  const existing = await c.env.DB.prepare(`SELECT id FROM habits WHERE id = ?`)
    .bind(id)
    .first<{ id: string }>();

  if (!existing) {
    return c.json({ error: 'NOT_FOUND', message: 'Không tìm thấy thói quen.' }, 404);
  }

  const hard = c.req.query('hard');
  if (hard === '1' || hard === 'true') {
    await c.env.DB.prepare(`DELETE FROM habits WHERE id = ?`).bind(id).run();
    return c.json({ ok: true, hardDeleted: true });
  }

  const archivedAt = new Date().toISOString();
  await c.env.DB.prepare(`UPDATE habits SET archived_at = ? WHERE id = ?`)
    .bind(archivedAt, id)
    .run();

  return c.json({ ok: true, archived: true, archivedAt });
});

plannerRoutes.put('/habits/:id/logs/:date', async (c) => {
  const habitId = c.req.param('id');
  const dateVn = c.req.param('date');

  if (!isValidIsoDate(dateVn)) {
    return c.json({ error: 'INVALID_DATE', message: 'Ngày ghi nhận phải có dạng YYYY-MM-DD hợp lệ.' }, 400);
  }

  const body = await c.req.json().catch(() => null);
  const parsed = v.safeParse(PutHabitLogSchema, body);
  if (!parsed.success) {
    return c.json(
      { error: 'INVALID_LOG_VALUE', message: 'Giá trị ghi nhận thói quen phải là số nguyên từ 0 đến 100.' },
      400
    );
  }

  const habit = await c.env.DB.prepare(`SELECT id FROM habits WHERE id = ?`)
    .bind(habitId)
    .first<{ id: string }>();
  if (!habit) {
    return c.json({ error: 'NOT_FOUND', message: 'Không tìm thấy thói quen.' }, 404);
  }

  const { value } = parsed.output;
  if (value <= 0) {
    await c.env.DB.prepare(`DELETE FROM habit_logs WHERE habit_id = ? AND date_vn = ?`)
      .bind(habitId, dateVn)
      .run();
    return c.json({ ok: true, deleted: true, log: null });
  }

  const nowIso = new Date().toISOString();
  await c.env.DB.prepare(
    `INSERT INTO habit_logs (habit_id, date_vn, value, updated_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(habit_id, date_vn) DO UPDATE SET
       value = excluded.value,
       updated_at = excluded.updated_at`
  )
    .bind(habitId, dateVn, value, nowIso)
    .run();

  const log: HabitLog = {
    habitId,
    dateVn,
    value,
    updatedAt: nowIso
  };

  return c.json({ ok: true, deleted: false, log });
});

// --- 6. User Preferences & Custom Wallpaper ---
interface StoredWallpaperMeta {
  fileId: string;
  imageUrl: string;
}

async function loadWallpaperMeta(db: Env['DB']): Promise<StoredWallpaperMeta | null> {
  const row = await db
    .prepare(`SELECT value_json FROM app_settings_kv WHERE key = 'user_wallpaper_meta'`)
    .first<{ value_json: string }>();
  if (!row) return null;
  try {
    const parsed = JSON.parse(row.value_json) as Partial<StoredWallpaperMeta>;
    if (typeof parsed.fileId === 'string' && typeof parsed.imageUrl === 'string') {
      return { fileId: parsed.fileId, imageUrl: parsed.imageUrl };
    }
  } catch {
    // ignore corrupt meta
  }
  return null;
}

async function loadUserPreferences(db: Env['DB']): Promise<UserPreferences> {
  const [row, wallpaper] = await Promise.all([
    db
      .prepare(`SELECT value_json FROM app_settings_kv WHERE key = 'user_preferences'`)
      .first<{ value_json: string }>(),
    loadWallpaperMeta(db)
  ]);

  let prefs: UserPreferences = { ...DEFAULT_USER_PREFERENCES };
  if (row) {
    try {
      const parsed = v.safeParse(UserPreferencesSchema, JSON.parse(row.value_json));
      if (parsed.success) {
        prefs = { ...DEFAULT_USER_PREFERENCES, ...parsed.output };
      }
    } catch {
      // fall back to clean defaults
    }
  }

  return {
    ...prefs,
    wallpaperUrl: wallpaper?.imageUrl ?? null
  };
}

plannerRoutes.get('/preferences', async (c) => {
  const prefs = await loadUserPreferences(c.env.DB);
  return c.json(prefs);
});

plannerRoutes.put('/preferences', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = v.safeParse(UserPreferencesSchema, body);
  if (!parsed.success) {
    return c.json(
      { error: 'INVALID_PREFERENCES', message: 'Thiết lập giao diện không hợp lệ.' },
      400
    );
  }

  const current = await loadUserPreferences(c.env.DB);
  const merged: UserPreferences = { ...current, ...parsed.output };
  const { wallpaperUrl: _readOnlyUrl, ...persistedPrefs } = merged;
  const nowIso = new Date().toISOString();

  await c.env.DB.prepare(
    `INSERT OR REPLACE INTO app_settings_kv (key, value_json, updated_at)
     VALUES ('user_preferences', ?, ?)`
  )
    .bind(JSON.stringify(persistedPrefs), nowIso)
    .run();

  return c.json({ ok: true, preferences: merged, updatedAt: nowIso });
});

plannerRoutes.post('/preferences/wallpaper', async (c) => {
  const formData = await c.req.formData().catch(() => null);
  if (!formData) {
    return c.json({ error: 'INVALID_FORM', message: 'Thiếu dữ liệu ảnh nền.' }, 400);
  }

  const entry = formData.get('image') ?? formData.get('file');
  if (!(entry instanceof File)) {
    return c.json({ error: 'MISSING_IMAGE', message: 'Vui lòng chọn tệp ảnh hợp lệ.' }, 400);
  }

  if (entry.size === 0 || entry.size > MAX_WALLPAPER_IMAGE_BYTES) {
    return c.json(
      { error: 'IMAGE_TOO_LARGE', message: 'Ảnh nền tối đa 2 MB (JPG, PNG hoặc WebP).' },
      413
    );
  }

  const bytes = new Uint8Array(await entry.arrayBuffer());
  const prevMeta = await loadWallpaperMeta(c.env.DB);

  let stored: StoredWallpaperMeta;
  try {
    stored = await storeWallpaperImage(c.env, bytes);
  } catch (err) {
    const code = err instanceof Error ? err.message : 'UPLOAD_FAILED';
    if (code === 'IMAGE_TOO_LARGE') {
      return c.json(
        { error: 'IMAGE_TOO_LARGE', message: 'Ảnh nền tối đa 2 MB (JPG, PNG hoặc WebP).' },
        413
      );
    }
    if (code === 'INVALID_IMAGE_FORMAT') {
      return c.json(
        { error: 'INVALID_IMAGE_FORMAT', message: 'Chỉ hỗ trợ ảnh JPG, PNG hoặc WebP.' },
        400
      );
    }
    return c.json({ error: 'UPLOAD_FAILED', message: 'Không thể lưu ảnh nền.' }, 500);
  }

  const nowIso = new Date().toISOString();
  const current = await loadUserPreferences(c.env.DB);
  const { wallpaperUrl: _oldUrl, ...basePrefs } = current;
  const nextPersisted = { ...basePrefs, wallpaperEnabled: true };

  await c.env.DB.batch([
    c.env.DB.prepare(
      `INSERT OR REPLACE INTO app_settings_kv (key, value_json, updated_at)
       VALUES ('user_wallpaper_meta', ?, ?)`
    ).bind(JSON.stringify(stored), nowIso),
    c.env.DB.prepare(
      `INSERT OR REPLACE INTO app_settings_kv (key, value_json, updated_at)
       VALUES ('user_preferences', ?, ?)`
    ).bind(JSON.stringify(nextPersisted), nowIso)
  ]);

  if (prevMeta && prevMeta.fileId !== stored.fileId) {
    await deleteStoredMedia(c.env, prevMeta.fileId, prevMeta.imageUrl).catch(() => undefined);
  }

  const preferences: UserPreferences = { ...nextPersisted, wallpaperUrl: stored.imageUrl };
  return c.json({ ok: true, preferences, updatedAt: nowIso });
});

plannerRoutes.delete('/preferences/wallpaper', async (c) => {
  const prevMeta = await loadWallpaperMeta(c.env.DB);
  const nowIso = new Date().toISOString();
  const current = await loadUserPreferences(c.env.DB);
  const { wallpaperUrl: _oldUrl, ...basePrefs } = current;
  const nextPersisted = { ...basePrefs, wallpaperEnabled: false };

  await c.env.DB.batch([
    c.env.DB.prepare(`DELETE FROM app_settings_kv WHERE key = 'user_wallpaper_meta'`),
    c.env.DB.prepare(
      `INSERT OR REPLACE INTO app_settings_kv (key, value_json, updated_at)
       VALUES ('user_preferences', ?, ?)`
    ).bind(JSON.stringify(nextPersisted), nowIso)
  ]);

  if (prevMeta) {
    await deleteStoredMedia(c.env, prevMeta.fileId, prevMeta.imageUrl).catch(() => undefined);
  }

  const preferences: UserPreferences = { ...nextPersisted, wallpaperUrl: null };
  return c.json({ ok: true, preferences, updatedAt: nowIso });
});
