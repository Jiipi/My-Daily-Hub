import type { HubDatabase } from './db/sqlite-adapter';

export interface Env {
  DB: HubDatabase;
  APP_ENV?: string;
  PUBLIC_ORIGIN?: string;
  /** Chỉ giữ để giải mã dữ liệu vault enc:v1 cũ khi chuyển đổi sang VAULT_MASTER_KEY; không còn dùng để đăng nhập PIN */
  APP_ACCESS_PIN?: string;
  /** Khoá chủ AES-256-GCM độc lập cho secret-vault (enc:v2) */
  VAULT_MASTER_KEY?: string;
  /** Danh sách Gmail chủ sở hữu được phép đăng nhập (cách nhau bằng dấu phẩy) */
  OWNER_GOOGLE_EMAILS?: string;
  /** Mật khẩu tài khoản dev chỉ dùng trên localhost khi APP_ENV=development */
  AUTH_DEV_PASSWORD?: string;
  GEMINI_API_KEY?: string;
  IMAGEKIT_PRIVATE_KEY?: string;
  IMAGEKIT_URL_ENDPOINT?: string;
  GAS_WEBHOOK_SECRET?: string;
  YOUTUBE_API_KEY?: string;
  ITAD_API_KEY?: string;
  TMDB_API_KEY?: string;
  FASHION_RSS_URLS?: string;
  SUPABASE_URL?: string;
  SUPABASE_ANON_KEY?: string;
  GOOGLE_OAUTH_CLIENT_ID?: string;
  GOOGLE_OAUTH_CLIENT_SECRET?: string;
}

export const DEV_LOCAL_EMAIL = 'dev@nhip.local';
export const DEV_LOCAL_DEFAULT_PASSWORD = 'nhip-dev-password';

export function isLoopbackRequest(requestUrl: string): boolean {
  try {
    const hostname = new URL(requestUrl).hostname.toLowerCase();
    return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]';
  } catch {
    return false;
  }
}

export function isLocalDevRequest(env: Env, requestUrl: string): boolean {
  return env.APP_ENV === 'development' && isLoopbackRequest(requestUrl);
}

export function getOwnerGoogleAllowlist(env: Env): string[] {
  const raw = env.OWNER_GOOGLE_EMAILS?.trim() ?? '';
  if (!raw) return [];
  const unique = new Set<string>();
  for (const part of raw.split(/[\s,;]+/)) {
    const clean = part.trim().toLowerCase();
    if (clean && clean.includes('@')) unique.add(clean);
  }
  return Array.from(unique);
}
