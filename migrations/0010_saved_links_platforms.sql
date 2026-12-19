-- Mở rộng ràng buộc CHECK của saved_links lên 9 nền tảng (giữ nguyên dữ liệu và liên kết thể loại)
DROP TABLE IF EXISTS _bak_saved_link_list_items;
CREATE TABLE _bak_saved_link_list_items AS SELECT link_id, list_id FROM saved_link_list_items;
DELETE FROM saved_link_list_items;

DROP TABLE IF EXISTS saved_links_v2;
CREATE TABLE saved_links_v2 (
  id TEXT PRIMARY KEY,
  platform TEXT NOT NULL CHECK (platform IN ('youtube', 'facebook', 'tiktok', 'instagram', 'threads', 'x', 'reddit', 'pinterest', 'other')),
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

INSERT INTO saved_links_v2
  (id, platform, url, canonical_key, external_id, title, title_custom, author_name, note,
   thumbnail_url, thumbnail_file_id, thumbnail_source, is_favorite, meta_status,
   created_at, updated_at, last_opened_at, deleted_at)
SELECT id, platform, url, canonical_key, external_id, title, title_custom, author_name, note,
       thumbnail_url, thumbnail_file_id, thumbnail_source, is_favorite, meta_status,
       created_at, updated_at, last_opened_at, deleted_at
FROM saved_links;

DROP TABLE saved_links;
ALTER TABLE saved_links_v2 RENAME TO saved_links;
CREATE INDEX IF NOT EXISTS idx_saved_links_created ON saved_links(deleted_at, created_at DESC);

INSERT OR IGNORE INTO saved_link_list_items (link_id, list_id)
SELECT link_id, list_id FROM _bak_saved_link_list_items;
DROP TABLE _bak_saved_link_list_items;
