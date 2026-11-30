import type { ClientApi } from "@aij/sdk";
import type { SideEffectFence } from "../../_host/side-effect-fence";
import { validatePersonalPreferences } from "./model";
import { isPreferenceLanguage, type PersonalPreferences, type PersonalPreferencesApi, type PreferenceIdentity, type SavePreferences } from "./types";

/** Original SDK owns cookies, Origin, no-store and envelope. Identity is verified host data, never a body selector. */
export function createPersonalPreferencesApi(request: ClientApi, identity: PreferenceIdentity, fence: SideEffectFence,
  onDenied?: () => void): PersonalPreferencesApi {
  const base = "/client/plugins/ai-itrade/personal-preferences";
  async function call(init: Parameters<ClientApi>[1]): Promise<PersonalPreferences> {
    const ticket = fence.begin();
    try {
      const response = await request<unknown>(base, { ...init, cache: "no-store" });
      // Check the fence before parsing; a late error must not clear the new identity.
      fence.issue({}, ticket);
      return fence.issue(validatePersonalPreferences(response, identity), ticket);
    } catch (error) {
      fence.issue({}, ticket);
      if (error && typeof error === "object" && "status" in error && [401, 403].includes(Number(error.status))) {
        fence.invalidate();
        try { onDenied?.(); } catch { throw error; }
      }
      throw error;
    }
  }
  return {
    read: signal => call({ method: "GET", signal }),
    save(input: SavePreferences, signal) {
      if (!input || Object.keys(input).length !== 3 || !Object.hasOwn(input, "expectedRevision")
        || !Number.isInteger(input.expectedRevision) || input.expectedRevision < 0 || input.expectedRevision > 2147483646
        || !isPreferenceLanguage(input.uiLocale) || !isPreferenceLanguage(input.defaultBusinessLanguage)) {
        return Promise.reject(Object.assign(new Error("Invalid personal preferences input"), { status: 400 }));
      }
      return call({ method: "PUT", signal, body: JSON.stringify({ expectedRevision: input.expectedRevision,
        uiLocale: input.uiLocale, defaultBusinessLanguage: input.defaultBusinessLanguage }) });
    },
    deliver: (value, sink) => fence.deliver(value, sink),
  };
}
