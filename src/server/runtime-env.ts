import fs from 'node:fs';
import path from 'node:path';
import type { Env } from './env';
import { createSqliteDatabase, type HubDatabase } from './db/sqlite-adapter';

function parseEnvLine(line: string): [string, string] | null {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith('#')) return null;
  const eqIdx = trimmed.indexOf('=');
  if (eqIdx <= 0) return null;
  const key = trimmed.slice(0, eqIdx).trim();
  let value = trimmed.slice(eqIdx + 1).trim();
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    value = value.slice(1, -1);
  }
  return [key, value];
}

export function loadLocalEnvFiles(cwd = process.cwd()): void {
  const candidates = ['.env.local', '.env', '.dev.vars'];
  for (const filename of candidates) {
    const filePath = path.join(cwd, filename);
    if (!fs.existsSync(filePath)) continue;
    const raw = fs.readFileSync(filePath, 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const parsed = parseEnvLine(line);
      if (!parsed) continue;
      const [key, value] = parsed;
      if (process.env[key] === undefined) {
        process.env[key] = value;
      }
    }
  }
}

export function resolveDatabasePath(): string {
  const configured = process.env.DB_PATH?.trim();
  if (configured) return configured;
  return path.resolve(process.cwd(), 'data', 'my-daily-hub.sqlite');
}

export function createRuntimeEnv(): { env: Env; db: HubDatabase & { close(): void }; dbPath: string } {
  const dbPath = resolveDatabasePath();
  const db = createSqliteDatabase(dbPath);
  const env: Env = {
    DB: db,
    APP_ENV: process.env.APP_ENV?.trim() || 'production',
    PUBLIC_ORIGIN: process.env.PUBLIC_ORIGIN?.trim() || 'https://hub.tranngochung.id.vn',
    APP_ACCESS_PIN: process.env.APP_ACCESS_PIN,
    VAULT_MASTER_KEY: process.env.VAULT_MASTER_KEY,
    OWNER_GOOGLE_EMAILS: process.env.OWNER_GOOGLE_EMAILS,
    AUTH_DEV_PASSWORD: process.env.AUTH_DEV_PASSWORD,
    GOOGLE_OAUTH_CLIENT_ID: process.env.GOOGLE_OAUTH_CLIENT_ID,
    GOOGLE_OAUTH_CLIENT_SECRET: process.env.GOOGLE_OAUTH_CLIENT_SECRET,
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
    IMAGEKIT_PRIVATE_KEY: process.env.IMAGEKIT_PRIVATE_KEY,
    IMAGEKIT_URL_ENDPOINT: process.env.IMAGEKIT_URL_ENDPOINT,
    GAS_WEBHOOK_SECRET: process.env.GAS_WEBHOOK_SECRET,
    YOUTUBE_API_KEY: process.env.YOUTUBE_API_KEY,
    ITAD_API_KEY: process.env.ITAD_API_KEY,
    TMDB_API_KEY: process.env.TMDB_API_KEY,
    FASHION_RSS_URLS: process.env.FASHION_RSS_URLS,
    SUPABASE_URL: process.env.SUPABASE_URL,
    SUPABASE_ANON_KEY: process.env.SUPABASE_ANON_KEY
  };
  return { env, db, dbPath };
}
