-- Migration 0012: Mở rộng chi tiết bài đăng Mạng xã hội (Hook, Kịch bản, Checklist, Ghi chú) & chỉ mục snapshot theo ngày
ALTER TABLE social_posts ADD COLUMN details_json TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(details_json));

CREATE INDEX IF NOT EXISTS idx_social_snapshots_date ON social_metric_snapshots(date_vn DESC);
