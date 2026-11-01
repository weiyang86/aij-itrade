import { DynamicModule, Module } from "@nestjs/common";
import { RbacModule } from "../rbac/rbac.module";
import { PluginCatalog } from "./plugin-catalog";
import { PluginLifecycleService } from "./plugin-lifecycle.service";
import { PluginManagementController } from "./plugin-management.controller";
import { PluginRuntimeAccessModule } from "./plugin-runtime-access.module";
import { notificationPluginRegistration } from "../plugins/aij-notification/notification-plugin";
import { NotificationManagementModule } from "../plugins/aij-notification/notification-management.module";
import { aijPaymentPluginRegistration } from "../plugins/aij-payment/payment-plugin";

@Module({})
export class PluginManagementModule {
  static forRoot(catalog = new PluginCatalog(new Map([
    [notificationPluginRegistration.manifest.code, notificationPluginRegistration],
    [aijPaymentPluginRegistration.manifest.code, aijPaymentPluginRegistration]
  ]))): DynamicModule {
    return {
      module: PluginManagementModule,
      imports: [RbacModule, PluginRuntimeAccessModule, NotificationManagementModule],
      controllers: [PluginManagementController],
      providers: [PluginLifecycleService, { provide: PluginCatalog, useValue: catalog }],
      exports: [PluginLifecycleService, PluginCatalog, PluginRuntimeAccessModule]
    };
  }
}
