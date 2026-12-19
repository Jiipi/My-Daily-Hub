import type { ProfileDna } from '../../shared/types';
import type { HubDatabase } from './sqlite-adapter';
import { getVnDateParts } from '../../shared/date-vn';
import {
  DANANG_STARTER_CLOSET,
  STARTER_PHOTO_VERSION,
  starterPhotoFileId,
  starterPhotoUrl
} from '../domain/danang-outfit';

let schemaInitializedDbs = new WeakSet<HubDatabase>();
let demoCheckedDbs = new WeakSet<HubDatabase>();

export const DEFAULT_PROFILE_DNA: Omit<ProfileDna, 'updatedAt'> = {
  climatePrefs: {
    city: 'danang',
    commuteMode: 'motorbike',
    heatSensitivity: 'high_sweat',
    preferWaterproofOuter: true
  },
  styleDna: {
    archetype: 'minimalist',
    favoriteColors: ['Đen', 'Xanh Navy', 'Trắng Kem', 'Xám Tro', 'Xanh Rêu'],
    neverWear: ['Giày da lộn ngày mưa', 'Quần ống rộng quét đất', 'Áo nỉ dày mùa nóng']
  },
  contentDna: {
    mainPlatform: 'youtube',
    pillars: [
      'Đời sống & Công việc thực tế tại Đà Nẵng',
      'Đồ công nghệ & Tối ưu góc làm việc',
      'Game & Giải trí chọn lọc sau giờ làm'
    ],
    tone: 'Chân thực, ngắn gọn, đi thẳng vào trải nghiệm thật (Document, Don’t Create)'
  },
  boundaries: {
    deepWorkWindow: '08:30 - 11:30',
    coolingTiersVnd: {
      hours48Max: 500_000,
      days7Max: 2_000_000,
      days30Max: 10_000_000
    }
  },
  aiModels: {
    fastModel: 'gemini-3.5-flash-lite',
    deepModel: 'gemini-3.8-flash',
    fallbackModel: 'gemma-4-26b-a4b-it'
  }
};

