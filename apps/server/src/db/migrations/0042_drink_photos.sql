-- Own drinks with a photo, drink recipes and drink row favourites (ADR-0046 §1).
-- SQLite cannot ADD a UNIQUE column: the index keeps one owner per photo (ADR-0008).
ALTER TABLE drinks ADD COLUMN photo_id TEXT;
CREATE UNIQUE INDEX drinks_photo_id ON drinks (photo_id);
ALTER TABLE drinks ADD COLUMN default_ml INTEGER CHECK (default_ml BETWEEN 10 AND 2000); -- NULL = 250
ALTER TABLE recipes ADD COLUMN is_drink INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN favorite_drinks TEXT NOT NULL DEFAULT '[]'; -- JSON: row keys in order
