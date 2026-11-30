import { Inject, Injectable, ServiceUnavailableException, UnauthorizedException } from "@nestjs/common";
import type { AdminRequest } from "../../../auth/auth.types";
import { deserializePluginSettings, parsePluginSettings, parsePluginSettingsSnapshot, serializePluginSettings, type PluginSettingsSnapshot } from "./contract";
import { noPluginSettingsQuery, pluginSettingsDto } from "./dto";
import { ITRADE_PLUGIN_SETTINGS_OWNER, type PluginSettingsOwner, type PluginSettingsOwnerSnapshot } from "./owner.port";

function date(value: Date | string | null): string | null {
  if (value === null) return null;
  if (!(value instanceof Date) && typeof value !== "string") throw new Error("Invalid owner date");
  const parsed = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(parsed.getTime())) throw new Error("Invalid owner date");
  return parsed.toISOString();
}
export function projectPluginSettingsOwnerSnapshot(snapshot: PluginSettingsOwnerSnapshot): PluginSettingsSnapshot {
  try {
    const settings = snapshot.configValue === null
      ? parsePluginSettings({ projectDisplayName: snapshot.projectDisplayName, defaultBusinessLanguage: "zh", hiddenClientModules: [] })
      : deserializePluginSettings(snapshot.configValue);
    if ((snapshot.configValue === null) !== (snapshot.version === 0)) throw new Error("Invalid owner version");
    // Projection is explicit: unrelated owner/config fields can never reach Admin or the portal.
    return parsePluginSettingsSnapshot({ settings, version: snapshot.version, source: snapshot.version === 0 ? "default" : "saved",
      updatedAt: date(snapshot.updatedAt), auditLogId: snapshot.auditLogId, canEdit: snapshot.canEdit, canChangeLifecycle: false,
      lifecycle: { status: snapshot.lifecycle.status, version: snapshot.lifecycle.version, updatedAt: date(snapshot.lifecycle.updatedAt) } });
  } catch { throw new ServiceUnavailableException("Plugin settings owner unavailable"); }
}
function requireAdminRequest(request: AdminRequest) {
  if (!request.user?.id || !request.adminSession || request.user.id !== request.adminSession.sub) throw new UnauthorizedException("Administrator session required");
  // Presence is only an early rejection; root MUST revalidate the live session in the owner.
}
@Injectable()
export class PluginSettingsService {
  constructor(@Inject(ITRADE_PLUGIN_SETTINGS_OWNER) private readonly owner: PluginSettingsOwner) {}
  async read(request: AdminRequest, query: unknown = {}) {
    requireAdminRequest(request); noPluginSettingsQuery(query);
    return projectPluginSettingsOwnerSnapshot(await this.owner.read(request));
  }
  async save(request: AdminRequest, input: unknown, query: unknown = {}) {
    requireAdminRequest(request); noPluginSettingsQuery(query);
    const { expectedVersion, ...settings } = pluginSettingsDto(input);
    const configValue = serializePluginSettings(settings);
    const result = projectPluginSettingsOwnerSnapshot(await this.owner.save(request, { expectedVersion, configValue }));
    if (result.version !== expectedVersion + 1 || serializePluginSettings(result.settings) !== configValue) throw new ServiceUnavailableException("Plugin settings owner unavailable");
    return result;
  }
}
