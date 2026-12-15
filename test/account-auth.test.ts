import { afterEach, describe, expect, it, vi } from 'vitest';
import { app } from '../src/server/index';
import type { Env } from '../src/server/env';
import { createSqliteDatabase } from '../src/server/db/sqlite-adapter';
import { ensureDatabaseReady, resetSchemaReadyFlagForTests } from '../src/server/db/bootstrap';
import { hashPassword, verifyPassword } from '../src/server/auth/password';
import {
  decryptSecret,
  encryptSecret,
  migrateLegacyVaultSecretsIfNeeded
} from '../src/server/auth/secret-vault';
import type { AuthSessionItem, AuthStatusResponse, AuthUserView } from '../src/shared/types';
import { seedOwnerAccount } from './helpers/auth-session';

function extractCookiePair(res: Response): string {
  return (res.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
}

async function createLegacyV1Cipher(env: Env, plaintext: string): Promise<string> {
  const seed = [
    'my-daily-hub:secret-vault:v1:',
    env.GAS_WEBHOOK_SECRET?.trim() || 'local-dev-webhook-seed',
    env.APP_ACCESS_PIN?.trim() || '2026'
  ].join('|');
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(seed));
  const key = await crypto.subtle.importKey('raw', digest, { name: 'AES-GCM' }, false, [
    'encrypt'
  ]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    new TextEncoder().encode(plaintext)
  );
  const toB64 = (bytes: Uint8Array) => Buffer.from(bytes).toString('base64');
  return `enc:v1:${toB64(iv)}:${toB64(new Uint8Array(ct))}`;
}

