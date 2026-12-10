import { Hono } from 'hono';
import * as v from 'valibot';
import type { Env } from '../env';
import type { HubPreparedStatement } from '../db/sqlite-adapter';
import { isValidIsoDate } from '../../shared/url-safety';
import {
  TrackerAppsDocSchema,
  TrackerDayDocSchema,
  TrackerImportSchema,
  TrackerPrefsDocSchema,
  TrackerRoadDocSchema
} from '../../shared/schemas';
import type {
  TrackerAppsDoc,
  TrackerDayDoc,
  TrackerDocPayload,
  TrackerDocsResponse,
  TrackerExportV2,
  TrackerImportResult,
  TrackerPrefsDoc,
  TrackerRoadDoc
} from '../../shared/types';

export const MAX_TRACKER_STORAGE_BYTES = 2 * 1024 * 1024;

export const DEFAULT_TRACKER_ROAD: TrackerRoadDoc = {
  done: {}
};

export const DEFAULT_TRACKER_APPS: TrackerAppsDoc = {
  list: []
};

export const DEFAULT_TRACKER_PREFS: TrackerPrefsDoc = {
  grab: [{ from: '2000-01-01', days: [0, 2, 3, 6] }],
  start: 0,
  targets: { sg: 0, pc: 0, moto: 0 }
};

const utf8Encoder = new TextEncoder();

function byteLengthUtf8(text: string): number {
  return utf8Encoder.encode(text).byteLength;
}

type DocKind = 'day' | 'road' | 'apps' | 'prefs';

function classifyTrackerDocId(id: string): DocKind | null {
  if (id === 'road' || id === 'apps' || id === 'prefs') {
    return id;
  }
  const dayMatch = id.match(/^d-(\d{4}-\d{2}-\d{2})$/);
  if (dayMatch && isValidIsoDate(dayMatch[1])) {
    return 'day';
  }
  return null;
}

function summarizeValibotIssue(
  fallbackPath: string,
  issues: ReadonlyArray<{ message: string; path?: ReadonlyArray<{ key?: unknown }> }> | undefined
): { pathLabel: string; detail: string } {
  const first = issues?.[0];
  const pathLabel =
    first?.path?.map((p) => String(p.key ?? '')).filter(Boolean).join('.') || fallbackPath;
  return {
    pathLabel,
    detail: first?.message ?? 'sai kiểu dữ liệu'
  };
}

function validateTrackerDocPayload(
  kind: DocKind,
  body: unknown
):
  | { success: true; output: TrackerDocPayload }
  | { success: false; pathLabel: string; detail: string } {
  switch (kind) {
    case 'day': {
      const res = v.safeParse(TrackerDayDocSchema, body);
      return res.success
        ? { success: true, output: res.output }
        : { success: false, ...summarizeValibotIssue(kind, res.issues) };
    }
    case 'road': {
      const res = v.safeParse(TrackerRoadDocSchema, body);
      return res.success
        ? { success: true, output: res.output }
        : { success: false, ...summarizeValibotIssue(kind, res.issues) };
    }
    case 'apps': {
      const res = v.safeParse(TrackerAppsDocSchema, body);
      return res.success
        ? { success: true, output: res.output }
        : { success: false, ...summarizeValibotIssue(kind, res.issues) };
    }
    case 'prefs': {
      const res = v.safeParse(TrackerPrefsDocSchema, body);
      return res.success
        ? { success: true, output: res.output }
        : { success: false, ...summarizeValibotIssue(kind, res.issues) };
    }
  }
}

function cloneDefaultPrefs(): TrackerPrefsDoc {
  return {
    grab: DEFAULT_TRACKER_PREFS.grab.map((g) => ({ from: g.from, days: [...g.days] })),
    start: DEFAULT_TRACKER_PREFS.start,
    targets: { ...DEFAULT_TRACKER_PREFS.targets }
  };
}

export const trackerRoutes = new Hono<{ Bindings: Env }>();

