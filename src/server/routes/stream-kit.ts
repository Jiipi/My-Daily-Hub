import { Hono } from 'hono';
import * as v from 'valibot';
import type { Env } from '../env';
import type { HubDatabase } from '../db/sqlite-adapter';
import {
  DEFAULT_STREAM_KIT_CONFIG,
  recommendedBitrateFor
} from '../../shared/stream-kit';
import {
  StreamBackupPlatformSchema,
  StreamEncoderQualitySchema,
  StreamEncoderSchema,
  StreamKitConfigSchema,
  StreamPlatformSchema,
  StreamResolutionSchema,
  StreamScaleFilterSchema,
  UpdateStreamBackupSchema
} from '../../shared/schemas';
import type {
  StreamBackupPlatform,
  StreamKitConfig,
  StreamObsBackup
} from '../../shared/types';
import {
  buildAutoSetupBat,
  buildBackupInstallerBundleZip,
  buildCleanupBat,
  buildConfigZip,
  buildExportCurrentObsBat
} from '../domain/obs-kit-builder';
import { isValidZipMagicBytes } from '../domain/zip-builder';

export const streamKitRoutes = new Hono<{ Bindings: Env }>();

export const MAX_OBS_BACKUP_BYTES = 4 * 1024 * 1024; // 4 MiB (cleanly under Nginx 5m limit)
export const MAX_OBS_BACKUPS = 10;
export const MAX_SPEED_PROBE_BYTES = 2_500_000; // 2.5 MB hard cap for upload probe

interface StreamBackupRow {
  id: string;
  name: string;
  platform: StreamBackupPlatform;
  note: string | null;
  file_id: string;
  file_name: string;
  size_bytes: number;
  is_default: number;
  created_at: string;
  updated_at: string;
}

function mapBackup(row: StreamBackupRow): StreamObsBackup {
  return {
    id: row.id,
    name: row.name,
    platform: row.platform,
    note: row.note,
    fileName: row.file_name,
    sizeBytes: row.size_bytes,
    isDefault: row.is_default === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function toSafeFilenameSlug(input: string, fallback: string): string {
  const slug = input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase()
    .slice(0, 48);
  return slug || fallback;
}

function normalizeBlobBytes(raw: ArrayBuffer | ArrayBufferView | number[]): Uint8Array {
  if (raw instanceof ArrayBuffer) return new Uint8Array(raw);
  if (ArrayBuffer.isView(raw)) return new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength);
  return new Uint8Array(raw);
}

async function loadStreamConfig(db: HubDatabase): Promise<StreamKitConfig> {
  const row = await db
    .prepare(`SELECT config_json, updated_at FROM stream_kit_config WHERE id = 1`)
    .first<{ config_json: string; updated_at: string }>();
  if (!row) {
    return {
      ...DEFAULT_STREAM_KIT_CONFIG,
      updatedAt: new Date(0).toISOString()
    };
  }
  try {
    const parsed = v.safeParse(StreamKitConfigSchema, JSON.parse(row.config_json));
    if (parsed.success) {
      return { ...parsed.output, updatedAt: row.updated_at };
    }
  } catch {
    // Fall back to safe defaults if stored JSON is corrupted
  }
  return {
    ...DEFAULT_STREAM_KIT_CONFIG,
    updatedAt: row.updated_at
  };
}

async function listBackups(db: HubDatabase): Promise<StreamObsBackup[]> {
  const res = await db
    .prepare(
      `SELECT id, name, platform, note, file_id, file_name, size_bytes, is_default, created_at, updated_at
       FROM stream_obs_backups
       ORDER BY is_default DESC, created_at DESC`
    )
    .all<StreamBackupRow>();
  return res.results.map(mapBackup);
}

function applyQueryOverrides(
  base: StreamKitConfig,
  query: Record<string, string | undefined>
): StreamKitConfig {
  const next: StreamKitConfig = { ...base };
  const p = v.safeParse(StreamPlatformSchema, query.platform);
  if (p.success) next.activePlatform = p.output;
  const enc = v.safeParse(StreamEncoderSchema, query.encoder);
  if (enc.success) next.encoder = enc.output;
  const res = v.safeParse(StreamResolutionSchema, query.resolution);
  if (res.success) next.resolution = res.output;
  if (query.fps === '30' || query.fps === '60') {
    next.fps = Number(query.fps) as 30 | 60;
  }
  if (query.bitrate) {
    const num = Number(query.bitrate);
    if (Number.isInteger(num) && num >= 1500 && num <= 35000) {
      next.videoBitrateKbps = num;
    }
  } else if (p.success || res.success || query.fps) {
    next.videoBitrateKbps = recommendedBitrateFor(next.activePlatform, next.resolution, next.fps);
  }
  if (query.audioBitrate === '128' || query.audioBitrate === '160' || query.audioBitrate === '192') {
    next.audioBitrateKbps = Number(query.audioBitrate) as 128 | 160 | 192;
  }
  const qual = v.safeParse(StreamEncoderQualitySchema, query.quality);
  if (qual.success) next.encoderQuality = qual.output;
  const scale = v.safeParse(StreamScaleFilterSchema, query.scale);
  if (scale.success) next.scaleFilter = scale.output;
  if (query.overlayFps === '30' || query.overlayFps === '60') {
    next.overlayFps = Number(query.overlayFps) as 30 | 60;
  }
  if (query.highPriority === '0' || query.highPriority === '1') {
    next.highPriority = query.highPriority === '1';
  }
  return next;
}

streamKitRoutes.get('/stream', async (c) => {
  const [config, backups] = await Promise.all([
    loadStreamConfig(c.env.DB),
    listBackups(c.env.DB)
  ]);
  return c.json({ config, backups });
});

streamKitRoutes.get('/stream/speed-probe', (c) => {
  return c.json(
    { ok: true, ts: Date.now() },
    200,
    { 'Cache-Control': 'no-store' }
  );
});

streamKitRoutes.post('/stream/speed-probe', async (c) => {
  const declaredLen = Number(c.req.header('content-length') ?? '0');
  if (Number.isFinite(declaredLen) && declaredLen > MAX_SPEED_PROBE_BYTES) {
    return c.json({ error: 'PROBE_TOO_LARGE' }, 413);
  }
  const buf = await c.req.arrayBuffer();
  if (buf.byteLength > MAX_SPEED_PROBE_BYTES) {
    return c.json({ error: 'PROBE_TOO_LARGE' }, 413);
  }
  return c.json(
    { ok: true, receivedBytes: buf.byteLength },
    200,
    { 'Cache-Control': 'no-store' }
  );
});

streamKitRoutes.put('/stream/config', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = v.safeParse(StreamKitConfigSchema, body);
  if (!parsed.success) {
    return c.json({ error: 'INVALID_STREAM_CONFIG', message: 'Cấu hình Stream chưa hợp lệ.' }, 400);
  }
  const nowIso = new Date().toISOString();
  await c.env.DB.prepare(
    `INSERT OR REPLACE INTO stream_kit_config (id, config_json, updated_at) VALUES (1, ?, ?)`
  )
    .bind(JSON.stringify(parsed.output), nowIso)
    .run();

  return c.json({ ok: true, config: { ...parsed.output, updatedAt: nowIso } });
});

