-- 0009_genshin_and_gdrive.sql
-- Tích hợp Genshin Impact (HoYoLAB Battle Chronicle: Nhựa nguyên chất, Ủy thác, Nhân vật)
-- & Quản lý đa tài khoản Google Drive (OAuth2 drive.metadata.readonly: GB quota, cây thư mục, file nặng)

CREATE TABLE IF NOT EXISTS genshin_accounts (
  id TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  game_uid TEXT NOT NULL,
  region TEXT NOT NULL,
  region_name TEXT NOT NULL DEFAULT '',
  nickname TEXT NOT NULL DEFAULT '',
  level INTEGER NOT NULL DEFAULT 1,
  cookie_cipher TEXT NOT NULL,
  cookie_hint TEXT NOT NULL DEFAULT '',
  daily_note_json TEXT CHECK (daily_note_json IS NULL OR json_valid(daily_note_json)),
  stats_json TEXT CHECK (stats_json IS NULL OR json_valid(stats_json)),
  characters_json TEXT CHECK (characters_json IS NULL OR json_valid(characters_json)),
  sync_status TEXT NOT NULL DEFAULT 'ok' CHECK (sync_status IN ('ok', 'cookie_expired', 'verification_required', 'private_chronicle', 'error')),
  sync_message TEXT,
  last_synced_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (game_uid, region)
);

CREATE INDEX IF NOT EXISTS idx_genshin_accounts_created ON genshin_accounts(created_at ASC);

CREATE TABLE IF NOT EXISTS gdrive_accounts (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL DEFAULT '',
  avatar_url TEXT,
  label TEXT,
  refresh_token_cipher TEXT NOT NULL,
  access_token_cipher TEXT,
  token_expires_at TEXT,
  quota_limit_bytes INTEGER,
  quota_usage_bytes INTEGER NOT NULL DEFAULT 0,
  quota_drive_bytes INTEGER NOT NULL DEFAULT 0,
  quota_trash_bytes INTEGER NOT NULL DEFAULT 0,
  sync_status TEXT NOT NULL DEFAULT 'ok' CHECK (sync_status IN ('ok', 'token_expired', 'error')),
  sync_message TEXT,
  last_synced_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_gdrive_accounts_created ON gdrive_accounts(created_at ASC);
