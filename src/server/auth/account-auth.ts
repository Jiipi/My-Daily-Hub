import type { Context, Next } from 'hono';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';
import type { Env } from '../env';
import {
  DEV_LOCAL_DEFAULT_PASSWORD,
  DEV_LOCAL_EMAIL,
  getOwnerGoogleAllowlist,
  isLocalDevRequest
} from '../env';
import type { HubDatabase } from '../db/sqlite-adapter';
import type {
  AuthLoginMethod,
  AuthSessionItem,
  AuthStatusResponse,
  AuthUserView
} from '../../shared/types';
import { hashPassword, verifyPassword } from './password';
import { resolveGoogleLoginCreds } from './google-auth';

const SESSION_COOKIE_NAME = 'mdh_session';
const SESSION_TTL_SECONDS = 90 * 24 * 60 * 60; // 90 days sliding
const SESSION_REFRESH_INTERVAL_MS = 24 * 60 * 60 * 1000; // Refresh cookie & SQLite at most once per 24h
const MAX_FAILED_IP_ATTEMPTS = 5;
const MAX_FAILED_GLOBAL_ATTEMPTS = 20;
const LOCKOUT_WINDOW_MS = 15 * 60 * 1000;

interface AuthUserRow {
  id: string;
  email: string;
  display_name: string;
  avatar_url: string | null;
  google_sub: string | null;
  password_hash: string | null;
  last_login_at: string | null;
  created_at: string;
}

export interface ValidatedSession {
  user: AuthUserView;
  sessionId: string;
}

const requestSessionMap = new WeakMap<Request, ValidatedSession>();

// Dummy hash để cân bằng thời gian khi không tìm thấy user (tránh lộ email qua timing)
let cachedDummyHash: string | null = null;
function getDummyPasswordHash(): string {
  if (!cachedDummyHash) {
    cachedDummyHash = hashPassword('nhip-dummy-timing-shield-2026');
  }
  return cachedDummyHash;
}

export async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function timingSafeEqualStr(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const aBytes = enc.encode(a);
  const bBytes = enc.encode(b);
  if (aBytes.length !== bBytes.length) return false;
  let diff = 0;
  for (let i = 0; i < aBytes.length; i++) {
    diff |= aBytes[i]! ^ bBytes[i]!;
  }
  return diff === 0;
}

function mapAuthUserRow(row: AuthUserRow): AuthUserView {
  return {
    id: row.id,
    email: row.email,
    displayName: row.display_name || row.email.split('@')[0] || 'Chủ sở hữu',
    avatarUrl: row.avatar_url,
    googleLinked: Boolean(row.google_sub),
    hasPassword: Boolean(row.password_hash),
    lastLoginAt: row.last_login_at,
    createdAt: row.created_at
  };
}

function generateSessionToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function getClientIp(c: Context<{ Bindings: Env }>): string {
  const realIp = c.req.header('x-real-ip')?.trim();
  if (realIp) return realIp;
  const cfIp = c.req.header('cf-connecting-ip')?.trim();
  if (cfIp) return cfIp;
  const forwarded = c.req.header('x-forwarded-for')?.split(',')[0]?.trim();
  if (forwarded) return forwarded;
  return 'local';
}

function maskIpHint(ip: string): string {
  const clean = ip.trim();
  if (!clean || clean === 'local' || clean === '127.0.0.1' || clean === '::1') {
    return 'localhost';
  }
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(clean)) {
    const parts = clean.split('.');
    return `${parts[0]}.${parts[1]}.${parts[2]}.*`;
  }
  if (clean.includes(':')) {
    const parts = clean.split(':').filter(Boolean);
    return `${parts.slice(0, 3).join(':')}:*`;
  }
  return clean.slice(0, 24);
}

