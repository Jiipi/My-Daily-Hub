PRAGMA foreign_keys = ON;

-- Tủ Phim Đã Lưu: lưu poster chuẩn, phân loại Khu vực/Quốc gia & Đài truyền hình / Nền tảng phát sóng
CREATE TABLE IF NOT EXISTS saved_movies (
  id TEXT PRIMARY KEY,
  external_source TEXT NOT NULL DEFAULT 'manual',
  external_id TEXT,
  canonical_key TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  original_title TEXT,
  year INTEGER,
  kind TEXT NOT NULL DEFAULT 'series' CHECK (kind IN ('movie', 'series', 'anime')),
  region TEXT NOT NULL DEFAULT 'khac' CHECK (region IN ('han_quoc', 'trung_quoc', 'viet_nam', 'au_my', 'nhat_ban', 'thai_lan', 'khac')),
  network TEXT NOT NULL DEFAULT 'Khác',
  poster_url TEXT,
  poster_file_id TEXT,
  poster_source TEXT NOT NULL DEFAULT 'none' CHECK (poster_source IN ('auto', 'manual', 'none')),
  watch_status TEXT NOT NULL DEFAULT 'want' CHECK (watch_status IN ('want', 'watching', 'watched')),
  is_favorite INTEGER NOT NULL DEFAULT 0 CHECK (is_favorite IN (0, 1)),
  note TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_saved_movies_list ON saved_movies(deleted_at, region, created_at DESC);
