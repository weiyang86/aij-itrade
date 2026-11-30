export const PERSONAL_PREFERENCE_LANGUAGES = ["zh", "en", "id", "th", "vi"] as const;
export type PersonalPreferenceLanguage = typeof PERSONAL_PREFERENCE_LANGUAGES[number];
export type PersonalPreferencesDto = Readonly<{
  projectId: string;
  memberId: string;
  revision: number;
  uiLocale: PersonalPreferenceLanguage;
  defaultBusinessLanguage: PersonalPreferenceLanguage;
  source: "personal" | "project-default";
  updatedAt: string | null;
}>;
export const isPersonalPreferenceLanguage = (value: unknown): value is PersonalPreferenceLanguage =>
  typeof value === "string" && (PERSONAL_PREFERENCE_LANGUAGES as readonly string[]).includes(value);
