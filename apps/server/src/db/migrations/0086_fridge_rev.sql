-- Tells an edit made from an old copy of a fridge item (ADR-0075 §4). Not sync_rev: that one grows
-- with everything the owner does, and another person will see this one.
ALTER TABLE users ADD COLUMN fridge_rev INTEGER NOT NULL DEFAULT 0;
ALTER TABLE fridge_items ADD COLUMN fridge_rev INTEGER NOT NULL DEFAULT 0;
