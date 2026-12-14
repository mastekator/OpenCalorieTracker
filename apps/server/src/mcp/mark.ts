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
