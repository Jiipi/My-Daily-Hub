PRAGMA foreign_keys = ON;

-- 1. Kho Làm Nguội Mua Sắm Phân Tầng (48h / 7d / 30d / 60d + Bộ đếm Tiền Đã Giữ Lại)
CREATE TABLE IF NOT EXISTS cooling_vault_items (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('clothing', 'figure_hobby', 'tech', 'game')),
  price_vnd INTEGER NOT NULL CHECK (price_vnd >= 0),
  source_url TEXT,
  is_planned_need INTEGER NOT NULL DEFAULT 0 CHECK (is_planned_need IN (0, 1)),
  cooling_days INTEGER NOT NULL DEFAULT 30,
  unlock_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'cooling' CHECK (status IN ('cooling', 'ready_to_decide', 'dropped_saved', 'purchased')),
  notes TEXT,
  resolved_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_cooling_status_unlock ON cooling_vault_items(status, unlock_at);

-- 2. Nhắc Bảo Dưỡng & Vật Tư Tiêu Hao (Khóa cứng tối đa 25 thiết bị cốt lõi)
CREATE TABLE IF NOT EXISTS maintenance_assets (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('hvac_air', 'motorbike_car', 'tech', 'home')),
  interval_days INTEGER NOT NULL CHECK (interval_days BETWEEN 7 AND 1095),
  last_serviced_date_vn TEXT NOT NULL,
  next_due_date_vn TEXT NOT NULL,
  warranty_until_date_vn TEXT,
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_maintenance_due ON maintenance_assets(status, next_due_date_vn);

CREATE TRIGGER IF NOT EXISTS trg_enforce_maintenance_limit_insert
BEFORE INSERT ON maintenance_assets
WHEN NEW.status = 'active'
  AND (SELECT COUNT(*) FROM maintenance_assets WHERE status = 'active' AND id != NEW.id) >= 25
BEGIN
  SELECT RAISE(ABORT, 'MAINTENANCE_LIMIT_EXCEEDED: Tối đa 25 thiết bị cốt lõi để tránh biến thành kiểm kê nhà cửa');
END;

-- 3. Radar Săn Đáy Giá Game VND (Steam VN cc=vn + IsThereAnyDeal API v3)
CREATE TABLE IF NOT EXISTS game_watchlist (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  steam_appid TEXT,
  itad_uuid TEXT,
  target_discount_pct INTEGER NOT NULL DEFAULT 50 CHECK (target_discount_pct BETWEEN 10 AND 95),
  current_price_vnd INTEGER,
  regular_price_vnd INTEGER,
  discount_pct INTEGER NOT NULL DEFAULT 0,
  historical_low_vnd INTEGER,
  is_historical_low INTEGER NOT NULL DEFAULT 0 CHECK (is_historical_low IN (0, 1)),
  store_url TEXT,
  last_checked_at TEXT,
  status TEXT NOT NULL DEFAULT 'watching' CHECK (status IN ('watching', 'purchased', 'dropped')),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_game_watchlist_status ON game_watchlist(status, is_historical_low);

-- 4. Bộ Khai Thác Nỗi Đau & Hook YouTube (RSS 0 Quota + Bình luận câu hỏi + Phân tích Agentic)
CREATE TABLE IF NOT EXISTS youtube_channels (
  id TEXT PRIMARY KEY,
  channel_id TEXT NOT NULL UNIQUE,
  channel_title TEXT NOT NULL,
  niche_tag TEXT NOT NULL DEFAULT 'general',
  etag TEXT,
  last_synced_at TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS youtube_pain_signals (
  id TEXT PRIMARY KEY,
  video_id TEXT NOT NULL,
  video_title TEXT NOT NULL,
  video_url TEXT NOT NULL,
  channel_title TEXT NOT NULL,
  published_at TEXT NOT NULL,
  pain_question TEXT,
  hook_analysis_json TEXT CHECK (hook_analysis_json IS NULL OR json_valid(hook_analysis_json)),
  created_at TEXT NOT NULL,
  UNIQUE (video_id)
);

-- 5. Cầu Nối Đời Sống -> Nội Dung (Life-to-Content Bridge: 3 Hooks 3s + Dàn ý 3 ý chính)
CREATE TABLE IF NOT EXISTS content_bridge_ideas (
  id TEXT PRIMARY KEY,
  date_vn TEXT NOT NULL,
  source_type TEXT NOT NULL CHECK (source_type IN ('outfit', 'mit', 'game', 'cooling_item', 'maintenance', 'youtube_signal', 'custom')),
  source_ref_id TEXT,
  source_summary TEXT NOT NULL,
  pillar TEXT NOT NULL,
  hooks_json TEXT NOT NULL CHECK (json_valid(hooks_json)),
  outline_json TEXT NOT NULL CHECK (json_valid(outline_json)),
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'copied_to_studio', 'archived')),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_content_ideas_date ON content_bridge_ideas(date_vn, created_at DESC);
