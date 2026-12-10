PRAGMA foreign_keys = ON;

-- Trạm Stream Tiệm Net: cấu hình bộ OBS dựng nhanh & kho Backup OBS cá nhân (.zip)
CREATE TABLE IF NOT EXISTS stream_kit_config (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  config_json TEXT NOT NULL CHECK (json_valid(config_json)),
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS stream_obs_backups (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  platform TEXT NOT NULL CHECK (platform IN ('youtube', 'facebook', 'tiktok', 'all')),
  note TEXT,
  file_id TEXT NOT NULL,
  file_name TEXT NOT NULL,
  size_bytes INTEGER NOT NULL CHECK (size_bytes > 0),
  is_default INTEGER NOT NULL DEFAULT 0 CHECK (is_default IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_stream_obs_backups_created ON stream_obs_backups(is_default DESC, created_at DESC);
