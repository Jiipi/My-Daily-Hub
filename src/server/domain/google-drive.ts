import type { Env } from '../env';
import { isLocalDevRequest, isLoopbackRequest } from '../env';
import { decryptSecret, encryptSecret } from '../auth/secret-vault';
import type {
  GDriveFileItem,
  GDriveOAuthConfigView,
  GDriveSyncStatus
} from '../../shared/types';
import { sanitizeHttpUrl } from '../../shared/url-safety';

const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GOOGLE_DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3';
const GOOGLE_DRIVE_SCOPE =
  'https://www.googleapis.com/auth/drive.metadata.readonly email profile';

const KV_OAUTH_CLIENT_KEY = 'gdrive_oauth_client';
const KV_OAUTH_STATES_KEY = 'gdrive_oauth_states';
const STATE_TTL_MS = 15 * 60 * 1000;
const FETCH_TIMEOUT_MS = 8000;

export interface ResolvedGDriveOAuthCreds {
  configured: boolean;
  source: 'env' | 'db' | 'none';
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  clientOrigin: string;
}

export function resolveClientOrigin(env: Env, requestUrl: string, referer?: string | null): string {
  if (!isLocalDevRequest(env, requestUrl)) {
    const pub = env.PUBLIC_ORIGIN?.trim().replace(/\/+$/, '');
    if (pub) return pub;
    return new URL(requestUrl).origin;
  }
  if (referer && isLoopbackRequest(referer)) {
    try {
      return new URL(referer).origin;
    } catch {
      // ignore invalid referer
    }
  }
  return new URL(requestUrl).origin;
}

export async function resolveGDriveOAuthCreds(
  env: Env,
  requestUrl: string,
  referer?: string | null
): Promise<ResolvedGDriveOAuthCreds> {
  const clientOrigin = resolveClientOrigin(env, requestUrl, referer);
  const redirectUri = `${clientOrigin}/api/gdrive/oauth/callback`;

  const envId = env.GOOGLE_OAUTH_CLIENT_ID?.trim() ?? '';
  const envSecret = env.GOOGLE_OAUTH_CLIENT_SECRET?.trim() ?? '';
  if (envId && envSecret) {
    return {
      configured: true,
      source: 'env',
      clientId: envId,
      clientSecret: envSecret,
      redirectUri,
      clientOrigin
    };
  }

  const row = await env.DB.prepare(
    `SELECT value_json FROM app_settings_kv WHERE key = ?`
  )
    .bind(KV_OAUTH_CLIENT_KEY)
    .first<{ value_json: string }>();

  if (row?.value_json) {
    try {
      const parsed = JSON.parse(row.value_json) as {
        clientId?: string;
        clientSecretCipher?: string;
      };
      const dbId = parsed.clientId?.trim() ?? '';
      const dbSecret = parsed.clientSecretCipher
        ? (await decryptSecret(env, parsed.clientSecretCipher)) ?? ''
        : '';
      if (dbId && dbSecret) {
        return {
          configured: true,
          source: 'db',
          clientId: dbId,
          clientSecret: dbSecret,
          redirectUri,
          clientOrigin
        };
      }
      if (dbId) {
        return {
          configured: false,
          source: 'db',
          clientId: dbId,
          clientSecret: '',
          redirectUri,
          clientOrigin
        };
      }
    } catch {
      // ignore corrupted kv
    }
  }

  return {
    configured: false,
    source: 'none',
    clientId: '',
    clientSecret: '',
    redirectUri,
    clientOrigin
  };
}

export function toGDriveOAuthConfigView(creds: ResolvedGDriveOAuthCreds): GDriveOAuthConfigView {
  return {
    configured: creds.configured,
    source: creds.source,
    clientId: creds.clientId,
    redirectUri: creds.redirectUri
  };
}

export async function saveGDriveOAuthClientToDb(
  env: Env,
  clientId: string,
  clientSecret?: string
): Promise<{ ok: true } | { ok: false; message: string }> {
  let finalSecret = clientSecret?.trim() ?? '';

  if (!finalSecret) {
    const existingRow = await env.DB.prepare(
      `SELECT value_json FROM app_settings_kv WHERE key = ?`
    )
      .bind(KV_OAUTH_CLIENT_KEY)
      .first<{ value_json: string }>();
    if (existingRow?.value_json) {
      try {
        const parsed = JSON.parse(existingRow.value_json) as { clientSecretCipher?: string };
        if (parsed.clientSecretCipher) {
          finalSecret = (await decryptSecret(env, parsed.clientSecretCipher)) ?? '';
        }
      } catch {
        // ignore
      }
    }
  }

  if (!finalSecret || finalSecret.length < 8) {
    return {
      ok: false,
      message: 'Hãy nhập Google OAuth Client Secret (lần đầu bắt buộc nhập).'
    };
  }

  const cipher = await encryptSecret(env, finalSecret);
  const nowIso = new Date().toISOString();
  await env.DB.prepare(
    `INSERT OR REPLACE INTO app_settings_kv (key, value_json, updated_at) VALUES (?, ?, ?)`
  )
    .bind(
      KV_OAUTH_CLIENT_KEY,
      JSON.stringify({ clientId: clientId.trim(), clientSecretCipher: cipher }),
      nowIso
    )
    .run();

  return { ok: true };
}

