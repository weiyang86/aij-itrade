import { isPreferenceLanguage, type PersonalPreferences, type PreferenceIdentity, type PreferenceLanguage } from "./types";

const keys = ["projectId", "memberId", "revision", "uiLocale", "defaultBusinessLanguage", "source", "updatedAt"];
export function validatePersonalPreferences(value: unknown, identity: Pick<PreferenceIdentity, "projectId" | "memberId">): PersonalPreferences {
  const fail = () => Object.assign(new Error("Invalid personal preferences response"), { code: "PREFERENCES_INVALID" });
  if (!value || typeof value !== "object" || Array.isArray(value)) throw fail();
  const row = value as Record<string, unknown>;
  if (Object.keys(row).length !== keys.length || keys.some(key => !Object.hasOwn(row, key))
    || row.projectId !== identity.projectId || row.memberId !== identity.memberId || !row.projectId || !row.memberId
    || !Number.isInteger(row.revision) || (row.revision as number) < 0 || (row.revision as number) > 2147483647
    || !isPreferenceLanguage(row.uiLocale) || !isPreferenceLanguage(row.defaultBusinessLanguage)) throw fail();
  if (row.source === "project-default") {
    if (row.revision !== 0 || row.updatedAt !== null || row.uiLocale !== "zh") throw fail();
  } else if (row.source === "personal") {
    if ((row.revision as number) < 1 || typeof row.updatedAt !== "string" || !Number.isFinite(Date.parse(row.updatedAt))
      || new Date(row.updatedAt).toISOString() !== row.updatedAt) throw fail();
  } else throw fail();
  return Object.freeze({ projectId: row.projectId as string, memberId: row.memberId as string, revision: row.revision as number,
    uiLocale: row.uiLocale, defaultBusinessLanguage: row.defaultBusinessLanguage, source: row.source, updatedAt: row.updatedAt as string | null });
}

export type BusinessLanguageSelection = Readonly<{ value: PreferenceLanguage; source: "saved-task" | "user" | "personal" | "project-default" }>;
export function initialBusinessLanguage(input: {
  savedTaskLanguage?: unknown; changedDraftLanguage?: unknown; preferences?: PersonalPreferences | null; projectDefault?: unknown;
}): BusinessLanguageSelection {
  if (isPreferenceLanguage(input.changedDraftLanguage)) return { value: input.changedDraftLanguage, source: "user" };
  if (isPreferenceLanguage(input.savedTaskLanguage)) return { value: input.savedTaskLanguage, source: "saved-task" };
  if (input.preferences?.source === "personal") return { value: input.preferences.defaultBusinessLanguage, source: "personal" };
  return { value: isPreferenceLanguage(input.projectDefault) ? input.projectDefault
    : input.preferences?.source === "project-default" ? input.preferences.defaultBusinessLanguage : "zh", source: "project-default" };
}
/** A late GET/default response cannot rewrite a user's new-task choice or saved task. */
export function applyLateBusinessLanguage(current: BusinessLanguageSelection, preferences: PersonalPreferences | null, projectDefault?: unknown): BusinessLanguageSelection {
  return current.source === "user" || current.source === "saved-task" ? current : initialBusinessLanguage({ preferences, projectDefault });
}
