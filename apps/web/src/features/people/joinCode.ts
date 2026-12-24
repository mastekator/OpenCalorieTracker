import { useEffect, useState, useSyncExternalStore } from 'react';

export const PEOPLE_PATH = '/settings/people';
/** `history.state` of the section: open with the sheet for adding someone. */
export type PeopleState = { add: true };
export const JOIN_PATH = '/people/join';

/** The invitation code of the opened link: it outlives the sign-in, in this tab only (ADR-0072 §2). */
export const JOIN_CODE_KEY = 'oct.joinCode';

const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

/** `/people/join#<code>` → sessionStorage; the code leaves the address and the history. */
function capture() {
  const code = location.hash.slice(1);
  if (location.pathname !== JOIN_PATH || !code) return;
  sessionStorage.setItem(JOIN_CODE_KEY, code);
  history.replaceState(history.state, '', JOIN_PATH);
  listeners.forEach((l) => l());
}

/** Mounted above AuthGate: its redirect to sign-in drops the hash. */
export function useJoinCapture() {
  // While rendering, not in an effect: a child's redirect effect would run first.
  useState(capture);
  // A second link in the same tab changes only the hash, without a reload.
  useEffect(() => {
    addEventListener('hashchange', capture);
    return () => removeEventListener('hashchange', capture);
  }, []);
}

export const useJoinCode = () =>
  useSyncExternalStore(subscribe, () => sessionStorage.getItem(JOIN_CODE_KEY));

/** The code is answered; a newer link opened meanwhile stays. */
export function clearJoinCode(code: string) {
  if (sessionStorage.getItem(JOIN_CODE_KEY) !== code) return;
  sessionStorage.removeItem(JOIN_CODE_KEY);
  listeners.forEach((l) => l());
}