streamKitRoutes.get('/stream/download/setup-bat', async (c) => {
  const base = await loadStreamConfig(c.env.DB);
  const effective = applyQueryOverrides(base, {
    platform: c.req.query('platform'),
    encoder: c.req.query('encoder'),
    resolution: c.req.query('resolution'),
    fps: c.req.query('fps'),
    bitrate: c.req.query('bitrate'),
    audioBitrate: c.req.query('audioBitrate'),
    quality: c.req.query('quality'),
    scale: c.req.query('scale'),
    overlayFps: c.req.query('overlayFps'),
    highPriority: c.req.query('highPriority')
  });
  const bat = buildAutoSetupBat(effective);
  const filename = `nhip-setup-obs-${effective.activePlatform}-${effective.resolution}${effective.fps}.bat`;
  return new Response(bat, {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff'
    }
  });
});

streamKitRoutes.post('/stream/download/setup-bat', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = v.safeParse(StreamKitConfigSchema, body);
  if (!parsed.success) {
    return c.json({ error: 'INVALID_STREAM_CONFIG', message: 'Cấu hình Stream chưa hợp lệ.' }, 400);
  }
  const effective: StreamKitConfig = { ...parsed.output, updatedAt: new Date().toISOString() };
  const bat = buildAutoSetupBat(effective);
  const filename = `nhip-setup-obs-${effective.activePlatform}-${effective.resolution}${effective.fps}.bat`;
  return new Response(bat, {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff'
    }
  });
});

streamKitRoutes.get('/stream/download/config-zip', async (c) => {
  const base = await loadStreamConfig(c.env.DB);
  const effective = applyQueryOverrides(base, {
    platform: c.req.query('platform'),
    encoder: c.req.query('encoder'),
    resolution: c.req.query('resolution'),
    fps: c.req.query('fps'),
    bitrate: c.req.query('bitrate'),
    audioBitrate: c.req.query('audioBitrate'),
    quality: c.req.query('quality'),
    scale: c.req.query('scale'),
    overlayFps: c.req.query('overlayFps'),
    highPriority: c.req.query('highPriority')
  });
  const zip = buildConfigZip(effective);
  const filename = `nhip-obs-config-${effective.activePlatform}-${effective.resolution}${effective.fps}.zip`;
  return new Response(zip, {
    headers: {
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff'
    }
  });
});

