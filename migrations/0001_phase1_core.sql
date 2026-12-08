PRAGMA foreign_keys = ON;

-- 1. Auth & Rate Limiting ($0 Simple PIN + 180-Day Sliding Cookie)
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  expires_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  user_agent TEXT
);

CREATE TABLE IF NOT EXISTS auth_rate_limits (
  key TEXT PRIMARY KEY,
  count INTEGER NOT NULL DEFAULT 0,
  window_expires_at TEXT NOT NULL
);

-- 2. Tier-1 Personalization: Core Profile DNA (Single row id = 1)
CREATE TABLE IF NOT EXISTS profile_dna (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  climate_prefs_json TEXT NOT NULL CHECK (json_valid(climate_prefs_json)),
  style_dna_json TEXT NOT NULL CHECK (json_valid(style_dna_json)),
  content_dna_json TEXT NOT NULL CHECK (json_valid(content_dna_json)),
  boundaries_json TEXT NOT NULL CHECK (json_valid(boundaries_json)),
  ai_models_json TEXT NOT NULL CHECK (json_valid(ai_models_json)),
  updated_at TEXT NOT NULL
);

-- 3. Hard WIP Guardrail (Max 3 Active Projects) + Daily 1-3 MITs + Weekend Review
CREATE TABLE IF NOT EXISTS projects_wip (
  id TEXT PRIMARY KEY,
  domain TEXT NOT NULL CHECK (domain IN ('work', 'content', 'personal')),
  title TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('active', 'paused', 'completed', 'archived')),
  notes TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TRIGGER IF NOT EXISTS trg_enforce_wip_limit_insert
BEFORE INSERT ON projects_wip
WHEN NEW.status = 'active'
  AND (SELECT COUNT(*) FROM projects_wip WHERE status = 'active' AND id != NEW.id) >= 3
BEGIN
  SELECT RAISE(ABORT, 'WIP_LIMIT_EXCEEDED: Tối đa 3 dự án đang mở cùng lúc');
END;

CREATE TRIGGER IF NOT EXISTS trg_enforce_wip_limit_update
BEFORE UPDATE OF status ON projects_wip
WHEN NEW.status = 'active' AND OLD.status != 'active'
  AND (SELECT COUNT(*) FROM projects_wip WHERE status = 'active') >= 3
BEGIN
  SELECT RAISE(ABORT, 'WIP_LIMIT_EXCEEDED: Tối đa 3 dự án đang mở cùng lúc');
END;