interface StoredOAuthState {
  state: string;
  redirectUri: string;
  clientOrigin: string;
  expiresAt: number;
}

function randomHex(bytesLen: number): string {
  const b = new Uint8Array(bytesLen);
  crypto.getRandomValues(b);
  return Array.from(b)
    .map((x) => x.toString(16).padStart(2, '0'))
    .join('');
}

export async function createGDriveOAuthUrl(
  env: Env,
  creds: ResolvedGDriveOAuthCreds
): Promise<string> {
  const now = Date.now();
  const state = randomHex(24);

  const existingRow = await env.DB.prepare(
    `SELECT value_json FROM app_settings_kv WHERE key = ?`
  )
    .bind(KV_OAUTH_STATES_KEY)
    .first<{ value_json: string }>();

  let states: StoredOAuthState[] = [];
  if (existingRow?.value_json) {
    try {
      const parsed = JSON.parse(existingRow.value_json) as StoredOAuthState[];
      if (Array.isArray(parsed)) {
        states = parsed.filter((s) => s.expiresAt > now);
      }
    } catch {
      states = [];
    }
  }

  states.push({
    state,
    redirectUri: creds.redirectUri,
    clientOrigin: creds.clientOrigin,
    expiresAt: now + STATE_TTL_MS
  });
  states = states.slice(-8);

  await env.DB.prepare(
    `INSERT OR REPLACE INTO app_settings_kv (key, value_json, updated_at) VALUES (?, ?, ?)`
  )
    .bind(KV_OAUTH_STATES_KEY, JSON.stringify(states), new Date(now).toISOString())
    .run();

  const params = new URLSearchParams({
    client_id: creds.clientId,
    redirect_uri: creds.redirectUri,
    response_type: 'code',
    scope: GOOGLE_DRIVE_SCOPE,
    access_type: 'offline',
    prompt: 'select_account consent',
    include_granted_scopes: 'true',
    state
  });

  return `${GOOGLE_AUTH_URL}?${params.toString()}`;
}

export async function consumeGDriveOAuthState(
  env: Env,
  incomingState: string
): Promise<StoredOAuthState | null> {
  if (!incomingState) return null;
  const row = await env.DB.prepare(
    `SELECT value_json FROM app_settings_kv WHERE key = ?`
  )
    .bind(KV_OAUTH_STATES_KEY)
    .first<{ value_json: string }>();

  if (!row?.value_json) return null;
  const now = Date.now();
  let states: StoredOAuthState[] = [];
  try {
    const parsed = JSON.parse(row.value_json) as StoredOAuthState[];
    if (Array.isArray(parsed)) states = parsed;
  } catch {
    return null;
  }

  const matched = states.find((s) => s.state === incomingState && s.expiresAt > now) ?? null;
  const remaining = states.filter((s) => s.state !== incomingState && s.expiresAt > now);

  await env.DB.prepare(
    `INSERT OR REPLACE INTO app_settings_kv (key, value_json, updated_at) VALUES (?, ?, ?)`
  )
    .bind(KV_OAUTH_STATES_KEY, JSON.stringify(remaining), new Date(now).toISOString())
    .run();

  return matched;
}

async function fetchJsonWithTimeout<T>(
  url: string,
  init: RequestInit
): Promise<{ ok: true; status: number; data: T } | { ok: false; status: number; errorText: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, { ...init, signal: controller.signal });
    const text = await res.text();
    if (!res.ok) {
      return { ok: false, status: res.status, errorText: text.slice(0, 300) };
    }
    return { ok: true, status: res.status, data: JSON.parse(text) as T };
  } catch {
    return { ok: false, status: 504, errorText: 'Quá thời gian kết nối tới Google API.' };
  } finally {
    clearTimeout(timer);
  }
}

export async function exchangeGoogleAuthCode(params: {
  code: string;
  clientId: string;
  clientSecret: string;
  redirectUri: string;
}): Promise<
  | {
      ok: true;
      accessToken: string;
      refreshToken: string | null;
      expiresAtIso: string;
    }
  | { ok: false; messageVi: string }
