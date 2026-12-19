import { Hono } from 'hono';
import * as v from 'valibot';
import type { Env } from './env';
import { isLocalDevRequest } from './env';
import { ensureDatabaseReady } from './db/bootstrap';
import { requireOwnerAuth } from './auth/account-auth';
import { migrateLegacyVaultSecretsIfNeeded } from './auth/secret-vault';
import { verifyGasWebhookHmac } from './auth/webhook-hmac';
import { protectedAuthRoutes, publicAuthRoutes } from './routes/auth';
import {
  AddGameWatchSchema,
  AddYoutubeChannelSchema,
  AnalyzeYoutubeVideoSchema,
  CalendarEventInputSchema,
  CreateCoolingItemSchema,
  CreateMaintenanceAssetSchema,
  CreateProjectWipSchema,
  CreateQuickWardrobeItemSchema,
  ExtractWardrobeUrlSchema,
  FeedbackSchema,
  GasCalendarWebhookSchema,
  GenerateContentBridgeSchema,
  ProfileDnaSchema,
  ResolveCoolingItemSchema,
  ToggleMitSchema,
  UpdateCoolingItemSchema,
  UpdateGameWatchSchema,
  UpdateMaintenanceAssetSchema,
  UpdateProjectStatusSchema,
  UpdateWardrobeItemSchema,
  UpdateWeatherLocationSchema,
  UpsertMitSchema,
  WearOutfitSchema,
  WeatherOverrideSchema,
  WeeklyReviewSchema
} from '../shared/schemas';
import { resolveEffectiveLocation } from '../shared/city';
import { addDaysVn, getVnDateParts } from '../shared/date-vn';
import { extractCanonicalYoutubeChannelId } from '../shared/url-safety';
import {
  buildTodayBriefing,
  loadAllWardrobeItems,
  loadProfileDna,
  runMorningCronPipeline,
  runNightlyMaintenanceJob
} from './domain/briefing-service';
import {
  fetchDaNangWeather,
  reverseGeocodeVietnamLocation,
  searchVietnamLocations,
  setWeatherOverridePreset
} from './domain/danang-weather';
import {
  classifyDaNangClimate,
  DANANG_STARTER_CLOSET,
  starterPhotoFileId,
  starterPhotoUrl
} from './domain/danang-outfit';
import {
  deriveGarmentClimateProfile,
  extractGarmentFromProductUrl
} from './domain/wardrobe-importer';
import {
  createCoolingItem,
  createMaintenanceAsset,
  creditCoolingItemToFund,
  loadCoolingVaultSummary,
  loadMaintenanceAssets,
  markAssetServicedToday,
  resolveCoolingItem,
  seedStarterProtectionPack,
  updateCoolingItem,
  updateMaintenanceAsset
} from './domain/cooling-maintenance';
import {
  analyzeAndSaveYoutubeVideo,
  createLifeToContentIdea,
  loadContentWorkspaceData,
  seedStarterContentSignals,
  syncYoutubeRssSignals
} from './domain/content-engine';
import {
  loadGameWatchlist,
  refreshGameDealsVnd,
  seedStarterGames
} from './domain/game-radar';
import {
  deleteStoredMedia,
  MAX_WARDROBE_IMAGE_BYTES,
  storeWardrobeImage
} from './storage/media-store';
import { buildSanitizedWardrobeTagPrompt } from './privacy/airlock';
import { autoTagWardrobeImage } from './ai/client';
import { plannerRoutes } from './routes/planner';
import { trackerRoutes } from './routes/tracker';
import { phase3Routes } from './routes/phase3';
import { savedLinkRoutes } from './routes/saved-links';
import { streamPreparedVideo } from './domain/video-download';
import { savedMovieRoutes } from './routes/saved-movies';
import { genshinRoutes } from './routes/genshin';
import { googleDriveRoutes, publicGoogleDriveRoutes } from './routes/google-drive';
import { streamKitRoutes } from './routes/stream-kit';
import { socialRoutes } from './routes/socials';
import { resolveYoutubeChannelId } from './domain/social-sync';
import type { DaNangClimateMode, ProfileDna, WardrobeCategory, WardrobeItem } from '../shared/types';

const MAX_WEBHOOK_BODY_BYTES = 64 * 1024;
const PUBLIC_WEATHER_CACHE_TTL_MS = 30 * 60 * 1000;

let publicWeatherCache: {
  expiresAt: number;
  data: {
    dateVn: string;
    climateMode: DaNangClimateMode;
    climateLabel: string;
    summary: string;
    tempCurrentC: number;
    tempMinC: number;
    tempMaxC: number;
    humidityPct: number;
    maxRainProbPct: number;
    peakRainHours: string[];
    fetchedAt: string;
  };
} | null = null;

export const app = new Hono<{ Bindings: Env }>();

app.use('/api/*', async (c, next) => {
  await ensureDatabaseReady(c.env.DB, isLocalDevRequest(c.env, c.req.url));
  await migrateLegacyVaultSecretsIfNeeded(c.env);
  await next();
  if (!c.res.headers.has('X-Content-Type-Options')) {
    c.res.headers.set('X-Content-Type-Options', 'nosniff');
  }
  if (!c.res.headers.has('Referrer-Policy')) {
    c.res.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  }
});

app.get('/api/health', (c) => c.json({ ok: true, service: 'my-daily-hub' }));

// Public read-only weather snapshot (zero PII) for the unified Lộ trình 90 ngày Hôm nay card
app.get('/api/weather/public', async (c) => {
  const { dateVn, month } = getVnDateParts();
  const dna = await loadProfileDna(c.env.DB);
  const loc = resolveEffectiveLocation(dna.climatePrefs);
  const now = Date.now();
  if (
    publicWeatherCache &&
    publicWeatherCache.expiresAt > now &&
    publicWeatherCache.data.dateVn === dateVn &&
    (publicWeatherCache.data as { locationKey?: string }).locationKey === loc.locationKey
  ) {
    return c.json(publicWeatherCache.data);
  }
  const weather = await fetchDaNangWeather('live', loc);
  const climate = classifyDaNangClimate(weather, month, loc);
  const data = {
    dateVn,
    city: loc.city,
    cityName: loc.name,
    locationKey: loc.locationKey,
    climateMode: climate.mode,
    climateLabel: climate.label,
    summary: climate.summary,
    tempCurrentC: weather.tempCurrentC,
    tempMinC: weather.tempMinC,
    tempMaxC: weather.tempMaxC,
    humidityPct: weather.humidityPct,
    maxRainProbPct: weather.maxRainProbPct,
    peakRainHours: weather.peakRainHours,
    fetchedAt: weather.fetchedAt
  };
  publicWeatherCache = { expiresAt: now + PUBLIC_WEATHER_CACHE_TTL_MS, data };
  return c.json(data);
});

// --- 1. Auth Endpoints (Google OAuth 2.0 + Email/Mật khẩu) ---
app.route('/api', publicAuthRoutes);
// Google Drive OAuth callback xác thực qua state 1 lần để chạy ổn định trên Custom Tabs / trình duyệt ngoài
app.route('/api', publicGoogleDriveRoutes);

// --- 1b. Capability-Ticket Video Stream (.mp4 cho Android DownloadManager & Trình duyệt) ---
app.get('/api/video/stream/:ticket', async (c) => {
  const ticket = c.req.param('ticket');
  return streamPreparedVideo(ticket, c.req.header('range'));
});

