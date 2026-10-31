import { DynamicModule, Module } from "@nestjs/common";
import type { Type } from "@nestjs/common";
import { resolveAllowlistedPluginModules } from "./plugin-manifest";
import type { PluginRegistration } from "./plugin-manifest";
import { notificationPluginRegistration } from "../plugins/aij-notification/notification-plugin";

// No system plugin modules are currently installed. Future plugin owners must register
// an immutable manifest and an imported Nest module here; manifest paths are never loaded.
const REGISTERED_PLUGINS: ReadonlyMap<string, PluginRegistration> = new Map([
  ["aij-notification", notificationPluginRegistration]
]);

export function resolvePluginModules(enabledCodes: readonly string[]): Type<unknown>[] {
  return resolveAllowlistedPluginModules(enabledCodes, REGISTERED_PLUGINS);
}

@Module({})
export class PluginRuntimeModule {
  static forRoot(enabledCodes: readonly string[]): DynamicModule {
    return { module: PluginRuntimeModule, imports: resolvePluginModules(enabledCodes) };
  }
}
