import type { NotificationDeliveryContext, NotificationDeliveryReceipt, NotificationProvider } from "../notification-provider";
import type { InAppAccessPort, InAppAuditPort, InAppDatabase } from "./in-app.contract";
import { SqlInAppStore } from "./in-app.store";
import type { InAppStore } from "./in-app.store";
import { validateInAppDelivery } from "./in-app.validation";

/** Only the original NotificationDeliveryService may supply trusted delivery context. */
export class InAppNotificationProvider implements NotificationProvider {
  readonly channelType = "in_app" as const;
  readonly requiresSecretRef = false;
  constructor(private readonly db: InAppDatabase, private readonly access: InAppAccessPort,
    private readonly audit: InAppAuditPort, private readonly store: InAppStore = new SqlInAppStore()) {}

  async deliver(context: NotificationDeliveryContext): Promise<NotificationDeliveryReceipt> {
    validateInAppDelivery(context);
    try {
      return await this.db.$transaction(async tx => {
        const projectId = await this.access.project(tx, context.projectId);
        if (projectId !== context.projectId) throw Error();
        const scope = { projectId, recipientId: context.recipientId };
        await this.access.recipient(tx, scope);
        const receipt = await this.store.put(tx, context);
        if (receipt.created) await this.audit.record(tx, { action: "in_app_delivered", ...scope, resourceId: receipt.id, correlationId: context.correlationId });
        if (await this.access.project(tx, projectId) !== projectId) throw Error();
        await this.access.recipient(tx, scope);
        return { providerMessageId: receipt.id };
      });
    } catch {
      // Retry belongs to RuntimeJob; SQL / audit / recipient errors must not leak content.
      throw new Error("IN_APP_DELIVERY_UNAVAILABLE");
    }
  }
}
