-- Weekly check-in answers (ADR-0057 §6): the Monday of the last seen check-in and the target weight kept at.
ALTER TABLE users ADD COLUMN checkin_seen_week TEXT; -- 'YYYY-MM-DD'
ALTER TABLE users ADD COLUMN goal_kept_at_kg REAL;