function isHttpsRequest(c: Context<{ Bindings: Env }>): boolean {
  const forwardedProto = c.req.header('x-forwarded-proto')?.split(',')[0]?.trim().toLowerCase();
  if (forwardedProto === 'https') return true;
  if (forwardedProto === 'http') return false;
  try {
    return new URL(c.req.url).protocol === 'https:';
  } catch {
    return false;
  }
}

async function isKeyRateLimited(
  db: HubDatabase,
  key: string,
  maxAttempts: number,
  nowIso: string
): Promise<boolean> {
  const row = await db
    .prepare(`SELECT count, window_expires_at FROM auth_rate_limits WHERE key = ?`)
    .bind(key)
    .first<{ count: number; window_expires_at: string }>();
  return Boolean(row && row.window_expires_at > nowIso && row.count >= maxAttempts);
}

async function incrementRateLimitAtomic(
  db: HubDatabase,
  key: string,
  nowIso: string,
  expiresIso: string
): Promise<number> {
  const row = await db
    .prepare(
      `INSERT INTO auth_rate_limits (key, count, window_expires_at)
       VALUES (?, 1, ?)
       ON CONFLICT(key) DO UPDATE SET
         count = CASE WHEN auth_rate_limits.window_expires_at > ? THEN auth_rate_limits.count + 1 ELSE 1 END,
         window_expires_at = CASE WHEN auth_rate_limits.window_expires_at > ? THEN auth_rate_limits.window_expires_at ELSE ? END
       RETURNING count`
    )
    .bind(key, expiresIso, nowIso, nowIso, expiresIso)
    .first<{ count: number }>();
  return row?.count ?? 1;
}

/** Chỉ tự tạo tài khoản dev cục bộ khi chạy APP_ENV=development trên loopback và chưa có user nào */
export async function ensureDevOwnerIfLocal(env: Env, requestUrl: string): Promise<void> {
  if (!isLocalDevRequest(env, requestUrl)) return;
  const countRow = await env.DB.prepare(`SELECT COUNT(*) AS cnt FROM auth_users`).first<{
    cnt: number;
  }>();
  if ((countRow?.cnt ?? 0) > 0) return;

  const devPassword = env.AUTH_DEV_PASSWORD?.trim() || DEV_LOCAL_DEFAULT_PASSWORD;
  const passwordHash = hashPassword(devPassword);
  const nowIso = new Date().toISOString();

  await env.DB.prepare(
    `INSERT OR IGNORE INTO auth_users
      (id, email, display_name, avatar_url, google_sub, password_hash, role, last_login_at, created_at, updated_at)
     VALUES ('owner-dev-local', ?, 'Chủ sở hữu (Dev)', NULL, NULL, ?, 'owner', NULL, ?, ?)`
  )
    .bind(DEV_LOCAL_EMAIL, passwordHash, nowIso, nowIso)
    .run();
}

export async function loadAuthUserById(
  db: HubDatabase,
  userId: string
): Promise<AuthUserView | null> {
  const row = await db
    .prepare(
      `SELECT id, email, display_name, avatar_url, google_sub, password_hash, last_login_at, created_at
       FROM auth_users WHERE id = ?`
    )
    .bind(userId)
    .first<AuthUserRow>();
  return row ? mapAuthUserRow(row) : null;
}

function extractSessionToken(c: Context<{ Bindings: Env }>): {
  token: string | null;
  source: 'cookie' | 'bearer' | null;
} {
  const cookieToken = getCookie(c, SESSION_COOKIE_NAME);
  if (cookieToken && cookieToken.length >= 32) {
    return { token: cookieToken, source: 'cookie' };
  }
  const authHeader = c.req.header('authorization')?.trim() ?? '';
  const bearerMatch = authHeader.match(/^Bearer\s+([A-Za-z0-9_-]{32,128})$/i);
  if (bearerMatch?.[1]) {
    return { token: bearerMatch[1], source: 'bearer' };
  }
  return { token: null, source: null };
}

