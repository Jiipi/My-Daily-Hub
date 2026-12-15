import { createHash, randomBytes } from 'node:crypto';
import type { Env } from '../env';
import { getOwnerGoogleAllowlist, isLocalDevRequest } from '../env';
import { decryptSecret } from './secret-vault';
import { resolveClientOrigin } from '../domain/google-drive';
import { sanitizeHttpUrl } from '../../shared/url-safety';

const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GOOGLE_USERINFO_URL = 'https://openidconnect.googleapis.com/v1/userinfo';
const GOOGLE_LOGIN_SCOPE = 'openid email profile';

const KV_GDRIVE_OAUTH_CLIENT_KEY = 'gdrive_oauth_client';
const KV_AUTH_GOOGLE_STATES_KEY = 'auth_google_states';
const STATE_TTL_MS = 15 * 60 * 1000;
const FETCH_TIMEOUT_MS = 8000;

export interface ResolvedGoogleLoginCreds {
  configured: boolean;
  source: 'env' | 'db' | 'none';
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  clientOrigin: string;
}

interface PendingGoogleLoginState {
  state: string;
  codeVerifier: string;
  redirectUri: string;
  clientOrigin: string;
  expiresAt: string;
}

export type GoogleLoginErrorCode =
  | 'google_not_configured'
  | 'oauth_denied'
  | 'oauth_state_invalid'
  | 'oauth_failed'
  | 'email_unverified'
  | 'email_not_allowed'
  | 'owner_allowlist_required';

