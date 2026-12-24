-- What a user got back when someone else's fridge closed to them (ADR-0075 §7, ADR-0082):
-- JSON { items, dishes } until they dismiss it, NULL: nothing to show.
ALTER TABLE users ADD COLUMN fridge_ended TEXT;