export async function createSessionForUser(
  c: Context<{ Bindings: Env }>,
  userId: string,
  loginMethod: AuthLoginMethod
): Promise<{ sessionId: string; user: AuthUserView | null; rawToken: string }> {
  const now = Date.now();
  const nowIso = new Date(now).toISOString();
  const rawToken = generateSessionToken();
  const tokenHash = await sha256Hex(rawToken);
  const sessionId = `sess-${crypto.randomUUID().slice(0, 12)}`;
  const expiresAt = new Date(now + SESSION_TTL_SECONDS * 1000).toISOString();
  const userAgent = (c.req.header('user-agent') ?? 'unknown').slice(0, 180);
  const ipHint = maskIpHint(getClientIp(c));

  await c.env.DB.batch([
    c.env.DB.prepare(
      `INSERT INTO sessions
        (token_hash, id, user_id, login_method, ip_hint, created_at, expires_at, last_seen_at, user_agent)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(
      tokenHash,
      sessionId,
      userId,
      loginMethod,
      ipHint,
      nowIso,
      expiresAt,
      nowIso,
      userAgent
    ),
    c.env.DB.prepare(`UPDATE auth_users SET last_login_at = ?, updated_at = ? WHERE id = ?`).bind(
      nowIso,
      nowIso,
      userId
    )
  ]);

  const isHttps = isHttpsRequest(c);
  setCookie(c, SESSION_COOKIE_NAME, rawToken, {
    httpOnly: true,
    secure: isHttps,
    sameSite: 'Lax',
    path: '/',
    maxAge: SESSION_TTL_SECONDS
  });

  const user = await loadAuthUserById(c.env.DB, userId);
  return { sessionId, user, rawToken };
}

export async function validateSessionCookie(
  c: Context<{ Bindings: Env }>
): Promise<ValidatedSession | null> {
  const cached = requestSessionMap.get(c.req.raw);
  if (cached) return cached;

  const { token: rawToken, source } = extractSessionToken(c);
  if (!rawToken || rawToken.length < 32) return null;

  const tokenHash = await sha256Hex(rawToken);
  const row = await c.env.DB.prepare(
    `SELECT s.id AS session_id, s.expires_at, s.last_seen_at,
            u.id, u.email, u.display_name, u.avatar_url, u.google_sub, u.password_hash, u.last_login_at, u.created_at
     FROM sessions s
     INNER JOIN auth_users u ON u.id = s.user_id
     WHERE s.token_hash = ?`
  )
    .bind(tokenHash)
    .first<
      AuthUserRow & {
        session_id: string | null;
        expires_at: string;
        last_seen_at: string;
      }
    >();

  if (!row) return null;

  const now = Date.now();
  if (Date.parse(row.expires_at) <= now) {
    await c.env.DB.prepare(`DELETE FROM sessions WHERE token_hash = ?`).bind(tokenHash).run();
    return null;
  }

  let sessionId = row.session_id;
  if (!sessionId) {
    sessionId = `sess-${crypto.randomUUID().slice(0, 12)}`;
    await c.env.DB.prepare(`UPDATE sessions SET id = ? WHERE token_hash = ?`)
      .bind(sessionId, tokenHash)
      .run();
  }

  // Gia hạn trượt tối đa 1 lần / 24h
  const lastSeenMs = Date.parse(row.last_seen_at);
  if (!Number.isFinite(lastSeenMs) || now - lastSeenMs > SESSION_REFRESH_INTERVAL_MS) {
    const nextExpiry = new Date(now + SESSION_TTL_SECONDS * 1000).toISOString();
    await c.env.DB.prepare(
      `UPDATE sessions SET last_seen_at = ?, expires_at = ? WHERE token_hash = ?`
    )
      .bind(new Date(now).toISOString(), nextExpiry, tokenHash)
      .run();

    if (source === 'cookie') {
      const isHttps = isHttpsRequest(c);
      setCookie(c, SESSION_COOKIE_NAME, rawToken, {
        httpOnly: true,
        secure: isHttps,
        sameSite: 'Lax',
        path: '/',
        maxAge: SESSION_TTL_SECONDS
      });
    }
  }

  const validated: ValidatedSession = {
    user: mapAuthUserRow(row),
    sessionId
  };
  requestSessionMap.set(c.req.raw, validated);
  return validated;
}

export async function getAuthStatus(c: Context<{ Bindings: Env }>): Promise<AuthStatusResponse> {
  await ensureDevOwnerIfLocal(c.env, c.req.url);
  const validated = await validateSessionCookie(c);
  const googleCreds = await resolveGoogleLoginCreds(
    c.env,
    c.req.url,
    c.req.header('referer')
  );

  const counts = await c.env.DB.prepare(
    `SELECT COUNT(*) AS total,
            SUM(CASE WHEN password_hash IS NOT NULL THEN 1 ELSE 0 END) AS with_pw
     FROM auth_users`
  ).first<{ total: number; with_pw: number | null }>();

  const totalUsers = counts?.total ?? 0;
  const passwordEnabled = (counts?.with_pw ?? 0) > 0;
  const allowlist = getOwnerGoogleAllowlist(c.env);
  const isLocalDev = isLocalDevRequest(c.env, c.req.url);

  const googleEnabled =
    googleCreds.configured && (allowlist.length > 0 || totalUsers > 0 || isLocalDev);
  const needsInitialSetup = totalUsers === 0 && allowlist.length === 0;

  let localDevDemoAccount: { email: string; password: string } | null = null;
  if (!validated && isLocalDev && !c.env.AUTH_DEV_PASSWORD?.trim()) {
    const devUser = await c.env.DB.prepare(
      `SELECT id FROM auth_users WHERE LOWER(email) = ? AND password_hash IS NOT NULL`
    )
      .bind(DEV_LOCAL_EMAIL)
      .first<{ id: string }>();
    if (devUser) {
      localDevDemoAccount = {
        email: DEV_LOCAL_EMAIL,
        password: DEV_LOCAL_DEFAULT_PASSWORD
      };
    }
  }

  return {
    authenticated: Boolean(validated),
    user: validated?.user ?? null,
    googleEnabled,
    passwordEnabled,
    needsInitialSetup,
    localDevDemoAccount
  };
}

export async function verifyPasswordLoginAndCreateSession(
  c: Context<{ Bindings: Env }>,
  email: string,
  password: string
): Promise<
  | { ok: true; user: AuthUserView; rawToken: string }
  | { ok: false; status: 401 | 429; error: string }
> {
  const db = c.env.DB;
  const ipKey = `acct:${getClientIp(c)}`;
  const globalKey = 'acct:global';
  const now = Date.now();
  const nowIso = new Date(now).toISOString();

  const [ipLimited, globalLimited] = await Promise.all([
    isKeyRateLimited(db, ipKey, MAX_FAILED_IP_ATTEMPTS, nowIso),
    isKeyRateLimited(db, globalKey, MAX_FAILED_GLOBAL_ATTEMPTS, nowIso)
  ]);

  if (ipLimited || globalLimited) {
    return {
      ok: false,
      status: 429,
      error: 'Đăng nhập sai quá nhiều lần. Vui lòng thử lại sau 15 phút.'
    };
  }

  await ensureDevOwnerIfLocal(c.env, c.req.url);

  const normalizedEmail = email.trim().toLowerCase();
  const userRow = await db
    .prepare(
      `SELECT id, email, display_name, avatar_url, google_sub, password_hash, last_login_at, created_at
       FROM auth_users WHERE LOWER(email) = ?`
    )
    .bind(normalizedEmail)
    .first<AuthUserRow>();

  let passwordValid = false;
  if (userRow?.password_hash) {
    passwordValid = verifyPassword(password, userRow.password_hash);
  } else {
    verifyPassword(password, getDummyPasswordHash());
  }

  if (!userRow || !passwordValid) {
    const expiresIso = new Date(now + LOCKOUT_WINDOW_MS).toISOString();
    const [ipCount] = await Promise.all([
      incrementRateLimitAtomic(db, ipKey, nowIso, expiresIso),
      incrementRateLimitAtomic(db, globalKey, nowIso, expiresIso)
    ]);

    return {
      ok: false,
      status: 401,
      error: `Email hoặc mật khẩu chưa đúng (${Math.min(ipCount, MAX_FAILED_IP_ATTEMPTS)}/${MAX_FAILED_IP_ATTEMPTS}).`
    };
  }

  await db.prepare(`DELETE FROM auth_rate_limits WHERE key = ?`).bind(ipKey).run();

  const created = await createSessionForUser(c, userRow.id, 'password');
  return {
    ok: true,
    user: created.user ?? mapAuthUserRow(userRow),
    rawToken: created.rawToken
  };
}

export async function setupInitialOwnerAndCreateSession(
  c: Context<{ Bindings: Env }>,
  input: { displayName: string; email: string; password: string }
): Promise<
  | { ok: true; user: AuthUserView }
  | { ok: false; status: 403; error: string }
> {
  const allowlist = getOwnerGoogleAllowlist(c.env);
  if (allowlist.length > 0) {
    return {
      ok: false,
      status: 403,
      error:
        'Hệ thống đã khóa theo Gmail chủ sở hữu (OWNER_GOOGLE_EMAILS). Hãy đăng nhập bằng Google.'
    };
  }

  const countRow = await c.env.DB.prepare(`SELECT COUNT(*) AS cnt FROM auth_users`).first<{
    cnt: number;
  }>();
  if ((countRow?.cnt ?? 0) > 0) {
    return {
      ok: false,
      status: 403,
      error: 'Tài khoản chủ sở hữu đã được thiết lập trước đó.'
    };
  }

  const userId = `owner-${crypto.randomUUID().slice(0, 8)}`;
  const normalizedEmail = input.email.trim().toLowerCase();
  const displayName = input.displayName.trim();
  const passwordHash = hashPassword(input.password);
  const nowIso = new Date().toISOString();

  await c.env.DB.prepare(
    `INSERT INTO auth_users
      (id, email, display_name, avatar_url, google_sub, password_hash, role, last_login_at, created_at, updated_at)
     VALUES (?, ?, ?, NULL, NULL, ?, 'owner', ?, ?, ?)`
  )
    .bind(userId, normalizedEmail, displayName, passwordHash, nowIso, nowIso, nowIso)
    .run();

  const created = await createSessionForUser(c, userId, 'password');
  return {
    ok: true,
    user:
      created.user ?? {
        id: userId,
        email: normalizedEmail,
        displayName,
        avatarUrl: null,
        googleLinked: false,
        hasPassword: true,
        lastLoginAt: nowIso,
        createdAt: nowIso
      }
  };
}

export async function clearCurrentSession(c: Context<{ Bindings: Env }>): Promise<void> {
  const { token: rawToken } = extractSessionToken(c);
  if (rawToken) {
    const tokenHash = await sha256Hex(rawToken);
    await c.env.DB.prepare(`DELETE FROM sessions WHERE token_hash = ?`).bind(tokenHash).run();
  }
  deleteCookie(c, SESSION_COOKIE_NAME, { path: '/' });
}

export async function listUserSessions(
  db: HubDatabase,
  userId: string,
  currentSessionId: string
): Promise<AuthSessionItem[]> {
  const nowIso = new Date().toISOString();
  const { results } = await db
    .prepare(
      `SELECT id, login_method, user_agent, ip_hint, created_at, last_seen_at, expires_at
       FROM sessions
       WHERE user_id = ? AND expires_at > ?
       ORDER BY last_seen_at DESC`
    )
    .bind(userId, nowIso)
    .all<{
      id: string | null;
      login_method: string;
      user_agent: string | null;
      ip_hint: string | null;
      created_at: string | null;
      last_seen_at: string;
      expires_at: string;
    }>();

  const mapped: AuthSessionItem[] = results
    .filter((r) => Boolean(r.id))
    .map((r) => ({
      id: r.id!,
      loginMethod: r.login_method === 'password' ? 'password' : 'google',
      userAgent: r.user_agent || 'Trình duyệt không xác định',
      ipHint: r.ip_hint || 'localhost',
      createdAt: r.created_at || r.last_seen_at,
      lastSeenAt: r.last_seen_at,
      expiresAt: r.expires_at,
      isCurrent: r.id === currentSessionId
    }));

  // Đưa thiết bị hiện tại lên đầu danh sách
  mapped.sort((a, b) => {
    if (a.isCurrent !== b.isCurrent) return a.isCurrent ? -1 : 1;
    return b.lastSeenAt.localeCompare(a.lastSeenAt);
  });
  return mapped;
}

export async function revokeUserSession(
  db: HubDatabase,
  userId: string,
  sessionId: string
): Promise<{ deleted: boolean }> {
  const res = await db
    .prepare(`DELETE FROM sessions WHERE id = ? AND user_id = ?`)
    .bind(sessionId, userId)
    .run();
  const changes = Number((res as { meta?: { changes?: number } }).meta?.changes ?? 0);
  return { deleted: changes > 0 };
}

export async function revokeOtherSessions(
  db: HubDatabase,
  userId: string,
  currentSessionId: string
): Promise<{ revokedCount: number }> {
  const res = await db
    .prepare(`DELETE FROM sessions WHERE user_id = ? AND id != ?`)
    .bind(userId, currentSessionId)
    .run();
  const revokedCount = Number((res as { meta?: { changes?: number } }).meta?.changes ?? 0);
  return { revokedCount };
}

export async function updateOwnerPassword(
  db: HubDatabase,
  userId: string,
  input: { currentPassword?: string; newPassword: string }
): Promise<{ ok: true; user: AuthUserView } | { ok: false; status: 400 | 404; error: string }> {
  const row = await db
    .prepare(
      `SELECT id, email, display_name, avatar_url, google_sub, password_hash, last_login_at, created_at
       FROM auth_users WHERE id = ?`
    )
    .bind(userId)
    .first<AuthUserRow>();

  if (!row) {
    return { ok: false, status: 404, error: 'Không tìm thấy tài khoản.' };
  }

  if (row.password_hash) {
    if (!input.currentPassword || !verifyPassword(input.currentPassword, row.password_hash)) {
      return { ok: false, status: 400, error: 'Mật khẩu hiện tại chưa đúng.' };
    }
  }

  const nextHash = hashPassword(input.newPassword);
  const nowIso = new Date().toISOString();
  await db
    .prepare(`UPDATE auth_users SET password_hash = ?, updated_at = ? WHERE id = ?`)
    .bind(nextHash, nowIso, userId)
    .run();

  return {
    ok: true,
    user: mapAuthUserRow({ ...row, password_hash: nextHash })
  };
}

export async function updateOwnerProfile(
  db: HubDatabase,
  userId: string,
  displayName: string
): Promise<{ ok: true; user: AuthUserView } | { ok: false; status: 404; error: string }> {
  const nowIso = new Date().toISOString();
  await db
    .prepare(`UPDATE auth_users SET display_name = ?, updated_at = ? WHERE id = ?`)
    .bind(displayName.trim(), nowIso, userId)
    .run();

  const updated = await loadAuthUserById(db, userId);
  if (!updated) {
    return { ok: false, status: 404, error: 'Không tìm thấy tài khoản.' };
  }
  return { ok: true, user: updated };
}

export async function requireOwnerAuth(
  c: Context<{ Bindings: Env }>,
  next: Next
): Promise<Response | void> {
  const validated = await validateSessionCookie(c);
  if (!validated) {
    return c.json(
      { error: 'UNAUTHORIZED', message: 'Vui lòng đăng nhập tài khoản để tiếp tục.' },
      401
    );
  }
  await next();
}