const SCHEMA_STATEMENTS: string[] = [
  `CREATE TABLE IF NOT EXISTS auth_users (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    display_name TEXT NOT NULL DEFAULT '',
    avatar_url TEXT,
    google_sub TEXT UNIQUE,
    password_hash TEXT,
    role TEXT NOT NULL DEFAULT 'owner' CHECK (role IN ('owner')),
    last_login_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    id TEXT,
    user_id TEXT REFERENCES auth_users(id) ON DELETE CASCADE,
    login_method TEXT NOT NULL DEFAULT 'google',
    ip_hint TEXT NOT NULL DEFAULT '',
    created_at TEXT,
    expires_at TEXT NOT NULL,
    last_seen_at TEXT NOT NULL,
    user_agent TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS auth_rate_limits (
    key TEXT PRIMARY KEY,
    count INTEGER NOT NULL DEFAULT 0,
    window_expires_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS profile_dna (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    climate_prefs_json TEXT NOT NULL CHECK (json_valid(climate_prefs_json)),
    style_dna_json TEXT NOT NULL CHECK (json_valid(style_dna_json)),
    content_dna_json TEXT NOT NULL CHECK (json_valid(content_dna_json)),
    boundaries_json TEXT NOT NULL CHECK (json_valid(boundaries_json)),
    ai_models_json TEXT NOT NULL CHECK (json_valid(ai_models_json)),
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS projects_wip (
    id TEXT PRIMARY KEY,
    domain TEXT NOT NULL CHECK (domain IN ('work', 'content', 'personal')),
    title TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('active', 'paused', 'completed', 'archived')),
    notes TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TRIGGER IF NOT EXISTS trg_enforce_wip_limit_insert
  BEFORE INSERT ON projects_wip
  WHEN NEW.status = 'active'
    AND (SELECT COUNT(*) FROM projects_wip WHERE status = 'active' AND id != NEW.id) >= 3
  BEGIN
    SELECT RAISE(ABORT, 'WIP_LIMIT_EXCEEDED: Tối đa 3 dự án đang mở cùng lúc');
  END`,
  `CREATE TRIGGER IF NOT EXISTS trg_enforce_wip_limit_update
  BEFORE UPDATE OF status ON projects_wip
  WHEN NEW.status = 'active' AND OLD.status != 'active'
    AND (SELECT COUNT(*) FROM projects_wip WHERE status = 'active') >= 3
  BEGIN
    SELECT RAISE(ABORT, 'WIP_LIMIT_EXCEEDED: Tối đa 3 dự án đang mở cùng lúc');
  END`,
  `CREATE TABLE IF NOT EXISTS daily_mits (
    id TEXT PRIMARY KEY,
    date_vn TEXT NOT NULL,
    slot INTEGER NOT NULL CHECK (slot IN (1, 2, 3)),
    project_id TEXT REFERENCES projects_wip(id) ON DELETE SET NULL,
    title TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'todo' CHECK (status IN ('todo', 'done', 'skipped')),
    completed_at TEXT,
    UNIQUE (date_vn, slot)
  )`,
  `CREATE TABLE IF NOT EXISTS weekly_reviews (
    week_vn TEXT PRIMARY KEY,
    worked_well TEXT NOT NULL,
    blocked_by TEXT NOT NULL,
    change_one_thing TEXT NOT NULL,
    energy_level INTEGER NOT NULL CHECK (energy_level BETWEEN 1 AND 5),
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS calendar_day_context (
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
  )`,
  `CREATE INDEX IF NOT EXISTS idx_calendar_date_vn ON calendar_day_context(date_vn)`,
  `CREATE TABLE IF NOT EXISTS wardrobe_items (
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
  )`,
  `CREATE INDEX IF NOT EXISTS idx_wardrobe_clean_lookup ON wardrobe_items(status, category, wash_until_date_vn)`,
  `CREATE TABLE IF NOT EXISTS outfit_wear_logs (
    id TEXT PRIMARY KEY,
    date_vn TEXT NOT NULL,
    climate_mode TEXT NOT NULL,
    item_ids_json TEXT NOT NULL CHECK (json_valid(item_ids_json)),
    source TEXT NOT NULL CHECK (source IN ('ai_pick', 'deterministic_fallback', 'manual')),
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS local_media_blobs (
    file_id TEXT PRIMARY KEY,
    mime_type TEXT NOT NULL,
    data BLOB NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS daily_briefings (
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
  )`,
  `CREATE TABLE IF NOT EXISTS system_job_runs (
    job_name TEXT PRIMARY KEY,
    last_run_at TEXT NOT NULL,
    last_ok_at TEXT,
    last_status TEXT NOT NULL,
    duration_ms INTEGER,
    error_msg TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS app_settings_kv (
    key TEXT PRIMARY KEY,
    value_json TEXT NOT NULL CHECK (json_valid(value_json)),
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS ai_feedback_events (
    id TEXT PRIMARY KEY,
    domain TEXT NOT NULL CHECK (domain IN ('outfit', 'content', 'entertainment', 'briefing')),
    target_ref_id TEXT,
    vote INTEGER NOT NULL CHECK (vote IN (1, -1)),
    reason_tag TEXT,
    context_json TEXT NOT NULL CHECK (json_valid(context_json)),
    distilled_at TEXT,
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_feedback_undistilled ON ai_feedback_events(distilled_at, domain)`,
  `CREATE TABLE IF NOT EXISTS learned_rules (
    id TEXT PRIMARY KEY,
    domain TEXT NOT NULL CHECK (domain IN ('outfit', 'content', 'entertainment', 'general')),
    rule_text TEXT NOT NULL CHECK (length(rule_text) <= 240),
    weight REAL NOT NULL DEFAULT 1.0 CHECK (weight BETWEEN 0.0 AND 1.0),
    pinned_by_user INTEGER NOT NULL DEFAULT 0 CHECK (pinned_by_user IN (0, 1)),
    active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
    last_confirmed_at TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS cooling_vault_items (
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
    credited_to_fund_at TEXT,
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_cooling_status_unlock ON cooling_vault_items(status, unlock_at)`,
  `CREATE TABLE IF NOT EXISTS maintenance_assets (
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
  )`,
  `CREATE INDEX IF NOT EXISTS idx_maintenance_due ON maintenance_assets(status, next_due_date_vn)`,
  `CREATE TRIGGER IF NOT EXISTS trg_enforce_maintenance_limit_insert
  BEFORE INSERT ON maintenance_assets
  WHEN NEW.status = 'active'
    AND (SELECT COUNT(*) FROM maintenance_assets WHERE status = 'active' AND id != NEW.id) >= 25
  BEGIN
    SELECT RAISE(ABORT, 'MAINTENANCE_LIMIT_EXCEEDED: Tối đa 25 thiết bị cốt lõi để tránh biến thành kiểm kê nhà cửa');
  END`,
  `CREATE TRIGGER IF NOT EXISTS trg_enforce_maintenance_limit_update
  BEFORE UPDATE OF status ON maintenance_assets
  WHEN NEW.status = 'active' AND OLD.status != 'active'
    AND (SELECT COUNT(*) FROM maintenance_assets WHERE status = 'active') >= 25
  BEGIN
    SELECT RAISE(ABORT, 'MAINTENANCE_LIMIT_EXCEEDED: Tối đa 25 thiết bị cốt lõi');
  END`,
  `CREATE TABLE IF NOT EXISTS game_watchlist (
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
  )`,
  `CREATE INDEX IF NOT EXISTS idx_game_watchlist_status ON game_watchlist(status, is_historical_low)`,
  `CREATE TRIGGER IF NOT EXISTS trg_enforce_game_watchlist_limit_insert
  BEFORE INSERT ON game_watchlist
  WHEN NEW.status = 'watching'
    AND (SELECT COUNT(*) FROM game_watchlist WHERE status = 'watching' AND id != NEW.id) >= 40
  BEGIN
    SELECT RAISE(ABORT, 'GAME_WATCHLIST_LIMIT_EXCEEDED: Tối đa 40 game trong danh sách theo dõi gọn');
  END`,
  `CREATE TABLE IF NOT EXISTS youtube_channels (
    id TEXT PRIMARY KEY,
    channel_id TEXT NOT NULL UNIQUE,
    channel_title TEXT NOT NULL,
    niche_tag TEXT NOT NULL DEFAULT 'general',
    etag TEXT,
    last_synced_at TEXT,
    created_at TEXT NOT NULL
  )`,
  `CREATE TRIGGER IF NOT EXISTS trg_enforce_youtube_channels_limit_insert
  BEFORE INSERT ON youtube_channels
  WHEN (SELECT COUNT(*) FROM youtube_channels WHERE id != NEW.id) >= 20
  BEGIN
    SELECT RAISE(ABORT, 'YOUTUBE_CHANNEL_LIMIT_EXCEEDED: Tối đa 20 kênh mẫu RSS');
  END`,
  `CREATE TABLE IF NOT EXISTS youtube_pain_signals (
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
  )`,
  `CREATE TABLE IF NOT EXISTS content_bridge_ideas (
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
  )`,
  `CREATE INDEX IF NOT EXISTS idx_content_ideas_date ON content_bridge_ideas(date_vn, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS tracker_backups (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    payload_json TEXT NOT NULL CHECK (json_valid(payload_json)),
    day_count INTEGER NOT NULL DEFAULT 0,
    app_count INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS planner_events (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    notes TEXT NOT NULL DEFAULT '',
    start_at TEXT NOT NULL,
    end_at TEXT NOT NULL,
    all_day INTEGER NOT NULL DEFAULT 0 CHECK(all_day IN (0, 1)),
    color TEXT NOT NULL DEFAULT 'cobalt' CHECK(color IN ('cobalt','sage','amber','terracotta','plum','slate')),
    location_mode TEXT NOT NULL DEFAULT 'indoor' CHECK(location_mode IN ('indoor','outdoor','transit')),
    formality TEXT NOT NULL DEFAULT 'casual' CHECK(formality IN ('casual','smart_casual','formal','sporty')),
    category TEXT NOT NULL DEFAULT 'general' CHECK(category IN ('work_meeting','deep_work','outdoor_errand','social','workout','general')),
    recurrence_days_json TEXT CHECK (recurrence_days_json IS NULL OR json_valid(recurrence_days_json)),
    recurrence_until TEXT,
    recurrence_exdates_json TEXT CHECK (recurrence_exdates_json IS NULL OR json_valid(recurrence_exdates_json)),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_planner_events_range ON planner_events(start_at, end_at)`,
  `CREATE TABLE IF NOT EXISTS tasks (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    notes TEXT NOT NULL DEFAULT '',
    project_id TEXT REFERENCES projects_wip(id) ON DELETE SET NULL,
    due_date_vn TEXT,
    scheduled_start TEXT,
    scheduled_end TEXT,
    priority INTEGER NOT NULL DEFAULT 0 CHECK(priority BETWEEN 0 AND 3),
    status TEXT NOT NULL DEFAULT 'todo' CHECK(status IN ('todo','done','archived')),
    sort_order REAL NOT NULL DEFAULT 0,
    completed_at TEXT,
    recurrence_rule TEXT,
    subtasks_json TEXT NOT NULL DEFAULT '[]',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_tasks_status_due ON tasks(status, due_date_vn)`,
  `CREATE INDEX IF NOT EXISTS idx_tasks_scheduled ON tasks(scheduled_start, scheduled_end)`,
  `CREATE TABLE IF NOT EXISTS focus_sessions (
    id TEXT PRIMARY KEY,
    date_vn TEXT NOT NULL,
    task_id TEXT REFERENCES tasks(id) ON DELETE SET NULL,
    label TEXT NOT NULL,
    duration_min INTEGER NOT NULL CHECK (duration_min BETWEEN 1 AND 480),
    completed_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_focus_sessions_date ON focus_sessions(date_vn)`,
  `CREATE INDEX IF NOT EXISTS idx_focus_sessions_task ON focus_sessions(task_id)`,
  `CREATE TABLE IF NOT EXISTS habits (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    color TEXT NOT NULL DEFAULT 'cobalt' CHECK(color IN ('cobalt','sage','amber','terracotta','plum','slate')),
    target_per_week INTEGER NOT NULL DEFAULT 5 CHECK(target_per_week BETWEEN 1 AND 7),
    daily_target INTEGER NOT NULL DEFAULT 1 CHECK(daily_target BETWEEN 1 AND 100),
    unit_label TEXT NOT NULL DEFAULT '',
    sort_order REAL NOT NULL DEFAULT 0,
    archived_at TEXT,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS habit_logs (
    habit_id TEXT NOT NULL REFERENCES habits(id) ON DELETE CASCADE,
    date_vn TEXT NOT NULL,
    value INTEGER NOT NULL DEFAULT 1,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (habit_id, date_vn)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_habit_logs_date ON habit_logs(date_vn)`,
  `CREATE TABLE IF NOT EXISTS tracker_docs (
    id TEXT PRIMARY KEY,
    data_json TEXT NOT NULL CHECK(json_valid(data_json)),
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS entertainment_backlog (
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
  )`,
  `CREATE INDEX IF NOT EXISTS idx_backlog_picker ON entertainment_backlog(status, duration_bucket, mood_tag)`,
  `CREATE TRIGGER IF NOT EXISTS trg_enforce_backlog_limit_insert
  BEFORE INSERT ON entertainment_backlog
  WHEN NEW.status = 'queued'
    AND (SELECT COUNT(*) FROM entertainment_backlog WHERE status = 'queued' AND id != NEW.id) >= 20
  BEGIN
    SELECT RAISE(ABORT, 'BACKLOG_LIMIT_EXCEEDED: Chỉ giữ tối đa 20 tựa giải trí để tránh chứng phân vân buổi tối');
  END`,
  `CREATE TRIGGER IF NOT EXISTS trg_enforce_backlog_limit_update
  BEFORE UPDATE OF status ON entertainment_backlog
  WHEN NEW.status = 'queued' AND OLD.status != 'queued'
    AND (SELECT COUNT(*) FROM entertainment_backlog WHERE status = 'queued') >= 20
  BEGIN
    SELECT RAISE(ABORT, 'BACKLOG_LIMIT_EXCEEDED: Chỉ giữ tối đa 20 tựa giải trí đang chờ');
  END`,
  `CREATE TABLE IF NOT EXISTS media_lookup_cache (
    cache_key TEXT PRIMARY KEY,
    payload_json TEXT NOT NULL CHECK (json_valid(payload_json)),
    expires_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS trend_digests (
    id TEXT PRIMARY KEY,
    digest_type TEXT NOT NULL CHECK (digest_type IN ('fashion_weekly', 'google_trends_vn')),
    period_key TEXT NOT NULL,
    items_json TEXT NOT NULL CHECK (json_valid(items_json)),
    created_at TEXT NOT NULL,
    UNIQUE (digest_type, period_key)
  )`,
  `CREATE TABLE IF NOT EXISTS content_retro_logs (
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
  )`,
  `CREATE INDEX IF NOT EXISTS idx_retro_logs_created ON content_retro_logs(created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_retro_logs_undistilled ON content_retro_logs(distilled_at)`,
  `CREATE TRIGGER IF NOT EXISTS trg_enforce_learned_rules_limit_insert
  BEFORE INSERT ON learned_rules
  WHEN NEW.active = 1
    AND (SELECT COUNT(*) FROM learned_rules WHERE active = 1 AND id != NEW.id) >= 20
  BEGIN
    SELECT RAISE(ABORT, 'LEARNED_RULES_LIMIT_EXCEEDED: Tối đa 20 quy tắc cá nhân hóa đang bật để tránh loãng ngữ cảnh AI');
  END`,
  `CREATE TRIGGER IF NOT EXISTS trg_enforce_learned_rules_limit_update
  BEFORE UPDATE OF active ON learned_rules
  WHEN NEW.active = 1 AND OLD.active != 1
    AND (SELECT COUNT(*) FROM learned_rules WHERE active = 1) >= 20
  BEGIN
    SELECT RAISE(ABORT, 'LEARNED_RULES_LIMIT_EXCEEDED: Tối đa 20 quy tắc cá nhân hóa đang bật');
  END`,
  // Đã lưu: kho link đa nền tảng (YT / FB / TikTok / IG / Threads / X / Reddit / Pinterest)
  `CREATE TABLE IF NOT EXISTS saved_links (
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
  )`,
  `CREATE INDEX IF NOT EXISTS idx_saved_links_created ON saved_links(deleted_at, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS saved_link_lists (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL UNIQUE COLLATE NOCASE,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS saved_link_list_items (
    link_id TEXT NOT NULL REFERENCES saved_links(id) ON DELETE CASCADE,
    list_id TEXT NOT NULL REFERENCES saved_link_lists(id) ON DELETE CASCADE,
    PRIMARY KEY (link_id, list_id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_saved_link_list_items_list ON saved_link_list_items(list_id)`,
  // Trạm Stream Tiệm Net: cấu hình bộ OBS dựng nhanh & kho Backup OBS cá nhân (.zip)
  `CREATE TABLE IF NOT EXISTS stream_kit_config (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    config_json TEXT NOT NULL CHECK (json_valid(config_json)),
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS stream_obs_backups (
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
  )`,
  `CREATE INDEX IF NOT EXISTS idx_stream_obs_backups_created ON stream_obs_backups(is_default DESC, created_at DESC)`,
  // Tủ Phim Đã Lưu: poster chuẩn, phân loại Khu vực/Quốc gia & Đài truyền hình / Nền tảng phát sóng
  `CREATE TABLE IF NOT EXISTS saved_movies (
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
  )`,
  `CREATE INDEX IF NOT EXISTS idx_saved_movies_list ON saved_movies(deleted_at, region, created_at DESC)`,
  // Genshin Impact (HoYoLAB Battle Chronicle: Nhựa nguyên chất, Ủy thác, Động Ấm, Nhân vật)
  `CREATE TABLE IF NOT EXISTS genshin_accounts (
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
  )`,
  `CREATE INDEX IF NOT EXISTS idx_genshin_accounts_created ON genshin_accounts(created_at ASC)`,
  // Quản lý đa tài khoản Google Drive (OAuth2 drive.metadata.readonly)
  `CREATE TABLE IF NOT EXISTS gdrive_accounts (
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
  )`,
  `CREATE INDEX IF NOT EXISTS idx_gdrive_accounts_created ON gdrive_accounts(created_at ASC)`,
  // Quản lý chi tiết 10 nền tảng Mạng xã hội (/socials)
  `CREATE TABLE IF NOT EXISTS social_accounts (
    id TEXT PRIMARY KEY,
    platform TEXT NOT NULL CHECK (platform IN ('youtube', 'tiktok', 'facebook', 'instagram', 'discord', 'threads', 'linkedin', 'reddit', 'github', 'pinterest')),
    display_name TEXT NOT NULL,
    handle TEXT NOT NULL DEFAULT '',
    profile_url TEXT NOT NULL DEFAULT '',
    studio_url TEXT,
    avatar_url TEXT,
    role TEXT NOT NULL DEFAULT 'primary' CHECK (role IN ('primary', 'secondary', 'page', 'community', 'portfolio')),
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'growing', 'paused', 'archived')),
    bio_note TEXT NOT NULL DEFAULT '',
    posting_cadence_days INTEGER NOT NULL DEFAULT 7,
    monthly_goal_label TEXT,
    monthly_goal_target INTEGER,
    metric_primary INTEGER NOT NULL DEFAULT 0,
    metric_secondary INTEGER NOT NULL DEFAULT 0,
    metric_tertiary INTEGER NOT NULL DEFAULT 0,
    extra_json TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(extra_json)),
    sync_mode TEXT NOT NULL DEFAULT 'manual' CHECK (sync_mode IN ('manual', 'public_api', 'token_api', 'webhook')),
    credential_cipher TEXT,
    credential_hint TEXT,
    last_synced_at TEXT,
    last_sync_error TEXT,
    last_post_at TEXT,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_social_accounts_platform ON social_accounts(platform, sort_order ASC, created_at ASC)`,
  `CREATE TABLE IF NOT EXISTS social_metric_snapshots (
    id TEXT PRIMARY KEY,
    account_id TEXT NOT NULL REFERENCES social_accounts(id) ON DELETE CASCADE,
    date_vn TEXT NOT NULL,
    metric_primary INTEGER NOT NULL DEFAULT 0,
    metric_secondary INTEGER NOT NULL DEFAULT 0,
    metric_tertiary INTEGER NOT NULL DEFAULT 0,
    source TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'sync')),
    note TEXT,
    created_at TEXT NOT NULL,
    UNIQUE (account_id, date_vn)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_social_snapshots_account_date ON social_metric_snapshots(account_id, date_vn DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_social_snapshots_date ON social_metric_snapshots(date_vn DESC)`,
  `CREATE TABLE IF NOT EXISTS social_posts (
    id TEXT PRIMARY KEY,
    campaign_group_id TEXT,
    account_id TEXT REFERENCES social_accounts(id) ON DELETE SET NULL,
    platform TEXT NOT NULL CHECK (platform IN ('youtube', 'tiktok', 'facebook', 'instagram', 'discord', 'threads', 'linkedin', 'reddit', 'github', 'pinterest')),
    title TEXT NOT NULL,
    format TEXT NOT NULL DEFAULT 'post' CHECK (format IN ('video', 'short', 'reel', 'post', 'thread', 'pin', 'repo', 'announcement')),
    status TEXT NOT NULL DEFAULT 'idea' CHECK (status IN ('idea', 'drafting', 'scheduled', 'published', 'archived')),
    scheduled_date_vn TEXT,
    scheduled_time TEXT,
    published_at TEXT,
    post_url TEXT,
    thumbnail_url TEXT,
    caption_draft TEXT NOT NULL DEFAULT '',
    tags_json TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(tags_json)),
    details_json TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(details_json)),
    views INTEGER NOT NULL DEFAULT 0,
    likes INTEGER NOT NULL DEFAULT 0,
    comments INTEGER NOT NULL DEFAULT 0,
    shares INTEGER NOT NULL DEFAULT 0,
    source_idea_id TEXT,
    calendar_event_id TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_social_posts_status_date ON social_posts(status, scheduled_date_vn DESC, created_at DESC)`
];

