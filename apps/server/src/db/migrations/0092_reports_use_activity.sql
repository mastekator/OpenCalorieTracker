-- 1: the stored text was written by a model that got the activity (ADR-0079 §5); MCP hides it without the switch.
ALTER TABLE reports ADD COLUMN use_activity INTEGER NOT NULL DEFAULT 0;
