-- Micros per 100 g of a cooked batch (ADR-0053), so portions from it keep fiber; null = unknown.
ALTER TABLE ready_dishes ADD COLUMN micros_100 TEXT
  CHECK (micros_100 IS NULL OR json_valid(micros_100));
