import { parseSecretRef } from "../../../secret-center/secret-ref";
import { defaultEmailSettings, parseEmailSettings, type EmailSettings } from "../../aij-notification/smtp/configured-smtp.policy";

export { defaultEmailSettings, parseEmailSettings };
export type { EmailSettings };
export const EMAIL_SETTINGS_KEY = "notification.email.settings";
export const EMAIL_USERNAME_KEY = "notification.email.usernameRef";
export const EMAIL_PASSWORD_KEY = "notification.email.passwordRef";
export type EmailSettingsSnapshot = Readonly<{
  settings: EmailSettings;
  version: number;
  updatedAt: string | null;
  auditLogId: string | null;
  credentials: Readonly<{ username: boolean; password: boolean }>;
  canEdit: boolean;
  canManageSecrets: boolean;
  externalVerification: "not_run";
}>;
export type SaveEmailSettings = Readonly<{
  settings: EmailSettings;
  expectedVersion: number;
  credentialRefs?: Readonly<{ username?: string | null; password?: string | null }>;
}>;
export function parseSaveEmailSettings(input: unknown): SaveEmailSettings {
  if (!input || typeof input !== "object" || Array.isArray(input) || Object.getPrototypeOf(input) !== Object.prototype ||
      Reflect.ownKeys(input).some(key => !["settings", "expectedVersion", "credentialRefs"].includes(String(key)))) throw new Error("Invalid email settings");
  const value = input as SaveEmailSettings;
  if (!Number.isSafeInteger(value.expectedVersion) || value.expectedVersion < 0 || value.expectedVersion >= 2147483647) throw new Error("Invalid version");
  const settings = parseEmailSettings(value.settings);
  if (value.credentialRefs === undefined) return { settings, expectedVersion: value.expectedVersion };
  const refs = value.credentialRefs;
  if (!refs || typeof refs !== "object" || Array.isArray(refs) || Object.getPrototypeOf(refs) !== Object.prototype ||
      Reflect.ownKeys(refs).some(key => !["username", "password"].includes(String(key)))) throw new Error("Invalid references");
  const credentialRefs: { username?: string | null; password?: string | null } = {};
  for (const key of ["username", "password"] as const) if (Object.hasOwn(refs, key)) {
    const reference = refs[key];
    if (reference !== null && typeof reference !== "string") throw new Error("Invalid reference");
    credentialRefs[key] = reference === null ? null : parseSecretRef(reference).ref;
  }
  return { settings, expectedVersion: value.expectedVersion, credentialRefs };
}
