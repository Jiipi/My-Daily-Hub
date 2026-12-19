import { Hono } from 'hono';
import * as v from 'valibot';
import type { Env } from '../env';
import { decryptSecret, encryptSecret } from '../auth/secret-vault';
import {
  SaveGDriveOAuthConfigSchema,
  UpdateGDriveAccountSchema
} from '../../shared/schemas';
import type {
  GDriveAccountView,
  GDriveFileItem,
  GDriveSyncStatus
} from '../../shared/types';
import { sanitizeHttpUrl } from '../../shared/url-safety';
import {
  consumeGDriveOAuthState,
  createGDriveOAuthUrl,
  exchangeGoogleAuthCode,
  fetchGoogleDriveAbout,
  listGoogleDriveFolderItems,
  listGoogleDriveTopHeavyFiles,
  refreshGoogleAccessToken,
  resolveGDriveOAuthCreds,
  saveGDriveOAuthClientToDb,
  toGDriveOAuthConfigView
} from '../domain/google-drive';

export const googleDriveRoutes = new Hono<{ Bindings: Env }>();
export const publicGoogleDriveRoutes = new Hono<{ Bindings: Env }>();

interface GDriveAccountRow {
  id: string;
  email: string;
  display_name: string;
  avatar_url: string | null;
  label: string | null;
  refresh_token_cipher: string;
  access_token_cipher: string | null;
  token_expires_at: string | null;
  quota_limit_bytes: number | null;
  quota_usage_bytes: number;
  quota_drive_bytes: number;
  quota_trash_bytes: number;
  sync_status: GDriveSyncStatus;
  sync_message: string | null;
  last_synced_at: string | null;
  created_at: string;
  updated_at: string;
}

