import { app } from '../../src/server/index';
import type { Env } from '../../src/server/env';
import { DEV_LOCAL_DEFAULT_PASSWORD, DEV_LOCAL_EMAIL } from '../../src/server/env';
import { hashPassword } from '../../src/server/auth/password';
import type { HubDatabase } from '../../src/server/db/sqlite-adapter';
import { ensureDatabaseReady } from '../../src/server/db/bootstrap';

export const TEST_DEV_EMAIL = DEV_LOCAL_EMAIL;
export const TEST_DEV_PASSWORD = DEV_LOCAL_DEFAULT_PASSWORD;

export async function loginAsDevOwner(
  env: Env,
  options?: { email?: string; password?: string; headers?: Record<string, string> }
): Promise<string> {
  const email = options?.email ?? TEST_DEV_EMAIL;
  const password = options?.password ?? env.AUTH_DEV_PASSWORD ?? TEST_DEV_PASSWORD;
  const res = await app.request(
    'http://localhost/api/auth/login',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(options?.headers ?? {})
      },
      body: JSON.stringify({ email, password })
    },
    env
  );
  if (res.status !== 200) {
    const text = await res.text().catch(() => '');
    throw new Error(`loginAsDevOwner failed (${res.status}): ${text}`);
  }
  const setCookie = res.headers.get('set-cookie') ?? '';
  return setCookie.split(';')[0] ?? '';
}

export async function seedOwnerAccount(
  db: HubDatabase,
  params: {
    id?: string;
    email: string;
    password?: string | null;
    displayName?: string;
    googleSub?: string | null;
    avatarUrl?: string | null;
  }
): Promise<string> {
  await ensureDatabaseReady(db, false);
  const id = params.id ?? `owner-${crypto.randomUUID().slice(0, 8)}`;
  const nowIso = new Date().toISOString();
  const pwHash = params.password ? hashPassword(params.password) : null;
  await db
    .prepare(
      `INSERT OR REPLACE INTO auth_users
        (id, email, display_name, avatar_url, google_sub, password_hash, role, last_login_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 'owner', NULL, ?, ?)`
    )
    .bind(
      id,
      params.email.trim().toLowerCase(),
      params.displayName ?? 'Chủ sở hữu',
      params.avatarUrl ?? null,
      params.googleSub ?? null,
      pwHash,
      nowIso,
      nowIso
    )
    .run();
  return id;
}