> {
  const form = new URLSearchParams({
    code: params.code,
    client_id: params.clientId,
    client_secret: params.clientSecret,
    redirect_uri: params.redirectUri,
    grant_type: 'authorization_code'
  });

  const res = await fetchJsonWithTimeout<{
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
  }>(GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: form.toString()
  });

  if (!res.ok || !res.data.access_token) {
    return {
      ok: false,
      messageVi: 'Không đổi được mã xác thực từ Google OAuth. Hãy kiểm tra lại Client ID & Client Secret.'
    };
  }

  const expiresInSec = typeof res.data.expires_in === 'number' ? res.data.expires_in : 3500;
  const expiresAtIso = new Date(Date.now() + Math.max(60, expiresInSec - 90) * 1000).toISOString();

  return {
    ok: true,
    accessToken: res.data.access_token,
    refreshToken: res.data.refresh_token ?? null,
    expiresAtIso
  };
}

export async function refreshGoogleAccessToken(params: {
  refreshToken: string;
  clientId: string;
  clientSecret: string;
}): Promise<
  | { ok: true; accessToken: string; rotatedRefreshToken: string | null; expiresAtIso: string }
  | { ok: false; status: GDriveSyncStatus; messageVi: string }
> {
  const form = new URLSearchParams({
    refresh_token: params.refreshToken,
    client_id: params.clientId,
    client_secret: params.clientSecret,
    grant_type: 'refresh_token'
  });

  const res = await fetchJsonWithTimeout<{
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
  }>(GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: form.toString()
  });

  if (!res.ok || !res.data.access_token) {
    const expired = res.status === 400 || res.status === 401;
    return {
      ok: false,
      status: expired ? 'token_expired' : 'error',
      messageVi: expired
        ? 'Phiên Google Drive của tài khoản này đã hết hạn hoặc bị thu hồi. Hãy bấm Kết nối lại.'
        : 'Không làm mới được token từ Google lúc này.'
    };
  }

  const expiresInSec = typeof res.data.expires_in === 'number' ? res.data.expires_in : 3500;
  const expiresAtIso = new Date(Date.now() + Math.max(60, expiresInSec - 90) * 1000).toISOString();
  return {
    ok: true,
    accessToken: res.data.access_token,
    rotatedRefreshToken: res.data.refresh_token?.trim() || null,
    expiresAtIso
  };
}

export interface GoogleAboutQuotaInfo {
  email: string;
  displayName: string;
  avatarUrl: string | null;
  quotaLimitBytes: number | null;
  quotaUsageBytes: number;
  quotaDriveBytes: number;
  quotaTrashBytes: number;
}

function parseByteInt(val: string | number | undefined): number | null {
  if (val === undefined || val === null || val === '') return null;
  const n = Number(val);
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : null;
}

export async function fetchGoogleDriveAbout(
  accessToken: string
): Promise<{ ok: true; info: GoogleAboutQuotaInfo } | { ok: false; status: GDriveSyncStatus; messageVi: string }> {
  const fields = encodeURIComponent(
    'user(displayName,emailAddress,photoLink),storageQuota(limit,usage,usageInDrive,usageInDriveTrash)'
  );
  const res = await fetchJsonWithTimeout<{
    user?: {
      displayName?: string;
      emailAddress?: string;
      photoLink?: string;
    };
    storageQuota?: {
      limit?: string;
      usage?: string;
      usageInDrive?: string;
      usageInDriveTrash?: string;
    };
  }>(`${GOOGLE_DRIVE_API_BASE}/about?fields=${fields}`, {
    headers: { Authorization: `Bearer ${accessToken}` }
  });

  if (!res.ok) {
    return {
      ok: false,
      status: res.status === 401 ? 'token_expired' : 'error',
      messageVi:
        res.status === 401
          ? 'Token truy cập đã hết hạn.'
          : res.status === 403
            ? 'Chưa bật Google Drive API trong Google Cloud Project của bạn.'
            : `Google Drive API trả lỗi HTTP ${res.status}.`
    };
  }

  const email = res.data.user?.emailAddress?.trim().toLowerCase() ?? '';
  if (!email) {
    return {
      ok: false,
      status: 'error',
      messageVi: 'Không đọc được địa chỉ email từ tài khoản Google.'
    };
  }

  const q = res.data.storageQuota ?? {};
  return {
    ok: true,
    info: {
      email,
      displayName: res.data.user?.displayName?.trim() || email,
      avatarUrl: sanitizeHttpUrl(res.data.user?.photoLink ?? null),
      quotaLimitBytes: parseByteInt(q.limit),
      quotaUsageBytes: parseByteInt(q.usage) ?? 0,
      quotaDriveBytes: parseByteInt(q.usageInDrive) ?? 0,
      quotaTrashBytes: parseByteInt(q.usageInDriveTrash) ?? 0
    }
  };
}

