import type { Context, Next } from 'hono';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';
import type { Env } from '../env';
import type { HubDatabase } from '../db/sqlite-adapter';
import { getEffectiveAccessPin } from '../env';

const SESSION_COOKIE_NAME = 'mdh_session';
const SESSION_TTL_SECONDS = 180 * 24 * 60 * 60; // 180 days sliding
const SESSION_REFRESH_INTERVAL_MS = 24 * 60 * 60 * 1000; // Refresh cookie & D1 at most once per 24h
const MAX_FAILED_IP_ATTEMPTS = 5;
const MAX_FAILED_GLOBAL_ATTEMPTS = 20;
const LOCKOUT_WINDOW_MS = 15 * 60 * 1000;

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
    diff |= aBytes[i] ^ bBytes[i];
  }
  return diff === 0;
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

async function isKeyRateLimited(db: HubDatabase, key: string, maxAttempts: number, nowIso: string): Promise<boolean> {
  const row = await db
    .prepare(`SELECT count, window_expires_at FROM auth_rate_limits WHERE key = ?`)
    .bind(key)
    .first<{ count: number; window_expires_at: string }>();
  return Boolean(row && row.window_expires_at > nowIso && row.count >= maxAttempts);
}

async function incrementRateLimitAtomic(db: HubDatabase, key: string, nowIso: string, expiresIso: string): Promise<number> {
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

export async function verifyPinAndCreateSession(
  c: Context<{ Bindings: Env }>,
  submittedPin: string
): Promise<{ ok: true } | { ok: false; status: 401 | 429 | 503; error: string }> {
  const db = c.env.DB;
  const ipKey = `pin:${getClientIp(c)}`;
  const globalKey = 'pin:global';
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
      error: 'Nhập sai quá số lần cho phép. Vui lòng thử lại sau 15 phút.'
    };
  }

  let expectedPin: string;
  try {
    expectedPin = getEffectiveAccessPin(c.env, c.req.url).pin;
  } catch {
    return {
      ok: false,
      status: 503,
      error: 'Chưa cấu hình APP_ACCESS_PIN trên môi trường Production.'
    };
  }

  const expectedHash = await sha256Hex(`mdh-pin-v1:${expectedPin}`);
  const submittedHash = await sha256Hex(`mdh-pin-v1:${submittedPin.trim()}`);

  if (!timingSafeEqualStr(expectedHash, submittedHash)) {
    const expiresIso = new Date(now + LOCKOUT_WINDOW_MS).toISOString();
    const [ipCount] = await Promise.all([
      incrementRateLimitAtomic(db, ipKey, nowIso, expiresIso),
      incrementRateLimitAtomic(db, globalKey, nowIso, expiresIso)
    ]);

    return {
      ok: false,
      status: 401,
      error: `Mã mở khóa chưa đúng (${Math.min(ipCount, MAX_FAILED_IP_ATTEMPTS)}/${MAX_FAILED_IP_ATTEMPTS}).`
    };
  }

  await db.prepare(`DELETE FROM auth_rate_limits WHERE key = ?`).bind(ipKey).run();

  const rawToken = generateSessionToken();
  const tokenHash = await sha256Hex(rawToken);
  const expiresAt = new Date(now + SESSION_TTL_SECONDS * 1000).toISOString();
  const userAgent = (c.req.header('user-agent') ?? 'unknown').slice(0, 180);

  await db
    .prepare(
      `INSERT INTO sessions (token_hash, expires_at, last_seen_at, user_agent)
       VALUES (?, ?, ?, ?)`
    )
    .bind(tokenHash, expiresAt, nowIso, userAgent)
    .run();

  const isHttps = isHttpsRequest(c);
  setCookie(c, SESSION_COOKIE_NAME, rawToken, {
    httpOnly: true,
    secure: isHttps,
    sameSite: 'Lax',
    path: '/',
    maxAge: SESSION_TTL_SECONDS
  });

  return { ok: true };
}

export async function validateSessionCookie(c: Context<{ Bindings: Env }>): Promise<boolean> {
  const rawToken = getCookie(c, SESSION_COOKIE_NAME);
  if (!rawToken || rawToken.length < 32) return false;

  const tokenHash = await sha256Hex(rawToken);
  const row = await c.env.DB.prepare(
    `SELECT expires_at, last_seen_at FROM sessions WHERE token_hash = ?`
  )
    .bind(tokenHash)
    .first<{ expires_at: string; last_seen_at: string }>();

  if (!row) return false;
  const now = Date.now();
  if (Date.parse(row.expires_at) <= now) {
    await c.env.DB.prepare(`DELETE FROM sessions WHERE token_hash = ?`).bind(tokenHash).run();
    return false;
  }

  // Chỉ gia hạn trượt (D1 + Browser Cookie) tối đa 1 lần / 24h để tiết kiệm lượt ghi D1
  const lastSeenMs = Date.parse(row.last_seen_at);
  if (!Number.isFinite(lastSeenMs) || now - lastSeenMs > SESSION_REFRESH_INTERVAL_MS) {
    const nextExpiry = new Date(now + SESSION_TTL_SECONDS * 1000).toISOString();
    await c.env.DB.prepare(
      `UPDATE sessions SET last_seen_at = ?, expires_at = ? WHERE token_hash = ?`
    )
      .bind(new Date(now).toISOString(), nextExpiry, tokenHash)
      .run();

    const isHttps = isHttpsRequest(c);
    setCookie(c, SESSION_COOKIE_NAME, rawToken, {
      httpOnly: true,
      secure: isHttps,
      sameSite: 'Lax',
      path: '/',
      maxAge: SESSION_TTL_SECONDS
    });
  }

  return true;
}

export async function clearCurrentSession(c: Context<{ Bindings: Env }>): Promise<void> {
  const rawToken = getCookie(c, SESSION_COOKIE_NAME);
  if (rawToken) {
    const tokenHash = await sha256Hex(rawToken);
    await c.env.DB.prepare(`DELETE FROM sessions WHERE token_hash = ?`).bind(tokenHash).run();
  }
  deleteCookie(c, SESSION_COOKIE_NAME, { path: '/' });
}

export async function requireOwnerAuth(
  c: Context<{ Bindings: Env }>,
  next: Next
): Promise<Response | void> {
  const valid = await validateSessionCookie(c);
  if (!valid) {
    return c.json({ error: 'UNAUTHORIZED', message: 'Vui lòng mở khóa bằng mã PIN cá nhân.' }, 401);
  }
  await next();
}
