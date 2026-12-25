-- 1: the explanation was written by a model that got the activity (ADR-0079 §7).
ALTER TABLE checkin_explanations ADD COLUMN use_activity INTEGER NOT NULL DEFAULT 0;
