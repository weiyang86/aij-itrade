// The original document manager's unknown-write metadata outlives a page mount.
// No document body, callback, API, permission grant or completed write is kept.
export function createDocumentWriteRecoveryContinuity() {
  let current = null, entry = null;
  return {
    claim() {
      const token = Symbol('document-manager-mount'); current = token;
      let released = false;
      const isCurrent = () => !released && current === token;
      return {
        isCurrent,
        read(owner) {
          if (!isCurrent() || !owner) return null;
          if (entry && entry.owner !== owner) entry = null;
          return entry ? { ...entry.recovery, checked: false } : null;
        },
        write(owner, recovery) {
          if (!isCurrent() || !owner) return false;
          // Explicitly pick the existing Recovery fields; never retain a caller
          // object which could also contain private text or parent references.
          entry = recovery ? { owner, recovery: {
            kind: recovery.kind, ...(recovery.id ? { id: recovery.id } : {}),
            ...(recovery.code ? { code: recovery.code } : {}), checked: false
          } } : null;
          return true;
        },
        release() { if (isCurrent()) current = null; released = true; }
      };
    }
  };
}

let browserContinuity;
export function documentWriteRecoveryContinuity() {
  // Never share a server-rendered request's identity across SSR requests.
  if (typeof window === 'undefined') return undefined;
  return browserContinuity ??= createDocumentWriteRecoveryContinuity();
}
