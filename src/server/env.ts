import type { HubDatabase } from './db/sqlite-adapter';

export interface Env {
  DB: HubDatabase;
  APP_ENV?: string;
  PUBLIC_ORIGIN?: string;
  APP_ACCESS_PIN?: string;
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

export function getEffectiveAccessPin(
  env: Env,
  requestUrl: string
): { pin: string; usingDefaultDevPin: boolean } {
  const configured = env.APP_ACCESS_PIN?.trim();
  if (configured && configured.length >= 4) {
    // Chỉ hiển thị gợi ý PIN 2026 trên localhost khi đang để mặc định 2026 ở chế độ development
    const isDefaultHint = configured === '2026' && isLocalDevRequest(env, requestUrl);
    return { pin: configured, usingDefaultDevPin: isDefaultHint };
  }
  if (!isLocalDevRequest(env, requestUrl)) {
    throw new Error('APP_ACCESS_PIN must be explicitly configured (>= 4 chars) in production');
  }
  return { pin: '2026', usingDefaultDevPin: true };
}
