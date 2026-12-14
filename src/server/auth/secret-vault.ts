import type { Env } from '../env';

const VAULT_PREFIX = 'enc:v1:';
const SALT_NAMESPACE = 'my-daily-hub:secret-vault:v1:';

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

async function deriveAesKey(env: Env) {
  const secretSeed = [
    SALT_NAMESPACE,
    env.GAS_WEBHOOK_SECRET?.trim() || 'local-dev-webhook-seed',
    env.APP_ACCESS_PIN?.trim() || '2026'
  ].join('|');

  const rawMaterial = new TextEncoder().encode(secretSeed);
  const digest = await crypto.subtle.digest('SHA-256', rawMaterial);
  return crypto.subtle.importKey('raw', digest, { name: 'AES-GCM' }, false, [
    'encrypt',
    'decrypt'
  ]);
}

/** Mã hoá AES-256-GCM cho cookie HoYoLAB và OAuth Refresh Token trước khi ghi vào SQLite */
export async function encryptSecret(env: Env, plaintext: string): Promise<string> {
  const key = await deriveAesKey(env);
  const iv = crypto.getRandomValues(new Uint8Array(new ArrayBuffer(12)));
  const encoded = new TextEncoder().encode(plaintext);
  const cipherBuf = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoded);
  return `${VAULT_PREFIX}${toBase64(iv)}:${toBase64(new Uint8Array(cipherBuf))}`;
}

export async function decryptSecret(env: Env, stored: string): Promise<string | null> {
  if (!stored || !stored.startsWith(VAULT_PREFIX)) return null;
  const rest = stored.slice(VAULT_PREFIX.length);
  const sepIdx = rest.indexOf(':');
  if (sepIdx <= 0) return null;
  try {
    const ivBytes = fromBase64(rest.slice(0, sepIdx));
    const ctBytes = fromBase64(rest.slice(sepIdx + 1));
    const iv = new Uint8Array(new ArrayBuffer(ivBytes.byteLength));
    iv.set(ivBytes);
    const ct = new Uint8Array(new ArrayBuffer(ctBytes.byteLength));
    ct.set(ctBytes);

    const key = await deriveAesKey(env);
    const plainBuf = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ct);
    return new TextDecoder('utf-8').decode(plainBuf);
  } catch {
    return null;
  }
}