CREATE TABLE IF NOT EXISTS daily_mits (
  id TEXT PRIMARY KEY,
  date_vn TEXT NOT NULL,
  slot INTEGER NOT NULL CHECK (slot IN (1, 2, 3)),
  project_id TEXT REFERENCES projects_wip(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'todo' CHECK (status IN ('todo', 'done', 'skipped')),
  completed_at TEXT,
  UNIQUE (date_vn, slot)
);

CREATE TABLE IF NOT EXISTS weekly_reviews (
  week_vn TEXT PRIMARY KEY,
  worked_well TEXT NOT NULL,
  blocked_by TEXT NOT NULL,
  change_one_thing TEXT NOT NULL,
  energy_level INTEGER NOT NULL CHECK (energy_level BETWEEN 1 AND 5),
  created_at TEXT NOT NULL
);

-- 4. Privacy-Split Calendar Context (private_title NEVER sent to AI Airlock)
CREATE TABLE IF NOT EXISTS calendar_day_context (
  id TEXT PRIMARY KEY,
  date_vn TEXT NOT NULL,
  event_uid TEXT NOT NULL,
  time_slot TEXT NOT NULL,
  private_title TEXT,
  sanitized_category TEXT NOT NULL,
  location_mode TEXT NOT NULL CHECK (location_mode IN ('indoor', 'outdoor', 'transit')),
  formality TEXT NOT NULL CHECK (formality IN ('casual', 'smart_casual', 'formal', 'sporty')),
  synced_at TEXT NOT NULL,
  UNIQUE (date_vn, event_uid)
);
CREATE INDEX IF NOT EXISTS idx_calendar_date_vn ON calendar_day_context(date_vn);

-- 5. Da Nang Wardrobe & Time-Derived Laundry Cooldown
CREATE TABLE IF NOT EXISTS wardrobe_items (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('top', 'bottom', 'outerwear', 'shoes', 'onepiece', 'accessory')),
  image_url TEXT NOT NULL,
  image_file_id TEXT NOT NULL,
  bg_removed INTEGER NOT NULL DEFAULT 1 CHECK (bg_removed IN (0, 1)),
  color_primary TEXT NOT NULL,
  material TEXT NOT NULL,
  warmth_level INTEGER NOT NULL CHECK (warmth_level BETWEEN 1 AND 5),
  water_safe INTEGER NOT NULL DEFAULT 0 CHECK (water_safe IN (0, 1)),
  hem_clearance TEXT NOT NULL DEFAULT 'normal' CHECK (hem_clearance IN ('high', 'normal', 'floor_drag')),
  formality INTEGER NOT NULL CHECK (formality BETWEEN 1 AND 5),
  climate_modes_json TEXT NOT NULL CHECK (json_valid(climate_modes_json)),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
  wash_until_date_vn TEXT,
  wear_count INTEGER NOT NULL DEFAULT 0,
  last_worn_date_vn TEXT,
  price_tier TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_wardrobe_clean_lookup ON wardrobe_items(status, category, wash_until_date_vn);

CREATE TABLE IF NOT EXISTS outfit_wear_logs (
  id TEXT PRIMARY KEY,
  date_vn TEXT NOT NULL,
  climate_mode TEXT NOT NULL,
  item_ids_json TEXT NOT NULL CHECK (json_valid(item_ids_json)),
  source TEXT NOT NULL CHECK (source IN ('ai_pick', 'deterministic_fallback', 'manual')),
  created_at TEXT NOT NULL
);

-- 6. Local-First Media Blob Storage (Used when IMAGEKIT_PRIVATE_KEY is empty)
CREATE TABLE IF NOT EXISTS local_media_blobs (
  file_id TEXT PRIMARY KEY,
  mime_type TEXT NOT NULL,
  data BLOB NOT NULL,
  created_at TEXT NOT NULL
);

-- 7. Pre-Generated Morning Briefing, Simulation Overrides & Cron Observability
CREATE TABLE IF NOT EXISTS daily_briefings (
  date_vn TEXT PRIMARY KEY,
  status TEXT NOT NULL CHECK (status IN ('ready', 'degraded_no_ai', 'stale', 'generating')),
  climate_mode TEXT NOT NULL,
  weather_json TEXT NOT NULL CHECK (json_valid(weather_json)),
  calendar_hash TEXT NOT NULL,
  outfit_picks_json TEXT NOT NULL CHECK (json_valid(outfit_picks_json)),
  briefing_note_json TEXT NOT NULL CHECK (json_valid(briefing_note_json)),
  conditional_cards_json TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(conditional_cards_json)),
  locked_until TEXT,
  generated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS system_job_runs (
  job_name TEXT PRIMARY KEY,
  last_run_at TEXT NOT NULL,
  last_ok_at TEXT,
  last_status TEXT NOT NULL,
  duration_ms INTEGER,
  error_msg TEXT
);

CREATE TABLE IF NOT EXISTS app_settings_kv (
  key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL CHECK (json_valid(value_json)),
  updated_at TEXT NOT NULL
);

-- 8. Tier-3 Personalization: 1-Tap Feedback & Learned Rules
CREATE TABLE IF NOT EXISTS ai_feedback_events (
  id TEXT PRIMARY KEY,
  domain TEXT NOT NULL CHECK (domain IN ('outfit', 'content', 'entertainment', 'briefing')),
  target_ref_id TEXT,
  vote INTEGER NOT NULL CHECK (vote IN (1, -1)),
  reason_tag TEXT,
  context_json TEXT NOT NULL CHECK (json_valid(context_json)),
  distilled_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_feedback_undistilled ON ai_feedback_events(distilled_at, domain);

CREATE TABLE IF NOT EXISTS learned_rules (
  id TEXT PRIMARY KEY,
  domain TEXT NOT NULL CHECK (domain IN ('outfit', 'content', 'entertainment', 'general')),
  rule_text TEXT NOT NULL CHECK (length(rule_text) <= 240),
  weight REAL NOT NULL DEFAULT 1.0 CHECK (weight BETWEEN 0.0 AND 1.0),
  pinned_by_user INTEGER NOT NULL DEFAULT 0 CHECK (pinned_by_user IN (0, 1)),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  last_confirmed_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
