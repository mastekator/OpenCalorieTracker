import { isDirty } from './dirty';

export const UPDATE_CHECK_INTERVAL = 60 * 60 * 1000;

export interface ServiceWorkerControls {
  /** skipWaiting + reload into the waiting version. */
  apply(): void;
  /** registration.update(). */
  check(): Promise<unknown>;
  /** A new version is downloading right now. */
  installing(): boolean;
  reload(): void;
}

let applied = false;
/**
 * The app has asked the new version to take over and will reload. Chromium stalls that
 * takeover if the page fetches through the old worker right then, so skip such fetches.
 */
export const updateApplied = () => applied;

/**
 * Silent update policy (design OCT-25 §6, ADR-0012); kept DOM-free for tests.
 * `immediate`: apply a waiting version at once unless a screen has unsaved edits (demo,
 * which lives in a landing-page frame that rarely goes hidden and visible again).
 */
export function createUpdater(
  sw: ServiceWorkerControls,
  now = Date.now,
  immediate = false,
) {
  let ready = false;
  let forced = false;
  let lastCheck = now();
  const apply = () => {
    applied = true;
    sw.apply();
  };

  return {
    /** onNeedRefresh: a new version is waiting. */
    needRefresh() {
      ready = true;
      if (forced || (immediate && !isDirty())) apply();
    },
    /** visibilitychange → visible. */
    visible() {
      if (ready) {
        if (!isDirty()) apply();
        return;
      }
      if (now() - lastCheck < UPDATE_CHECK_INTERVAL) return;
      lastCheck = now();
      sw.check().catch(() => {});
    },
    /** The server rejected this client (client_outdated): get the new version now. */
    async outdated() {
      forced = true;
      if (ready) return apply();
      await sw.check().catch(() => {});
      // A download in progress ends in needRefresh, which applies it.
      if (!ready && !sw.installing()) sw.reload();
    },
  };
}