// --- 2. Scoped Google Apps Script Webhook (HMAC-SHA256 + 64KB Guard) ---
app.post('/api/webhooks/calendar', async (c) => {
  const secret = c.env.GAS_WEBHOOK_SECRET?.trim();
  const timestampHeader = c.req.header('X-Hub-Timestamp');
  const signatureHeader = c.req.header('X-Hub-Signature');

  if (!secret || secret.length < 8 || !timestampHeader || !signatureHeader) {
    return c.json({ error: 'WEBHOOK_UNAUTHORIZED' }, 401);
  }

  const tsNum = Number(timestampHeader);
  if (!Number.isFinite(tsNum) || Math.abs(Math.floor(Date.now() / 1000) - tsNum) > 300) {
    return c.json({ error: 'WEBHOOK_EXPIRED' }, 401);
  }

  const contentLength = Number(c.req.header('content-length') ?? '0');
  if (contentLength > MAX_WEBHOOK_BODY_BYTES) {
    return c.json({ error: 'WEBHOOK_PAYLOAD_TOO_LARGE' }, 413);
  }

  const rawBody = await c.req.text();
  if (new TextEncoder().encode(rawBody).byteLength > MAX_WEBHOOK_BODY_BYTES) {
    return c.json({ error: 'WEBHOOK_PAYLOAD_TOO_LARGE' }, 413);
  }

  const verification = await verifyGasWebhookHmac({
    rawBody,
    timestampHeader,
    signatureHeader,
    secret
  });

  if (!verification.ok) {
    return c.json({ error: 'WEBHOOK_UNAUTHORIZED', message: verification.error }, 401);
  }

  let jsonPayload: unknown;
  try {
    jsonPayload = JSON.parse(rawBody);
  } catch {
    return c.json({ error: 'INVALID_JSON' }, 400);
  }

  const parsed = v.safeParse(GasCalendarWebhookSchema, jsonPayload);
  if (!parsed.success) {
    return c.json({ error: 'VALIDATION_ERROR' }, 400);
  }

  const { dateVn, events } = parsed.output;
  const nowIso = new Date().toISOString();

  const deleteStmt = c.env.DB.prepare(`DELETE FROM calendar_day_context WHERE date_vn = ?`).bind(
    dateVn
  );
  const insertStmts = events.map((ev, idx) =>
    c.env.DB.prepare(
      `INSERT OR REPLACE INTO calendar_day_context
       (id, date_vn, event_uid, time_slot, private_title, sanitized_category, location_mode, formality, synced_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(
      `cal-${dateVn}-${idx}-${crypto.randomUUID().slice(0, 6)}`,
      dateVn,
      ev.eventUid ?? `gas-${idx}`,
      ev.timeSlot,
      ev.privateTitle,
      ev.sanitizedCategory,
      ev.locationMode,
      ev.formality,
      nowIso
    )
  );
  const markStaleStmt = c.env.DB.prepare(
    `UPDATE daily_briefings SET status = 'stale' WHERE date_vn = ?`
  ).bind(dateVn);

  await c.env.DB.batch([deleteStmt, ...insertStmts, markStaleStmt]);

  if (dateVn === getVnDateParts().dateVn) {
    const refreshPromise = buildTodayBriefing(c.env, { forceRegenerate: true });
    try {
      c.executionCtx.waitUntil(refreshPromise);
    } catch {
      await refreshPromise;
    }
  }

  return c.json({ ok: true, syncedCount: events.length });
});

// --- 3. Protected Owner API Routes ---
app.use('/api/*', requireOwnerAuth);

app.route('/api', protectedAuthRoutes);
app.route('/api', plannerRoutes);
app.route('/api/tracker', trackerRoutes);
app.route('/api', phase3Routes);
app.route('/api', savedLinkRoutes);
app.route('/api', savedMovieRoutes);
app.route('/api', genshinRoutes);
app.route('/api', googleDriveRoutes);
app.route('/api', streamKitRoutes);
app.route('/api', socialRoutes);

app.get('/api/media/:fileId', async (c) => {
  const fileId = c.req.param('fileId');
  const row = await c.env.DB.prepare(
    `SELECT mime_type, data FROM local_media_blobs WHERE file_id = ?`
  )
    .bind(fileId)
    .first<{ mime_type: string; data: ArrayBuffer | ArrayBufferView | number[] }>();

  if (!row) {
    return c.notFound();
  }

  let bytes: Uint8Array;
  if (row.data instanceof ArrayBuffer) {
    bytes = new Uint8Array(row.data);
  } else if (ArrayBuffer.isView(row.data)) {
    bytes = new Uint8Array(row.data.buffer, row.data.byteOffset, row.data.byteLength);
  } else {
    bytes = new Uint8Array(row.data);
  }

  return new Response(bytes, {
    headers: {
      'Content-Type': row.mime_type,
      'Cache-Control': 'private, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox"
    }
  });
});

app.get('/api/briefing/today', async (c) => {
  const briefing = await buildTodayBriefing(c.env);
  return c.json(briefing);
});

app.post('/api/briefing/regenerate', async (c) => {
  const briefing = await runMorningCronPipeline(c.env);
  return c.json(briefing ?? (await buildTodayBriefing(c.env)));
});

app.post('/api/simulation/weather', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = v.safeParse(WeatherOverrideSchema, body);
  if (!parsed.success) {
    return c.json({ error: 'INVALID_PRESET' }, 400);
  }
  await setWeatherOverridePreset(c.env.DB, parsed.output.preset);
  const briefing = await buildTodayBriefing(c.env, { forceRegenerate: true });
  return c.json(briefing);
});

// --- Calendar Quick Management ---
app.post('/api/calendar/events', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = v.safeParse(CalendarEventInputSchema, body);
  if (!parsed.success) {
    return c.json({ error: 'INVALID_EVENT', message: 'Khung giờ cần dạng HH:MM-HH:MM.' }, 400);
  }
  const { dateVn } = getVnDateParts();
  const ev = parsed.output;
  const id = `cal-${crypto.randomUUID().slice(0, 8)}`;

  await c.env.DB.batch([
    c.env.DB.prepare(
      `INSERT OR REPLACE INTO calendar_day_context
       (id, date_vn, event_uid, time_slot, private_title, sanitized_category, location_mode, formality, synced_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(
      id,
      dateVn,
      ev.eventUid ?? id,
      ev.timeSlot,
      ev.privateTitle,
      ev.sanitizedCategory,
      ev.locationMode,
      ev.formality,
      new Date().toISOString()
    ),
    c.env.DB.prepare(`UPDATE daily_briefings SET status = 'stale' WHERE date_vn = ?`).bind(dateVn)
  ]);

  return c.json({ ok: true, id });
});

app.delete('/api/calendar/events/:id', async (c) => {
  const id = c.req.param('id');
  const { dateVn } = getVnDateParts();
  await c.env.DB.batch([
    c.env.DB.prepare(`DELETE FROM calendar_day_context WHERE id = ?`).bind(id),
    c.env.DB.prepare(`UPDATE daily_briefings SET status = 'stale' WHERE date_vn = ?`).bind(dateVn)
  ]);
  return c.json({ ok: true });
});

// --- Daily 1-3 MITs & Hard WIP <= 3 ---
app.get('/api/mits', async (c) => {
  const rawDate = c.req.query('date')?.trim();
  const targetDateVn =
    rawDate && /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : getVnDateParts().dateVn;

  const { results } = await c.env.DB.prepare(
    `SELECT m.id, m.date_vn, m.slot, m.project_id, m.task_id, m.title, m.status, m.completed_at,
            p.title AS project_title, p.domain AS project_domain
     FROM daily_mits m
     LEFT JOIN projects_wip p ON p.id = m.project_id
     WHERE m.date_vn = ?
     ORDER BY m.slot ASC`
  )
    .bind(targetDateVn)
    .all<{
      id: string;
      date_vn: string;
      slot: 1 | 2 | 3;
      project_id: string | null;
      task_id: string | null;
      title: string;
      status: 'todo' | 'done' | 'skipped';
      completed_at: string | null;
      project_title: string | null;
      project_domain: 'work' | 'content' | 'personal' | null;
    }>();

  return c.json({
    dateVn: targetDateVn,
    mits: results.map((m) => ({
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
    }))
  });
});

app.post('/api/mits', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = v.safeParse(UpsertMitSchema, body);
  if (!parsed.success) {
    return c.json({ error: 'INVALID_MIT', message: 'Dữ liệu MIT không hợp lệ.' }, 400);
  }

  const todayDateVn = getVnDateParts().dateVn;
  const { slot, title, projectId, taskId, preserveStatus, autoCreateTask } = parsed.output;
  const targetDateVn = parsed.output.dateVn ?? todayDateVn;
  const id = `mit-${targetDateVn}-${slot}`;
  const normalizedProjectId = projectId ? projectId.trim() || null : null;
  let normalizedTaskId = taskId ? taskId.trim() || null : null;

  const existingMit = await c.env.DB.prepare(
    `SELECT status, completed_at, task_id FROM daily_mits WHERE date_vn = ? AND slot = ?`
  )
    .bind(targetDateVn, slot)
    .first<{
      status: 'todo' | 'done' | 'skipped';
      completed_at: string | null;
      task_id: string | null;
    }>();

  let nextStatus: 'todo' | 'done' | 'skipped' = 'todo';
  let nextCompletedAt: string | null = null;
  const nowIso = new Date().toISOString();
  const extraStmts = [];

  if (normalizedTaskId) {
    const linkedTask = await c.env.DB.prepare(
      `SELECT status, completed_at FROM tasks WHERE id = ?`
    )
      .bind(normalizedTaskId)
      .first<{ status: string; completed_at: string | null }>();

    if (!linkedTask) {
      return c.json(
        { error: 'INVALID_REFERENCE', message: 'Công việc liên kết không tồn tại.' },
        400
      );
    }
    if (linkedTask.status === 'done') {
      nextStatus = 'done';
      nextCompletedAt = linkedTask.completed_at ?? nowIso;
    }
    // Đồng bộ tiêu đề & dự án ngược về Task khi chỉnh sửa MIT đã liên kết (kể cả khi gỡ dự án về null)
    if (projectId !== undefined) {
      extraStmts.push(
        c.env.DB.prepare(
          `UPDATE tasks SET title = ?, project_id = ?, updated_at = ? WHERE id = ?`
        ).bind(title, normalizedProjectId, nowIso, normalizedTaskId)
      );
    } else {
      extraStmts.push(
        c.env.DB.prepare(`UPDATE tasks SET title = ?, updated_at = ? WHERE id = ?`).bind(
          title,
          nowIso,
          normalizedTaskId
        )
      );
    }
  } else if (preserveStatus && existingMit) {
    nextStatus = existingMit.status;
    nextCompletedAt = existingMit.completed_at;
    // Giữ liên kết task cũ nếu đang sửa lại nội dung cùng slot mà không gỡ link
    if (taskId === undefined && existingMit.task_id) {
      normalizedTaskId = existingMit.task_id;
      if (projectId !== undefined) {
        extraStmts.push(
          c.env.DB.prepare(
            `UPDATE tasks SET title = ?, project_id = ?, updated_at = ? WHERE id = ?`
          ).bind(title, normalizedProjectId, nowIso, normalizedTaskId)
        );
      } else {
        extraStmts.push(
          c.env.DB.prepare(`UPDATE tasks SET title = ?, updated_at = ? WHERE id = ?`).bind(
            title,
            nowIso,
            normalizedTaskId
          )
        );
      }
    }
  }

  // Tự động tạo Task đồng bộ khi người dùng chốt MIT mới đứng độc lập (để có thể kéo vào Lịch)
  if (!normalizedTaskId && autoCreateTask) {
    const newTaskId = `task-mit-${crypto.randomUUID().slice(0, 8)}`;
    const maxRow = await c.env.DB.prepare(
      `SELECT COALESCE(MAX(sort_order), 0) AS max_order FROM tasks`
    ).first<{ max_order: number }>();
    const sortOrder = (maxRow?.max_order ?? 0) + 1000;
    normalizedTaskId = newTaskId;
    extraStmts.push(
      c.env.DB.prepare(
        `INSERT INTO tasks
         (id, title, notes, project_id, due_date_vn, scheduled_start, scheduled_end,
          priority, status, sort_order, completed_at, created_at, updated_at)
         VALUES (?, ?, '', ?, ?, NULL, NULL, 2, ?, ?, ?, ?, ?)`
      ).bind(
        newTaskId,
        title,
        normalizedProjectId,
        targetDateVn,
        nextStatus === 'done' ? 'done' : 'todo',
        sortOrder,
        nextCompletedAt,
        nowIso,
        nowIso
      )
    );
  }

  try {
    await c.env.DB.batch([
      ...extraStmts,
      c.env.DB.prepare(
        `INSERT INTO daily_mits (id, date_vn, slot, project_id, task_id, title, status, completed_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(date_vn, slot) DO UPDATE SET
           title = excluded.title,
           project_id = excluded.project_id,
           task_id = excluded.task_id,
           status = excluded.status,
           completed_at = excluded.completed_at`
      ).bind(
        id,
        targetDateVn,
        slot,
        normalizedProjectId,
        normalizedTaskId,
        title,
        nextStatus,
        nextCompletedAt
      ),
      c.env.DB.prepare(`UPDATE daily_briefings SET status = 'stale' WHERE date_vn = ?`).bind(
        targetDateVn
      )
    ]);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('FOREIGN KEY constraint failed')) {
      return c.json(
        { error: 'INVALID_REFERENCE', message: 'Dự án hoặc công việc liên kết không tồn tại.' },
        400
      );
    }
    throw err;
  }

  return c.json({ ok: true, id, taskId: normalizedTaskId, dateVn: targetDateVn });
});

