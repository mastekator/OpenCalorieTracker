-- Micros and barcode of a drink entry (ADR-0064 §4): a snapshot of the whole entry, as kcal.
ALTER TABLE drink_entries ADD COLUMN micros TEXT CHECK (micros IS NULL OR json_valid(micros));
ALTER TABLE drink_entries ADD COLUMN barcode TEXT;
-- Micros read from a package label, per 100 g/ml, remembered by barcode (ADR-0064 §3).
CREATE TABLE user_product_micros (
  user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  micros_100 TEXT NOT NULL CHECK (json_valid(micros_100)),
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, code)
);
