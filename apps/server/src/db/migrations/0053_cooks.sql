-- Cooks and their write-offs (ADR-0055 §1): no link to ready_dishes, undo is independent.

CREATE TABLE cooks (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  recipe_id INTEGER REFERENCES recipes (id) ON DELETE SET NULL,
  name TEXT NOT NULL, -- snapshot for the history
  times REAL NOT NULL CHECK (times > 0), -- step 1/2
  cooked_at INTEGER NOT NULL,
  undone_at INTEGER
);
CREATE INDEX cooks_user_cooked ON cooks (user_id, cooked_at);

CREATE TABLE cook_writeoffs (
  cook_id INTEGER NOT NULL REFERENCES cooks (id) ON DELETE CASCADE,
  fridge_item_id INTEGER REFERENCES fridge_items (id) ON DELETE SET NULL,
  qty REAL NOT NULL CHECK (qty >= 0) -- actually written off, in the item's unit
);
CREATE INDEX cook_writeoffs_cook_id ON cook_writeoffs (cook_id);
