import { deleteDB } from 'idb';
import type { MeResponse } from '@oct/shared';
import { clearConsents } from './aiConsents';
import { dbName, openUserDb } from './db';
import { pendingCount } from './outbox';
import { NATIVE } from '../native/flag';
import { isSignInUnconfirmed, serverUrl } from '../native/server';
import { THUMBS_CACHE } from './thumbs';

export const LAST_USER_KEY = 'oct.lastUser';

/** `server`: the app's server address (ADR-0048); the PWA has one server, its own origin, and no field. */
export type LastUser = { id: number; email: string; server?: string };

/** The server the user is signed in to: ids repeat across self-hosted servers. */
export const currentServer = () =>
  NATIVE ? (serverUrl() ?? undefined) : undefined;

/**
 * `last` is the user `id` on the current server. A record saved before the server was kept has none
 * and counts as this server's, so an update neither signs anyone out nor asks about a switch.
 */
export const sameUser = (last: LastUser, id: number) =>
  last.id === id && (last.server ?? currentServer()) === currentServer();

export function getLastUser(): LastUser | null {
  try {
    return JSON.parse(localStorage.getItem(LAST_USER_KEY) ?? 'null');
  } catch {
    return null;
  }
}

export function setLastUser({ id, email }: Omit<LastUser, 'server'>) {
  localStorage.setItem(
    LAST_USER_KEY,
    JSON.stringify({ id, email, server: currentServer() }),
  );
}

/**
 * Removes everything of the user from this device: sign-out and user switch (AC-2.7).
 * An open connection closes itself on the delete (`blocking` in openUserDb).
 */
export async function clearLocal(userId: number) {
  await deleteDB(dbName(userId));
  // Inline, not NATIVE from native/flag: Rollup drops a dead dynamic import only when the test is in place.
  if (import.meta.env.MODE === 'native')
    await import('../native/outboxMirror')
      .then((m) => m.clearMirror())
      .catch(() => {});
  // Separately, so a failing mirror does not keep the previous user's reminders (and vice versa).
  if (import.meta.env.MODE === 'native')
    await import('../native/reminders')
      .then((m) => m.cancelReminders())
      .catch(() => {});
  clearConsents(userId);
  if (typeof caches !== 'undefined') await caches.delete(THUMBS_CACHE);
  if (getLastUser()?.id === userId) localStorage.removeItem(LAST_USER_KEY);
}

/** The last user saved on this device, for an offline start (E-8.10); null if none. */
export async function readOfflineUser(): Promise<MeResponse | null> {
  if (isSignInUnconfirmed()) return null;
  const last = getLastUser();
  // Another server's copy is not this server's user, even with the same id.
  if (!last || !sameUser(last, last.id)) return null;
  const db = await openUserDb(last.id);
  try {
    return ((await db.get('kv', 'me')) as MeResponse | undefined) ?? null;
  } finally {
    db.close();
  }
}

/** Unsent changes of a user on this device: «session expired» (3.7) and «another account» (3.8). */
export async function pendingOf(userId: number): Promise<number> {
  const db = await openUserDb(userId);
  try {
    return await pendingCount(db);
  } finally {
    db.close();
  }
}