app.patch('/api/mits/:id', async (c) => {
  const id = c.req.param('id');
  const body = await c.req.json().catch(() => null);
  const parsed = v.safeParse(ToggleMitSchema, body);
  if (!parsed.success) {
    return c.json({ error: 'INVALID_STATUS' }, 400);
  }
  const { dateVn } = getVnDateParts();
  const nowIso = new Date().toISOString();
  const nextStatus = parsed.output.status;
  const completedAt = nextStatus === 'done' ? nowIso : null;

  const existingMit = await c.env.DB.prepare(`SELECT task_id, date_vn FROM daily_mits WHERE id = ?`)
    .bind(id)
    .first<{ task_id: string | null; date_vn: string }>();

  const targetBriefingDate = existingMit?.date_vn ?? dateVn;
  const stmts = [
    c.env.DB.prepare(`UPDATE daily_mits SET status = ?, completed_at = ? WHERE id = ?`).bind(
      nextStatus,
      completedAt,
      id
    ),
    c.env.DB.prepare(`UPDATE daily_briefings SET status = 'stale' WHERE date_vn = ?`).bind(
      targetBriefingDate
    )
  ];

  if (existingMit?.task_id && (nextStatus === 'done' || nextStatus === 'todo')) {
    stmts.push(
      c.env.DB.prepare(
        `UPDATE tasks SET status = ?, completed_at = ?, updated_at = ? WHERE id = ?`
      ).bind(nextStatus, completedAt, nowIso, existingMit.task_id)
    );
  }

  await c.env.DB.batch(stmts);
  return c.json({ ok: true });
});

app.delete('/api/mits/:id', async (c) => {
  const { dateVn } = getVnDateParts();
  const id = c.req.param('id');
  const keepTask = c.req.query('keepTask') === '1' || c.req.query('keepTask') === 'true';
  const existing = await c.env.DB.prepare(
    `SELECT id, date_vn, slot, project_id, task_id, title, status, completed_at
     FROM daily_mits WHERE id = ?`
  )
    .bind(id)
    .first<{
      id: string;
      date_vn: string;
      slot: 1 | 2 | 3;
      project_id: string | null;
      task_id: string | null;
      title: string;
      status: 'todo' | 'done' | 'skipped';
      completed_at: string | null;
    }>();

  let deletedTask = false;
  const stmts = [
    c.env.DB.prepare(`DELETE FROM daily_mits WHERE id = ?`).bind(id),
    c.env.DB.prepare(`UPDATE daily_briefings SET status = 'stale' WHERE date_vn = ?`).bind(
      existing?.date_vn ?? dateVn
    )
  ];

  // Chỉ xoá việc tự tạo bởi MIT (`task-mit-*`) khi không có keepTask=1, việc đó chưa hoàn thành, chưa được người dùng xếp lịch/sửa ghi chú/đổi hạn, và không gắn MIT nào khác
  if (!keepTask && existing?.task_id && existing.task_id.startsWith('task-mit-')) {
    const [linkedTask, otherMitRef] = await Promise.all([
      c.env.DB.prepare(
        `SELECT id, title, notes, due_date_vn, scheduled_start, scheduled_end, status FROM tasks WHERE id = ?`
      )
        .bind(existing.task_id)
        .first<{
          id: string;
          title: string;
          notes: string | null;
          due_date_vn: string | null;
          scheduled_start: string | null;
          scheduled_end: string | null;
          status: string;
        }>(),
      c.env.DB.prepare(`SELECT COUNT(*) AS cnt FROM daily_mits WHERE task_id = ? AND id != ?`)
        .bind(existing.task_id, id)
        .first<{ cnt: number }>()
    ]);

    const isUnmodifiedAutoTask =
      Boolean(linkedTask) &&
      (otherMitRef?.cnt ?? 0) === 0 &&
      linkedTask!.status !== 'done' &&
      !linkedTask!.scheduled_start &&
      !linkedTask!.scheduled_end &&
      !(linkedTask!.notes ?? '').trim() &&
      linkedTask!.due_date_vn === existing.date_vn;

    if (isUnmodifiedAutoTask) {
      deletedTask = true;
      stmts.push(c.env.DB.prepare(`DELETE FROM tasks WHERE id = ?`).bind(existing.task_id));
    }
  }

  await c.env.DB.batch(stmts);
  return c.json({
    ok: true,
    deletedTask,
    deletedMit: existing
      ? {
          id: existing.id,
          dateVn: existing.date_vn,
          slot: existing.slot,
          projectId: existing.project_id,
          taskId: deletedTask ? null : existing.task_id,
          title: existing.title,
          status: existing.status
        }
      : null
  });
});

app.post('/api/projects', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = v.safeParse(CreateProjectWipSchema, body);
  if (!parsed.success) {
    return c.json({ error: 'INVALID_PROJECT' }, 400);
  }

  const id = `proj-${crypto.randomUUID().slice(0, 8)}`;
  const nowIso = new Date().toISOString();

  try {
    await c.env.DB.prepare(
      `INSERT INTO projects_wip (id, domain, title, status, notes, created_at, updated_at)
       VALUES (?, ?, ?, 'active', ?, ?, ?)`
    )
      .bind(id, parsed.output.domain, parsed.output.title, parsed.output.notes, nowIso, nowIso)
      .run();

    return c.json({ ok: true, id });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('WIP_LIMIT_EXCEEDED')) {
      return c.json(
        {
          error: 'WIP_LIMIT_EXCEEDED',
          message:
            'Khóa WIP đang chặn ở mức tối đa 3 dự án mở cùng lúc. Hãy hoàn thành hoặc tạm dừng 1 dự án hiện tại trước khi mở thêm.'
        },
        409
      );
    }
    throw err;
  }
});

app.patch('/api/projects/:id/status', async (c) => {
  const id = c.req.param('id');
  const body = await c.req.json().catch(() => null);
  const parsed = v.safeParse(UpdateProjectStatusSchema, body);
  if (!parsed.success) {
    return c.json({ error: 'INVALID_STATUS' }, 400);
  }

  try {
    await c.env.DB.prepare(`UPDATE projects_wip SET status = ?, updated_at = ? WHERE id = ?`)
      .bind(parsed.output.status, new Date().toISOString(), id)
      .run();
    return c.json({ ok: true });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('WIP_LIMIT_EXCEEDED')) {
      return c.json(
        {
          error: 'WIP_LIMIT_EXCEEDED',
          message:
            'Không thể kích hoạt lại vì bạn đã có đủ 3 dự án đang chạy. Hãy tạm dừng 1 dự án khác trước.'
        },
        409
      );
    }
    throw err;
  }
});

