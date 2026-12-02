import type { Prisma } from "@prisma/client";
import type { AdminRequest } from "../../../auth/auth.types";
import type { PluginSettingsOwnerSnapshot, PluginSettingsOwnerSave } from "../plugin-settings/owner.port";
import type { BusinessLanguage, ClientCommunicationSettings } from "./contract";
export const ITRADE_COMMUNICATION_SETTINGS_OWNER = "ITRADE_COMMUNICATION_SETTINGS_OWNER";
export interface CommunicationSettingsOwner {
  read(request: AdminRequest): Promise<PluginSettingsOwnerSnapshot>;
  save(request: AdminRequest, input: PluginSettingsOwnerSave): Promise<PluginSettingsOwnerSnapshot>;
  readInTransaction(tx: Prisma.TransactionClient, trustedProjectId: string): Promise<{ settings: ClientCommunicationSettings; projectDefaultLanguage: BusinessLanguage }>;
}
