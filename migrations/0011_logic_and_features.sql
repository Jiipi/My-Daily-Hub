-- Migration 0011: Recurring tasks, subtasks checklist, and quantitative daily habits
ALTER TABLE tasks ADD COLUMN recurrence_rule TEXT;
ALTER TABLE tasks ADD COLUMN subtasks_json TEXT NOT NULL DEFAULT '[]';

ALTER TABLE habits ADD COLUMN daily_target INTEGER NOT NULL DEFAULT 1;
ALTER TABLE habits ADD COLUMN unit_label TEXT NOT NULL DEFAULT '';