streamKitRoutes.post('/stream/download/config-zip', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = v.safeParse(StreamKitConfigSchema, body);
  if (!parsed.success) {
    return c.json({ error: 'INVALID_STREAM_CONFIG', message: 'Cấu hình Stream chưa hợp lệ.' }, 400);
  }
  const effective: StreamKitConfig = { ...parsed.output, updatedAt: new Date().toISOString() };
  const zip = buildConfigZip(effective);
  const filename = `nhip-obs-config-${effective.activePlatform}-${effective.resolution}${effective.fps}.zip`;
  return new Response(zip, {
    headers: {
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff'
    }
  });
});

streamKitRoutes.get('/stream/download/cleanup-bat', () => {
  const bat = buildCleanupBat();
  return new Response(bat, {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Content-Disposition': 'attachment; filename="DON-DEP-KHI-VE.bat"',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff'
    }
  });
});

streamKitRoutes.get('/stream/download/export-bat', () => {
  const bat = buildExportCurrentObsBat();
  return new Response(bat, {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Content-Disposition': 'attachment; filename="SAO-LUU-OBS-HIEN-TAI.bat"',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff'
    }
  });
});

streamKitRoutes.post('/stream/backups', async (c) => {
  const existing = await listBackups(c.env.DB);
  if (existing.length >= MAX_OBS_BACKUPS) {
    return c.json(
      {
        error: 'BACKUP_LIMIT_REACHED',
        message: `Chỉ lưu tối đa ${MAX_OBS_BACKUPS} gói backup OBS. Hãy xoá bớt gói cũ trước khi tải lên.`
      },
      400
    );
  }

  let form: FormData;
  try {
    form = await c.req.formData();
  } catch {
    return c.json({ error: 'INVALID_FORM', message: 'Không đọc được tệp tải lên.' }, 400);
  }

  const file = form.get('file');
  if (!(file instanceof File)) {
    return c.json({ error: 'FILE_REQUIRED', message: 'Hãy chọn một tệp .zip backup cấu hình OBS.' }, 400);
  }
  if (file.size === 0 || file.size > MAX_OBS_BACKUP_BYTES) {
    return c.json(
      {
        error: 'FILE_TOO_LARGE',
        message: 'Tệp backup phải nhỏ hơn 4 MB (chỉ nén thư mục profiles & scenes, không nén cả phần mềm OBS).'
      },
      400
    );
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!isValidZipMagicBytes(bytes)) {
    return c.json(
      { error: 'INVALID_ZIP', message: 'Tệp không đúng định dạng .zip hợp lệ.' },
      400
    );
  }

  const rawName = String(form.get('name') ?? '').trim() || file.name.replace(/\.zip$/i, '').trim() || 'Backup OBS';
  const name = rawName.slice(0, 80);
  const rawPlatform = String(form.get('platform') ?? 'all').trim();
  const parsedPlatform = v.safeParse(StreamBackupPlatformSchema, rawPlatform);
  const platform: StreamBackupPlatform = parsedPlatform.success ? parsedPlatform.output : 'all';
  const rawNote = String(form.get('note') ?? '').trim();
  const note = rawNote ? rawNote.slice(0, 240) : null;
  const wantDefault = String(form.get('isDefault') ?? '') === 'true' || existing.length === 0;

  const id = `obsbk-${crypto.randomUUID()}`;
  const fileId = `obs-backup-${crypto.randomUUID()}`;
  const safeFileName = `${toSafeFilenameSlug(file.name.replace(/\.zip$/i, ''), 'obs-backup')}.zip`;
  const nowIso = new Date().toISOString();

  const stmts = [
    c.env.DB.prepare(
      `INSERT INTO local_media_blobs (file_id, mime_type, data, created_at) VALUES (?, ?, ?, ?)`
    ).bind(fileId, 'application/zip', bytes, nowIso)
  ];
  if (wantDefault) {
    stmts.push(c.env.DB.prepare(`UPDATE stream_obs_backups SET is_default = 0`));
  }
  stmts.push(
    c.env.DB.prepare(
      `INSERT INTO stream_obs_backups
       (id, name, platform, note, file_id, file_name, size_bytes, is_default, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(id, name, platform, note, fileId, safeFileName, bytes.byteLength, wantDefault ? 1 : 0, nowIso, nowIso)
  );

  await c.env.DB.batch(stmts);
  const backups = await listBackups(c.env.DB);
  const backup = backups.find((b) => b.id === id) ?? null;
  return c.json({ ok: true, backup, backups }, 201);
});

streamKitRoutes.patch('/stream/backups/:id', async (c) => {
  const id = c.req.param('id');
  const existing = await c.env.DB.prepare(
    `SELECT id, name, platform, note, file_id, file_name, size_bytes, is_default, created_at, updated_at
     FROM stream_obs_backups WHERE id = ?`
  )
    .bind(id)
    .first<StreamBackupRow>();
  if (!existing) {
    return c.json({ error: 'NOT_FOUND', message: 'Không tìm thấy gói backup này.' }, 404);
  }

  const body = await c.req.json().catch(() => null);
  const parsed = v.safeParse(UpdateStreamBackupSchema, body);
  if (!parsed.success) {
    return c.json({ error: 'INVALID_PATCH', message: 'Thông tin cập nhật chưa hợp lệ.' }, 400);
  }

  const patch = parsed.output;
  const nowIso = new Date().toISOString();
  const nextName = patch.name ?? existing.name;
  const nextPlatform = patch.platform ?? existing.platform;
  const nextNote = patch.note !== undefined ? patch.note : existing.note;
  const nextDefault = patch.isDefault !== undefined ? (patch.isDefault ? 1 : 0) : existing.is_default;

  const stmts = [];
  if (patch.isDefault === true) {
    stmts.push(c.env.DB.prepare(`UPDATE stream_obs_backups SET is_default = 0`));
  }
  stmts.push(
    c.env.DB.prepare(
      `UPDATE stream_obs_backups
       SET name = ?, platform = ?, note = ?, is_default = ?, updated_at = ?
       WHERE id = ?`
    ).bind(nextName, nextPlatform, nextNote, nextDefault, nowIso, id)
  );
  await c.env.DB.batch(stmts);

  const backups = await listBackups(c.env.DB);
  const backup = backups.find((b) => b.id === id) ?? null;
  return c.json({ ok: true, backup, backups });
});

streamKitRoutes.delete('/stream/backups/:id', async (c) => {
  const id = c.req.param('id');
  const row = await c.env.DB.prepare(
    `SELECT id, file_id, is_default FROM stream_obs_backups WHERE id = ?`
  )
    .bind(id)
    .first<{ id: string; file_id: string; is_default: number }>();
  if (!row) {
    return c.json({ error: 'NOT_FOUND', message: 'Không tìm thấy gói backup này.' }, 404);
  }

  await c.env.DB.batch([
    c.env.DB.prepare(`DELETE FROM stream_obs_backups WHERE id = ?`).bind(id),
    c.env.DB.prepare(`DELETE FROM local_media_blobs WHERE file_id = ?`).bind(row.file_id)
  ]);

  // Nếu vừa xoá gói mặc định thì tự đẩy gói mới nhất lên làm mặc định
  if (row.is_default === 1) {
    const newest = await c.env.DB.prepare(
      `SELECT id FROM stream_obs_backups ORDER BY created_at DESC LIMIT 1`
    ).first<{ id: string }>();
    if (newest) {
      await c.env.DB.prepare(`UPDATE stream_obs_backups SET is_default = 1 WHERE id = ?`)
        .bind(newest.id)
        .run();
    }
  }

  const backups = await listBackups(c.env.DB);
  return c.json({ ok: true, backups });
});

streamKitRoutes.get('/stream/backups/:id/download', async (c) => {
  const id = c.req.param('id');
  const mode = c.req.query('mode') === 'raw' ? 'raw' : 'bundle';
  const row = await c.env.DB.prepare(
    `SELECT id, name, platform, note, file_id, file_name, size_bytes, is_default, created_at, updated_at
     FROM stream_obs_backups WHERE id = ?`
  )
    .bind(id)
    .first<StreamBackupRow>();
  if (!row) {
    return c.json({ error: 'NOT_FOUND', message: 'Không tìm thấy gói backup này.' }, 404);
  }

  const blob = await c.env.DB.prepare(
    `SELECT data FROM local_media_blobs WHERE file_id = ?`
  )
    .bind(row.file_id)
    .first<{ data: ArrayBuffer | ArrayBufferView | number[] }>();
  if (!blob) {
    return c.json({ error: 'BLOB_MISSING', message: 'Dữ liệu gói backup không còn tồn tại.' }, 404);
  }

  const rawBytes = normalizeBlobBytes(blob.data);
  const slug = toSafeFilenameSlug(row.name, 'backup');

  if (mode === 'raw') {
    return new Response(rawBytes, {
      headers: {
        'Content-Type': 'application/zip',
        'Content-Disposition': `attachment; filename="${row.file_name || `${slug}.zip`}"`,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff'
      }
    });
  }

  const bundleBytes = buildBackupInstallerBundleZip(
    { name: row.name, fileName: row.file_name },
    rawBytes
  );
  return new Response(bundleBytes, {
    headers: {
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename="nhip-cai-backup-${slug}.zip"`,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff'
    }
  });
});
