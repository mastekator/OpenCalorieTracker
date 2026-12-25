-- 1: the day's active energy was read after the day ended on the phone (ADR-0079 §1).
ALTER TABLE energy_days ADD COLUMN final INTEGER NOT NULL DEFAULT 0;
