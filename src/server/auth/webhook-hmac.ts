import { timingSafeEqualStr } from './account-auth';

const MAX_SKEW_SECONDS = 300; // 5 minutes replay protection

export async function computeHmacSha256Hex(payload: string, secret: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(payload));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function verifyGasWebhookHmac(params: {
  rawBody: string;
  timestampHeader: string | undefined;
  signatureHeader: string | undefined;
  secret: string | undefined;
  nowSeconds?: number;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const { rawBody, timestampHeader, signatureHeader, secret } = params;
  if (!secret || secret.trim().length < 8) {
    return { ok: false, error: 'GAS_WEBHOOK_SECRET is not configured on Worker' };
  }
  if (!timestampHeader || !signatureHeader) {
    return { ok: false, error: 'Missing X-Hub-Timestamp or X-Hub-Signature header' };
  }

  const ts = Number(timestampHeader);
  const nowSec = params.nowSeconds ?? Math.floor(Date.now() / 1000);
  if (!Number.isFinite(ts) || Math.abs(nowSec - ts) > MAX_SKEW_SECONDS) {
    return { ok: false, error: 'Webhook timestamp expired or out of 300s replay window' };
  }

  const expectedHex = await computeHmacSha256Hex(`${timestampHeader}.${rawBody}`, secret);
  if (!timingSafeEqualStr(expectedHex, signatureHeader.trim().toLowerCase())) {
    return { ok: false, error: 'Invalid HMAC-SHA256 signature' };
  }

  return { ok: true };
}