// --- 1. Legacy VPS SQLite Backup Endpoint (preserved 1:1 for /classic bridge) ---
trackerRoutes.get('/backup', async (c) => {
  const row = await c.env.DB.prepare(
    `SELECT payload_json, day_count, app_count, updated_at FROM tracker_backups WHERE id = 1`
  ).first<{ payload_json: string; day_count: number; app_count: number; updated_at: string }>();

  if (!row) {
    return c.json({ exists: false, updatedAt: null, dayCount: 0, appCount: 0, payload: null });
  }

  let payload: unknown = null;
  try {
    payload = JSON.parse(row.payload_json);
  } catch {
    payload = null;
  }

  return c.json({
    exists: Boolean(payload),
    updatedAt: row.updated_at,
    dayCount: row.day_count,
    appCount: row.app_count,
    payload
  });
});

trackerRoutes.post('/backup', async (c) => {
  const contentLength = Number(c.req.header('content-length') ?? '0');
  if (contentLength > MAX_TRACKER_STORAGE_BYTES) {
    return c.json({ error: 'PAYLOAD_TOO_LARGE', message: 'Bản sao lưu vượt quá giới hạn 2MB.' }, 413);
  }

  const rawText = await c.req.text();
  if (byteLengthUtf8(rawText) > MAX_TRACKER_STORAGE_BYTES) {
    return c.json({ error: 'PAYLOAD_TOO_LARGE', message: 'Bản sao lưu vượt quá giới hạn 2MB.' }, 413);
  }

  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(rawText) as Record<string, unknown>;
  } catch {
    return c.json({ error: 'INVALID_JSON', message: 'Dữ liệu sao lưu không phải JSON hợp lệ.' }, 400);
  }

  if (
    !parsed ||
    parsed.app !== 'lo-trinh-90-ngay' ||
    typeof parsed.days !== 'object' ||
    parsed.days === null ||
    Array.isArray(parsed.days)
  ) {
    return c.json(
      { error: 'INVALID_BACKUP', message: 'Định dạng sao lưu Lộ trình 90 ngày không hợp lệ.' },
      400
    );
  }

  const dayCount = Object.keys(parsed.days as Record<string, unknown>).length;
  const appsObj = parsed.apps as { list?: unknown[] } | undefined;
  const appCount = Array.isArray(appsObj?.list) ? appsObj.list.length : 0;
  const nowIso = new Date().toISOString();

  await c.env.DB.prepare(
    `INSERT OR REPLACE INTO tracker_backups (id, payload_json, day_count, app_count, updated_at)
     VALUES (1, ?, ?, ?, ?)`
  )
    .bind(JSON.stringify(parsed), dayCount, appCount, nowIso)
    .run();

  return c.json({ ok: true, updatedAt: nowIso, dayCount, appCount });
});

