-- A cheap fingerprint of a report's period (max rev and count of its meals and weighings) and the
-- "Diary changed" result it was checked with: the hash is recomputed only when it moves (OCT-774).
ALTER TABLE reports ADD COLUMN fingerprint TEXT;
ALTER TABLE reports ADD COLUMN stale INTEGER NOT NULL DEFAULT 0;