export async function ensureDatabaseReady(db: HubDatabase, seedDemo = false): Promise<void> {
  const nowIso = new Date().toISOString();

  if (!schemaInitializedDbs.has(db)) {
    await db.batch(SCHEMA_STATEMENTS.map((sql) => db.prepare(sql)));

    const mitColumns = await db
      .prepare(`PRAGMA table_info(daily_mits)`)
      .all<{ name: string }>();
    const hasTaskIdColumn = mitColumns.results.some((col) => col.name === 'task_id');
    if (!hasTaskIdColumn) {
      await db
        .prepare(
          `ALTER TABLE daily_mits ADD COLUMN task_id TEXT REFERENCES tasks(id) ON DELETE SET NULL`
        )
        .run();
    }
    await db
      .prepare(`CREATE INDEX IF NOT EXISTS idx_daily_mits_task_id ON daily_mits(task_id)`)
      .run();

    const retroColumns = await db
      .prepare(`PRAGMA table_info(content_retro_logs)`)
      .all<{ name: string }>();
    const hasRetroDistilledAt = retroColumns.results.some((col) => col.name === 'distilled_at');
    if (!hasRetroDistilledAt) {
      await db.prepare(`ALTER TABLE content_retro_logs ADD COLUMN distilled_at TEXT`).run();
    }
    await db
      .prepare(`CREATE INDEX IF NOT EXISTS idx_retro_logs_undistilled ON content_retro_logs(distilled_at)`)
      .run();

    const coolingColumns = await db
      .prepare(`PRAGMA table_info(cooling_vault_items)`)
      .all<{ name: string }>();
    const hasCoolingCreditedAt = coolingColumns.results.some((col) => col.name === 'credited_to_fund_at');
    if (!hasCoolingCreditedAt) {
      await db.prepare(`ALTER TABLE cooling_vault_items ADD COLUMN credited_to_fund_at TEXT`).run();
    }

    const plannerEventColumns = await db
      .prepare(`PRAGMA table_info(planner_events)`)
      .all<{ name: string }>();
    const plannerEventColSet = new Set(plannerEventColumns.results.map((col) => col.name));
    if (!plannerEventColSet.has('recurrence_days_json')) {
      await db.prepare(`ALTER TABLE planner_events ADD COLUMN recurrence_days_json TEXT`).run();
    }
    if (!plannerEventColSet.has('recurrence_until')) {
      await db.prepare(`ALTER TABLE planner_events ADD COLUMN recurrence_until TEXT`).run();
    }
    if (!plannerEventColSet.has('recurrence_exdates_json')) {
      await db.prepare(`ALTER TABLE planner_events ADD COLUMN recurrence_exdates_json TEXT`).run();
    }

    const sessionColumns = await db
      .prepare(`PRAGMA table_info(sessions)`)
      .all<{ name: string }>();
    const sessionColSet = new Set(sessionColumns.results.map((col) => col.name));
    if (!sessionColSet.has('id')) {
      await db.prepare(`ALTER TABLE sessions ADD COLUMN id TEXT`).run();
    }
    if (!sessionColSet.has('user_id')) {
      await db
        .prepare(`ALTER TABLE sessions ADD COLUMN user_id TEXT REFERENCES auth_users(id) ON DELETE CASCADE`)
        .run();
    }
    if (!sessionColSet.has('login_method')) {
      await db
        .prepare(`ALTER TABLE sessions ADD COLUMN login_method TEXT NOT NULL DEFAULT 'google'`)
        .run();
    }
    if (!sessionColSet.has('ip_hint')) {
      await db
        .prepare(`ALTER TABLE sessions ADD COLUMN ip_hint TEXT NOT NULL DEFAULT ''`)
        .run();
    }
    if (!sessionColSet.has('created_at')) {
      await db.prepare(`ALTER TABLE sessions ADD COLUMN created_at TEXT`).run();
    }
    // Dọn các phiên PIN cũ không gắn user_id khi nâng cấp lên hệ thống Tài khoản
    await db.prepare(`DELETE FROM sessions WHERE user_id IS NULL`).run();

    // Migration 0011: Cột lặp lại + checklist bước con cho tasks, và mục tiêu định lượng cho habits
    const taskColumns = await db.prepare(`PRAGMA table_info(tasks)`).all<{ name: string }>();
    const taskColSet = new Set(taskColumns.results.map((col) => col.name));
    if (!taskColSet.has('recurrence_rule')) {
      await db.prepare(`ALTER TABLE tasks ADD COLUMN recurrence_rule TEXT`).run();
    }
    if (!taskColSet.has('subtasks_json')) {
      await db.prepare(`ALTER TABLE tasks ADD COLUMN subtasks_json TEXT NOT NULL DEFAULT '[]'`).run();
    }

    const habitColumns = await db.prepare(`PRAGMA table_info(habits)`).all<{ name: string }>();
    const habitColSet = new Set(habitColumns.results.map((col) => col.name));
    if (!habitColSet.has('daily_target')) {
      await db.prepare(`ALTER TABLE habits ADD COLUMN daily_target INTEGER NOT NULL DEFAULT 1`).run();
    }
    if (!habitColSet.has('unit_label')) {
      await db.prepare(`ALTER TABLE habits ADD COLUMN unit_label TEXT NOT NULL DEFAULT ''`).run();
    }

    // Migration 0012: Cột details_json (hook, kịch bản, checklist, ghi chú) cho social_posts
    const socialPostColumns = await db.prepare(`PRAGMA table_info(social_posts)`).all<{ name: string }>();
    const socialPostColSet = new Set(socialPostColumns.results.map((col) => col.name));
    if (!socialPostColSet.has('details_json')) {
      await db
        .prepare(`ALTER TABLE social_posts ADD COLUMN details_json TEXT NOT NULL DEFAULT '{}'`)
        .run();
    }

    // Nâng cấp an toàn ràng buộc CHECK của saved_links lên 9 nền tảng (giữ nguyên liên kết thể loại)
    const savedLinksMaster = await db
      .prepare(`SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'saved_links'`)
      .first<{ sql: string }>();
    if (savedLinksMaster?.sql && !savedLinksMaster.sql.includes("'instagram'")) {
      await db.batch([
        db.prepare(`DROP TABLE IF EXISTS _bak_saved_link_list_items`),
        db.prepare(
          `CREATE TABLE _bak_saved_link_list_items AS SELECT link_id, list_id FROM saved_link_list_items`
        ),
        db.prepare(`DELETE FROM saved_link_list_items`),
        db.prepare(`DROP TABLE IF EXISTS saved_links_v2`),
        db.prepare(
          `CREATE TABLE saved_links_v2 (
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
          )`
        ),
        db.prepare(
          `INSERT INTO saved_links_v2
           (id, platform, url, canonical_key, external_id, title, title_custom, author_name, note,
            thumbnail_url, thumbnail_file_id, thumbnail_source, is_favorite, meta_status,
            created_at, updated_at, last_opened_at, deleted_at)
           SELECT id, platform, url, canonical_key, external_id, title, title_custom, author_name, note,
                  thumbnail_url, thumbnail_file_id, thumbnail_source, is_favorite, meta_status,
                  created_at, updated_at, last_opened_at, deleted_at
           FROM saved_links`
        ),
        db.prepare(`DROP TABLE saved_links`),
        db.prepare(`ALTER TABLE saved_links_v2 RENAME TO saved_links`),
        db.prepare(
          `CREATE INDEX IF NOT EXISTS idx_saved_links_created ON saved_links(deleted_at, created_at DESC)`
        ),
        db.prepare(
          `INSERT OR IGNORE INTO saved_link_list_items (link_id, list_id) SELECT link_id, list_id FROM _bak_saved_link_list_items`
        ),
        db.prepare(`DROP TABLE _bak_saved_link_list_items`)
      ]);
    }

    await db
      .prepare(
        `INSERT OR IGNORE INTO profile_dna (
          id, climate_prefs_json, style_dna_json, content_dna_json, boundaries_json, ai_models_json, updated_at
        ) VALUES (1, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        JSON.stringify(DEFAULT_PROFILE_DNA.climatePrefs),
        JSON.stringify(DEFAULT_PROFILE_DNA.styleDna),
        JSON.stringify(DEFAULT_PROFILE_DNA.contentDna),
        JSON.stringify(DEFAULT_PROFILE_DNA.boundaries),
        JSON.stringify(DEFAULT_PROFILE_DNA.aiModels),
        nowIso
      )
      .run();

    // Tự động nâng cấp toàn bộ món mẫu cũ (SVG vẽ tay file-*seed-*) sang ảnh chụp studio thật (/wardrobe-starter/*.webp)
    const legacySeedItems = await db
      .prepare(
        `SELECT id, image_file_id FROM wardrobe_items
         WHERE id LIKE 'seed-%'
           AND (image_file_id LIKE 'file-%seed-%' OR image_file_id LIKE 'starter-%')
           AND image_file_id != ('starter-' || ? || '-' || id)`
      )
      .bind(STARTER_PHOTO_VERSION)
      .all<{ id: string; image_file_id: string }>();

    if (legacySeedItems.results.length > 0) {
      const seedIds = new Set(DANANG_STARTER_CLOSET.map((s) => s.id));
      const upgradeStmts = [];
      for (const row of legacySeedItems.results) {
        if (!seedIds.has(row.id)) continue;
        upgradeStmts.push(
          db
            .prepare(
              `UPDATE wardrobe_items
               SET image_url = ?, image_file_id = ?, bg_removed = 0
               WHERE id = ?`
            )
            .bind(starterPhotoUrl(row.id), starterPhotoFileId(row.id), row.id)
        );
      }
      if (upgradeStmts.length > 0) {
        upgradeStmts.push(
          db.prepare(`DELETE FROM local_media_blobs WHERE file_id LIKE 'file-%seed-%'`),
          db.prepare(`UPDATE daily_briefings SET status = 'stale'`)
        );
        await db.batch(upgradeStmts);
      }
    }

    schemaInitializedDbs.add(db);
  }

  if (seedDemo && !demoCheckedDbs.has(db)) {
    demoCheckedDbs.add(db);
    const [seededFlag, projectCount] = await Promise.all([
      db
        .prepare(`SELECT value_json FROM app_settings_kv WHERE key = 'initial_demo_seeded'`)
        .first<{ value_json: string }>(),
      db
        .prepare(`SELECT COUNT(*) AS cnt FROM projects_wip`)
        .first<{ cnt: number }>()
    ]);

    if (!seededFlag && (projectCount?.cnt ?? 0) === 0) {
      const { dateVn } = getVnDateParts();
      await db.batch([
        db
          .prepare(
            `INSERT OR IGNORE INTO projects_wip (id, domain, title, status, notes, created_at, updated_at)
             VALUES (?, ?, ?, 'active', ?, ?, ?)`
          )
          .bind(
            'proj-work-1',
            'work',
            'Hoàn thiện luồng công việc trọng tâm tháng này',
            'Ưu tiên khung Deep Work 08:30-11:30',
            nowIso,
            nowIso
          ),
        db
          .prepare(
            `INSERT OR IGNORE INTO projects_wip (id, domain, title, status, notes, created_at, updated_at)
             VALUES (?, ?, ?, 'active', ?, ?, ?)`
          )
          .bind(
            'proj-content-1',
            'content',
            'Series vlog góc nhìn công nghệ & đời sống Đà Nẵng',
            'Quay gọn bằng điện thoại, đẩy dàn ý sang Gemini Notebook',
            nowIso,
            nowIso
          ),
        db
          .prepare(
            `INSERT OR IGNORE INTO daily_mits (id, date_vn, slot, project_id, title, status)
             VALUES (?, ?, 1, 'proj-work-1', ?, 'todo')`
          )
          .bind(`mit-${dateVn}-1`, dateVn, 'Tập trung 90 phút giải quyết đầu việc khó nhất buổi sáng'),
        db
          .prepare(
            `INSERT OR IGNORE INTO daily_mits (id, date_vn, slot, project_id, title, status)
             VALUES (?, ?, 2, 'proj-content-1', ?, 'todo')`
          )
          .bind(`mit-${dateVn}-2`, dateVn, 'Ghi nhanh 3 ý mở bài từ trải nghiệm thực tế hôm nay'),
        db
          .prepare(
            `INSERT OR IGNORE INTO calendar_day_context
             (id, date_vn, event_uid, time_slot, private_title, sanitized_category, location_mode, formality, synced_at)
             VALUES (?, ?, 'demo-ev-1', '09:30-10:30', 'Họp đồng bộ dự án tuần', 'work_meeting', 'indoor', 'smart_casual', ?)`
          )
          .bind(`cal-${dateVn}-1`, dateVn, nowIso),
        db
          .prepare(
            `INSERT OR IGNORE INTO calendar_day_context
             (id, date_vn, event_uid, time_slot, private_title, sanitized_category, location_mode, formality, synced_at)
             VALUES (?, ?, 'demo-ev-2', '17:30-18:30', 'Chạy xe ra phố / cà phê chiều', 'outdoor_errand', 'outdoor', 'casual', ?)`
          )
          .bind(`cal-${dateVn}-2`, dateVn, nowIso),
        db
          .prepare(
            `INSERT OR REPLACE INTO app_settings_kv (key, value_json, updated_at) VALUES ('initial_demo_seeded', 'true', ?)`
          )
          .bind(nowIso)
      ]);
    }
  }
}

export function resetSchemaReadyFlagForTests(): void {
  schemaInitializedDbs = new WeakSet<HubDatabase>();
  demoCheckedDbs = new WeakSet<HubDatabase>();
}
