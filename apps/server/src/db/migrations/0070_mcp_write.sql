-- MCP writes (ADR-0062 §1, §4): the account switch, the assistant's request keys and the meal mark.
ALTER TABLE users ADD COLUMN mcp_write INTEGER NOT NULL DEFAULT 0;
CREATE TABLE mcp_writes (
  user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  key TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('meal', 'drink', 'dose', 'weight', 'recipe', 'fridge')),
  ref TEXT NOT NULL,
  rev INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, key)
);
CREATE INDEX mcp_writes_ref ON mcp_writes (user_id, kind, ref);
ALTER TABLE meals ADD COLUMN by_assistant INTEGER NOT NULL DEFAULT 0;
