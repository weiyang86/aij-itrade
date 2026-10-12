import { DynamicModule, Module, Type } from "@nestjs/common";

// F01 has no migrated system plugin modules. Future tasks explicitly register them here.
const REGISTERED_MODULES: ReadonlyMap<string, Type<unknown>> = new Map();

export function resolvePluginModules(enabledCodes: readonly string[]): Type<unknown>[] {
  return enabledCodes.map((code) => {
    const module = REGISTERED_MODULES.get(code);
    if (!module) throw new Error(`Plugin ${code} is not in the migrated backend allowlist`);
    return module;
  });
}

@Module({})
export class PluginRuntimeModule {
  static forRoot(enabledCodes: readonly string[]): DynamicModule {
    return { module: PluginRuntimeModule, imports: resolvePluginModules(enabledCodes) };
  }
}
