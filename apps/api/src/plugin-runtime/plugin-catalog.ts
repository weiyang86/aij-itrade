import { BadRequestException, NotFoundException } from "@nestjs/common";
import { resolveAllowlistedPluginModules, resolvePluginDependencyOrder, validatePluginCatalog } from "./plugin-manifest";
import type { PluginManifestV2, PluginRegistration } from "./plugin-manifest";

export type TrustedPluginRegistration = PluginRegistration & Readonly<{ owner: string }>;
export type PluginDescriptor = Readonly<{
  code: string; name: string; version: string; owner: string; type: "system" | "business";
  description: string | null; coreVersionRange: string;
  dependencies: PluginManifestV2["dependencies"]; optionalDependencies: PluginManifestV2["optionalDependencies"];
  permissions: readonly { permissionCode: string; permissionName: string; module: string; action: string; apiPath?: string }[];
  menus: PluginManifestV2["menus"]; frontendRoutes: PluginManifestV2["frontendRoutes"];
  capabilities: { events: readonly string[]; jobs: readonly string[]; featureFlags: PluginManifestV2["featureFlags"]; transferTemplates: NonNullable<PluginManifestV2["transferTemplates"]>; openApiRoutes: NonNullable<PluginManifestV2["openApiRoutes"]>; webhookEvents: readonly string[] };
}>;

/** Immutable view of modules explicitly imported by the host. The production host currently supplies an empty map. */
export class PluginCatalog {
  private readonly entries: ReadonlyMap<string, TrustedPluginRegistration>;

  constructor(registrations: ReadonlyMap<string, TrustedPluginRegistration> = new Map()) {
    const manifests: unknown[] = [];
    const normalized = new Map<string, TrustedPluginRegistration>();
    for (const [code, registration] of registrations) {
      if (!/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(code) || registration?.manifest?.code !== code ||
          typeof registration.module !== "function" || !registration.module.prototype ||
          typeof registration.owner !== "string" || !/^@[a-z0-9][a-z0-9-]*\/[a-z0-9][a-z0-9-]*$/.test(registration.owner)) {
        throw new BadRequestException("Plugin registration is not trusted");
      }
      manifests.push(registration.manifest);
      normalized.set(code, Object.freeze({ ...registration }));
    }
    validatePluginCatalog(manifests);
    resolveAllowlistedPluginModules([...normalized.keys()], normalized);
    this.entries = normalized;
  }

  list(): PluginDescriptor[] {
    return [...this.entries.values()].map(({ manifest, owner }): PluginDescriptor => ({
      code: manifest.code, name: manifest.name, version: manifest.version, owner,
      // The reserved aij- namespace contains system plugins; other trusted packages are business plugins.
      type: manifest.code.startsWith("aij-") ? "system" : "business",
      description: manifest.description ?? null, coreVersionRange: manifest.coreVersionRange,
      dependencies: manifest.dependencies, optionalDependencies: manifest.optionalDependencies,
      permissions: manifest.permissions.map(permission => "permissionCode" in permission
        ? { ...permission }
        : { permissionCode: permission[0], permissionName: permission[1], module: permission[2], action: permission[3], ...(permission[4] ? { apiPath: permission[4] } : {}) }),
      menus: manifest.menus, frontendRoutes: manifest.frontendRoutes,
      capabilities: { events: manifest.events, jobs: manifest.jobs, featureFlags: manifest.featureFlags,
        transferTemplates: manifest.transferTemplates ?? [], openApiRoutes: manifest.openApiRoutes ?? [], webhookEvents: manifest.webhookEvents ?? [] }
    }))
      .sort((a, b) => a.code.localeCompare(b.code));
  }

  get(code: string): TrustedPluginRegistration {
    const registration = this.entries.get(code);
    if (!registration) throw new NotFoundException("Plugin is not in the trusted host catalog");
    return registration;
  }

  has(code: string): boolean { return this.entries.has(code); }

  manifest(code: string): PluginManifestV2 { return this.get(code).manifest; }

  dependencyOrder(): string[] {
    return resolvePluginDependencyOrder(new Map([...this.entries].map(([code, registration]) => [code, registration.manifest])));
  }

  dependentsOf(code: string): PluginManifestV2[] {
    return [...this.entries.values()].map(({ manifest }) => manifest)
      .filter(manifest => Object.hasOwn(manifest.dependencies, code))
      .sort((left, right) => left.code.localeCompare(right.code));
  }
}