// --- Wardrobe Management & 1-Tap Wear Logging ---
app.get('/api/wardrobe/items', async (c) => {
  const { dateVn } = getVnDateParts();
  const items = await loadAllWardrobeItems(c.env.DB, dateVn);
  return c.json({ items });
});

app.post('/api/wardrobe/seed-demo', async (c) => {
  const nowIso = new Date().toISOString();
  const stmts = [];

  for (const seed of DANANG_STARTER_CLOSET) {
    const fileId = starterPhotoFileId(seed.id);
    const photoUrl = starterPhotoUrl(seed.id);

    stmts.push(
      c.env.DB.prepare(
        `INSERT OR IGNORE INTO wardrobe_items
         (id, name, category, image_url, image_file_id, bg_removed, color_primary, material,
          warmth_level, water_safe, hem_clearance, formality, climate_modes_json, status, created_at)
         VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, 'active', ?)`
      ).bind(
        seed.id,
        seed.name,
        seed.category,
        photoUrl,
        fileId,
        seed.colorPrimary,
        seed.material,
        seed.warmthLevel,
        seed.waterSafe ? 1 : 0,
        seed.hemClearance,
        seed.formality,
        JSON.stringify(seed.climateModes),
        nowIso
      ),
      c.env.DB.prepare(
        `UPDATE wardrobe_items
         SET image_url = ?, image_file_id = ?, bg_removed = 0
         WHERE id = ? AND (image_file_id LIKE 'file-%seed-%' OR image_file_id LIKE 'starter-%')`
      ).bind(photoUrl, fileId, seed.id)
    );
  }

  const { dateVn } = getVnDateParts();
  stmts.push(
    c.env.DB.prepare(`DELETE FROM local_media_blobs WHERE file_id LIKE 'file-%seed-%'`),
    c.env.DB.prepare(`UPDATE daily_briefings SET status = 'stale' WHERE date_vn = ?`).bind(dateVn)
  );
  await c.env.DB.batch(stmts);

  return c.json({
    ok: true,
    count: DANANG_STARTER_CLOSET.length,
    seeded: DANANG_STARTER_CLOSET.length
  });
});

app.delete('/api/wardrobe/seed-demo', async (c) => {
  const { dateVn } = getVnDateParts();
  const countRow = await c.env.DB.prepare(
    `SELECT COUNT(*) AS cnt FROM wardrobe_items
     WHERE id LIKE 'seed-%'
       AND (image_file_id LIKE 'starter-%' OR image_file_id LIKE 'file-%seed-%')`
  ).first<{ cnt: number }>();
  const deletedCount = Number(countRow?.cnt ?? 0);

  await c.env.DB.batch([
    c.env.DB.prepare(
      `DELETE FROM wardrobe_items
       WHERE id LIKE 'seed-%'
         AND (image_file_id LIKE 'starter-%' OR image_file_id LIKE 'file-%seed-%')`
    ),
    c.env.DB.prepare(`DELETE FROM local_media_blobs WHERE file_id LIKE 'file-%seed-%'`),
    c.env.DB.prepare(`UPDATE daily_briefings SET status = 'stale' WHERE date_vn = ?`).bind(dateVn)
  ]);

  return c.json({ ok: true, deletedCount });
});

app.post('/api/wardrobe/extract-url', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = v.safeParse(ExtractWardrobeUrlSchema, body);
  if (!parsed.success) {
    return c.json(
      { error: 'INVALID_URL', message: 'Vui lòng dán đường dẫn sản phẩm hoặc link ảnh hợp lệ.' },
      400
    );
  }
  const result = await extractGarmentFromProductUrl(parsed.output.url);
  if (!result.ok) {
    return c.json({ error: result.error, message: result.message }, result.status);
  }
  return c.json({ ok: true, ...result.data });
});

app.post('/api/wardrobe/items/quick', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = v.safeParse(CreateQuickWardrobeItemSchema, body);
  if (!parsed.success) {
    return c.json(
      { error: 'INVALID_QUICK_ITEM', message: 'Vui lòng nhập tên món đồ, phân loại và chọn màu hợp lệ.' },
      400
    );
  }
  const d = parsed.output;
  const profile = deriveGarmentClimateProfile({
    category: d.category,
    material: d.material,
    waterSafe: d.waterSafe,
    hemClearance: d.hemClearance
  });
  const itemId = `item-${crypto.randomUUID().slice(0, 10)}`;
  const swatchFileId = `swatch:${d.swatchHex.toUpperCase()}`;
  const nowIso = new Date().toISOString();
  const { dateVn } = getVnDateParts();

  await c.env.DB.batch([
    c.env.DB.prepare(
      `INSERT INTO wardrobe_items
       (id, name, category, image_url, image_file_id, bg_removed, color_primary, material,
        warmth_level, water_safe, hem_clearance, formality, climate_modes_json, status, created_at)
       VALUES (?, ?, ?, '', ?, 0, ?, ?, ?, ?, ?, ?, ?, 'active', ?)`
    ).bind(
      itemId,
      d.name,
      d.category,
      swatchFileId,
      d.colorPrimary,
      d.material,
      profile.warmthLevel,
      d.waterSafe ? 1 : 0,
      d.hemClearance,
      profile.formality,
      JSON.stringify(profile.climateModes),
      nowIso
    ),
    c.env.DB.prepare(`UPDATE daily_briefings SET status = 'stale' WHERE date_vn = ?`).bind(dateVn)
  ]);

  const item: WardrobeItem = {
    id: itemId,
    name: d.name,
    category: d.category,
    imageUrl: '',
    imageFileId: swatchFileId,
    bgRemoved: false,
    colorPrimary: d.colorPrimary,
    material: d.material,
    warmthLevel: profile.warmthLevel,
    waterSafe: d.waterSafe,
    hemClearance: d.hemClearance,
    formality: profile.formality,
    climateModes: profile.climateModes,
    status: 'active',
    washUntilDateVn: null,
    isCleanToday: true,
    wearCount: 0,
    lastWornDateVn: null,
    createdAt: nowIso
  };

  return c.json({ ok: true, id: itemId, item }, 201);
});

app.post('/api/wardrobe/items', async (c) => {
  const contentLength = Number(c.req.header('content-length') ?? '0');
  if (contentLength > MAX_WARDROBE_IMAGE_BYTES + 32 * 1024) {
    return c.json(
      { error: 'PAYLOAD_TOO_LARGE', message: 'Ảnh tải lên vượt giới hạn an toàn 250KB.' },
      413
    );
  }

  const form = await c.req.formData().catch(() => null);
  if (!form) {
    return c.json({ error: 'INVALID_FORM_DATA' }, 400);
  }

  const imageEntry = form.get('image');
  if (!(imageEntry instanceof File)) {
    return c.json({ error: 'MISSING_IMAGE', message: 'Vui lòng chọn hoặc chụp ảnh món đồ.' }, 400);
  }

  const bytes = new Uint8Array(await imageEntry.arrayBuffer());
  if (bytes.byteLength > MAX_WARDROBE_IMAGE_BYTES) {
    return c.json(
      { error: 'PAYLOAD_TOO_LARGE', message: 'Ảnh tải lên vượt quá 250KB. Vui lòng thử lại.' },
      413
    );
  }

  const hintName = String(form.get('name') ?? '').trim();
  const rawCategory = String(form.get('category') ?? '').trim();
  const categoryOverride =
    rawCategory && rawCategory !== 'auto' ? (rawCategory as WardrobeCategory) : undefined;
  const dominantColor = String(form.get('dominantColor') ?? '').trim();
  const bgRemoved = String(form.get('bgRemoved') ?? '0') === '1' ? 1 : 0;
  const rawWaterSafe = form.get('waterSafe');
  const rawMaterial = String(form.get('material') ?? '').trim();
  const materialOverride = rawMaterial && rawMaterial !== 'auto' ? rawMaterial : undefined;
  const rawHem = String(form.get('hemClearance') ?? '').trim();

  let uploadedFileId: string | null = null;
  let uploadedImageUrl: string | undefined;
  try {
    const stored = await storeWardrobeImage(c.env, bytes, 'image/webp');
    uploadedFileId = stored.fileId;
    uploadedImageUrl = stored.imageUrl;

    const dna = await loadProfileDna(c.env.DB);
    const tagPrompt = buildSanitizedWardrobeTagPrompt(hintName, dna.climatePrefs.city);
    const tagged = await autoTagWardrobeImage(
      c.env,
      tagPrompt,
      bytes,
      {
        hintName: hintName || undefined,
        dominantColor: dominantColor || undefined,
        categoryHint: categoryOverride
      },
      dna.aiModels.fastModel
    );

    const finalCategory = categoryOverride ?? tagged.category;
    const finalMaterial = materialOverride ?? tagged.material;
    const finalWaterSafe =
      rawWaterSafe === '1'
        ? true
        : rawWaterSafe === '0'
          ? false
          : tagged.waterSafe;
    const finalHem =
      rawHem === 'high' || rawHem === 'floor_drag' || rawHem === 'normal'
        ? rawHem
        : tagged.hemClearance;

    const climateModes: DaNangClimateMode[] = ['dry_warm'];
    if (tagged.warmthLevel <= 2) climateModes.push('extreme_heat');
    if (tagged.warmthLevel >= 2) climateModes.push('cool_humid');
    const rainSuitable =
      finalCategory === 'shoes'
        ? finalWaterSafe
        : finalMaterial !== 'suede' && finalHem !== 'floor_drag' && tagged.warmthLevel <= 3;
    if (rainSuitable) {
      climateModes.push('heavy_rain');
    }

    const itemId = `item-${crypto.randomUUID().slice(0, 10)}`;
    const nowIso = new Date().toISOString();

    await c.env.DB.prepare(
      `INSERT INTO wardrobe_items
       (id, name, category, image_url, image_file_id, bg_removed, color_primary, material,
        warmth_level, water_safe, hem_clearance, formality, climate_modes_json, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?)`
    )
      .bind(
        itemId,
        hintName || tagged.name,
        finalCategory,
        stored.imageUrl,
        stored.fileId,
        bgRemoved,
        dominantColor || tagged.colorPrimary,
        finalMaterial,
        tagged.warmthLevel,
        finalWaterSafe ? 1 : 0,
        finalHem,
        tagged.formality,
        JSON.stringify(Array.from(new Set(climateModes))),
        nowIso
      )
      .run();

    const { dateVn } = getVnDateParts();
    await c.env.DB.prepare(`UPDATE daily_briefings SET status = 'stale' WHERE date_vn = ?`)
      .bind(dateVn)
      .run();

    return c.json({ ok: true, id: itemId, autoTag: tagged });
  } catch (err) {
    if (uploadedFileId) {
      await deleteStoredMedia(c.env, uploadedFileId, uploadedImageUrl);
    }
    const msg = err instanceof Error ? err.message : String(err);
    if (msg === 'IMAGE_TOO_LARGE') {
      return c.json({ error: 'PAYLOAD_TOO_LARGE', message: 'Ảnh vượt ngưỡng 250KB.' }, 413);
    }
    if (msg === 'INVALID_WEBP_FORMAT') {
      return c.json({ error: 'INVALID_WEBP', message: 'Định dạng ảnh chưa hợp lệ, vui lòng chọn ảnh khác.' }, 400);
    }
    return c.json({ error: 'UPLOAD_ERROR', message: 'Không thể lưu món đồ mới.' }, 500);
  }
});

