import type { Database } from 'better-sqlite3';

export type McpKind =
  'meal' | 'drink' | 'dose' | 'weight' | 'recipe' | 'fridge';

/** Remembers the assistant's request key with the entry it made (ADR-0062 §4); inside the entry's transaction. */
export const markMcpWrite = (
  db: Database,
  userId: number,
  key: string,
  kind: McpKind,
  ref: string,
  rev: number,
) =>
  db
    .prepare(
      'INSERT INTO mcp_writes (user_id, key, kind, ref, rev, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    )
    .run(userId, key, kind, ref, rev, Date.now());

/**
 * Still the assistant's entry (ADR-0062 §4): its newest `mcp_writes` row holds the entry's current
 * revision. Any edit in the app moves the revision, and the entry becomes the user's.
 */
export const isOwnEntry = (
  db: Database,
  userId: number,
  kind: McpKind,
  ref: string,
  rev: number,
) =>
  db
    .prepare(
      'SELECT rev FROM mcp_writes WHERE user_id = ? AND kind = ? AND ref = ? ORDER BY created_at DESC, rowid DESC LIMIT 1',
    )
    .pluck()
    .get(userId, kind, ref) === rev;

/** The assistant edited its own entry: it stays its own at the new revision. */
export const markMcpEdit = (
  db: Database,
  userId: number,
  kind: McpKind,
  ref: string,
  rev: number,
) =>
  db
    .prepare(
      'UPDATE mcp_writes SET rev = ? WHERE user_id = ? AND kind = ? AND ref = ?',
    )
    .run(rev, userId, kind, ref);
