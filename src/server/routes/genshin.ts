import { Hono } from 'hono';
import * as v from 'valibot';
import type { Env } from '../env';
import { decryptSecret, encryptSecret } from '../auth/secret-vault';
import {
  ConnectGenshinAccountSchema,
  UpdateGenshinAccountSchema
} from '../../shared/schemas';
import type {
  GenshinAccountView,
  GenshinCharacterItem,
  GenshinDailyNoteSnapshot,
  GenshinOverviewStats,
  GenshinSyncStatus
} from '../../shared/types';
import {
  fetchHoyolabBoundGenshinRoles,
  parseHoyolabCookieInput,
  syncGenshinAccountData
} from '../domain/genshin-hoyolab';

export const genshinRoutes = new Hono<{ Bindings: Env }>();

const MIN_SYNC_COOLDOWN_MS = 25_000;

interface GenshinAccountRow {
  id: string;
  label: string;
  game_uid: string;
  region: string;
  region_name: string;
  nickname: string;
  level: number;
  cookie_cipher: string;
  cookie_hint: string;
  daily_note_json: string | null;
  stats_json: string | null;
  characters_json: string | null;
  sync_status: GenshinSyncStatus;
  sync_message: string | null;
  last_synced_at: string | null;
  created_at: string;
  updated_at: string;
}

