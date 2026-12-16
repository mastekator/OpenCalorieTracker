-- Body fat % of the day's weighing (ADR-0065 §1); NULL — not measured.
ALTER TABLE weighings ADD COLUMN body_fat_pct REAL;
-- The CSV import that wrote the weighing (ADR-0065 §3); any write of the user clears it.
ALTER TABLE weighings ADD COLUMN import_id INTEGER REFERENCES imports (id) ON DELETE SET NULL;
-- "Data in the report": body composition goes to the report (ADR-0065 §5); on by default.
ALTER TABLE users ADD COLUMN report_body INTEGER NOT NULL DEFAULT 1;
