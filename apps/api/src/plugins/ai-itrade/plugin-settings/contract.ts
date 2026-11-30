/** Pure wire contract, shared by the API DTO/serializer and the browser validator.
 * No Nest, Prisma, session, storage or environment dependency may enter this file.
 */
export const BUSINESS_LANGUAGES = ["zh", "en", "id", "th", "vi"] as const;
export const CLIENT_MODULE_IDS = [
  "marketing-tasks", "trade-documents", "business-overview", "business-questions",
  "marketing-collaboration", "trade-collaboration", "campaigns", "enterprise-knowledge",
  "trade-news", "knowledge-sharing", "shared-knowledge-questions", "pdf-knowledge", "inbox",
] as const;
export type BusinessLanguage = typeof BUSINESS_LANGUAGES[number];
export type ClientModuleId = typeof CLIENT_MODULE_IDS[number];
export type PluginSettings = {
  projectDisplayName: string;
  defaultBusinessLanguage: BusinessLanguage;
  hiddenClientModules: ClientModuleId[];
};
export type SavePluginSettings = PluginSettings & { expectedVersion: number };
export type PluginSettingsSnapshot = {
  settings: PluginSettings;
  version: number;
  source: "default" | "saved";
  updatedAt: string | null;
  auditLogId: string | null;
  canEdit: boolean;
  canChangeLifecycle: false;
  lifecycle: { status: "uninstalled" | "installed" | "enabled" | "failed"; version: string | null; updatedAt: string | null };
};
export class PluginSettingsValidationError extends Error {
  constructor(readonly field: keyof SavePluginSettings | "request" = "request") { super("Invalid plugin settings"); }
}
export function exactRecord(input: unknown, keys: readonly string[]): Record<string, unknown> {
  if (!input || typeof input !== "object" || Array.isArray(input) ||
      ![Object.prototype, null].includes(Object.getPrototypeOf(input)) ||
      Reflect.ownKeys(input).length !== keys.length || Reflect.ownKeys(input).some(key => typeof key !== "string" || !keys.includes(key)) ||
      keys.some(key => !Object.hasOwn(input, key))) throw new PluginSettingsValidationError();
  return input as Record<string, unknown>;
}
export function validProjectDisplayName(value: unknown): value is string {
  return typeof value === "string" && Array.from(value).length >= 1 && Array.from(value).length <= 64 && value === value.trim() &&
    !/[\p{Cc}\u2028\u2029\u200b-\u200f\u202a-\u202e\u2060-\u206f<>]/u.test(value) &&
    !/secret|password|token|credential|bearer|sk-|api[_ -]?key|private[_ -]?key|-----BEGIN|eyJ[A-Za-z0-9_-]{8,}\.|&(?:lt|gt|#0*6[02]|#x0*3[ce]);/i.test(value);
}
export function parsePluginSettings(input: unknown): PluginSettings {
  const record = exactRecord(input, ["projectDisplayName", "defaultBusinessLanguage", "hiddenClientModules"]);
  if (!validProjectDisplayName(record.projectDisplayName)) throw new PluginSettingsValidationError("projectDisplayName");
  if (!BUSINESS_LANGUAGES.includes(record.defaultBusinessLanguage as BusinessLanguage)) throw new PluginSettingsValidationError("defaultBusinessLanguage");
  if (!Array.isArray(record.hiddenClientModules) || record.hiddenClientModules.length > 128 ||
      record.hiddenClientModules.some(value => !CLIENT_MODULE_IDS.includes(value as ClientModuleId))) throw new PluginSettingsValidationError("hiddenClientModules");
  // Stable module order and deduplication make the saved JSON canonical.
  const hidden = new Set(record.hiddenClientModules);
  return { projectDisplayName: record.projectDisplayName, defaultBusinessLanguage: record.defaultBusinessLanguage as BusinessLanguage,
    hiddenClientModules: CLIENT_MODULE_IDS.filter(id => hidden.has(id)) };
}
export function parseSavePluginSettings(input: unknown): SavePluginSettings {
  const record = exactRecord(input, ["projectDisplayName", "defaultBusinessLanguage", "hiddenClientModules", "expectedVersion"]);
  if (!Number.isSafeInteger(record.expectedVersion) || Number(record.expectedVersion) < 0 || Number(record.expectedVersion) > 2147483646) throw new PluginSettingsValidationError("expectedVersion");
  return { ...parsePluginSettings({ projectDisplayName: record.projectDisplayName, defaultBusinessLanguage: record.defaultBusinessLanguage,
    hiddenClientModules: record.hiddenClientModules }), expectedVersion: record.expectedVersion as number };
}
export function serializePluginSettings(input: unknown): string { return JSON.stringify(parsePluginSettings(input)); }
export function deserializePluginSettings(input: string): PluginSettings {
  if (typeof input !== "string" || input.length > 4096) throw new PluginSettingsValidationError();
  return parsePluginSettings(JSON.parse(input));
}
const iso = (value: unknown): value is string | null => value === null || (typeof value === "string" &&
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value);
/** Validate the actual HTTP data payload before any settings enter client state/context. */
export function parsePluginSettingsSnapshot(input: unknown): PluginSettingsSnapshot {
  const r = exactRecord(input, ["settings", "version", "source", "updatedAt", "auditLogId", "canEdit", "canChangeLifecycle", "lifecycle"]);
  const lifecycle = exactRecord(r.lifecycle, ["status", "version", "updatedAt"]);
  if (!Number.isSafeInteger(r.version) || Number(r.version) < 0 || Number(r.version) > 2147483647 ||
      r.source !== (r.version === 0 ? "default" : "saved") || !iso(r.updatedAt) ||
      (r.version === 0 ? r.updatedAt !== null || r.auditLogId !== null : r.updatedAt === null || r.auditLogId === null) ||
      !(r.auditLogId === null || typeof r.auditLogId === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(r.auditLogId)) ||
      typeof r.canEdit !== "boolean" || r.canChangeLifecycle !== false ||
      typeof lifecycle.status !== "string" || !["uninstalled", "installed", "enabled", "failed"].includes(lifecycle.status) ||
      !(lifecycle.version === null || typeof lifecycle.version === "string" && /^[A-Za-z0-9][A-Za-z0-9.+_-]{0,63}$/.test(lifecycle.version)) ||
      !iso(lifecycle.updatedAt)) throw new PluginSettingsValidationError();
  return { settings: parsePluginSettings(r.settings), version: r.version as number, source: r.source as "default" | "saved",
    updatedAt: r.updatedAt, auditLogId: r.auditLogId as string | null, canEdit: r.canEdit, canChangeLifecycle: false,
    lifecycle: { status: lifecycle.status as PluginSettingsSnapshot["lifecycle"]["status"], version: lifecycle.version as string | null, updatedAt: lifecycle.updatedAt as string | null } };
}