function safeJsonParse<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function mapGenshinRow(row: GenshinAccountRow): GenshinAccountView {
  return {
    id: row.id,
    label: row.label,
    gameUid: row.game_uid,
    region: row.region,
    regionName: row.region_name,
    nickname: row.nickname,
    level: row.level,
    cookieHint: row.cookie_hint,
    dailyNote: safeJsonParse<GenshinDailyNoteSnapshot | null>(row.daily_note_json, null),
    stats: safeJsonParse<GenshinOverviewStats | null>(row.stats_json, null),
    characters: safeJsonParse<GenshinCharacterItem[]>(row.characters_json, []),
    syncStatus: row.sync_status,
    syncMessage: row.sync_message,
    lastSyncedAt: row.last_synced_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

genshinRoutes.get('/genshin/accounts', async (c) => {
  const rows = await c.env.DB.prepare(
    `SELECT * FROM genshin_accounts ORDER BY created_at ASC`
  ).all<GenshinAccountRow>();
  return c.json({ accounts: rows.results.map(mapGenshinRow) });
});

genshinRoutes.post('/genshin/accounts', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = v.safeParse(ConnectGenshinAccountSchema, body);
  if (!parsed.success) {
    return c.json({ error: 'INVALID_INPUT', message: 'Thông tin kết nối HoYoLAB chưa hợp lệ.' }, 400);
  }

  const cookieParsed = parseHoyolabCookieInput(parsed.output);
  if ('error' in cookieParsed) {
    return c.json({ error: 'INVALID_COOKIE', message: cookieParsed.error }, 400);
  }

  const rolesRes = await fetchHoyolabBoundGenshinRoles(cookieParsed.cookieHeader);
  if (!rolesRes.ok) {
    return c.json({ error: rolesRes.status.toUpperCase(), message: rolesRes.messageVi }, 400);
  }

  const preferredUid = parsed.output.preferredUid?.trim();
  const targetRoles = preferredUid
    ? rolesRes.roles.filter((r) => r.gameUid === preferredUid)
    : rolesRes.roles.slice(0, 4);

  if (targetRoles.length === 0) {
    return c.json(
      { error: 'ROLE_NOT_FOUND', message: 'Không tìm thấy nhân vật khớp trên tài khoản HoYoLAB này.' },
      404
    );
  }

  const cookieCipher = await encryptSecret(c.env, cookieParsed.cookieHeader);
  const nowIso = new Date().toISOString();
  const customLabel = parsed.output.label?.trim();

  for (const role of targetRoles) {
    const synced = await syncGenshinAccountData(
      cookieParsed.cookieHeader,
      role.region,
      role.gameUid
    );

    const existing = await c.env.DB.prepare(
      `SELECT * FROM genshin_accounts WHERE game_uid = ? AND region = ?`
    )
      .bind(role.gameUid, role.region)
      .first<GenshinAccountRow>();

    const finalNickname = synced.roleNickname || role.nickname;
    const finalLevel = synced.roleLevel ?? role.level;
    const finalLabel =
      customLabel && targetRoles.length === 1
        ? customLabel
        : customLabel
          ? `${customLabel} (${role.regionName})`
          : existing?.label || `${finalNickname} · ${role.regionName}`;

    const nextDailyNoteJson = synced.dailyNote
      ? JSON.stringify(synced.dailyNote)
      : (existing?.daily_note_json ?? null);
    const nextStatsJson = synced.stats
      ? JSON.stringify(synced.stats)
      : (existing?.stats_json ?? null);
    const nextCharsJson = synced.characters
      ? JSON.stringify(synced.characters)
      : (existing?.characters_json ?? null);

    if (existing) {
      await c.env.DB.prepare(
        `UPDATE genshin_accounts
         SET label = ?, region_name = ?, nickname = ?, level = ?, cookie_cipher = ?, cookie_hint = ?,
             daily_note_json = ?, stats_json = ?, characters_json = ?,
             sync_status = ?, sync_message = ?, last_synced_at = ?, updated_at = ?
         WHERE id = ?`
      )
        .bind(
          finalLabel,
          role.regionName,
          finalNickname,
          finalLevel,
          cookieCipher,
          cookieParsed.cookieHint,
          nextDailyNoteJson,
          nextStatsJson,
          nextCharsJson,
          synced.syncStatus,
          synced.syncMessage,
          nowIso,
          nowIso,
          existing.id
        )
        .run();
    } else {
      const id = `gi-${crypto.randomUUID()}`;
      await c.env.DB.prepare(
        `INSERT INTO genshin_accounts
         (id, label, game_uid, region, region_name, nickname, level, cookie_cipher, cookie_hint,
          daily_note_json, stats_json, characters_json, sync_status, sync_message,
          last_synced_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
        .bind(
          id,
          finalLabel,
          role.gameUid,
          role.region,
          role.regionName,
          finalNickname,
          finalLevel,
          cookieCipher,
          cookieParsed.cookieHint,
          nextDailyNoteJson,
          nextStatsJson,
          nextCharsJson,
          synced.syncStatus,
          synced.syncMessage,
          nowIso,
          nowIso,
          nowIso
        )
        .run();
    }
  }

  const allRows = await c.env.DB.prepare(
    `SELECT * FROM genshin_accounts ORDER BY created_at ASC`
  ).all<GenshinAccountRow>();

  return c.json({
    ok: true,
    importedCount: targetRoles.length,
    accounts: allRows.results.map(mapGenshinRow)
  });
});

genshinRoutes.post('/genshin/accounts/:id/sync', async (c) => {
  const id = c.req.param('id');
  const row = await c.env.DB.prepare(`SELECT * FROM genshin_accounts WHERE id = ?`)
    .bind(id)
    .first<GenshinAccountRow>();

  if (!row) {
    return c.json({ error: 'NOT_FOUND', message: 'Không tìm thấy tài khoản Genshin này.' }, 404);
  }

  const force = c.req.query('force') === '1';
  if (!force && row.last_synced_at) {
    const elapsed = Date.now() - Date.parse(row.last_synced_at);
    if (Number.isFinite(elapsed) && elapsed < MIN_SYNC_COOLDOWN_MS && row.sync_status === 'ok') {
      return c.json({ ok: true, throttled: true, account: mapGenshinRow(row) });
    }
  }

  const cookieHeader = await decryptSecret(c.env, row.cookie_cipher);
  if (!cookieHeader) {
    return c.json(
      {
        error: 'COOKIE_DECRYPT_FAILED',
        message: 'Không giải mã được cookie đã lưu. Hãy cập nhật lại bộ cookie HoYoLAB.'
      },
      400
    );
  }

  const synced = await syncGenshinAccountData(cookieHeader, row.region, row.game_uid);
  const nowIso = new Date().toISOString();

  const nextDailyNoteJson = synced.dailyNote
    ? JSON.stringify(synced.dailyNote)
    : row.daily_note_json;
  const nextStatsJson = synced.stats ? JSON.stringify(synced.stats) : row.stats_json;
  const nextCharsJson = synced.characters
    ? JSON.stringify(synced.characters)
    : row.characters_json;

  await c.env.DB.prepare(
    `UPDATE genshin_accounts
     SET nickname = ?, level = ?, daily_note_json = ?, stats_json = ?, characters_json = ?,
         sync_status = ?, sync_message = ?, last_synced_at = ?, updated_at = ?
     WHERE id = ?`
  )
    .bind(
      synced.roleNickname || row.nickname,
      synced.roleLevel ?? row.level,
      nextDailyNoteJson,
      nextStatsJson,
      nextCharsJson,
      synced.syncStatus,
      synced.syncMessage,
      nowIso,
      nowIso,
      id
    )
    .run();

  const updated = await c.env.DB.prepare(`SELECT * FROM genshin_accounts WHERE id = ?`)
    .bind(id)
    .first<GenshinAccountRow>();

  return c.json({ ok: true, throttled: false, account: mapGenshinRow(updated!) });
});

genshinRoutes.patch('/genshin/accounts/:id', async (c) => {
  const id = c.req.param('id');
  const row = await c.env.DB.prepare(`SELECT * FROM genshin_accounts WHERE id = ?`)
    .bind(id)
    .first<GenshinAccountRow>();
  if (!row) {
    return c.json({ error: 'NOT_FOUND', message: 'Không tìm thấy tài khoản Genshin này.' }, 404);
  }

  const body = await c.req.json().catch(() => null);
  const parsed = v.safeParse(UpdateGenshinAccountSchema, body);
  if (!parsed.success) {
    return c.json({ error: 'INVALID_PATCH', message: 'Thông tin cập nhật chưa hợp lệ.' }, 400);
  }

  const p = parsed.output;
  const nowIso = new Date().toISOString();
  let nextCookieCipher = row.cookie_cipher;
  let nextCookieHint = row.cookie_hint;
  let nextDailyNoteJson = row.daily_note_json;
  let nextStatsJson = row.stats_json;
  let nextCharsJson = row.characters_json;
  let nextSyncStatus = row.sync_status;
  let nextSyncMessage = row.sync_message;
  let nextLastSyncedAt = row.last_synced_at;
  let nextNickname = row.nickname;
  let nextLevel = row.level;

  const hasNewCookieInput = Boolean(
    p.cookieRaw?.trim() || p.ltokenV2?.trim() || p.ltuidV2?.trim() || p.cookieTokenV2?.trim()
  );

  if (hasNewCookieInput) {
    const cookieParsed = parseHoyolabCookieInput(p);
    if ('error' in cookieParsed) {
      return c.json({ error: 'INVALID_COOKIE', message: cookieParsed.error }, 400);
    }
    nextCookieCipher = await encryptSecret(c.env, cookieParsed.cookieHeader);
    nextCookieHint = cookieParsed.cookieHint;

    const synced = await syncGenshinAccountData(
      cookieParsed.cookieHeader,
      row.region,
      row.game_uid
    );
    if (synced.dailyNote) nextDailyNoteJson = JSON.stringify(synced.dailyNote);
    if (synced.stats) nextStatsJson = JSON.stringify(synced.stats);
    if (synced.characters) nextCharsJson = JSON.stringify(synced.characters);
    nextSyncStatus = synced.syncStatus;
    nextSyncMessage = synced.syncMessage;
    nextLastSyncedAt = nowIso;
    if (synced.roleNickname) nextNickname = synced.roleNickname;
    if (synced.roleLevel !== undefined) nextLevel = synced.roleLevel;
  }

  const nextLabel = p.label ?? row.label;

  await c.env.DB.prepare(
    `UPDATE genshin_accounts
     SET label = ?, nickname = ?, level = ?, cookie_cipher = ?, cookie_hint = ?,
         daily_note_json = ?, stats_json = ?, characters_json = ?,
         sync_status = ?, sync_message = ?, last_synced_at = ?, updated_at = ?
     WHERE id = ?`
  )
    .bind(
      nextLabel,
      nextNickname,
      nextLevel,
      nextCookieCipher,
      nextCookieHint,
      nextDailyNoteJson,
      nextStatsJson,
      nextCharsJson,
      nextSyncStatus,
      nextSyncMessage,
      nextLastSyncedAt,
      nowIso,
      id
    )
    .run();

  const updated = await c.env.DB.prepare(`SELECT * FROM genshin_accounts WHERE id = ?`)
    .bind(id)
    .first<GenshinAccountRow>();
  return c.json({ ok: true, account: mapGenshinRow(updated!) });
});

genshinRoutes.delete('/genshin/accounts/:id', async (c) => {
  const id = c.req.param('id');
  const existing = await c.env.DB.prepare(`SELECT id FROM genshin_accounts WHERE id = ?`)
    .bind(id)
    .first<{ id: string }>();
  if (!existing) {
    return c.json({ error: 'NOT_FOUND', message: 'Không tìm thấy tài khoản Genshin này.' }, 404);
  }
  await c.env.DB.prepare(`DELETE FROM genshin_accounts WHERE id = ?`).bind(id).run();
  return c.json({ ok: true });
});
