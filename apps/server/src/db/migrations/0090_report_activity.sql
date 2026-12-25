-- "Data in the report": active calories (ADR-0079 §3).
ALTER TABLE users ADD COLUMN report_activity INTEGER NOT NULL DEFAULT 1;