app.post('/api/wardrobe/wear', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = v.safeParse(WearOutfitSchema, body);
  if (!parsed.success) {
    return c.json({ error: 'INVALID_WEAR_INPUT' }, 400);
  }

  const uniqueItemIds = Array.from(new Set(parsed.output.itemIds));
  const { dateVn } = getVnDateParts();
  const washUntil = addDaysVn(dateVn, 3);
  const nowIso = new Date().toISOString();
  const wearLogId = `wear-${crypto.randomUUID().slice(0, 8)}`;

  const briefingRow = await c.env.DB.prepare(
    `SELECT climate_mode FROM daily_briefings WHERE date_vn = ?`
  )
    .bind(dateVn)
    .first<{ climate_mode: string }>();

  // Đếm món có khoá giặt (không khoá giặt giày và phụ kiện)
  const placeholders = uniqueItemIds.map(() => '?').join(',');
  const matchedRows = await c.env.DB.prepare(
    `SELECT id, category FROM wardrobe_items WHERE id IN (${placeholders})`
  )
    .bind(...uniqueItemIds)
    .all<{ id: string; category: WardrobeCategory }>();

  const washableCount = matchedRows.results.filter(
    (r) => r.category !== 'shoes' && r.category !== 'accessory'
  ).length;

  const updateStmts = uniqueItemIds.map((itemId) =>
    c.env.DB.prepare(
      `UPDATE wardrobe_items
       SET wear_count = wear_count + 1,
           last_worn_date_vn = ?,
           wash_until_date_vn = CASE
             WHEN category IN ('shoes', 'accessory') THEN wash_until_date_vn
             ELSE ?
           END
       WHERE id = ?`
    ).bind(dateVn, washUntil, itemId)
  );

  const logStmt = c.env.DB.prepare(
    `INSERT INTO outfit_wear_logs (id, date_vn, climate_mode, item_ids_json, source, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).bind(
    wearLogId,
    dateVn,
    briefingRow?.climate_mode ?? 'dry_warm',
    JSON.stringify(uniqueItemIds),
    parsed.output.source,
    nowIso
  );

  const staleStmt = c.env.DB.prepare(
    `UPDATE daily_briefings SET status = 'stale' WHERE date_vn = ?`
  ).bind(dateVn);

  await c.env.DB.batch([...updateStmts, logStmt, staleStmt]);

  return c.json({
    ok: true,
    wearLogId,
    washUntilDateVn: washUntil,
    washedCount: washableCount
  });
});

app.delete('/api/wardrobe/wear/:id', async (c) => {
  const wearLogId = c.req.param('id');
  const existing = await c.env.DB.prepare(
    `SELECT id, date_vn, item_ids_json FROM outfit_wear_logs WHERE id = ?`
  )
    .bind(wearLogId)
    .first<{ id: string; date_vn: string; item_ids_json: string }>();

  if (!existing) {
    return c.json({ error: 'WEAR_LOG_NOT_FOUND' }, 404);
  }

  let itemIds: string[] = [];
  try {
    const parsed = JSON.parse(existing.item_ids_json);
    if (Array.isArray(parsed)) {
      itemIds = Array.from(new Set(parsed.filter((x): x is string => typeof x === 'string')));
    }
  } catch {
    itemIds = [];
  }

  const { dateVn: todayVn } = getVnDateParts();
  const expectedWashUntil = addDaysVn(existing.date_vn, 3);

  // Tính lại chính xác ngày mặc gần nhất & chu kỳ giặt còn hiệu lực từ các log mặc còn lại
  const remainingLogs = await c.env.DB.prepare(
    `SELECT date_vn, item_ids_json FROM outfit_wear_logs WHERE id != ? ORDER BY date_vn DESC`
  )
    .bind(wearLogId)
    .all<{ date_vn: string; item_ids_json: string }>();

  const latestRemainingDateByItem = new Map<string, string>();
  for (const log of remainingLogs.results) {
    try {
      const ids = JSON.parse(log.item_ids_json);
      if (!Array.isArray(ids)) continue;
      for (const id of ids) {
        if (typeof id === 'string' && !latestRemainingDateByItem.has(id)) {
          latestRemainingDateByItem.set(id, log.date_vn);
        }
      }
    } catch {
      // ignore malformed log
    }
  }

  const revertStmts = [];
  if (itemIds.length > 0) {
    const placeholders = itemIds.map(() => '?').join(',');
    const itemRows = await c.env.DB.prepare(
      `SELECT id, category, wash_until_date_vn, last_worn_date_vn
       FROM wardrobe_items WHERE id IN (${placeholders})`
    )
      .bind(...itemIds)
      .all<{
        id: string;
        category: WardrobeCategory;
        wash_until_date_vn: string | null;
        last_worn_date_vn: string | null;
      }>();

    for (const row of itemRows.results) {
      const prevWornDate = latestRemainingDateByItem.get(row.id) ?? null;
      const nextLastWorn =
        row.last_worn_date_vn === existing.date_vn ? prevWornDate : row.last_worn_date_vn;

      let nextWashUntil = row.wash_until_date_vn;
      if (row.category !== 'shoes' && row.category !== 'accessory') {
        if (row.wash_until_date_vn === expectedWashUntil) {
          const prevWashUntil = prevWornDate ? addDaysVn(prevWornDate, 3) : null;
          nextWashUntil = prevWashUntil && prevWashUntil > todayVn ? prevWashUntil : null;
        }
      }

      revertStmts.push(
        c.env.DB.prepare(
          `UPDATE wardrobe_items
           SET wear_count = MAX(0, wear_count - 1),
               last_worn_date_vn = ?,
               wash_until_date_vn = ?
           WHERE id = ?`
        ).bind(nextLastWorn, nextWashUntil, row.id)
      );
    }
  }

  await c.env.DB.batch([
    ...revertStmts,
    c.env.DB.prepare(`DELETE FROM outfit_wear_logs WHERE id = ?`).bind(wearLogId),
    c.env.DB.prepare(`UPDATE daily_briefings SET status = 'stale' WHERE date_vn = ?`).bind(
      existing.date_vn
    )
  ]);

  return c.json({ ok: true, revertedCount: itemIds.length });
});

app.post('/api/wardrobe/items/:id/image', async (c) => {
  const id = c.req.param('id');
  const existing = await c.env.DB.prepare(
    `SELECT id, image_url, image_file_id FROM wardrobe_items WHERE id = ?`
  )
    .bind(id)
    .first<{ id: string; image_url: string; image_file_id: string }>();

  if (!existing) {
    return c.json({ error: 'NOT_FOUND', message: 'Không tìm thấy món đồ này.' }, 404);
  }

  const form = await c.req.formData().catch(() => null);
  const imageEntry = form?.get('image');
  if (!(imageEntry instanceof File)) {
    return c.json({ error: 'MISSING_IMAGE', message: 'Hãy chọn hoặc chụp một bức ảnh.' }, 400);
  }

  const bytes = new Uint8Array(await imageEntry.arrayBuffer());
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_WARDROBE_IMAGE_BYTES) {
    return c.json(
      { error: 'PAYLOAD_TOO_LARGE', message: 'Ảnh món đồ tối đa 250KB.' },
      413
    );
  }

  const bgRemoved = String(form?.get('bgRemoved') ?? '0') === '1' ? 1 : 0;
  let stored: { fileId: string; imageUrl: string };
  try {
    stored = await storeWardrobeImage(c.env, bytes);
  } catch {
    return c.json({ error: 'INVALID_IMAGE', message: 'Định dạng ảnh chưa hợp lệ.' }, 400);
  }

  if (existing.image_file_id && !existing.image_file_id.includes('seed-')) {
    await deleteStoredMedia(c.env, existing.image_file_id, existing.image_url);
  }

  const { dateVn } = getVnDateParts();
  await c.env.DB.batch([
    c.env.DB.prepare(
      `UPDATE wardrobe_items SET image_url = ?, image_file_id = ?, bg_removed = ? WHERE id = ?`
    ).bind(stored.imageUrl, stored.fileId, bgRemoved, id),
    c.env.DB.prepare(`UPDATE daily_briefings SET status = 'stale' WHERE date_vn = ?`).bind(dateVn)
  ]);

  return c.json({ ok: true, imageUrl: stored.imageUrl, imageFileId: stored.fileId });
});

app.patch('/api/wardrobe/items/:id', async (c) => {
  const id = c.req.param('id');
  const body = await c.req.json().catch(() => null);
  const parsed = v.safeParse(UpdateWardrobeItemSchema, body);
  if (!parsed.success) {
    return c.json({ error: 'INVALID_WARDROBE_UPDATE', message: 'Thông tin món đồ chưa hợp lệ.' }, 400);
  }

  const existing = await c.env.DB.prepare(
    `SELECT id, name, category, color_primary, material, warmth_level, water_safe,
            hem_clearance, formality, climate_modes_json
     FROM wardrobe_items WHERE id = ?`
  )
    .bind(id)
    .first<{
      id: string;
      name: string;
      category: WardrobeCategory;
      color_primary: string;
      material: string;
      warmth_level: number;
      water_safe: number;
      hem_clearance: 'high' | 'normal' | 'floor_drag';
      formality: number;
      climate_modes_json: string;
    }>();

  if (!existing) {
    return c.json({ error: 'ITEM_NOT_FOUND' }, 404);
  }

  const p = parsed.output;
  const nextName = p.name ?? existing.name;
  const nextCategory = p.category ?? existing.category;
  const nextColor = p.colorPrimary ?? existing.color_primary;
  const nextMaterial = p.material ?? existing.material;
  const nextWarmth = p.warmthLevel ?? existing.warmth_level;
  const nextWaterSafe = p.waterSafe !== undefined ? (p.waterSafe ? 1 : 0) : existing.water_safe;
  const nextHem = p.hemClearance ?? existing.hem_clearance;
  const nextFormality = p.formality ?? existing.formality;
  const nextClimateModesJson = p.climateModes
    ? JSON.stringify(Array.from(new Set(p.climateModes)))
    : existing.climate_modes_json;

  const { dateVn } = getVnDateParts();
  await c.env.DB.batch([
    c.env.DB.prepare(
      `UPDATE wardrobe_items
       SET name = ?,
           category = ?,
           color_primary = ?,
           material = ?,
           warmth_level = ?,
           water_safe = ?,
           hem_clearance = ?,
           formality = ?,
           climate_modes_json = ?,
           wash_until_date_vn = CASE
             WHEN ? IN ('shoes', 'accessory') THEN NULL
             ELSE wash_until_date_vn
           END
       WHERE id = ?`
    ).bind(
      nextName,
      nextCategory,
      nextColor,
      nextMaterial,
      nextWarmth,
      nextWaterSafe,
      nextHem,
      nextFormality,
      nextClimateModesJson,
      nextCategory,
      id
    ),
    c.env.DB.prepare(`UPDATE daily_briefings SET status = 'stale' WHERE date_vn = ?`).bind(dateVn)
  ]);

  return c.json({
    ok: true,
    item: {
      id,
      name: nextName,
      category: nextCategory,
      colorPrimary: nextColor,
      material: nextMaterial,
      warmthLevel: nextWarmth,
      waterSafe: nextWaterSafe === 1,
      hemClearance: nextHem,
      formality: nextFormality,
      climateModes: JSON.parse(nextClimateModesJson) as DaNangClimateMode[]
    }
  });
});

app.patch('/api/wardrobe/items/:id/clean', async (c) => {
  const id = c.req.param('id');
  const { dateVn } = getVnDateParts();
  await c.env.DB.batch([
    c.env.DB.prepare(`UPDATE wardrobe_items SET wash_until_date_vn = NULL WHERE id = ?`).bind(id),
    c.env.DB.prepare(`UPDATE daily_briefings SET status = 'stale' WHERE date_vn = ?`).bind(dateVn)
  ]);
  return c.json({ ok: true });
});

app.delete('/api/wardrobe/items/:id', async (c) => {
  const id = c.req.param('id');
  const { dateVn } = getVnDateParts();
  const existing = await c.env.DB.prepare(
    `SELECT image_file_id, image_url FROM wardrobe_items WHERE id = ?`
  )
    .bind(id)
    .first<{ image_file_id: string; image_url: string }>();

  await c.env.DB.batch([
    c.env.DB.prepare(`DELETE FROM wardrobe_items WHERE id = ?`).bind(id),
    c.env.DB.prepare(`UPDATE daily_briefings SET status = 'stale' WHERE date_vn = ?`).bind(dateVn)
  ]);
  if (existing?.image_file_id) {
    await deleteStoredMedia(c.env, existing.image_file_id, existing.image_url);
  }
  return c.json({ ok: true });
});

// --- Phase 2A: Kho Làm Nguội Phân Tầng & Nhắc Bảo Dưỡng <= 25 Thiết Bị ---
app.get('/api/protection/overview', async (c) => {
  const { dateVn } = getVnDateParts();
  const countRow = await c.env.DB.prepare(
    `SELECT COUNT(*) AS cnt FROM wardrobe_items WHERE status = 'active'`
  ).first<{ cnt: number }>();

  const [cooling, maintenance] = await Promise.all([
    loadCoolingVaultSummary(c.env.DB, countRow?.cnt ?? 0),
    loadMaintenanceAssets(c.env.DB, dateVn)
  ]);

  return c.json({ cooling, maintenance });
});

app.post('/api/protection/seed-demo', async (c) => {
  const { dateVn } = getVnDateParts();
  await seedStarterProtectionPack(c.env.DB, dateVn);
  return c.json({ ok: true });
});

app.post('/api/cooling', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = v.safeParse(CreateCoolingItemSchema, body);
  if (!parsed.success) {
    return c.json(
      {
        error: 'INVALID_COOLING_ITEM',
        message: 'Vui lòng nhập tên món đồ, giá tiền hợp lệ (>= 1.000₫) và đường dẫn http/https.'
      },
      400
    );
  }
  const dna = await loadProfileDna(c.env.DB);
  const created = await createCoolingItem(c.env.DB, dna, parsed.output);
  return c.json({ ok: true, ...created });
});

app.post('/api/cooling/:id/resolve', async (c) => {
  const id = c.req.param('id');
  const body = await c.req.json().catch(() => null);
  const parsed = v.safeParse(ResolveCoolingItemSchema, body);
  if (!parsed.success) {
    return c.json({ error: 'INVALID_ACTION' }, 400);
  }
  const res = await resolveCoolingItem(c.env.DB, id, parsed.output.action);
  if (!res.ok) {
    return c.json({ error: res.code, message: res.message }, res.status);
  }
  return c.json({ ok: true });
});

app.post('/api/cooling/:id/credit-fund', async (c) => {
  const id = c.req.param('id');
  const { dateVn } = getVnDateParts();
  const res = await creditCoolingItemToFund(c.env.DB, id, dateVn);
  if (!res.ok) {
    return c.json({ error: res.code, message: res.message }, res.status);
  }
  return c.json(res);
});

app.patch('/api/cooling/:id', async (c) => {
  const id = c.req.param('id');
  const body = await c.req.json().catch(() => null);
  const parsed = v.safeParse(UpdateCoolingItemSchema, body);
  if (!parsed.success) {
    return c.json(
      {
        error: 'INVALID_COOLING_ITEM',
        message: 'Vui lòng kiểm tra lại tên món đồ, giá tiền (>= 1.000₫) và đường dẫn http/https.'
      },
      400
    );
  }
  const dna = await loadProfileDna(c.env.DB);
  const res = await updateCoolingItem(c.env.DB, dna, id, parsed.output);
  if (!res.ok) {
    return c.json({ error: res.code, message: res.message }, res.status);
  }
  return c.json(res);
});

app.delete('/api/cooling/:id', async (c) => {
  const id = c.req.param('id');
  const existing = await c.env.DB.prepare(
    `SELECT id, price_vnd, credited_to_fund_at FROM cooling_vault_items WHERE id = ?`
  )
    .bind(id)
    .first<{ id: string; price_vnd: number; credited_to_fund_at: string | null }>();

  if (existing?.credited_to_fund_at) {
    const creditedDate = new Date(existing.credited_to_fund_at);
    const creditedDateVn = Number.isNaN(creditedDate.getTime())
      ? getVnDateParts().dateVn
      : getVnDateParts(creditedDate).dateVn;
    const docId = `d-${creditedDateVn}`;
    const docRow = await c.env.DB.prepare(`SELECT data_json FROM tracker_docs WHERE id = ?`)
      .bind(docId)
      .first<{ data_json: string }>();

    if (docRow?.data_json) {
      try {
        const parsedDoc = JSON.parse(docRow.data_json) as Record<string, unknown>;
        if (parsedDoc && typeof parsedDoc === 'object' && !Array.isArray(parsedDoc)) {
          const curMoney = Number(parsedDoc.money) || 0;
          const curFundCredit = Number(parsedDoc.fundCredit) || 0;
          const nextDoc = {
            ...parsedDoc,
            money: Math.max(0, Math.round(curMoney - existing.price_vnd)),
            fundCredit: Math.max(0, Math.round(curFundCredit - existing.price_vnd))
          };
          await c.env.DB.prepare(
            `UPDATE tracker_docs SET data_json = ?, updated_at = ? WHERE id = ?`
          )
            .bind(JSON.stringify(nextDoc), new Date().toISOString(), docId)
            .run();
        }
      } catch {
        // Bỏ qua nếu tracker doc cũ lỗi định dạng
      }
    }
  }

  await c.env.DB.prepare(`DELETE FROM cooling_vault_items WHERE id = ?`).bind(id).run();
  return c.json({ ok: true });
});

app.post('/api/maintenance', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = v.safeParse(CreateMaintenanceAssetSchema, body);
  if (!parsed.success) {
    return c.json({ error: 'INVALID_ASSET', message: 'Chu kỳ bảo dưỡng cần từ 7 đến 1095 ngày.' }, 400);
  }
  const { dateVn } = getVnDateParts();
  try {
    const created = await createMaintenanceAsset(c.env.DB, dateVn, parsed.output);
    return c.json({ ok: true, ...created });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('MAINTENANCE_LIMIT_EXCEEDED')) {
      return c.json(
        {
          error: 'MAINTENANCE_LIMIT_EXCEEDED',
          message:
            'Giới hạn cứng tối đa 25 thiết bị cốt lõi để tránh biến thành kiểm kê toàn bộ đồ trong nhà.'
        },
        409
      );
    }
    throw err;
  }
});

app.post('/api/maintenance/:id/serviced', async (c) => {
  const { dateVn } = getVnDateParts();
  const updated = await markAssetServicedToday(c.env.DB, c.req.param('id'), dateVn);
  if (!updated) {
    return c.notFound();
  }
  return c.json({ ok: true, ...updated });
});

app.patch('/api/maintenance/:id', async (c) => {
  const id = c.req.param('id');
  const body = await c.req.json().catch(() => null);
  const parsed = v.safeParse(UpdateMaintenanceAssetSchema, body);
  if (!parsed.success) {
    return c.json({ error: 'INVALID_ASSET', message: 'Chu kỳ bảo dưỡng cần từ 7 đến 1095 ngày.' }, 400);
  }
  const updated = await updateMaintenanceAsset(c.env.DB, id, parsed.output);
  if (!updated) {
    return c.notFound();
  }
  return c.json({ ok: true, ...updated });
});

app.delete('/api/maintenance/:id', async (c) => {
  await c.env.DB.prepare(`DELETE FROM maintenance_assets WHERE id = ?`)
    .bind(c.req.param('id'))
    .run();
  return c.json({ ok: true });
});

// --- Phase 2B: Động Cơ Sáng Tạo (YouTube Pain Miner & Cầu Nối Đời Sống -> Nội Dung) ---
app.get('/api/content/overview', async (c) => {
  const data = await loadContentWorkspaceData(c.env.DB);
  return c.json(data);
});

app.post('/api/content/seed-demo', async (c) => {
  const dna = await loadProfileDna(c.env.DB);
  await seedStarterContentSignals(c.env, dna);
  return c.json({ ok: true });
});

app.post('/api/content/channels', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = v.safeParse(AddYoutubeChannelSchema, body);
  if (!parsed.success) {
    return c.json(
      {
        error: 'INVALID_CHANNEL',
        message: 'Vui lòng nhập mã Channel ID (UC...), @handle hoặc link kênh YouTube hợp lệ.'
      },
      400
    );
  }
  const rawInput = parsed.output.channelId.trim();
  let canonicalId = extractCanonicalYoutubeChannelId(rawInput);
  if (!canonicalId) {
    const resolved = await resolveYoutubeChannelId(
      rawInput,
      rawInput.startsWith('http') ? rawInput : '',
      c.env.YOUTUBE_API_KEY
    );
    canonicalId = resolved.channelId;
  }
  if (!canonicalId) {
    return c.json(
      {
        error: 'CHANNEL_RESOLVE_FAILED',
        message:
          'Không tự phân giải được Channel ID từ @handle này. Hãy dán mã UC... (24 ký tự) hoặc link youtube.com/channel/UC...'
      },
      400
    );
  }

  const existing = await c.env.DB.prepare(
    `SELECT id FROM youtube_channels WHERE channel_id = ?`
  )
    .bind(canonicalId)
    .first<{ id: string }>();
  if (existing) {
    return c.json(
      {
        error: 'CHANNEL_ALREADY_EXISTS',
        message: 'Kênh YouTube này đã có trong danh sách theo dõi.'
      },
      409
    );
  }

  const id = `ytch-${crypto.randomUUID().slice(0, 8)}`;
  try {
    await c.env.DB.prepare(
      `INSERT INTO youtube_channels (id, channel_id, channel_title, niche_tag, created_at)
       VALUES (?, ?, ?, ?, ?)`
    )
      .bind(
        id,
        canonicalId,
        parsed.output.channelTitle,
        parsed.output.nicheTag,
        new Date().toISOString()
      )
      .run();
    return c.json({ ok: true, id, channelId: canonicalId });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('YOUTUBE_CHANNEL_LIMIT_EXCEEDED')) {
      return c.json(
        { error: 'YOUTUBE_CHANNEL_LIMIT_EXCEEDED', message: 'Giới hạn tối đa 20 kênh mẫu RSS.' },
        409
      );
    }
    throw err;
  }
});

app.delete('/api/content/channels/:id', async (c) => {
  await c.env.DB.prepare(`DELETE FROM youtube_channels WHERE id = ?`)
    .bind(c.req.param('id'))
    .run();
  return c.json({ ok: true });
});

app.post('/api/content/sync-rss', async (c) => {
  const result = await syncYoutubeRssSignals(c.env);
  return c.json({ ok: true, ...result });
});

app.post('/api/content/analyze-video', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = v.safeParse(AnalyzeYoutubeVideoSchema, body);
  if (!parsed.success) {
    return c.json(
      { error: 'INVALID_VIDEO_INPUT', message: 'Đường dẫn hoặc thông tin video chưa hợp lệ.' },
      400
    );
  }
  const dna = await loadProfileDna(c.env.DB);
  try {
    const signal = await analyzeAndSaveYoutubeVideo(c.env, dna, parsed.output);
    return c.json({ ok: true, signal });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg === 'INVALID_PUBLIC_YOUTUBE_URL') {
      return c.json(
        {
          error: 'INVALID_PUBLIC_YOUTUBE_URL',
          message:
            'Vui lòng dán đường dẫn video YouTube công khai hợp lệ (youtube.com/watch?v=... hoặc youtu.be/...).'
        },
        400
      );
    }
    throw err;
  }
});

app.post('/api/content/bridge', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = v.safeParse(GenerateContentBridgeSchema, body);
  if (!parsed.success) {
    return c.json(
      { error: 'INVALID_BRIDGE_INPUT', message: 'Nội dung chất liệu cần từ 2 đến 400 ký tự.' },
      400
    );
  }
  const dna = await loadProfileDna(c.env.DB);
  const idea = await createLifeToContentIdea(c.env, dna, parsed.output);
  return c.json({ ok: true, idea });
});

app.patch('/api/content/ideas/:id/copied', async (c) => {
  await c.env.DB.prepare(
    `UPDATE content_bridge_ideas SET status = 'copied_to_studio' WHERE id = ?`
  )
    .bind(c.req.param('id'))
    .run();
  return c.json({ ok: true });
});

app.delete('/api/content/ideas/:id', async (c) => {
  await c.env.DB.prepare(`DELETE FROM content_bridge_ideas WHERE id = ?`)
    .bind(c.req.param('id'))
    .run();
  return c.json({ ok: true });
});

app.delete('/api/content/signals/:id', async (c) => {
  await c.env.DB.prepare(`DELETE FROM youtube_pain_signals WHERE id = ?`)
    .bind(c.req.param('id'))
    .run();
  return c.json({ ok: true });
});

// --- Phase 2C: Radar Săn Đáy Giá Game VND ---
app.get('/api/games', async (c) => {
  const games = await loadGameWatchlist(c.env.DB);
  return c.json({ games });
});

app.post('/api/games/seed-demo', async (c) => {
  await seedStarterGames(c.env.DB);
  return c.json({ ok: true });
});

app.post('/api/games', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = v.safeParse(AddGameWatchSchema, body);
  if (!parsed.success) {
    return c.json({ error: 'INVALID_GAME', message: 'Tên game hoặc Steam AppID không hợp lệ.' }, 400);
  }
  const id = `game-${crypto.randomUUID().slice(0, 8)}`;
  const appId = parsed.output.steamAppId || null;
  try {
    await c.env.DB.prepare(
      `INSERT INTO game_watchlist
       (id, title, steam_appid, target_discount_pct, store_url, status, created_at)
       VALUES (?, ?, ?, ?, ?, 'watching', ?)`
    )
      .bind(
        id,
        parsed.output.title,
        appId,
        parsed.output.targetDiscountPct,
        appId ? `https://store.steampowered.com/app/${appId}` : null,
        new Date().toISOString()
      )
      .run();
    return c.json({ ok: true, id });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('GAME_WATCHLIST_LIMIT_EXCEEDED')) {
      return c.json(
        {
          error: 'GAME_WATCHLIST_LIMIT_EXCEEDED',
          message: 'Danh sách săn sale chỉ giữ tối đa 40 game để tập trung những tựa thực sự muốn chơi.'
        },
        409
      );
    }
    throw err;
  }
});

