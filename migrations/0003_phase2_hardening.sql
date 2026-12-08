PRAGMA foreign_keys = ON;

-- Bổ sung khóa trần khi kích hoạt lại thiết bị bảo dưỡng, kênh YouTube (<=20) & Game Radar (<=40)
CREATE TRIGGER IF NOT EXISTS trg_enforce_maintenance_limit_update
BEFORE UPDATE OF status ON maintenance_assets
WHEN NEW.status = 'active' AND OLD.status != 'active'
  AND (SELECT COUNT(*) FROM maintenance_assets WHERE status = 'active') >= 25
BEGIN
  SELECT RAISE(ABORT, 'MAINTENANCE_LIMIT_EXCEEDED: Tối đa 25 thiết bị cốt lõi');
END;

CREATE TRIGGER IF NOT EXISTS trg_enforce_game_watchlist_limit_insert
BEFORE INSERT ON game_watchlist
WHEN NEW.status = 'watching'
  AND (SELECT COUNT(*) FROM game_watchlist WHERE status = 'watching' AND id != NEW.id) >= 40
BEGIN
  SELECT RAISE(ABORT, 'GAME_WATCHLIST_LIMIT_EXCEEDED: Tối đa 40 game trong danh sách theo dõi gọn');
END;

CREATE TRIGGER IF NOT EXISTS trg_enforce_youtube_channels_limit_insert
BEFORE INSERT ON youtube_channels
WHEN (SELECT COUNT(*) FROM youtube_channels WHERE id != NEW.id) >= 20
BEGIN
  SELECT RAISE(ABORT, 'YOUTUBE_CHANNEL_LIMIT_EXCEEDED: Tối đa 20 kênh mẫu RSS');
END;
