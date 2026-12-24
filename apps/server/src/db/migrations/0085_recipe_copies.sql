-- Copies of other people's recipes and answers to repeated requests (ADR-0075 §3, §4).
ALTER TABLE recipes ADD COLUMN copied_from INTEGER REFERENCES recipes (id) ON DELETE SET NULL;
CREATE INDEX recipes_copied_from ON recipes (copied_from);
CREATE TABLE client_ops (
  user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  client_id TEXT NOT NULL, -- made by the client, the same in a repeated request
  result TEXT NOT NULL, -- JSON with ids only, no names
  created_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, client_id)
);
CREATE INDEX client_ops_created_at ON client_ops (created_at);
