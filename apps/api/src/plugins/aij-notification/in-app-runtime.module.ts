import { Injectable, Module, OnModuleInit } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { ClientAuthModule } from "../../client-auth/client-auth.module";
import { PluginRuntimeAccessModule } from "../../plugin-runtime/plugin-runtime-access.module";
import { PrismaService } from "../../prisma/prisma.service";
import { NotificationRuntimeModule } from "./notification-runtime.module";
import { NotificationProviderRegistry } from "./notification-provider";
import { InAppOwnerAdapter } from "./in-app-owner.adapter";
import { InAppInboxController, InAppInboxService, InAppNotificationProvider, type InAppDatabase } from "./in-app";

const database = (prisma: PrismaService): InAppDatabase => ({ $transaction: work => prisma.$transaction(work,
  { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted, maxWait: 5000, timeout: 10000 }) });

@Injectable()
class RegisterInAppProvider implements OnModuleInit {
  constructor(private readonly registry: NotificationProviderRegistry, private readonly prisma: PrismaService, private readonly owner: InAppOwnerAdapter) {}
  onModuleInit() { this.registry.register(new InAppNotificationProvider(database(this.prisma), this.owner, this.owner)); }
}

/** Original notification runtime/registry are imported, never replaced; SMTP ClientAuth stays unchanged. */
@Module({ imports: [ClientAuthModule, PluginRuntimeAccessModule, NotificationRuntimeModule], controllers: [InAppInboxController],
  providers: [InAppOwnerAdapter, RegisterInAppProvider, { provide: InAppInboxService, inject: [PrismaService, InAppOwnerAdapter],
    useFactory: (prisma: PrismaService, owner: InAppOwnerAdapter) => new InAppInboxService(database(prisma), owner, owner) }] })
export class InAppRuntimeModule {}
