/* global addEventListener, CapacitorKV, fetch */
/**
 * Sends the app's unsent changes while it is away (ADR-0048 §5). It runs in background-runner's
 * bare JS engine: no DOM, no IndexedDB, no imports. The app's side is apps/web/src/native/outboxMirror.ts.
 */
const QUEUE = 'oct.outbox.queue'; // the app's unsent queue
const SENT = 'oct.outbox.sent'; // what this runner sent and the app has not taken in yet
const ACTIVE = 'oct.outbox.active'; // when the app was last known to be open
const PHOTO = 'oct.outbox.photo.'; // + seq, base64
const INFLIGHT = 'oct.outbox.inflight'; // { seq, at } of the op this runner is sending
// Read-only: the patched KV reads it from the app's secure storage (Keychain / EncryptedSharedPreferences).
const TOKEN = 'oct.session.token';

// The app sends its queue itself; Android may run this while the app is open.
const ACTIVE_MS = 5 * 60 * 1000;
// A runner the OS kills mid-request leaves its mark behind; after this the app sends the op itself.
const INFLIGHT_MS = 60 * 1000;

const read = (key) => CapacitorKV.get(key)?.value ?? null;
const load = (key) => JSON.parse(read(key) ?? 'null');
const save = (key, value) => CapacitorKV.set(key, JSON.stringify(value));

const dropPhotos = (ops) => {
  for (const o of ops) if (o.type) CapacitorKV.remove(PHOTO + o.seq);
};

/** The op's request; what the server answered to earlier ops of the same meal or drink photo goes in, as in the app. */
function request(op, sent) {
  const before = sent.filter((s) => s.clientId === op.clientId);
  let { path, body } = op;
  if (op.kind === 'createMeal') {
    const photo = before.find((s) => s.kind === 'uploadPhoto');
    if (photo) body = { ...body, photoId: photo.answer.photoId };
  } else if (op.kind === 'createDrinkEntry' && op.photoKey) {
    const photo = sent.find((s) => s.clientId === op.photoKey);
    if (photo) body = { ...body, photoId: photo.answer.photoId };
  } else if (op.kind === 'patchMeal' || op.kind === 'deleteMeal') {
    const meal = before
      .filter((s) => s.kind === 'createMeal' || s.kind === 'patchMeal')
      .at(-1)?.answer;
    if (meal) {
      path = `/api/meals/${meal.id}`;
      if (body) body = { ...body, baseRev: meal.editRev ?? body.baseRev };
    }
  }
  return { path, body };
}

/** One op at a time, in order; the first one that does not go through ends the run. */
async function send() {
  for (;;) {
    const queue = load(QUEUE);
    if (!queue?.server) return;
    const sent = load(SENT) ?? [];
    const op = queue.ops.find((o) => !sent.some((s) => s.seq === o.seq));
    if (!op) return;
    // Signed out: the app clears this queue before the session goes, and nothing is sent without one.
    const token = read(TOKEN);
    if (!token) return;
    // Marked before the check, as collect marks ACTIVE before it reads this: in any order (Android
    // may run this in another context while the app opens), only one side sends the op.
    save(INFLIGHT, { seq: op.seq, at: Date.now() });
    try {
      if (Date.now() - (load(ACTIVE) ?? 0) < ACTIVE_MS) return;
      if (!(await sendOp(queue, op, sent, token))) return;
    } finally {
      // Not if a clear or another run has taken it over meanwhile.
      if (load(INFLIGHT)?.seq === op.seq) CapacitorKV.remove(INFLIGHT);
    }
  }
}

/** True when the server took it and the answer is noted in SENT. */
async function sendOp(queue, op, sent, token) {
  const { path, body } = request(op, sent);
  const headers = {
    Accept: 'application/json',
    Authorization: `Bearer ${token}`,
    'X-Api-Version': queue.apiVersion,
  };
  const init = { method: op.method, headers };
  if (op.type) {
    // This engine's fetch sends text only.
    const photo = read(PHOTO + op.seq);
    if (!photo) return false;
    init.body = photo;
    headers['Content-Type'] = op.type;
    headers['Content-Transfer-Encoding'] = 'base64';
  } else if (body !== undefined) {
    init.body = JSON.stringify(body);
    headers['Content-Type'] = 'application/json';
  }
  const res = await fetch(queue.server + path, init);
  // Refusals and conflicts are the app's to handle: it sends the op again when opened.
  if (res.status < 200 || res.status > 299) return false;
  const answer = res.status === 204 ? null : await res.json();
  // Signed out meanwhile: nothing to remember.
  if (load(QUEUE)?.user !== queue.user) return false;
  const { seq, kind, clientId, request: asked } = op;
  const done = { seq, kind, clientId, request: asked, answer };
  save(SENT, [...(load(SENT) ?? []), done]);
  return true;
}

const on = (event, handle) =>
  addEventListener(event, async (resolve, reject, args) => {
    try {
      resolve(await handle(args));
    } catch (err) {
      reject(err);
    }
  });

// The OS runs it. No network: the next run tries again.
addEventListener('send', (resolve) => {
  send().then(resolve, () => resolve());
});

on('active', () => save(ACTIVE, Date.now()));

on('mirror', ({ queue, photos }) => {
  const old = load(QUEUE);
  if (old) {
    const kept = old.user === queue.user ? queue.ops.map((o) => o.seq) : [];
    dropPhotos(old.ops.filter((o) => !kept.includes(o.seq)));
    if (old.user !== queue.user) CapacitorKV.remove(SENT);
  }
  save(QUEUE, queue);
  for (const { seq, data } of photos) CapacitorKV.set(PHOTO + seq, data);
});

/** What was sent, and whether an op is on its way, for the app to take out of its queue. JSON text: the bridge changes objects. */
on('collect', ({ user }) => {
  save(ACTIVE, Date.now());
  const mine = load(QUEUE)?.user === user;
  const sending = load(INFLIGHT);
  return {
    sent: (mine && read(SENT)) || '[]',
    // The app waits for it rather than send the same op again.
    inflight: mine && !!sending && Date.now() - sending.at < INFLIGHT_MS,
  };
});

/** The app has taken these in: never again, until the next mirror. */
on('forget', ({ seqs }) => {
  const queue = load(QUEUE);
  if (!queue) return;
  const gone = (o) => seqs.includes(o.seq);
  dropPhotos(queue.ops.filter(gone));
  save(QUEUE, { ...queue, ops: queue.ops.filter((o) => !gone(o)) });
  save(
    SENT,
    (load(SENT) ?? []).filter((s) => !gone(s)),
  );
});

on('clear', () => {
  dropPhotos(load(QUEUE)?.ops ?? []);
  for (const key of [QUEUE, SENT, ACTIVE, INFLIGHT]) CapacitorKV.remove(key);
});