app.post('/api/games/check-deals', async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const simulateFlashSale = Boolean((body as { simulateFlashSale?: boolean })?.simulateFlashSale);
  const stats = await refreshGameDealsVnd(c.env, { simulateFlashSale });
  return c.json({ ok: true, ...stats });
});

app.patch('/api/games/:id', async (c) => {
  const id = c.req.param('id');
  const body = await c.req.json().catch(() => null);
  const parsed = v.safeParse(UpdateGameWatchSchema, body);
  if (!parsed.success) {
    return c.json({ error: 'INVALID_GAME', message: 'Tên game hoặc Steam AppID không hợp lệ.' }, 400);
  }
  const existing = await c.env.DB.prepare(
    `SELECT id, title, steam_appid, target_discount_pct, store_url, itad_uuid, status
     FROM game_watchlist WHERE id = ?`
  )
    .bind(id)
    .first<{
      id: string;
      title: string;
      steam_appid: string | null;
      target_discount_pct: number;
      store_url: string | null;
      itad_uuid: string | null;
      status: 'watching' | 'purchased' | 'dropped';
    }>();
  if (!existing) {
    return c.notFound();
  }

  const nextTitle = parsed.output.title ?? existing.title;
  const nextAppId =
    parsed.output.steamAppId !== undefined ? (parsed.output.steamAppId || null) : existing.steam_appid;
  const nextTarget = parsed.output.targetDiscountPct ?? existing.target_discount_pct;
  const nextStatus = parsed.output.status ?? existing.status;
  const appIdChanged = nextAppId !== existing.steam_appid;
  const nextStoreUrl = appIdChanged
    ? nextAppId
      ? `https://store.steampowered.com/app/${nextAppId}`
      : null
    : existing.store_url;
  const nextItadUuid = appIdChanged ? null : existing.itad_uuid;

  if (appIdChanged) {
    await c.env.DB.prepare(
      `UPDATE game_watchlist
       SET title = ?, steam_appid = ?, target_discount_pct = ?, status = ?,
           store_url = ?, itad_uuid = ?,
           current_price_vnd = NULL, regular_price_vnd = NULL, discount_pct = 0,
           historical_low_vnd = NULL, is_historical_low = 0, last_checked_at = NULL
       WHERE id = ?`
    )
      .bind(nextTitle, nextAppId, nextTarget, nextStatus, nextStoreUrl, nextItadUuid, id)
      .run();
  } else {
    await c.env.DB.prepare(
      `UPDATE game_watchlist
       SET title = ?, steam_appid = ?, target_discount_pct = ?, status = ?, store_url = ?, itad_uuid = ?
       WHERE id = ?`
    )
      .bind(nextTitle, nextAppId, nextTarget, nextStatus, nextStoreUrl, nextItadUuid, id)
      .run();
  }

  return c.json({ ok: true });
});

