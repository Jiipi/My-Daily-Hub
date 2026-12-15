import type { Env } from '../env';

const VAULT_V1_PREFIX = 'enc:v1:';
const VAULT_V2_PREFIX = 'enc:v2:';
const SALT_NAMESPACE_V1 = 'my-daily-hub:secret-vault:v1:';
const SALT_NAMESPACE_V2 = 'my-daily-hub:secret-vault:v2:';

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function fromBase64(b64: string): Uint8Array {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

async function importAesKeyFromSeed(seed: string) {
  const rawMaterial = new TextEncoder().encode(seed);
  const digest = await crypto.subtle.digest('SHA-256', rawMaterial);
  return crypto.subtle.importKey('raw', digest, { name: 'AES-GCM' }, false, [
    'encrypt',
    'decrypt'
  ]);
}

async function deriveAesKeyV2(env: Env) {
  const master =
    env.VAULT_MASTER_KEY?.trim() ||
    env.GAS_WEBHOOK_SECRET?.trim() ||
    'local-dev-vault-master-seed';
  return importAesKeyFromSeed(`${SALT_NAMESPACE_V2}|${master}`);
}

async function deriveAesKeyV1Legacy(env: Env) {
  const secretSeed = [
    SALT_NAMESPACE_V1,
    env.GAS_WEBHOOK_SECRET?.trim() || 'local-dev-webhook-seed',
    env.APP_ACCESS_PIN?.trim() || '2026'
  ].join('|');
  return importAesKeyFromSeed(secretSeed);
}

async function decryptWithKey(
  key: Awaited<ReturnType<typeof importAesKeyFromSeed>>,
  rest: string
): Promise<string | null> {
  const sepIdx = rest.indexOf(':');
  if (sepIdx <= 0) return null;
  try {
    const ivBytes = fromBase64(rest.slice(0, sepIdx));
    const ctBytes = fromBase64(rest.slice(sepIdx + 1));
    const iv = new Uint8Array(ivBytes.byteLength);
    iv.set(ivBytes);
    const ct = new Uint8Array(ctBytes.byteLength);
    ct.set(ctBytes);
    const plainBuf = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ct);
    return new TextDecoder().decode(plainBuf);
  } catch {
    return null;
  }
}

/** Mã hoá AES-256-GCM (v2 độc lập PIN) cho cookie HoYoLAB, OAuth Refresh Token & Social credentials */
export async function encryptSecret(env: Env, plaintext: string): Promise<string> {
  const key = await deriveAesKeyV2(env);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(plaintext);
  const cipherBuf = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoded);
  return `${VAULT_V2_PREFIX}${toBase64(iv)}:${toBase64(new Uint8Array(cipherBuf))}`;
}

/** Giải mã tương thích ngược: đọc được cả bản mới enc:v2 và dữ liệu cũ enc:v1 */
export async function decryptSecret(env: Env, stored: string): Promise<string | null> {
  if (!stored) return null;
  if (stored.startsWith(VAULT_V2_PREFIX)) {
    const key = await deriveAesKeyV2(env);
    return decryptWithKey(key, stored.slice(VAULT_V2_PREFIX.length));
  }
  if (stored.startsWith(VAULT_V1_PREFIX)) {
    const legacyKey = await deriveAesKeyV1Legacy(env);
    return decryptWithKey(legacyKey, stored.slice(VAULT_V1_PREFIX.length));
  }
  return null;
}

/** Tự động chuyển toàn bộ bản ghi enc:v1 cũ sang enc:v2 (chỉ chạy 1 lần mỗi tiến trình khi đã có VAULT_MASTER_KEY) */
const migratedDbs = new WeakSet<object>();

export async function migrateLegacyVaultSecretsIfNeeded(env: Env): Promise<number> {
  if (migratedDbs.has(env.DB)) return 0;
  migratedDbs.add(env.DB);
  let migrated = 0;

  try {
    // 1. genshin_accounts.cookie_cipher
    const genshinRows = await env.DB.prepare(
      `SELECT id, cookie_cipher FROM genshin_accounts WHERE cookie_cipher LIKE 'enc:v1:%'`
    ).all<{ id: string; cookie_cipher: string }>();
    for (const r of genshinRows.results) {
      const plain = await decryptSecret(env, r.cookie_cipher);
      if (!plain) continue;
      const v2 = await encryptSecret(env, plain);
      await env.DB.prepare(`UPDATE genshin_accounts SET cookie_cipher = ? WHERE id = ?`)
        .bind(v2, r.id)
        .run();
      migrated++;
    }

    // 2. gdrive_accounts.refresh_token_cipher & access_token_cipher
    const driveRows = await env.DB.prepare(
      `SELECT id, refresh_token_cipher, access_token_cipher FROM gdrive_accounts
       WHERE refresh_token_cipher LIKE 'enc:v1:%' OR access_token_cipher LIKE 'enc:v1:%'`
    ).all<{ id: string; refresh_token_cipher: string; access_token_cipher: string | null }>();
    for (const r of driveRows.results) {
      let nextRefresh = r.refresh_token_cipher;
      let nextAccess = r.access_token_cipher;
      let changed = false;
      if (nextRefresh.startsWith(VAULT_V1_PREFIX)) {
        const plain = await decryptSecret(env, nextRefresh);
        if (plain) {
          nextRefresh = await encryptSecret(env, plain);
          changed = true;
        }
      }
      if (nextAccess?.startsWith(VAULT_V1_PREFIX)) {
        const plain = await decryptSecret(env, nextAccess);
        if (plain) {
          nextAccess = await encryptSecret(env, plain);
          changed = true;
        }
      }
      if (changed) {
        await env.DB.prepare(
          `UPDATE gdrive_accounts SET refresh_token_cipher = ?, access_token_cipher = ? WHERE id = ?`
        )
          .bind(nextRefresh, nextAccess, r.id)
          .run();
        migrated++;
      }
    }

    // 3. social_accounts.credential_cipher
    const socialRows = await env.DB.prepare(
      `SELECT id, credential_cipher FROM social_accounts WHERE credential_cipher LIKE 'enc:v1:%'`
    ).all<{ id: string; credential_cipher: string }>();
    for (const r of socialRows.results) {
      const plain = await decryptSecret(env, r.credential_cipher);
      if (!plain) continue;
      const v2 = await encryptSecret(env, plain);
      await env.DB.prepare(`UPDATE social_accounts SET credential_cipher = ? WHERE id = ?`)
        .bind(v2, r.id)
        .run();
      migrated++;
    }

    // 4. app_settings_kv.gdrive_oauth_client
    const kvRow = await env.DB.prepare(
      `SELECT value_json FROM app_settings_kv WHERE key = 'gdrive_oauth_client'`
    ).first<{ value_json: string }>();
    if (kvRow?.value_json) {
      const parsed = JSON.parse(kvRow.value_json) as {
        clientId?: string;
        clientSecretCipher?: string;
      };
      if (parsed.clientSecretCipher?.startsWith(VAULT_V1_PREFIX)) {
        const plain = await decryptSecret(env, parsed.clientSecretCipher);
        if (plain) {
          parsed.clientSecretCipher = await encryptSecret(env, plain);
          await env.DB.prepare(
            `UPDATE app_settings_kv SET value_json = ?, updated_at = ? WHERE key = 'gdrive_oauth_client'`
          )
            .bind(JSON.stringify(parsed), new Date().toISOString())
            .run();
          migrated++;
        }
      }
    }
  } catch {
    // Non-fatal: keep legacy fallback working on read
  }
  return migrated;
}
