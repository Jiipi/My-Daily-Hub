PRAGMA foreign_keys = ON;

-- 1. Bộ Chọn Backlog Giải Trí Gọn (Khóa cứng tối đa 20 tựa phim / anime / game)
CREATE TABLE IF NOT EXISTS entertainment_backlog (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  media_type TEXT NOT NULL CHECK (media_type IN ('movie', 'anime', 'game')),
  duration_bucket TEXT NOT NULL CHECK (duration_bucket IN ('30m', '60m', '2h_plus')),
  mood_tag TEXT NOT NULL CHECK (mood_tag IN ('chill', 'engaging')),
  poster_url TEXT,
  external_source TEXT,
  external_id TEXT,
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'completed', 'dropped')),
  completed_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_backlog_picker ON entertainment_backlog(status, duration_bucket, mood_tag);

CREATE TRIGGER IF NOT EXISTS trg_enforce_backlog_limit_insert
BEFORE INSERT ON entertainment_backlog
WHEN NEW.status = 'queued'
  AND (SELECT COUNT(*) FROM entertainment_backlog WHERE status = 'queued' AND id != NEW.id) >= 20
BEGIN
  SELECT RAISE(ABORT, 'BACKLOG_LIMIT_EXCEEDED: Chỉ giữ tối đa 20 tựa giải trí để tránh chứng phân vân buổi tối');
END;

CREATE TRIGGER IF NOT EXISTS trg_enforce_backlog_limit_update
BEFORE UPDATE OF status ON entertainment_backlog
WHEN NEW.status = 'queued' AND OLD.status != 'queued'
  AND (SELECT COUNT(*) FROM entertainment_backlog WHERE status = 'queued') >= 20
BEGIN
  SELECT RAISE(ABORT, 'BACKLOG_LIMIT_EXCEEDED: Chỉ giữ tối đa 20 tựa giải trí đang chờ');
END;

-- 2. Cache Metadata TMDB / AniList (Tuân thủ giới hạn 30 lệnh/phút của AniList GraphQL)
CREATE TABLE IF NOT EXISTS media_lookup_cache (
  cache_key TEXT PRIMARY KEY,
  payload_json TEXT NOT NULL CHECK (json_valid(payload_json)),
  expires_at TEXT NOT NULL
);

-- 3. Điểm Tin Xu Hướng Thời Trang Cuối Tuần & Radar Google Trends VN Theo Ngách
CREATE TABLE IF NOT EXISTS trend_digests (
  id TEXT PRIMARY KEY,
  digest_type TEXT NOT NULL CHECK (digest_type IN ('fashion_weekly', 'google_trends_vn')),
  period_key TEXT NOT NULL,
  items_json TEXT NOT NULL CHECK (json_valid(items_json)),
  created_at TEXT NOT NULL,
  UNIQUE (digest_type, period_key)
);

-- 4. Nhật Ký Phản Hồi 48 Giờ Sau Đăng (CTR, Giữ chân 30s đầu, 1 Bài học ngắn)
CREATE TABLE IF NOT EXISTS content_retro_logs (
  id TEXT PRIMARY KEY,
  idea_id TEXT REFERENCES content_bridge_ideas(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  platform TEXT NOT NULL CHECK (platform IN ('youtube', 'tiktok', 'reels')),
  ctr_pct REAL NOT NULL CHECK (ctr_pct BETWEEN 0 AND 100),
  retention_30s_pct REAL NOT NULL CHECK (retention_30s_pct BETWEEN 0 AND 100),
  lesson_learned TEXT NOT NULL,
  published_date_vn TEXT NOT NULL,
  distilled_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_retro_logs_created ON content_retro_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_retro_logs_undistilled ON content_retro_logs(distilled_at);

-- 5. Khóa cứng tối đa 20 Quy Tắc Học Được đang hoạt động (Tầng 3 Bộ Nhớ AI)
CREATE TRIGGER IF NOT EXISTS trg_enforce_learned_rules_limit_insert
BEFORE INSERT ON learned_rules
WHEN NEW.active = 1
  AND (SELECT COUNT(*) FROM learned_rules WHERE active = 1 AND id != NEW.id) >= 20
BEGIN
  SELECT RAISE(ABORT, 'LEARNED_RULES_LIMIT_EXCEEDED: Tối đa 20 quy tắc cá nhân hóa đang bật để tránh loãng ngữ cảnh AI');
END;

CREATE TRIGGER IF NOT EXISTS trg_enforce_learned_rules_limit_update
BEFORE UPDATE OF active ON learned_rules
WHEN NEW.active = 1 AND OLD.active != 1
  AND (SELECT COUNT(*) FROM learned_rules WHERE active = 1) >= 20
BEGIN
  SELECT RAISE(ABORT, 'LEARNED_RULES_LIMIT_EXCEEDED: Tối đa 20 quy tắc cá nhân hóa đang bật');
END;
