import { BackgroundRunner } from '@capacitor/background-runner';
import { API_VERSION } from '@oct/shared';
import { onChange } from '../data/changes';
import type { Db, Op } from '../data/db';
import { markSent, queuedPhoto, requestKey, requestOf } from '../data/outbox';
import { serverUrl, sessionToken } from './server';

/**
 * The app's side of the background runner (apps/mobile/runner/outbox.js, ADR-0048 §5): the runner
 * has no IndexedDB, so the unsent queue is mirrored to its own storage.
 * Import it only behind `import.meta.env.MODE === 'native'`.
 */
const LABEL = 'io.github.mastekator.opencalorietracker.outbox';

// shortcut: photos go to the runner as base64, 8 MB in all, the rest waits for the app to open;
// files and a native background upload if photos get stuck (ADR-0048 §5).
export const MAX_PHOTOS_BASE64 = 8 * 1024 * 1024;

// The plugin may never answer (a runner's reply can get lost); the app must not wait for it.
const TIMEOUT_MS = 5_000;
// Saving a change waits for this one.
const COLLECT_TIMEOUT_MS = 2_000;
// How often an open app tells the runner so.
export const ACTIVE_EVERY_MS = 60_000;

type MirroredOp = {
  seq: number;
  kind: Op['kind'];
  clientId: string;
  method: string;
  path: string;
  body?: unknown;
  /** The request as mirrored: a later edit goes into the same op (`reconcile`). Text: the bridge changes objects. */
  request: string;
  /** Whose answer has the photo of a drink entry (ADR-0091 §4). */
  photoKey?: string;
  /** The photo's MIME type; its base64 is kept apart from the queue. */
  type?: string;
};

/** One op the runner sent, with the server's answer (null for 204). */
export type SentOp = Pick<
  MirroredOp,
  'seq' | 'kind' | 'clientId' | 'request'
> & {
  answer: unknown;
};

function within<T>(ms: number, call: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error('background runner: no answer')),
      ms,
    );
  });
  return Promise.race([call, timeout]).finally(() => clearTimeout(timer));
}

// One call at a time, in order: a mirror must not land after the sign-out's clear.
let last: Promise<unknown> = Promise.resolve();
function dispatch<T = void>(event: string, details: object = {}): Promise<T> {
  const run = last.then(() =>
    within(
      TIMEOUT_MS,
      BackgroundRunner.dispatchEvent<T>({ label: LABEL, event, details }),
    ),
  );
  last = run.catch(() => {});
  return run;
}

/** What goes to the runner: the ops the app itself would send now, up to the first photo over the limit. */
export async function mirrorOf(db: Db) {
  const ops: MirroredOp[] = [];
  const photos = new Map<number, Blob>();
  let size = 0;
  for (const queued of await db.getAll('outbox')) {
    if (queued.error || queued.conflict) continue;
    // The runner may send it at any moment: an edit must not go into the body of a create from now on.
    const op = await markSent(db, queued);
    if (!op) continue;
    const mirrored: MirroredOp = {
      seq: op.seq!,
      kind: op.kind,
      clientId: op.clientId,
      ...requestOf(op),
      request: requestKey(op),
      ...(op.kind === 'createDrinkEntry' &&
        op.photoKey && { photoKey: op.photoKey }),
    };
    if (op.kind === 'uploadPhoto') {
      const photo = await queuedPhoto(db, op.clientId);
      // The order matters: nothing overtakes a photo that does not fit.
      if (!photo) break;
      size += Math.ceil(photo.size / 3) * 4;
      if (size > MAX_PHOTOS_BASE64) break;
      mirrored.type = photo.type || 'image/jpeg';
      photos.set(mirrored.seq, photo);
    }
    ops.push(mirrored);
  }
  return { ops, photos };
}

const base64 = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () =>
      resolve((reader.result as string).replace(/^[^,]*,/, ''));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });

// What the runner holds now; a clear empties it, so the next mirror goes in full.
let mirrored = '';
let sentPhotos = new Set<number>();

/** Keeps the runner's copy of the queue current while the user's database is open. */
export function startMirror(db: Db) {
  let stopped = false;
  let running = false;
  let again = false;
  mirrored = '';
  sentPhotos = new Set();

  async function mirror() {
    const { ops, photos } = await mirrorOf(db);
    const queue = {
      user: db.name,
      ops,
      // Only while something is unsent and signed in. The token itself the runner reads from the secure storage.
      ...(ops.length > 0 &&
        sessionToken() && {
          server: serverUrl(),
          apiVersion: String(API_VERSION),
        }),
    };
    const key = JSON.stringify(queue);
    if (key === mirrored) return;
    const fresh = [];
    for (const [seq, blob] of photos)
      if (!sentPhotos.has(seq)) fresh.push({ seq, data: await base64(blob) });
    if (stopped) return;
    await dispatch('mirror', { queue, photos: fresh });
    mirrored = key;
    sentPhotos = new Set(photos.keys());
  }

  async function run() {
    if (running) {
      again = true;
      return;
    }
    running = true;
    do {
      again = false;
      // A failed one goes again with the next change; the app sends the queue itself anyway.
      await mirror().catch(() => {});
    } while (again && !stopped);
    running = false;
  }

  // The runner holds back for 5 minutes after the last mark (ACTIVE_MS), so an app left open
  // marks itself every minute: else both could send the same edit and one gets a false conflict.
  const markActive = () => void dispatch('active').catch(() => {});
  let timer: ReturnType<typeof setInterval> | undefined;
  const onVisibility = () => {
    markActive();
    clearInterval(timer);
    timer =
      document.visibilityState === 'visible'
        ? setInterval(markActive, ACTIVE_EVERY_MS)
        : undefined;
  };
  document.addEventListener('visibilitychange', onVisibility);
  if (document.visibilityState === 'visible')
    timer = setInterval(markActive, ACTIVE_EVERY_MS);
  const unlisten = onChange(() => void run());
  void run();
  return () => {
    stopped = true;
    unlisten();
    clearInterval(timer);
    document.removeEventListener('visibilitychange', onVisibility);
  };
}

/**
 * What the runner sent from this database's queue, and whether it is sending an op right now;
 * it also holds the runner back while the app is open.
 */
export async function collectSent(
  user: string,
): Promise<{ sent: SentOp[]; inflight: boolean }> {
  const { sent, inflight } = await within(
    COLLECT_TIMEOUT_MS,
    dispatch<{ sent: string; inflight?: boolean }>('collect', { user }),
  );
  return { sent: JSON.parse(sent), inflight: !!inflight };
}

/** These are out of the app's queue. */
export const forgetSent = (seqs: number[]) => dispatch('forget', { seqs });

/** Sign-out: the queue and its photos leave the runner's storage. */
export function clearMirror() {
  mirrored = '';
  sentPhotos = new Set();
  return dispatch('clear');
}