function base64UrlEncode(buf: Uint8Array): string {
  return Buffer.from(buf)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function generatePkcePair(): { codeVerifier: string; codeChallenge: string } {
  const codeVerifier = base64UrlEncode(randomBytes(32));
  const digest = createHash('sha256').update(codeVerifier).digest();
  const codeChallenge = base64UrlEncode(digest);
  return { codeVerifier, codeChallenge };
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = FETCH_TIMEOUT_MS
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export async function resolveGoogleLoginCreds(
  env: Env,
  requestUrl: string,
  referer?: string | null
): Promise<ResolvedGoogleLoginCreds> {
  const clientOrigin = resolveClientOrigin(env, requestUrl, referer);
  const redirectUri = `${clientOrigin}/api/auth/google/callback`;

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

  // Fallback sang OAuth Client đã cấu hình trong app_settings_kv (dùng chung Google Cloud App)
  const row = await env.DB.prepare(`SELECT value_json FROM app_settings_kv WHERE key = ?`)
    .bind(KV_GDRIVE_OAUTH_CLIENT_KEY)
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

async function loadPendingStates(env: Env): Promise<PendingGoogleLoginState[]> {
  const row = await env.DB.prepare(`SELECT value_json FROM app_settings_kv WHERE key = ?`)
    .bind(KV_AUTH_GOOGLE_STATES_KEY)
    .first<{ value_json: string }>();
  if (!row?.value_json) return [];
  try {
    const arr = JSON.parse(row.value_json);
    if (!Array.isArray(arr)) return [];
    const nowIso = new Date().toISOString();
    return arr.filter(
      (item): item is PendingGoogleLoginState =>
        Boolean(item) &&
        typeof item.state === 'string' &&
        typeof item.codeVerifier === 'string' &&
        typeof item.redirectUri === 'string' &&
        typeof item.clientOrigin === 'string' &&
        typeof item.expiresAt === 'string' &&
        item.expiresAt > nowIso
    );
  } catch {
    return [];
  }
}

async function savePendingStates(env: Env, states: PendingGoogleLoginState[]): Promise<void> {
  await env.DB.prepare(
    `INSERT OR REPLACE INTO app_settings_kv (key, value_json, updated_at)
     VALUES (?, ?, ?)`
  )
    .bind(KV_AUTH_GOOGLE_STATES_KEY, JSON.stringify(states.slice(-20)), new Date().toISOString())
    .run();
}

export async function createGoogleLoginAuthUrl(
  env: Env,
  requestUrl: string,
  referer?: string | null
): Promise<
  | { ok: true; authUrl: string; state: string; clientOrigin: string }
  | { ok: false; errorCode: GoogleLoginErrorCode; message: string; clientOrigin: string }
> {
  const creds = await resolveGoogleLoginCreds(env, requestUrl, referer);
  if (!creds.configured) {
    return {
      ok: false,
      errorCode: 'google_not_configured',
      message: 'Máy chủ chưa cấu hình Google OAuth Client ID & Secret.',
      clientOrigin: creds.clientOrigin
    };
  }

  const allowlist = getOwnerGoogleAllowlist(env);
  const existingCount = await env.DB.prepare(`SELECT COUNT(*) AS cnt FROM auth_users`).first<{
    cnt: number;
  }>();
  if (
    !isLocalDevRequest(env, requestUrl) &&
    allowlist.length === 0 &&
    (existingCount?.cnt ?? 0) === 0
  ) {
    return {
      ok: false,
      errorCode: 'owner_allowlist_required',
      message: 'Chưa cấu hình OWNER_GOOGLE_EMAILS trên môi trường Production.',
      clientOrigin: creds.clientOrigin
    };
  }

  const state = randomBytes(24).toString('hex');
  const { codeVerifier, codeChallenge } = generatePkcePair();
  const expiresAt = new Date(Date.now() + STATE_TTL_MS).toISOString();

  const existingStates = await loadPendingStates(env);
  existingStates.push({
    state,
    codeVerifier,
    redirectUri: creds.redirectUri,
    clientOrigin: creds.clientOrigin,
    expiresAt
  });
  await savePendingStates(env, existingStates);

  const params = new URLSearchParams({
    client_id: creds.clientId,
    redirect_uri: creds.redirectUri,
    response_type: 'code',
    scope: GOOGLE_LOGIN_SCOPE,
    state,
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
    prompt: 'select_account'
  });

  return {
    ok: true,
    authUrl: `${GOOGLE_AUTH_URL}?${params.toString()}`,
    state,
    clientOrigin: creds.clientOrigin
  };
}

interface GoogleTokenResponse {
  access_token?: string;
  id_token?: string;
  error?: string;
}

interface GoogleUserInfoResponse {
  sub?: string;
  email?: string;
  email_verified?: boolean;
  name?: string;
  picture?: string;
}

export async function exchangeGoogleLoginCallback(
  env: Env,
  requestUrl: string,
  code: string,
  state: string
): Promise<
  | { ok: true; userId: string; clientOrigin: string }
  | { ok: false; errorCode: GoogleLoginErrorCode; clientOrigin: string }
> {
  const fallbackOrigin = resolveClientOrigin(env, requestUrl);
  const states = await loadPendingStates(env);
  const matchedIdx = states.findIndex((item) => item.state === state);
  if (matchedIdx < 0) {
    return { ok: false, errorCode: 'oauth_state_invalid', clientOrigin: fallbackOrigin };
  }

  const matched = states[matchedIdx]!;
  states.splice(matchedIdx, 1);
  await savePendingStates(env, states);

  const creds = await resolveGoogleLoginCreds(env, requestUrl);
  if (!creds.configured) {
    return { ok: false, errorCode: 'google_not_configured', clientOrigin: matched.clientOrigin };
  }

  // 1. Đổi authorization code + PKCE code_verifier lấy access_token
  let tokenData: GoogleTokenResponse;
  try {
    const tokenRes = await fetchWithTimeout(GOOGLE_TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: creds.clientId,
        client_secret: creds.clientSecret,
        redirect_uri: matched.redirectUri,
        grant_type: 'authorization_code',
        code_verifier: matched.codeVerifier
      })
    });
    if (!tokenRes.ok) {
      return { ok: false, errorCode: 'oauth_failed', clientOrigin: matched.clientOrigin };
    }
    tokenData = (await tokenRes.json()) as GoogleTokenResponse;
  } catch {
    return { ok: false, errorCode: 'oauth_failed', clientOrigin: matched.clientOrigin };
  }

  if (!tokenData.access_token) {
    return { ok: false, errorCode: 'oauth_failed', clientOrigin: matched.clientOrigin };
  }

  // 2. Lấy hồ sơ chuẩn từ Google OIDC UserInfo
  let userInfo: GoogleUserInfoResponse;
  try {
    const infoRes = await fetchWithTimeout(GOOGLE_USERINFO_URL, {
      headers: { Authorization: `Bearer ${tokenData.access_token}` }
    });
    if (!infoRes.ok) {
      return { ok: false, errorCode: 'oauth_failed', clientOrigin: matched.clientOrigin };
    }
    userInfo = (await infoRes.json()) as GoogleUserInfoResponse;
  } catch {
    return { ok: false, errorCode: 'oauth_failed', clientOrigin: matched.clientOrigin };
  }

  const sub = userInfo.sub?.trim() ?? '';
  const normalizedEmail = userInfo.email?.trim().toLowerCase() ?? '';
  if (!sub || !normalizedEmail || !normalizedEmail.includes('@')) {
    return { ok: false, errorCode: 'oauth_failed', clientOrigin: matched.clientOrigin };
  }
  if (userInfo.email_verified !== true) {
    return { ok: false, errorCode: 'email_unverified', clientOrigin: matched.clientOrigin };
  }

  // 3. Kiểm tra chính sách Single-Owner Allowlist
  const allowlist = getOwnerGoogleAllowlist(env);
  const existingUsers = await env.DB.prepare(
    `SELECT id, email, display_name, avatar_url, google_sub
     FROM auth_users`
  ).all<{
    id: string;
    email: string;
    display_name: string;
    avatar_url: string | null;
    google_sub: string | null;
  }>();

  if (allowlist.length > 0) {
    if (!allowlist.includes(normalizedEmail)) {
      return { ok: false, errorCode: 'email_not_allowed', clientOrigin: matched.clientOrigin };
    }
  } else if (existingUsers.results.length > 0) {
    const matchesExisting = existingUsers.results.some(
      (u) => u.google_sub === sub || u.email.toLowerCase() === normalizedEmail
    );
    if (!matchesExisting) {
      return { ok: false, errorCode: 'email_not_allowed', clientOrigin: matched.clientOrigin };
    }
  } else if (!isLocalDevRequest(env, requestUrl)) {
    return {
      ok: false,
      errorCode: 'owner_allowlist_required',
      clientOrigin: matched.clientOrigin
    };
  }

  // 4. Upsert bản ghi auth_users
  const nowIso = new Date().toISOString();
  const safeAvatar = userInfo.picture ? sanitizeHttpUrl(userInfo.picture) : null;
  const googleName = userInfo.name?.trim().slice(0, 80) || normalizedEmail.split('@')[0] || 'Chủ sở hữu';

  const existingMatch = existingUsers.results.find(
    (u) => u.google_sub === sub || u.email.toLowerCase() === normalizedEmail
  );

  if (existingMatch) {
    const nextDisplayName = existingMatch.display_name.trim() || googleName;
    const nextAvatar = safeAvatar ?? existingMatch.avatar_url;
    await env.DB.prepare(
      `UPDATE auth_users
       SET email = ?,
           google_sub = ?,
           display_name = ?,
           avatar_url = ?,
           last_login_at = ?,
           updated_at = ?
       WHERE id = ?`
    )
      .bind(
        normalizedEmail,
        sub,
        nextDisplayName,
        nextAvatar,
        nowIso,
        nowIso,
        existingMatch.id
      )
      .run();

    return { ok: true, userId: existingMatch.id, clientOrigin: matched.clientOrigin };
  }

  const newUserId = `owner-${crypto.randomUUID().slice(0, 8)}`;
  await env.DB.prepare(
    `INSERT INTO auth_users
      (id, email, display_name, avatar_url, google_sub, password_hash, role, last_login_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, NULL, 'owner', ?, ?, ?)`
  )
    .bind(newUserId, normalizedEmail, googleName, safeAvatar, sub, nowIso, nowIso, nowIso)
    .run();

  return { ok: true, userId: newUserId, clientOrigin: matched.clientOrigin };
}
