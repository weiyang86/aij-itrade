import { BadRequestException } from "@nestjs/common";
import { parseSavePluginSettings, type SavePluginSettings } from "./contract";

/** Explicit exact-key DTO parser: does not coerce versions, drop keys or accept client scope. */
export function pluginSettingsDto(input: unknown): SavePluginSettings {
  try { return parseSavePluginSettings(input); }
  catch { throw new BadRequestException("Invalid plugin settings"); }
}
export function noPluginSettingsQuery(input: unknown) {
  if (!input || typeof input !== "object" || Array.isArray(input) || Object.keys(input).length) throw new BadRequestException("Unexpected settings query");
}
