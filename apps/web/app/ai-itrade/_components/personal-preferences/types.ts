export const PREFERENCE_LANGUAGES = ["zh", "en", "id", "th", "vi"] as const;
export type PreferenceLanguage = typeof PREFERENCE_LANGUAGES[number];
export type PreferenceIdentity = Readonly<{ projectId: string; memberId: string; sessionKey: string }>;
export type PersonalPreferences = Readonly<{
  projectId: string; memberId: string; revision: number; uiLocale: PreferenceLanguage;
  defaultBusinessLanguage: PreferenceLanguage; source: "personal" | "project-default"; updatedAt: string | null;
}>;
export type PreferenceDraft = Readonly<{ uiLocale: PreferenceLanguage; defaultBusinessLanguage: PreferenceLanguage }>;
export type SavePreferences = PreferenceDraft & { expectedRevision: number };
export type PreferencePhase = "loading" | "ready" | "saving" | "saved" | "conflict" | "error" | "denied";
export type PreferenceError = "invalid" | "unavailable" | "denied" | "conflict" | null;
export type PreferencesState = Readonly<{
  phase: PreferencePhase; data: PersonalPreferences | null; draft: PreferenceDraft | null;
  latest: PersonalPreferences | null; error: PreferenceError;
}>;
/** The SDK keeps original host-fence receipts until the final UI sink. */
export interface PersonalPreferencesApi {
  read(signal?: AbortSignal): Promise<PersonalPreferences>;
  save(input: SavePreferences, signal?: AbortSignal): Promise<PersonalPreferences>;
  deliver(value: PersonalPreferences, sink: (value: PersonalPreferences) => void): void;
}
export const isPreferenceLanguage = (value: unknown): value is PreferenceLanguage =>
  typeof value === "string" && (PREFERENCE_LANGUAGES as readonly string[]).includes(value);
export const preferenceIdentityKey = (identity: PreferenceIdentity) =>
  JSON.stringify([identity.projectId, identity.memberId, identity.sessionKey]);
