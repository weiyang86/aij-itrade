import type { PluginSettings, PluginSettingsSnapshot, SavePluginSettings } from "./contract";
export type AdminSettingsRequest = <T>(path: string, method?: string, body?: unknown) => Promise<T>;
export type PluginSettingsApi = {
  read(): Promise<PluginSettingsSnapshot>;
  save(input: SavePluginSettings): Promise<PluginSettingsSnapshot>;
};
/** The original AdminShell host passes useAdmin.request and identity+permission revision.
 * No token, project ID, ClientMember context or credential is accepted by this component.
 */
export type PluginSettingsProps = {
  api?: PluginSettingsApi;
  sessionKey: string;
  canManage: boolean;
  revalidate?: () => Promise<void>;
};
export type PluginSettingsState = {
  snapshot: PluginSettingsSnapshot | null;
  draft: PluginSettings | null;
  loading: boolean;
  saving: boolean;
  dirty: boolean;
  conflict: boolean;
  conflictVersionReady: boolean;
  accessRejected: boolean;
  error: string;
  success: string;
};