app.delete('/api/games/:id', async (c) => {
  await c.env.DB.prepare(`DELETE FROM game_watchlist WHERE id = ?`)
    .bind(c.req.param('id'))
    .run();
  return c.json({ ok: true });
});

// --- Feedback, Weekly Review & Profile DNA ---
app.post('/api/feedback', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = v.safeParse(FeedbackSchema, body);
  if (!parsed.success) {
    return c.json({ error: 'INVALID_FEEDBACK' }, 400);
  }

  const out = parsed.output;
  await c.env.DB.prepare(
    `INSERT INTO ai_feedback_events (id, domain, target_ref_id, vote, reason_tag, context_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      `fb-${crypto.randomUUID().slice(0, 8)}`,
      out.domain,
      out.targetRefId ?? null,
      out.vote,
      out.reasonTag,
      JSON.stringify(out.context),
      new Date().toISOString()
    )
    .run();

  return c.json({ ok: true });
});

app.post('/api/reviews/weekly', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = v.safeParse(WeeklyReviewSchema, body);
  if (!parsed.success) {
    return c.json({ error: 'INVALID_REVIEW' }, 400);
  }
  const { dateVn, isoWeekVn } = getVnDateParts();
  const r = parsed.output;
  const targetWeekVn = r.weekVn ?? isoWeekVn;

  await c.env.DB.batch([
    c.env.DB.prepare(
      `INSERT OR REPLACE INTO weekly_reviews
       (week_vn, worked_well, blocked_by, change_one_thing, energy_level, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).bind(
      targetWeekVn,
      r.workedWell,
      r.blockedBy,
      r.changeOneThing,
      r.energyLevel,
      new Date().toISOString()
    ),
    c.env.DB.prepare(`UPDATE daily_briefings SET status = 'stale' WHERE date_vn = ?`).bind(dateVn)
  ]);

  return c.json({ ok: true, weekVn: targetWeekVn });
});

