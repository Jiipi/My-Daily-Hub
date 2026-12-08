-- Phase 3: Unified Lộ trình 90 ngày + My Daily Hub backup storage on VPS SQLite
CREATE TABLE IF NOT EXISTS tracker_backups (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  payload_json TEXT NOT NULL CHECK (json_valid(payload_json)),
  day_count INTEGER NOT NULL DEFAULT 0,
  app_count INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);