interface RawDriveFile {
  id?: string;
  name?: string;
  mimeType?: string;
  size?: string;
  quotaBytesUsed?: string;
  modifiedTime?: string;
  webViewLink?: string;
}

const FOLDER_MIME = 'application/vnd.google-apps.folder';

function mapRawDriveFile(
  raw: RawDriveFile,
  accountMeta: { id: string; email: string; label: string | null }
): GDriveFileItem | null {
  if (!raw.id || !raw.name) return null;
  const mime = raw.mimeType || 'application/octet-stream';
  const isFolder = mime === FOLDER_MIME;
  const bytes = parseByteInt(raw.quotaBytesUsed) ?? parseByteInt(raw.size) ?? 0;

  return {
    id: raw.id,
    name: raw.name,
    mimeType: mime,
    isFolder,
    sizeBytes: bytes,
    modifiedTime: raw.modifiedTime ?? null,
    webViewLink:
      sanitizeHttpUrl(raw.webViewLink ?? null) ??
      (isFolder
        ? `https://drive.google.com/drive/folders/${encodeURIComponent(raw.id)}`
        : `https://drive.google.com/file/d/${encodeURIComponent(raw.id)}/view`),
    accountId: accountMeta.id,
    accountEmail: accountMeta.email,
    accountLabel: accountMeta.label
  };
}

export async function listGoogleDriveFolderItems(params: {
  accessToken: string;
  folderId: string;
  pageToken?: string | null;
  accountMeta: { id: string; email: string; label: string | null };
}): Promise<
  | { ok: true; items: GDriveFileItem[]; nextPageToken: string | null }
  | { ok: false; status: number; messageVi: string }
> {
  // Chỉ cho phép folderId an toàn ('root' hoặc chuỗi ID chữ/số/gạch chuẩn của Google Drive)
  const safeFolderId = /^[a-zA-Z0-9_-]{3,120}$/.test(params.folderId) ? params.folderId : 'root';
  const q = `'${safeFolderId}' in parents and trashed = false`;

  const search = new URLSearchParams({
    q,
    pageSize: '60',
    orderBy: 'folder,quotaBytesUsed desc,name_natural',
    fields: 'nextPageToken,files(id,name,mimeType,size,quotaBytesUsed,modifiedTime,webViewLink)',
    supportsAllDrives: 'true',
    includeItemsFromAllDrives: 'true'
  });
  if (params.pageToken) {
    search.set('pageToken', params.pageToken);
  }

  const res = await fetchJsonWithTimeout<{
    nextPageToken?: string;
    files?: RawDriveFile[];
  }>(`${GOOGLE_DRIVE_API_BASE}/files?${search.toString()}`, {
    headers: { Authorization: `Bearer ${params.accessToken}` }
  });

  if (!res.ok) {
    return {
      ok: false,
      status: res.status,
      messageVi: `Không đọc được danh sách thư mục từ Google Drive (HTTP ${res.status}).`
    };
  }

  const items = (res.data.files ?? [])
    .map((f) => mapRawDriveFile(f, params.accountMeta))
    .filter((x): x is GDriveFileItem => x !== null);

  return {
    ok: true,
    items,
    nextPageToken: res.data.nextPageToken ?? null
  };
}

export async function listGoogleDriveTopHeavyFiles(params: {
  accessToken: string;
  mode: 'heavy' | 'trash';
  limit?: number;
  accountMeta: { id: string; email: string; label: string | null };
}): Promise<{ ok: true; items: GDriveFileItem[] } | { ok: false; status: number; messageVi: string }> {
  const q =
    params.mode === 'trash'
      ? `trashed = true and mimeType != '${FOLDER_MIME}'`
      : `trashed = false and mimeType != '${FOLDER_MIME}' and 'me' in owners`;

  const search = new URLSearchParams({
    q,
    pageSize: String(Math.min(50, Math.max(10, params.limit ?? 25))),
    orderBy: 'quotaBytesUsed desc',
    fields: 'files(id,name,mimeType,size,quotaBytesUsed,modifiedTime,webViewLink)'
  });

  const res = await fetchJsonWithTimeout<{ files?: RawDriveFile[] }>(
    `${GOOGLE_DRIVE_API_BASE}/files?${search.toString()}`,
    { headers: { Authorization: `Bearer ${params.accessToken}` } }
  );

  if (!res.ok) {
    return {
      ok: false,
      status: res.status,
      messageVi: `Không lấy được danh sách tệp nặng từ ${params.accountMeta.email} (HTTP ${res.status}).`
    };
  }

  const items = (res.data.files ?? [])
    .map((f) => mapRawDriveFile(f, params.accountMeta))
    .filter((x): x is GDriveFileItem => x !== null && x.sizeBytes > 0);

  return { ok: true, items };
}
