-- Splitting a dish (ADR-0073 §2).
-- Grams of the dish given away: still taken from its ready dish; NULL — none.
ALTER TABLE meal_items ADD COLUMN given_g REAL;
-- 1 — the entry is a part of what is on the photo.
ALTER TABLE meals ADD COLUMN split INTEGER NOT NULL DEFAULT 0;
