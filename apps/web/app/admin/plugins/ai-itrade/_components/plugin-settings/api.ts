import { parsePluginSettingsSnapshot, parseSavePluginSettings } from "./contract";
import type { AdminSettingsRequest, PluginSettingsApi } from "./types";
export const PLUGIN_SETTINGS_API_PATH = "/admin/plugins/ai-itrade/plugin-settings";
/** request is the original useAdmin.request, which owns cookies, CSRF and the envelope. */
export function createPluginSettingsApi(request: AdminSettingsRequest): PluginSettingsApi {
  return {
    async read() { return parsePluginSettingsSnapshot(await request<unknown>(PLUGIN_SETTINGS_API_PATH)); },
    async save(input) { return parsePluginSettingsSnapshot(await request<unknown>(PLUGIN_SETTINGS_API_PATH, "PUT", parseSavePluginSettings(input))); },
  };
}
