import { DynamicModule, Module } from "@nestjs/common";
import type { Type } from "@nestjs/common";
import { resolveAllowlistedPluginModules } from "./plugin-manifest";
import type { PluginRegistration } from "./plugin-manifest";
import { aiPluginRegistration } from "../plugins/aij-ai/ai-plugin";
import { notificationPluginRegistration } from "../plugins/aij-notification/notification-plugin";
import { aijPaymentPluginRegistration } from "../plugins/aij-payment/payment-plugin";

// Trusted implementation modules are static allowlist entries. Project installation and the
// explicit ENABLED_PLUGINS runtime opt-in still control loading; no plugin starts by default.
const REGISTERED_PLUGINS: ReadonlyMap<string, PluginRegistration> = new Map([
  ["aij-ai", aiPluginRegistration],
  ["aij-notification", notificationPluginRegistration],
  ["aij-payment", aijPaymentPluginRegistration]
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