describe('Account Auth System (Google OAuth 2.0 PKCE + Email/Password + Sessions + Vault v2)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('hashes and verifies passwords with scrypt + unique random salts', () => {
    const h1 = hashPassword('MyStrongPass#2026');
    const h2 = hashPassword('MyStrongPass#2026');
    expect(h1).toMatch(/^scrypt:v1:[0-9a-f]{32}:[0-9a-f]{128}$/);
    expect(h1).not.toBe(h2);
    expect(verifyPassword('MyStrongPass#2026', h1)).toBe(true);
    expect(verifyPassword('WrongPass#2026', h1)).toBe(false);
    expect(verifyPassword('MyStrongPass#2026', 'invalid-format')).toBe(false);
  });

  it('rejects legacy PIN-only payload { pin: "2026" } with HTTP 400', async () => {
    resetSchemaReadyFlagForTests();
    const db = createSqliteDatabase(':memory:');
    try {
      const env: Env = {
        DB: db,
        APP_ENV: 'production',
        PUBLIC_ORIGIN: 'https://hub.tranngochung.id.vn',
        OWNER_GOOGLE_EMAILS: 'owner@gmail.com'
      };
      const res = await app.request(
        'https://hub.tranngochung.id.vn/api/auth/login',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ pin: '2026' })
        },
        env
      );
      expect(res.status).toBe(400);
    } finally {
      db.close();
    }
  });

  it('completes Google OAuth PKCE flow for allowlisted owner and rejects unverified or unauthorized emails', async () => {
    resetSchemaReadyFlagForTests();
    const db = createSqliteDatabase(':memory:');
    try {
      const env: Env = {
        DB: db,
        APP_ENV: 'production',
        PUBLIC_ORIGIN: 'https://hub.tranngochung.id.vn',
        GOOGLE_OAUTH_CLIENT_ID: 'client-id-123.apps.googleusercontent.com',
        GOOGLE_OAUTH_CLIENT_SECRET: 'client-secret-xyz',
        OWNER_GOOGLE_EMAILS: 'owner.hung@gmail.com'
      };

      // 1. Auth status advertises Google login enabled and blocks /setup when OWNER_GOOGLE_EMAILS is set
      const statusRes = await app.request(
        'https://hub.tranngochung.id.vn/api/auth/status',
        undefined,
        env
      );
      const statusJson = (await statusRes.json()) as AuthStatusResponse;
      expect(statusJson.authenticated).toBe(false);
      expect(statusJson.googleEnabled).toBe(true);
      expect(statusJson.needsInitialSetup).toBe(false);
      expect(statusJson.localDevDemoAccount).toBeNull();

      const blockedSetup = await app.request(
        'https://hub.tranngochung.id.vn/api/auth/setup',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            displayName: 'Intruder',
            email: 'hacker@evil.test',
            password: 'strongpassword123'
          })
        },
        env
      );
      expect(blockedSetup.status).toBe(403);

      // 2. Start Google OAuth -> redirect with PKCE S256 & state
      const startRes = await app.request(
        'https://hub.tranngochung.id.vn/api/auth/google/start',
        undefined,
        env
      );
      expect(startRes.status).toBe(302);
      const locationUrl = new URL(startRes.headers.get('location') ?? '');
      expect(locationUrl.origin).toBe('https://accounts.google.com');
      expect(locationUrl.searchParams.get('code_challenge_method')).toBe('S256');
      expect(locationUrl.searchParams.get('code_challenge')?.length).toBeGreaterThan(20);
      expect(locationUrl.searchParams.get('scope')).toBe('openid email profile');
      const state1 = locationUrl.searchParams.get('state') ?? '';
      expect(state1.length).toBeGreaterThanOrEqual(32);

      // 3. Reject stranger Gmail not in OWNER_GOOGLE_EMAILS
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
        const url = String(input);
        if (url.includes('oauth2.googleapis.com/token')) {
          return new Response(JSON.stringify({ access_token: 'tok-stranger' }), { status: 200 });
        }
        return new Response(
          JSON.stringify({
            sub: 'sub-stranger',
            email: 'stranger@gmail.com',
            email_verified: true,
            name: 'Stranger'
          }),
          { status: 200 }
        );
      });

      const rejectedRes = await app.request(
        `https://hub.tranngochung.id.vn/api/auth/google/callback?code=code-1&state=${encodeURIComponent(state1)}`,
        undefined,
        env
      );
      expect(rejectedRes.status).toBe(302);
      expect(rejectedRes.headers.get('location')).toContain('authError=email_not_allowed');
      expect(rejectedRes.headers.get('set-cookie')).toBeNull();

      // Replaying consumed state1 must fail with oauth_state_invalid
      const replayRes = await app.request(
        `https://hub.tranngochung.id.vn/api/auth/google/callback?code=code-1&state=${encodeURIComponent(state1)}`,
        undefined,
        env
      );
      expect(replayRes.headers.get('location')).toContain('authError=oauth_state_invalid');

      // 4. Reject unverified email even if in allowlist
      const startRes2 = await app.request(
        'https://hub.tranngochung.id.vn/api/auth/google/start',
        undefined,
        env
      );
      const state2 = new URL(startRes2.headers.get('location') ?? '').searchParams.get('state')!;
      fetchSpy.mockImplementation(async (input) => {
        const url = String(input);
        if (url.includes('oauth2.googleapis.com/token')) {
          return new Response(JSON.stringify({ access_token: 'tok-unverified' }), { status: 200 });
        }
        return new Response(
          JSON.stringify({
            sub: 'sub-owner',
            email: 'owner.hung@gmail.com',
            email_verified: false,
            name: 'Hưng'
          }),
          { status: 200 }
        );
      });
      const unverifiedRes = await app.request(
        `https://hub.tranngochung.id.vn/api/auth/google/callback?code=code-2&state=${encodeURIComponent(state2)}`,
        undefined,
        env
      );
      expect(unverifiedRes.headers.get('location')).toContain('authError=email_unverified');

      // 5. Accept verified owner email -> creates auth_users + sets HttpOnly Secure Lax cookie
      const startRes3 = await app.request(
        'https://hub.tranngochung.id.vn/api/auth/google/start',
        undefined,
        env
      );
      const state3 = new URL(startRes3.headers.get('location') ?? '').searchParams.get('state')!;
      fetchSpy.mockImplementation(async (input, init) => {
        const url = String(input);
        if (url.includes('oauth2.googleapis.com/token')) {
          const bodyStr = String(init?.body ?? '');
          expect(bodyStr).toContain('code_verifier=');
          return new Response(JSON.stringify({ access_token: 'tok-owner' }), { status: 200 });
        }
        return new Response(
          JSON.stringify({
            sub: 'sub-owner-1',
            email: 'owner.hung@gmail.com',
            email_verified: true,
            name: 'Trần Ngọc Hưng',
            picture: 'https://lh3.googleusercontent.com/avatar-owner'
          }),
          { status: 200 }
        );
      });

      const okRes = await app.request(
        `https://hub.tranngochung.id.vn/api/auth/google/callback?code=code-3&state=${encodeURIComponent(state3)}`,
        { headers: { 'x-forwarded-proto': 'https', 'user-agent': 'Chrome/130 Windows' } },
        env
      );
      expect(okRes.status).toBe(302);
      expect(okRes.headers.get('location')).toBe('https://hub.tranngochung.id.vn/');
      const setCookie = okRes.headers.get('set-cookie') ?? '';
      expect(setCookie).toContain('HttpOnly');
      expect(setCookie).toContain('Secure');
      expect(setCookie).toContain('SameSite=Lax');

      const cookie = extractCookiePair(okRes);
      const authedStatus = await app.request(
        'https://hub.tranngochung.id.vn/api/auth/status',
        { headers: { Cookie: cookie } },
        env
      );
      const authedJson = (await authedStatus.json()) as AuthStatusResponse;
      expect(authedJson.authenticated).toBe(true);
      expect(authedJson.user?.email).toBe('owner.hung@gmail.com');
      expect(authedJson.user?.displayName).toBe('Trần Ngọc Hưng');
      expect(authedJson.user?.googleLinked).toBe(true);
      expect(authedJson.user?.hasPassword).toBe(false);

      // 6. Owner sets backup password (no currentPassword required on first time) & can log in via password on another device
      const setPwRes = await app.request(
        'https://hub.tranngochung.id.vn/api/auth/password',
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json', Cookie: cookie },
          body: JSON.stringify({ newPassword: 'CyberCafeBackup#2026' })
        },
        env
      );
      expect(setPwRes.status).toBe(200);
      const setPwJson = (await setPwRes.json()) as { ok: boolean; user: AuthUserView };
      expect(setPwJson.user.hasPassword).toBe(true);

      // Device 2 logs in with email + backup password
      const dev2Login = await app.request(
        'https://hub.tranngochung.id.vn/api/auth/login',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-real-ip': '198.51.100.42',
            'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0) Safari/604.1'
          },
          body: JSON.stringify({
            email: 'owner.hung@gmail.com',
            password: 'CyberCafeBackup#2026'
          })
        },
        env
      );
      expect(dev2Login.status).toBe(200);
      const cookie2 = extractCookiePair(dev2Login);

      // List sessions from Device 1 -> sees 2 sessions (current Google + Device 2 Password)
      const listRes = await app.request(
        'https://hub.tranngochung.id.vn/api/auth/sessions',
        { headers: { Cookie: cookie } },
        env
      );
      const listJson = (await listRes.json()) as { sessions: AuthSessionItem[] };
      expect(listJson.sessions.length).toBe(2);
      expect(listJson.sessions[0]!.isCurrent).toBe(true);
      expect(listJson.sessions[0]!.loginMethod).toBe('google');
      expect(listJson.sessions[1]!.isCurrent).toBe(false);
      expect(listJson.sessions[1]!.loginMethod).toBe('password');
      expect(listJson.sessions[1]!.ipHint).toBe('198.51.100.*');

      // Revoke other sessions from Device 1 -> Device 2 is immediately logged out (401)
      const revokeRes = await app.request(
        'https://hub.tranngochung.id.vn/api/auth/sessions/revoke-others',
        { method: 'POST', headers: { Cookie: cookie } },
        env
      );
      expect(revokeRes.status).toBe(200);
      const revokeJson = (await revokeRes.json()) as { ok: boolean; revokedCount: number };
      expect(revokeJson.revokedCount).toBe(1);

      const dev2Blocked = await app.request(
        'https://hub.tranngochung.id.vn/api/auth/sessions',
        { headers: { Cookie: cookie2 } },
        env
      );
      expect(dev2Blocked.status).toBe(401);

      // Device 1 still valid & can update display name
      const profileRes = await app.request(
        'https://hub.tranngochung.id.vn/api/auth/profile',
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json', Cookie: cookie },
          body: JSON.stringify({ displayName: 'Hưng (Đà Nẵng)' })
        },
        env
      );
      expect(profileRes.status).toBe(200);
      const profileJson = (await profileRes.json()) as { user: AuthUserView };
      expect(profileJson.user.displayName).toBe('Hưng (Đà Nẵng)');
    } finally {
      db.close();
    }
  });

  it('migrates legacy enc:v1 vault secrets (PIN-derived) to enc:v2 (VAULT_MASTER_KEY) with zero data loss', async () => {
    resetSchemaReadyFlagForTests();
    const db = createSqliteDatabase(':memory:');
    try {
      await ensureDatabaseReady(db, false);
      const envWithBoth: Env = {
        DB: db,
        APP_ENV: 'production',
        APP_ACCESS_PIN: '2026',
        GAS_WEBHOOK_SECRET: 'old-webhook-secret-999',
        VAULT_MASTER_KEY: 'new-independent-vault-master-key-2026'
      };
      const nowIso = new Date().toISOString();
      const legacyGenshinCipher = await createLegacyV1Cipher(envWithBoth, 'ltuid_v2=123; ltoken_v2=abc');
      const legacySocialCipher = await createLegacyV1Cipher(envWithBoth, 'ghp_secret_token_999');

      await db.batch([
        db
          .prepare(
            `INSERT INTO genshin_accounts (id, label, game_uid, region, cookie_cipher, cookie_hint, created_at, updated_at)
             VALUES ('ga-1', 'Main', '800000001', 'os_asia', ?, '800...001', ?, ?)`
          )
          .bind(legacyGenshinCipher, nowIso, nowIso),
        db
          .prepare(
            `INSERT INTO social_accounts (id, platform, display_name, handle, profile_url, credential_cipher, created_at, updated_at)
             VALUES ('sa-1', 'github', 'GH', 'hung', 'https://github.com/hung', ?, ?, ?)`
          )
          .bind(legacySocialCipher, nowIso, nowIso)
      ]);

      // 1. Before migration, decryptSecret reads enc:v1 seamlessly
      expect(await decryptSecret(envWithBoth, legacyGenshinCipher)).toBe('ltuid_v2=123; ltoken_v2=abc');

      // 2. Run zero-loss migration
      const migratedCount = await migrateLegacyVaultSecretsIfNeeded(envWithBoth);
      expect(migratedCount).toBe(2);

      // 3. Now remove APP_ACCESS_PIN completely -> enc:v2 rows still decrypt cleanly using VAULT_MASTER_KEY!
      const envWithoutPin: Env = {
        DB: db,
        APP_ENV: 'production',
        GAS_WEBHOOK_SECRET: 'old-webhook-secret-999',
        VAULT_MASTER_KEY: 'new-independent-vault-master-key-2026'
      };
      const gRow = await db
        .prepare(`SELECT cookie_cipher FROM genshin_accounts WHERE id = 'ga-1'`)
        .first<{ cookie_cipher: string }>();
      const sRow = await db
        .prepare(`SELECT credential_cipher FROM social_accounts WHERE id = 'sa-1'`)
        .first<{ credential_cipher: string }>();

      expect(gRow?.cookie_cipher.startsWith('enc:v2:')).toBe(true);
      expect(sRow?.credential_cipher.startsWith('enc:v2:')).toBe(true);
      expect(await decryptSecret(envWithoutPin, gRow!.cookie_cipher)).toBe(
        'ltuid_v2=123; ltoken_v2=abc'
      );
      expect(await decryptSecret(envWithoutPin, sRow!.credential_cipher)).toBe(
        'ghp_secret_token_999'
      );

      // New encryptions always produce enc:v2
      const fresh = await encryptSecret(envWithoutPin, 'fresh-secret');
      expect(fresh.startsWith('enc:v2:')).toBe(true);
      expect(await decryptSecret(envWithoutPin, fresh)).toBe('fresh-secret');
    } finally {
      db.close();
    }
  });

  it('allows initial /api/auth/setup once when no users and no OWNER_GOOGLE_EMAILS exist, then locks it', async () => {
    resetSchemaReadyFlagForTests();
    const db = createSqliteDatabase(':memory:');
    try {
      const env: Env = {
        DB: db,
        APP_ENV: 'production',
        PUBLIC_ORIGIN: 'https://hub.tranngochung.id.vn'
      };
      const firstSetup = await app.request(
        'https://hub.tranngochung.id.vn/api/auth/setup',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            displayName: 'Hưng',
            email: 'hung@example.com',
            password: 'InitialPassword#2026'
          })
        },
        env
      );
      expect(firstSetup.status).toBe(201);

      const secondSetup = await app.request(
        'https://hub.tranngochung.id.vn/api/auth/setup',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            displayName: 'Other',
            email: 'other@example.com',
            password: 'OtherPassword#2026'
          })
        },
        env
      );
      expect(secondSetup.status).toBe(403);

      // Verify seedOwnerAccount works cleanly too
      await seedOwnerAccount(db, {
        id: 'owner-extra',
        email: 'backup@example.com',
        password: 'BackupPassword#2026'
      });
      const pwLogin = await app.request(
        'https://hub.tranngochung.id.vn/api/auth/login',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: 'backup@example.com',
            password: 'BackupPassword#2026'
          })
        },
        env
      );
      expect(pwLogin.status).toBe(200);
    } finally {
      db.close();
    }
  });
});
