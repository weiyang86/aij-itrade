import { DynamicModule, Module } from "@nestjs/common";
import { RbacModule } from "../rbac/rbac.module";
import { PluginCatalog } from "./plugin-catalog";
import { PluginLifecycleService } from "./plugin-lifecycle.service";
import { PluginManagementController } from "./plugin-management.controller";
import { PluginRuntimeAccessModule } from "./plugin-runtime-access.module";

@Module({})
export class PluginManagementModule {
  static forRoot(catalog = new PluginCatalog()): DynamicModule {
    return {
      module: PluginManagementModule,
      imports: [RbacModule, PluginRuntimeAccessModule],
      controllers: [PluginManagementController],
      providers: [PluginLifecycleService, { provide: PluginCatalog, useValue: catalog }],
      exports: [PluginLifecycleService, PluginCatalog, PluginRuntimeAccessModule]
    };
  }
}
