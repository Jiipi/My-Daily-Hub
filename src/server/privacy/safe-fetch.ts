import dns from 'node:dns/promises';
import net from 'node:net';

const DEFAULT_TIMEOUT_MS = 3500;
const DEFAULT_MAX_BYTES = 512 * 1024; // 512 KiB

function isPrivateIpv4(ip: string): boolean {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64.0.0/10
  if (a === 169 && b === 254) return true; // Link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 198 && (b === 18 || b === 19)) return true; // Benchmark
  if (a >= 224) return true; // Multicast & reserved
  return false;
}

export function isPrivateOrReservedIp(rawIp: string): boolean {
  const ip = rawIp.trim().toLowerCase().replace(/^\[|\]$/g, '');
  const version = net.isIP(ip);
  if (version === 4) {
    return isPrivateIpv4(ip);
  }
  if (version === 6) {
    if (ip === '::1' || ip === '::') return true;
    if (ip.startsWith('::ffff:')) {
      const mapped = ip.slice('::ffff:'.length);
      if (net.isIP(mapped) === 4) return isPrivateIpv4(mapped);
    }
    if (/^(fc|fd)/i.test(ip)) return true; // Unique local fc00::/7
    if (/^fe[89ab]/i.test(ip)) return true; // Link-local fe80::/10
    if (/^ff/i.test(ip)) return true; // Multicast
    return false;
  }
  return true;
}

export async function assertSafePublicHttpsUrl(rawUrl: string): Promise<string | null> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:') return null;
  if (parsed.username || parsed.password) return null;

  const hostname = parsed.hostname.toLowerCase().replace(/\.$/, '');
  if (
    !hostname ||
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal')
  ) {
    return null;
  }

  const strippedHost = hostname.replace(/^\[|\]$/g, '');
  if (net.isIP(strippedHost) !== 0) {
    return isPrivateOrReservedIp(strippedHost) ? null : parsed.toString();
  }

  try {
    const records = await dns.lookup(hostname, { all: true });
    if (records.length === 0) return null;
    for (const rec of records) {
      if (isPrivateOrReservedIp(rec.address)) {
        return null;
      }
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

async function readResponseTextCapped(res: Response, maxBytes: number): Promise<string> {
  const contentLen = Number(res.headers.get('content-length') ?? '');
  if (Number.isFinite(contentLen) && contentLen > maxBytes) {
    throw new Error('RESPONSE_TOO_LARGE');
  }

  if (!res.body) {
    const text = await res.text();
    if (Buffer.byteLength(text, 'utf8') > maxBytes) {
      throw new Error('RESPONSE_TOO_LARGE');
    }
    return text;
  }

  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        throw new Error('RESPONSE_TOO_LARGE');
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const combined = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder('utf-8', { fatal: false }).decode(combined);
}

export async function fetchTextWithLimits(
  url: string,
  init: RequestInit = {},
  options: { timeoutMs?: number; maxBytes?: number } = {}
): Promise<{
  ok: boolean;
  status: number;
  contentType: string;
  headers: Headers;
  text: string;
}> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxBytes = options.maxBytes ?? DEFAULT_MAX_BYTES;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(url, {
      ...init,
      redirect: 'error',
      signal: controller.signal
    });
    const contentType = (res.headers.get('content-type') ?? '').toLowerCase();
    const text = res.ok ? await readResponseTextCapped(res, maxBytes) : '';
    return {
      ok: res.ok,
      status: res.status,
      contentType,
      headers: res.headers,
      text
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchJsonWithLimits<T = unknown>(
  url: string,
  init: RequestInit = {},
  options: { timeoutMs?: number; maxBytes?: number } = {}
): Promise<{
  ok: boolean;
  status: number;
  headers: Headers;
  data: T | null;
}> {
  const res = await fetchTextWithLimits(url, init, options);
  if (!res.ok || !res.text) {
    return { ok: res.ok, status: res.status, headers: res.headers, data: null };
  }
  try {
    return {
      ok: true,
      status: res.status,
      headers: res.headers,
      data: JSON.parse(res.text) as T
    };
  } catch {
    return { ok: false, status: res.status, headers: res.headers, data: null };
  }
}
