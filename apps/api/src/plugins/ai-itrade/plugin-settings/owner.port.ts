import type { AdminRequest } from "../../../auth/auth.types";

export const ITRADE_PLUGIN_SETTINGS_OWNER = "ITRADE_PLUGIN_SETTINGS_OWNER";
export const PLUGIN_SETTINGS_PERMISSION = "admin.config.manage";
export const PLUGIN_SETTINGS_CONFIG_KEY = "itrade.portal.settings";
export type PluginSettingsLifecycleStatus = "uninstalled" | "installed" | "enabled" | "failed";
export type PluginSettingsOwnerSnapshot = Readonly<{
  /** Unconfigured display default: original project name when valid for this UI,
   * otherwise explicit product default AI-iTrade. Original project identity is never renamed. */
  projectDisplayName: string;
  configValue: string | null;
  version: number;
  updatedAt: Date | string | null;
  /** Null only for version=0; saved snapshots carry the original ConfigurationChange audit ID. */
  auditLogId: string | null;
  canEdit: boolean;
  lifecycle: Readonly<{
    status: PluginSettingsLifecycleStatus;
    version: string | null;
    updatedAt: Date | string | null;
  }>;
}>;
export type PluginSettingsOwnerSave = Readonly<{ configValue: string; expectedVersion: number }>;

/** Root binds ONLY the existing ConfigurationService/ScopedConfig/ConfigurationChange owner.
 * Every read/save receives the original SysUser request (never a ClientMember or client scope).
 * Revalidate the live session, admin.config.manage, trusted current project and ai-itrade
 * admission inside the owner's transaction, after audit, and before returning. save uses
 * project scope + pluginCode=ai-itrade + PLUGIN_SETTINGS_CONFIG_KEY, valueType=string,
 * private/non-sensitive/active, with original CAS (0=create) and original audit/change rows
 * in the same transaction. All fields are replaced together; no merge or fallback on failure.
 * This port does not start a transaction, write SQL, change lifecycle, or authorize navigation.
 * Return only this snapshot; never include credentials, config rows, headers or member data.
 */
export interface PluginSettingsOwner {
  read(request: AdminRequest): Promise<PluginSettingsOwnerSnapshot>;
  save(request: AdminRequest, snapshot: PluginSettingsOwnerSave): Promise<PluginSettingsOwnerSnapshot>;
}