function mapGDriveRow(row: GDriveAccountRow): GDriveAccountView {
  const otherBytes = Math.max(0, row.quota_usage_bytes - row.quota_drive_bytes);
  return {
    id: row.id,
    email: row.email,
    displayName: row.display_name,
    avatarUrl: sanitizeHttpUrl(row.avatar_url),
    label: row.label,
    quotaLimitBytes: row.quota_limit_bytes,
    quotaUsageBytes: row.quota_usage_bytes,
    quotaDriveBytes: row.quota_drive_bytes,
    quotaTrashBytes: row.quota_trash_bytes,
    quotaOtherBytes: otherBytes,
    syncStatus: row.sync_status,
    syncMessage: row.sync_message,
    lastSyncedAt: row.last_synced_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

async function getValidAccessTokenForRow(
  env: Env,
  row: GDriveAccountRow,
  requestUrl: string
): Promise<{ ok: true; accessToken: string } | { ok: false; messageVi: string }> {
  const now = Date.now();
  if (row.access_token_cipher && row.token_expires_at) {
    const exp = Date.parse(row.token_expires_at);
    if (Number.isFinite(exp) && exp > now + 30_000) {
      const cached = await decryptSecret(env, row.access_token_cipher);
      if (cached) return { ok: true, accessToken: cached };
    }
  }

  const creds = await resolveGDriveOAuthCreds(env, requestUrl);
  if (!creds.configured) {
    return {
      ok: false,
      messageVi: 'Chưa cấu hình Google OAuth Client ID & Client Secret.'
    };
  }

  const refreshToken = await decryptSecret(env, row.refresh_token_cipher);
  if (!refreshToken) {
    return {
      ok: false,
      messageVi: 'Không giải mã được Refresh Token. Hãy bấm Kết nối lại tài khoản Google này.'
    };
  }

  const refreshed = await refreshGoogleAccessToken({
    refreshToken,
    clientId: creds.clientId,
    clientSecret: creds.clientSecret
  });

  if (!refreshed.ok) {
    await env.DB.prepare(
      `UPDATE gdrive_accounts
       SET access_token_cipher = NULL, token_expires_at = NULL,
           sync_status = ?, sync_message = ?, updated_at = ?
       WHERE id = ?`
    )
      .bind(refreshed.status, refreshed.messageVi, new Date().toISOString(), row.id)
      .run();
    return { ok: false, messageVi: refreshed.messageVi };
  }

  const accessCipher = await encryptSecret(env, refreshed.accessToken);
  const rotatedRefreshCipher = refreshed.rotatedRefreshToken
    ? await encryptSecret(env, refreshed.rotatedRefreshToken)
    : null;
  if (rotatedRefreshCipher) {
    await env.DB.prepare(
      `UPDATE gdrive_accounts
       SET refresh_token_cipher = ?, access_token_cipher = ?, token_expires_at = ?, updated_at = ?
       WHERE id = ?`
    )
      .bind(rotatedRefreshCipher, accessCipher, refreshed.expiresAtIso, new Date().toISOString(), row.id)
      .run();
  } else {
    await env.DB.prepare(
      `UPDATE gdrive_accounts SET access_token_cipher = ?, token_expires_at = ?, updated_at = ? WHERE id = ?`
    )
      .bind(accessCipher, refreshed.expiresAtIso, new Date().toISOString(), row.id)
      .run();
  }

  return { ok: true, accessToken: refreshed.accessToken };
}

googleDriveRoutes.get('/gdrive/overview', async (c) => {
  const creds = await resolveGDriveOAuthCreds(
    c.env,
    c.req.url,
    c.req.header('referer') || c.req.header('origin')
  );
  const rows = await c.env.DB.prepare(
    `SELECT * FROM gdrive_accounts ORDER BY created_at ASC`
  ).all<GDriveAccountRow>();

  return c.json({
    oauth: toGDriveOAuthConfigView(creds),
    accounts: rows.results.map(mapGDriveRow)
  });
});

googleDriveRoutes.put('/gdrive/oauth/config', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = v.safeParse(SaveGDriveOAuthConfigSchema, body);
  if (!parsed.success) {
    return c.json(
      { error: 'INVALID_OAUTH_CONFIG', message: 'Client ID hoặc Client Secret chưa hợp lệ.' },
      400
    );
  }

  const saved = await saveGDriveOAuthClientToDb(
    c.env,
    parsed.output.clientId,
    parsed.output.clientSecret
  );
  if (!saved.ok) {
    return c.json({ error: 'MISSING_SECRET', message: saved.message }, 400);
  }

  const creds = await resolveGDriveOAuthCreds(
    c.env,
    c.req.url,
    c.req.header('referer') || c.req.header('origin')
  );
  return c.json({ ok: true, oauth: toGDriveOAuthConfigView(creds) });
});

googleDriveRoutes.post('/gdrive/oauth/start', async (c) => {
  const creds = await resolveGDriveOAuthCreds(
    c.env,
    c.req.url,
    c.req.header('referer') || c.req.header('origin')
  );
  if (!creds.configured) {
    return c.json(
      {
        error: 'OAUTH_NOT_CONFIGURED',
        message: 'Hãy điền Google OAuth Client ID và Client Secret trước khi kết nối tài khoản.'
      },
      400
    );
  }

  const authUrl = await createGDriveOAuthUrl(c.env, creds);
  return c.json({ ok: true, authUrl });
});

publicGoogleDriveRoutes.get('/gdrive/oauth/callback', async (c) => {
  const oauthError = c.req.query('error');
  const stateParam = c.req.query('state') ?? '';
  const code = c.req.query('code') ?? '';

  const consumed = await consumeGDriveOAuthState(c.env, stateParam);
  const fallbackOrigin = (
    await resolveGDriveOAuthCreds(c.env, c.req.url, c.req.header('referer'))
  ).clientOrigin;
  const targetBase = `${consumed?.clientOrigin ?? fallbackOrigin}/drive`;

  if (oauthError) {
    return c.redirect(`${targetBase}?oauth_error=${encodeURIComponent(oauthError)}`);
  }
  if (!consumed || !code) {
    return c.redirect(`${targetBase}?oauth_error=invalid_state`);
  }

  const creds = await resolveGDriveOAuthCreds(c.env, c.req.url);
  if (!creds.configured) {
    return c.redirect(`${targetBase}?oauth_error=missing_config`);
  }

  const exchanged = await exchangeGoogleAuthCode({
    code,
    clientId: creds.clientId,
    clientSecret: creds.clientSecret,
    redirectUri: consumed.redirectUri
  });
  if (!exchanged.ok) {
    return c.redirect(`${targetBase}?oauth_error=token_exchange_failed`);
  }

  const about = await fetchGoogleDriveAbout(exchanged.accessToken);
  if (!about.ok) {
    return c.redirect(
      `${targetBase}?oauth_error=${encodeURIComponent(about.messageVi)}`
    );
  }

  const existing = await c.env.DB.prepare(
    `SELECT * FROM gdrive_accounts WHERE email = ?`
  )
    .bind(about.info.email)
    .first<GDriveAccountRow>();

  let refreshCipher = existing?.refresh_token_cipher ?? '';
  if (exchanged.refreshToken) {
    refreshCipher = await encryptSecret(c.env, exchanged.refreshToken);
  }
  if (!refreshCipher) {
    return c.redirect(`${targetBase}?oauth_error=missing_refresh_token`);
  }

  const accessCipher = await encryptSecret(c.env, exchanged.accessToken);
  const nowIso = new Date().toISOString();

  if (existing) {
    await c.env.DB.prepare(
      `UPDATE gdrive_accounts
       SET display_name = ?, avatar_url = ?, refresh_token_cipher = ?, access_token_cipher = ?,
           token_expires_at = ?, quota_limit_bytes = ?, quota_usage_bytes = ?, quota_drive_bytes = ?,
           quota_trash_bytes = ?, sync_status = 'ok', sync_message = NULL, last_synced_at = ?, updated_at = ?
       WHERE id = ?`
    )
      .bind(
        about.info.displayName,
        about.info.avatarUrl,
        refreshCipher,
        accessCipher,
        exchanged.expiresAtIso,
        about.info.quotaLimitBytes,
        about.info.quotaUsageBytes,
        about.info.quotaDriveBytes,
        about.info.quotaTrashBytes,
        nowIso,
        nowIso,
        existing.id
      )
      .run();
  } else {
    const id = `gd-${crypto.randomUUID()}`;
    await c.env.DB.prepare(
      `INSERT INTO gdrive_accounts
       (id, email, display_name, avatar_url, label, refresh_token_cipher, access_token_cipher,
        token_expires_at, quota_limit_bytes, quota_usage_bytes, quota_drive_bytes, quota_trash_bytes,
        sync_status, sync_message, last_synced_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, 'ok', NULL, ?, ?, ?)`
    )
      .bind(
        id,
        about.info.email,
        about.info.displayName,
        about.info.avatarUrl,
        refreshCipher,
        accessCipher,
        exchanged.expiresAtIso,
        about.info.quotaLimitBytes,
        about.info.quotaUsageBytes,
        about.info.quotaDriveBytes,
        about.info.quotaTrashBytes,
        nowIso,
        nowIso,
        nowIso
      )
      .run();
  }

  return c.redirect(`${targetBase}?connected=${encodeURIComponent(about.info.email)}`);
});

async function syncSingleDriveAccountRow(
  env: Env,
  row: GDriveAccountRow,
  requestUrl: string
): Promise<GDriveAccountRow> {
  const tokenRes = await getValidAccessTokenForRow(env, row, requestUrl);
  if (!tokenRes.ok) {
    const refreshedRow = await env.DB.prepare(`SELECT * FROM gdrive_accounts WHERE id = ?`)
      .bind(row.id)
      .first<GDriveAccountRow>();
    return refreshedRow ?? row;
  }

  const about = await fetchGoogleDriveAbout(tokenRes.accessToken);
  const nowIso = new Date().toISOString();

  if (!about.ok) {
    if (about.status === 'token_expired') {
      await env.DB.prepare(
        `UPDATE gdrive_accounts
         SET access_token_cipher = NULL, token_expires_at = NULL,
             sync_status = ?, sync_message = ?, updated_at = ?
         WHERE id = ?`
      )
        .bind(about.status, about.messageVi, nowIso, row.id)
        .run();
    } else {
      await env.DB.prepare(
        `UPDATE gdrive_accounts SET sync_status = ?, sync_message = ?, updated_at = ? WHERE id = ?`
      )
        .bind(about.status, about.messageVi, nowIso, row.id)
        .run();
    }
  } else {
    await env.DB.prepare(
      `UPDATE gdrive_accounts
       SET display_name = ?, avatar_url = ?, quota_limit_bytes = ?, quota_usage_bytes = ?,
           quota_drive_bytes = ?, quota_trash_bytes = ?, sync_status = 'ok', sync_message = NULL,
           last_synced_at = ?, updated_at = ?
       WHERE id = ?`
    )
      .bind(
        about.info.displayName,
        about.info.avatarUrl,
        about.info.quotaLimitBytes,
        about.info.quotaUsageBytes,
        about.info.quotaDriveBytes,
        about.info.quotaTrashBytes,
        nowIso,
        nowIso,
        row.id
      )
      .run();
  }

  const updated = await env.DB.prepare(`SELECT * FROM gdrive_accounts WHERE id = ?`)
    .bind(row.id)
    .first<GDriveAccountRow>();
  return updated!;
}

googleDriveRoutes.post('/gdrive/accounts/sync-all', async (c) => {
  const rows = await c.env.DB.prepare(
    `SELECT * FROM gdrive_accounts ORDER BY created_at ASC`
  ).all<GDriveAccountRow>();

  const updatedRows = await Promise.all(
    rows.results.map((row) => syncSingleDriveAccountRow(c.env, row, c.req.url))
  );

  return c.json({ ok: true, accounts: updatedRows.map(mapGDriveRow) });
});

googleDriveRoutes.post('/gdrive/accounts/:id/sync', async (c) => {
  const id = c.req.param('id');
  const row = await c.env.DB.prepare(`SELECT * FROM gdrive_accounts WHERE id = ?`)
    .bind(id)
    .first<GDriveAccountRow>();
  if (!row) {
    return c.json({ error: 'NOT_FOUND', message: 'Không tìm thấy tài khoản Google Drive này.' }, 404);
  }

  const updated = await syncSingleDriveAccountRow(c.env, row, c.req.url);
  return c.json({ ok: true, account: mapGDriveRow(updated) });
});

googleDriveRoutes.get('/gdrive/accounts/:id/files', async (c) => {
  const id = c.req.param('id');
  const folderId = (c.req.query('folderId') ?? 'root').trim() || 'root';
  const pageToken = c.req.query('pageToken') ?? null;

  const row = await c.env.DB.prepare(`SELECT * FROM gdrive_accounts WHERE id = ?`)
    .bind(id)
    .first<GDriveAccountRow>();
  if (!row) {
    return c.json({ error: 'NOT_FOUND', message: 'Không tìm thấy tài khoản Google Drive này.' }, 404);
  }

  const tokenRes = await getValidAccessTokenForRow(c.env, row, c.req.url);
  if (!tokenRes.ok) {
    return c.json({ error: 'TOKEN_ERROR', message: tokenRes.messageVi }, 400);
  }

  const listed = await listGoogleDriveFolderItems({
    accessToken: tokenRes.accessToken,
    folderId,
    pageToken,
    accountMeta: { id: row.id, email: row.email, label: row.label }
  });

  if (!listed.ok) {
    if (listed.status === 401) {
      await c.env.DB.prepare(
        `UPDATE gdrive_accounts
         SET access_token_cipher = NULL, token_expires_at = NULL,
             sync_status = 'token_expired', sync_message = ?, updated_at = ?
         WHERE id = ?`
      )
        .bind(listed.messageVi, new Date().toISOString(), row.id)
        .run();
    }
    return c.json({ error: 'DRIVE_LIST_ERROR', message: listed.messageVi }, 400);
  }

  return c.json({
    accountId: row.id,
    folderId,
    items: listed.items,
    nextPageToken: listed.nextPageToken
  });
});

googleDriveRoutes.get('/gdrive/heavy-files', async (c) => {
  const mode = c.req.query('mode') === 'trash' ? 'trash' : 'heavy';
  const accountId = c.req.query('accountId')?.trim() || 'all';

  const rows =
    accountId === 'all'
      ? (
          await c.env.DB.prepare(`SELECT * FROM gdrive_accounts ORDER BY created_at ASC`).all<GDriveAccountRow>()
        ).results
      : (
          await c.env.DB.prepare(`SELECT * FROM gdrive_accounts WHERE id = ?`)
            .bind(accountId)
            .all<GDriveAccountRow>()
        ).results;

  const failedAccounts: Array<{ id: string; email: string; message: string }> = [];
  const perAccount = await Promise.all(
    rows.map(async (row) => {
      const tokenRes = await getValidAccessTokenForRow(c.env, row, c.req.url);
      if (!tokenRes.ok) {
        failedAccounts.push({ id: row.id, email: row.email, message: tokenRes.messageVi });
        return [] as GDriveFileItem[];
      }
      const res = await listGoogleDriveTopHeavyFiles({
        accessToken: tokenRes.accessToken,
        mode,
        limit: 25,
        accountMeta: { id: row.id, email: row.email, label: row.label }
      });
      if (!res.ok) {
        if (res.status === 401) {
          await c.env.DB.prepare(
            `UPDATE gdrive_accounts
             SET access_token_cipher = NULL, token_expires_at = NULL,
                 sync_status = 'token_expired', sync_message = ?, updated_at = ?
             WHERE id = ?`
          )
            .bind(res.messageVi, new Date().toISOString(), row.id)
            .run();
        }
        failedAccounts.push({ id: row.id, email: row.email, message: res.messageVi });
        return [] as GDriveFileItem[];
      }
      return res.items;
    })
  );

  const merged = perAccount
    .flat()
    .sort((a, b) => b.sizeBytes - a.sizeBytes)
    .slice(0, 40);

  return c.json({
    mode,
    items: merged,
    failedAccountsCount: failedAccounts.length,
    failedAccounts
  });
});

googleDriveRoutes.patch('/gdrive/accounts/:id', async (c) => {
  const id = c.req.param('id');
  const existing = await c.env.DB.prepare(`SELECT * FROM gdrive_accounts WHERE id = ?`)
    .bind(id)
    .first<GDriveAccountRow>();
  if (!existing) {
    return c.json({ error: 'NOT_FOUND', message: 'Không tìm thấy tài khoản Google Drive này.' }, 404);
  }

  const body = await c.req.json().catch(() => null);
  const parsed = v.safeParse(UpdateGDriveAccountSchema, body);
  if (!parsed.success) {
    return c.json({ error: 'INVALID_PATCH', message: 'Tên gợi nhớ chưa hợp lệ.' }, 400);
  }

  const nextLabel = parsed.output.label?.trim() || null;
  const nowIso = new Date().toISOString();
  await c.env.DB.prepare(
    `UPDATE gdrive_accounts SET label = ?, updated_at = ? WHERE id = ?`
  )
    .bind(nextLabel, nowIso, id)
    .run();

  const updated = await c.env.DB.prepare(`SELECT * FROM gdrive_accounts WHERE id = ?`)
    .bind(id)
    .first<GDriveAccountRow>();
  return c.json({ ok: true, account: mapGDriveRow(updated!) });
});

googleDriveRoutes.delete('/gdrive/accounts/:id', async (c) => {
  const id = c.req.param('id');
  const existing = await c.env.DB.prepare(`SELECT id FROM gdrive_accounts WHERE id = ?`)
    .bind(id)
    .first<{ id: string }>();
  if (!existing) {
    return c.json({ error: 'NOT_FOUND', message: 'Không tìm thấy tài khoản Google Drive này.' }, 404);
  }
  await c.env.DB.prepare(`DELETE FROM gdrive_accounts WHERE id = ?`).bind(id).run();
  return c.json({ ok: true });
});
