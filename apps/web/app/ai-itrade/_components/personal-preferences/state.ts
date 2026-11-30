import { validatePersonalPreferences } from "./model";
import { isPreferenceLanguage, type PersonalPreferences, type PersonalPreferencesApi, type PreferenceDraft, type PreferenceError,
  type PreferenceIdentity, type PreferencesState } from "./types";

export function createPersonalPreferencesController(options: {
  api: PersonalPreferencesApi; identity: PreferenceIdentity; writable?: boolean; onApplied?: (value: PersonalPreferences) => void;
}) {
  let state: PreferencesState = { phase: "loading", data: null, draft: null, latest: null, error: null };
  let alive = true, generation = 0;
  let abort: AbortController | null = null;
  const listeners = new Set<() => void>();
  const publish = (next: PreferencesState) => { state = next; for (const listener of listeners) listener(); };
  const ticket = () => { abort?.abort(); abort = new AbortController(); return { version: ++generation, signal: abort.signal }; };
  const current = (version: number) => alive && version === generation;
  const editable = () => alive && options.writable !== false && !!state.data && !!state.draft && !["loading", "saving", "denied"].includes(state.phase);
  const errorCode = (error: unknown): PreferenceError => {
    const status = error && typeof error === "object" && "status" in error ? Number(error.status) : 0;
    return [401, 403].includes(status) ? "denied" : status === 409 ? "conflict" : status === 400 ? "invalid" : "unavailable";
  };
  const failure = (error: unknown, version: number, conflictRead = false) => {
    if (!current(version)) return;
    if (error && typeof error === "object" && "code" in error && error.code === "UI_RESPONSE_STALE") {
      ++generation; abort?.abort();
      publish({ phase: "loading", data: null, draft: null, latest: null, error: null });
      return;
    }
    const code = errorCode(error);
    if (code === "denied") {
      ++generation; abort?.abort();
      publish({ phase: "denied", data: null, draft: null, latest: null, error: "denied" });
    } else publish({ ...state, latest: null, phase: code === "conflict" || conflictRead ? "conflict" : "error", error: code });
  };
  const accept = (response: PersonalPreferences, version: number, sink: (value: PersonalPreferences) => void) => {
    if (!current(version)) return;
    options.api.deliver(response, data => {
      if (current(version)) sink(validatePersonalPreferences(data, options.identity));
    });
  };
  const adopt = (data: PersonalPreferences, phase: "ready" | "saved") => {
    publish({ phase, data, draft: { uiLocale: data.uiLocale, defaultBusinessLanguage: data.defaultBusinessLanguage }, latest: null, error: null });
    options.onApplied?.(data);
  };
  return {
    getSnapshot: () => state,
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    async start() {
      alive = true;
      const { version, signal } = ticket();
      publish({ phase: "loading", data: null, draft: null, latest: null, error: null });
      try { accept(await options.api.read(signal), version, data => adopt(data, "ready")); }
      catch (error) { failure(error, version); }
    },
    change(patch: Partial<PreferenceDraft>) {
      if (!editable() || !state.draft) return;
      if ((patch.uiLocale !== undefined && !isPreferenceLanguage(patch.uiLocale))
        || (patch.defaultBusinessLanguage !== undefined && !isPreferenceLanguage(patch.defaultBusinessLanguage))) return;
      publish({ ...state, draft: { uiLocale: patch.uiLocale ?? state.draft.uiLocale,
        defaultBusinessLanguage: patch.defaultBusinessLanguage ?? state.draft.defaultBusinessLanguage },
      phase: state.phase === "conflict" ? "conflict" : "ready", error: state.phase === "conflict" ? state.error : null });
    },
    async save() {
      if (!editable() || !state.data || !state.draft || state.phase === "conflict") return;
      const input = { ...state.draft, expectedRevision: state.data.revision };
      const { version, signal } = ticket();
      publish({ ...state, phase: "saving", error: null });
      try {
        accept(await options.api.save(input, signal), version, data => {
          if (data.source !== "personal" || data.revision !== input.expectedRevision + 1 || data.uiLocale !== input.uiLocale
            || data.defaultBusinessLanguage !== input.defaultBusinessLanguage) throw new Error("Unexpected save response");
          adopt(data, "saved");
        });
      } catch (error) { failure(error, version); }
    },
    async readLatest() {
      if (!alive || state.phase !== "conflict") return;
      const { version, signal } = ticket();
      try { accept(await options.api.read(signal), version, data => publish({ ...state, latest: data, error: null })); }
      catch (error) { failure(error, version, true); }
    },
    useLatest() { if (alive && state.phase === "conflict" && state.latest) adopt(state.latest, "ready"); },
    keepDraftOnLatest() {
      if (editable() && state.phase === "conflict" && state.latest) publish({ ...state, data: state.latest, latest: null, phase: "ready", error: null });
    },
    dispose() {
      alive = false; ++generation; abort?.abort(); abort = null;
      publish({ phase: "loading", data: null, draft: null, latest: null, error: null });
    },
  };
}
export type PersonalPreferencesController = ReturnType<typeof createPersonalPreferencesController>;
