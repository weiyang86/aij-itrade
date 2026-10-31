import { Module } from "@nestjs/common";
import { AsyncRuntimeModule } from "../../async-runtime/async-runtime.module";
import { PluginRuntimeAccessModule } from "../../plugin-runtime/plugin-runtime-access.module";
import { NotificationProviderRegistry } from "./notification-provider";
import { NotificationDeliveryService } from "./notification-delivery.service";

@Module({
  imports: [AsyncRuntimeModule, PluginRuntimeAccessModule],
  providers: [
    { provide: NotificationProviderRegistry, useFactory: () => new NotificationProviderRegistry([]) },
    NotificationDeliveryService
  ],
  exports: [NotificationDeliveryService, NotificationProviderRegistry]
})
export class NotificationRuntimeModule {}
