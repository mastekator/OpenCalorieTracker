-- The photo a drink was logged from (ADR-0091 §1). Entries logged from one shot share its id, so the
-- index is not unique; a deleted entry has none. Older entries stay without a photo.
ALTER TABLE drink_entries ADD COLUMN photo_id TEXT;
ALTER TABLE drink_entries ADD COLUMN photo_full INTEGER NOT NULL DEFAULT 0;
CREATE INDEX drink_entries_photo ON drink_entries (photo_id) WHERE photo_id IS NOT NULL;
