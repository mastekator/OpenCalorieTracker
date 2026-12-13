-- Barcode read from a supplement's label photo or typed; normalized GTIN, NULL = none.
ALTER TABLE supplements ADD COLUMN barcode TEXT;
