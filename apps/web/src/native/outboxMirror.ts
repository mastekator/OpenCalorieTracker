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

// The plugin may never answer (Android stops its engine with the app); the app must not wait for it.
const TIMEOUT_MS = 5_000;
// Saving a change waits for this one.
const COLLECT_TIMEOUT_MS = 2_000;

type MirroredOp = {
  seq: number;
  kind: Op['kind'];
  clientId: string;
  method: string;
  path: string;
  body?: unknown;
  /** The request as mirrored: a later edit goes into the same op (`reconcile`). Text: the bridge changes objects. */
  request: string;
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

/** Keeps the runner's copy of the queue current while the user's database is open. */
export function startMirror(db: Db) {
  let stopped = false;
  let running = false;
  let again = false;
  let mirrored = '';
  let sentPhotos = new Set<number>();

  async function mirror() {
    const { ops, photos } = await mirrorOf(db);
    const queue = {
      user: db.name,
      ops,
      // The session is there only while something is unsent.
      ...(ops.length > 0 && {
        server: serverUrl(),
        token: sessionToken(),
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

  // Coming back is marked by collectSent.
  const onHidden = () => {
    if (document.visibilityState === 'hidden')
      void dispatch('active').catch(() => {});
  };
  document.addEventListener('visibilitychange', onHidden);
  const unlisten = onChange(() => void run());
  void run();
  return () => {
    stopped = true;
    unlisten();
    document.removeEventListener('visibilitychange', onHidden);
  };
}

/** What the runner sent from this database's queue; it also holds the runner back while the app is open. */
export async function collectSent(user: string): Promise<SentOp[]> {
  const { sent } = await within(
    COLLECT_TIMEOUT_MS,
    dispatch<{ sent: string }>('collect', { user }),
  );
  return JSON.parse(sent);
}

/** These are out of the app's queue. */
export const forgetSent = (seqs: number[]) => dispatch('forget', { seqs });

/** Sign-out: the queue, its photos and the session leave the runner's storage. */
export const clearMirror = () => dispatch('clear');