// --- 2. Normalized Document Store (tracker_docs) ---
trackerRoutes.get('/docs', async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT id, data_json, updated_at FROM tracker_docs ORDER BY id ASC`
  ).all<{ id: string; data_json: string; updated_at: string }>();

  const docs: Record<string, TrackerDocPayload> = {};
  const updatedAtById: Record<string, string> = {};
  let totalBytes = 0;

  for (const row of results) {
    totalBytes += byteLengthUtf8(row.data_json);
    updatedAtById[row.id] = row.updated_at;
    try {
      docs[row.id] = JSON.parse(row.data_json) as TrackerDocPayload;
    } catch {
      // skip corrupt row if any
    }
  }

  const response: TrackerDocsResponse = {
    docs,
    updatedAtById,
    totalBytes
  };

  return c.json(response);
});

trackerRoutes.put('/docs/:id', async (c) => {
  const id = c.req.param('id');
  const kind = classifyTrackerDocId(id);
  if (!kind) {
    return c.json(
      {
        error: 'INVALID_DOC_ID',
        message: 'Mã tài liệu tracker phải là d-YYYY-MM-DD, road, apps hoặc prefs.'
      },
      400
    );
  }

  const contentLength = Number(c.req.header('content-length') ?? '0');
  if (contentLength >= MAX_TRACKER_STORAGE_BYTES) {
    return c.json(
      { error: 'PAYLOAD_TOO_LARGE', message: 'Dữ liệu tracker vượt quá giới hạn 2MB.' },
      413
    );
  }

  const rawText = await c.req.text();
  if (byteLengthUtf8(rawText) >= MAX_TRACKER_STORAGE_BYTES) {
    return c.json(
      { error: 'PAYLOAD_TOO_LARGE', message: 'Dữ liệu tracker vượt quá giới hạn 2MB.' },
      413
    );
  }

  let body: unknown;
  try {
    body = JSON.parse(rawText);
  } catch {
    return c.json({ error: 'INVALID_JSON', message: 'Nội dung gửi lên không phải JSON hợp lệ.' }, 400);
  }

  const validated = validateTrackerDocPayload(kind, body);
  if (!validated.success) {
    return c.json(
      {
        error: 'INVALID_DOC_PAYLOAD',
        message: `Dữ liệu tracker không hợp lệ tại "${validated.pathLabel}": ${validated.detail}.`
      },
      400
    );
  }

  // Optimistic concurrency guard: prevents unloaded/stale tabs or concurrent devices from wiping newer data
  const baseUpdatedAtHeader = c.req.header('x-base-updated-at')?.trim();
  if (baseUpdatedAtHeader) {
    const existingRow = await c.env.DB.prepare(
      `SELECT updated_at FROM tracker_docs WHERE id = ?`
    )
      .bind(id)
      .first<{ updated_at: string }>();

    if (baseUpdatedAtHeader === 'NONE') {
      if (existingRow) {
        return c.json(
          {
            error: 'STALE_WRITE_REJECTED',
            message:
              'Máy chủ đã có dữ liệu nhưng trình duyệt chưa đồng bộ bản mới nhất. Đã chặn ghi đè để bảo vệ dữ liệu cũ.',
            currentUpdatedAt: existingRow.updated_at
          },
          409
        );
      }
    } else if (!existingRow || existingRow.updated_at !== baseUpdatedAtHeader) {
      return c.json(
        {
          error: 'CONFLICT_MODIFIED_ELSEWHERE',
          message:
            'Dữ liệu vừa được cập nhật từ thiết bị hoặc tab khác. Đã tải lại bản mới nhất, vui lòng thao tác lại.',
          currentUpdatedAt: existingRow?.updated_at ?? null
        },
        409
      );
    }
  }

  const serialized = JSON.stringify(validated.output);
  const newDocBytes = byteLengthUtf8(serialized);

  const otherSizeRow = await c.env.DB.prepare(
    `SELECT COALESCE(SUM(LENGTH(CAST(data_json AS BLOB))), 0) AS other_bytes
     FROM tracker_docs
     WHERE id != ?`
  )
    .bind(id)
    .first<{ other_bytes: number }>();

  const totalBytes = Number(otherSizeRow?.other_bytes ?? 0) + newDocBytes;
  if (totalBytes >= MAX_TRACKER_STORAGE_BYTES) {
    return c.json(
      {
        error: 'TRACKER_STORAGE_LIMIT_EXCEEDED',
        message: 'Tổng dung lượng dữ liệu tracker vượt quá giới hạn 2MB.'
      },
      413
    );
  }

  const nowIso = new Date().toISOString();
  await c.env.DB.prepare(
    `INSERT INTO tracker_docs (id, data_json, updated_at)
     VALUES (?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       data_json = excluded.data_json,
       updated_at = excluded.updated_at`
  )
    .bind(id, serialized, nowIso)
    .run();

  return c.json({ ok: true, id, updatedAt: nowIso, totalBytes });
});

// --- 3. Atomic Import & 1:1 Export (lo-trinh-90-ngay v2) ---
trackerRoutes.post('/import', async (c) => {
  const contentLength = Number(c.req.header('content-length') ?? '0');
  if (contentLength >= MAX_TRACKER_STORAGE_BYTES) {
    return c.json(
      { error: 'PAYLOAD_TOO_LARGE', message: 'File nhập vượt quá giới hạn 2MB.' },
      413
    );
  }

  const rawText = await c.req.text();
  if (byteLengthUtf8(rawText) >= MAX_TRACKER_STORAGE_BYTES) {
    return c.json(
      { error: 'PAYLOAD_TOO_LARGE', message: 'File nhập vượt quá giới hạn 2MB.' },
      413
    );
  }

  let rawJson: unknown;
  try {
    rawJson = JSON.parse(rawText);
  } catch {
    return c.json({ error: 'INVALID_JSON', message: 'File nhập không phải JSON hợp lệ.' }, 400);
  }

  const parsed = v.safeParse(TrackerImportSchema, rawJson);
  if (!parsed.success) {
    const firstIssue = parsed.issues[0];
    const pathLabel =
      firstIssue?.path?.map((p) => String(p.key ?? '')).filter(Boolean).join('.') || 'root';
    return c.json(
      {
        error: 'INVALID_IMPORT_PAYLOAD',
        message: `Tệp nhập không hợp lệ tại trường "${pathLabel}": ${firstIssue?.message ?? 'sai định dạng lo-trinh-90-ngay v2'}.`
      },
      400
    );
  }

  const payload = parsed.output;
  const incomingDocs = new Map<string, string>();
  const dayKeys = Object.keys(payload.days);

  for (const dateKey of dayKeys) {
    incomingDocs.set(`d-${dateKey}`, JSON.stringify(payload.days[dateKey]));
  }
  if (payload.road !== undefined) {
    incomingDocs.set('road', JSON.stringify(payload.road));
  }
  if (payload.apps !== undefined) {
    incomingDocs.set('apps', JSON.stringify(payload.apps));
  }
  if (payload.prefs !== undefined) {
    incomingDocs.set('prefs', JSON.stringify(payload.prefs));
  }

  const existingRows = await c.env.DB.prepare(
    `SELECT id, LENGTH(CAST(data_json AS BLOB)) AS bytes FROM tracker_docs`
  ).all<{ id: string; bytes: number }>();

  const existingIdSet = new Set<string>();
  let untouchedBytes = 0;
  for (const row of existingRows.results) {
    existingIdSet.add(row.id);
    if (!incomingDocs.has(row.id)) {
      untouchedBytes += Number(row.bytes ?? 0);
    }
  }

  let overwrittenDays = 0;
  for (const dateKey of dayKeys) {
    if (existingIdSet.has(`d-${dateKey}`)) {
      overwrittenDays++;
    }
  }

  let incomingBytes = 0;
  for (const jsonStr of incomingDocs.values()) {
    incomingBytes += byteLengthUtf8(jsonStr);
  }

  if (untouchedBytes + incomingBytes >= MAX_TRACKER_STORAGE_BYTES) {
    return c.json(
      {
        error: 'TRACKER_STORAGE_LIMIT_EXCEEDED',
        message: 'Tổng dung lượng dữ liệu tracker sau khi nhập vượt quá giới hạn 2MB.'
      },
      413
    );
  }

  const nowIso = new Date().toISOString();
  const upsertStmts: HubPreparedStatement[] = [];
  for (const [docId, jsonStr] of incomingDocs.entries()) {
    upsertStmts.push(
      c.env.DB.prepare(
        `INSERT INTO tracker_docs (id, data_json, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           data_json = excluded.data_json,
           updated_at = excluded.updated_at`
      ).bind(docId, jsonStr, nowIso)
    );
  }

  if (upsertStmts.length > 0) {
    await c.env.DB.batch(upsertStmts);
  }

  const result: TrackerImportResult = {
    ok: true,
    importedDays: dayKeys.length,
    overwrittenDays,
    appCount: payload.apps ? payload.apps.list.length : 0
  };

  return c.json(result);
});

trackerRoutes.get('/export', async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT id, data_json FROM tracker_docs ORDER BY id ASC`
  ).all<{ id: string; data_json: string }>();

  const days: Record<string, TrackerDayDoc> = {};
  let road: TrackerRoadDoc = { done: { ...DEFAULT_TRACKER_ROAD.done } };
  let apps: TrackerAppsDoc = { list: [...DEFAULT_TRACKER_APPS.list] };
  let prefs: TrackerPrefsDoc = cloneDefaultPrefs();

  for (const row of results) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(row.data_json);
    } catch {
      continue;
    }

    if (row.id.startsWith('d-')) {
      const dateKey = row.id.slice(2);
      if (isValidIsoDate(dateKey)) {
        days[dateKey] = parsed as TrackerDayDoc;
      }
    } else if (row.id === 'road') {
      road = parsed as TrackerRoadDoc;
    } else if (row.id === 'apps') {
      apps = parsed as TrackerAppsDoc;
    } else if (row.id === 'prefs') {
      prefs = parsed as TrackerPrefsDoc;
    }
  }

  const exported: TrackerExportV2 = {
    app: 'lo-trinh-90-ngay',
    version: 2,
    exportedAt: new Date().toISOString(),
    days,
    road,
    apps,
    prefs
  };

  return c.json(exported);
});
