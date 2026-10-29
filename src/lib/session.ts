import { useSyncExternalStore } from 'react';

/** Thrown by API calls once Cloudflare Access stops accepting the browser's sign-in. */
export class SessionEndedError extends Error {
  constructor() {
    super('Your sign-in expired. Reload the page to sign in again.');
  }
}

let ended = false;
const listeners = new Set<() => void>();

export function endSession() {
  if (ended) return;
  ended = true;
  listeners.forEach((l) => l());
}

export function useSessionEnded() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => ended,
  );
}
