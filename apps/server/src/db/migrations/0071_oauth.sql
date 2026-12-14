-- OAuth for /mcp (ADR-0063 §2): self-registered clients, one grant per user and client, one-time codes.
CREATE TABLE oauth_clients (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  redirect_uris TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE TABLE oauth_grants (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  client_id TEXT NOT NULL REFERENCES oauth_clients (id) ON DELETE CASCADE,
  scope TEXT NOT NULL CHECK (scope IN ('read', 'write')),
  refresh_hash BLOB UNIQUE,
  -- The refresh token rotated away last; seeing it again revokes the grant.
  prev_refresh_hash BLOB UNIQUE,
  refresh_expires_at INTEGER,
  created_at INTEGER NOT NULL,
  last_used_at INTEGER,
  UNIQUE (user_id, client_id)
);
CREATE INDEX oauth_grants_client ON oauth_grants (client_id);
CREATE TABLE oauth_codes (
  code_hash BLOB PRIMARY KEY,
  grant_id INTEGER NOT NULL REFERENCES oauth_grants (id) ON DELETE CASCADE,
  challenge TEXT NOT NULL,
  redirect_uri TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX oauth_codes_grant ON oauth_codes (grant_id);
ALTER TABLE api_tokens ADD COLUMN grant_id INTEGER REFERENCES oauth_grants (id) ON DELETE CASCADE;
CREATE INDEX api_tokens_grant ON api_tokens (grant_id);
