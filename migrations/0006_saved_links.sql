PRAGMA foreign_keys = ON;

-- Đã lưu: kho link YouTube / Facebook / TikTok (ảnh bìa + mở đúng bài)
CREATE TABLE IF NOT EXISTS saved_links (
  id TEXT PRIMARY KEY,
  platform TEXT NOT NULL CHECK (platform IN ('youtube', 'facebook', 'tiktok', 'other')),
  url TEXT NOT NULL,
  canonical_key TEXT NOT NULL UNIQUE,
  external_id TEXT,
  title TEXT NOT NULL,
  title_custom INTEGER NOT NULL DEFAULT 0 CHECK (title_custom IN (0, 1)),
  author_name TEXT,
  note TEXT,
  thumbnail_url TEXT,
  thumbnail_file_id TEXT,
  thumbnail_source TEXT NOT NULL DEFAULT 'none' CHECK (thumbnail_source IN ('auto', 'manual', 'none')),
  is_favorite INTEGER NOT NULL DEFAULT 0 CHECK (is_favorite IN (0, 1)),
  meta_status TEXT NOT NULL DEFAULT 'ok' CHECK (meta_status IN ('ok', 'partial', 'failed')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  last_opened_at TEXT,
  deleted_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_saved_links_created ON saved_links(deleted_at, created_at DESC);

CREATE TABLE IF NOT EXISTS saved_link_lists (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE COLLATE NOCASE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS saved_link_list_items (
  link_id TEXT NOT NULL REFERENCES saved_links(id) ON DELETE CASCADE,
  list_id TEXT NOT NULL REFERENCES saved_link_lists(id) ON DELETE CASCADE,
  PRIMARY KEY (link_id, list_id)
);
CREATE INDEX IF NOT EXISTS idx_saved_link_list_items_list ON saved_link_list_items(list_id);