app.get('/api/location/search', async (c) => {
  const q = (c.req.query('q') ?? '').trim();
  const results = await searchVietnamLocations(q.slice(0, 80));
  return c.json({ results });
});

app.get('/api/location/reverse', async (c) => {
  const lat = Number(c.req.query('lat'));
  const lon = Number(c.req.query('lon'));
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
    return c.json({ error: 'INVALID_COORDS', message: 'Toạ độ định vị chưa hợp lệ.' }, 400);
  }
  const location = await reverseGeocodeVietnamLocation(lat, lon);
  return c.json({ location });
});

app.put('/api/location', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = v.safeParse(UpdateWeatherLocationSchema, body);
  if (!parsed.success) {
    return c.json({ error: 'INVALID_LOCATION', message: 'Khu vực thời tiết chưa hợp lệ.' }, 400);
  }

  const dna = await loadProfileDna(c.env.DB);
  const out = parsed.output;
  const resolved = resolveEffectiveLocation({
    city: out.city ?? dna.climatePrefs.city,
    locationName: out.locationName,
    latitude: out.latitude,
    longitude: out.longitude,
    locationSource: out.locationSource
  });

  const nextClimatePrefs: ProfileDna['climatePrefs'] = {
    ...dna.climatePrefs,
    city: out.city ?? resolved.city,
    locationName: resolved.name,
    latitude: resolved.latitude,
    longitude: resolved.longitude,
    locationSource: resolved.source
  };

  const nowIso = new Date().toISOString();
  const { dateVn } = getVnDateParts();
  await c.env.DB.batch([
    c.env.DB.prepare(
      `UPDATE profile_dna SET climate_prefs_json = ?, updated_at = ? WHERE id = 1`
    ).bind(JSON.stringify(nextClimatePrefs), nowIso),
    c.env.DB.prepare(`UPDATE daily_briefings SET status = 'stale' WHERE date_vn = ?`).bind(dateVn)
  ]);
  publicWeatherCache = null;

  return c.json({
    ok: true,
    location: {
      name: resolved.name,
      latitude: resolved.latitude,
      longitude: resolved.longitude,
      source: resolved.source,
      city: resolved.city
    }
  });
});

app.get('/api/profile-dna', async (c) => {
  const dna = await loadProfileDna(c.env.DB);
  return c.json(dna);
});

app.put('/api/profile-dna', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = v.safeParse(ProfileDnaSchema, body);
  if (!parsed.success) {
    return c.json({ error: 'INVALID_DNA' }, 400);
  }
  const d = parsed.output;
  const nowIso = new Date().toISOString();

  await c.env.DB.prepare(
    `INSERT OR REPLACE INTO profile_dna
     (id, climate_prefs_json, style_dna_json, content_dna_json, boundaries_json, ai_models_json, updated_at)
     VALUES (1, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      JSON.stringify(d.climatePrefs),
      JSON.stringify(d.styleDna),
      JSON.stringify(d.contentDna),
      JSON.stringify(d.boundaries),
      JSON.stringify(d.aiModels),
      nowIso
    )
    .run();

  publicWeatherCache = null;
  const { dateVn } = getVnDateParts();
  await c.env.DB.batch([
    c.env.DB.prepare(`UPDATE daily_briefings SET status = 'stale' WHERE date_vn = ?`).bind(dateVn),
    c.env.DB.prepare(
      `DELETE FROM trend_digests WHERE digest_type = 'google_trends_vn' AND period_key = ?`
    ).bind(dateVn)
  ]);

  return c.json({ ok: true, updatedAt: nowIso });
});

export async function runScheduledJob(
  env: Env,
  job: 'morning' | 'nightly'
): Promise<void> {
  await ensureDatabaseReady(env.DB, false);
  if (job === 'morning') {
    await runMorningCronPipeline(env);
  } else {
    await runNightlyMaintenanceJob(env);
  }
}

export default app;
