import type { StorageLike, RecoveryLock } from './client-personal-agent-request-journal.mjs';

/** Browser boundary only; storage contents and the sole bucket remain owned by the shared journal. */
export function documentGenerationBrowserStorage(): StorageLike { return globalThis.localStorage; }
export const documentGenerationBrowserLock: RecoveryLock = (name, fn) => {
  if (!globalThis.navigator?.locks) return Promise.reject(new Error('Recovery lock unavailable'));
  return globalThis.navigator.locks.request(name, { mode: 'exclusive' }, fn);
};
