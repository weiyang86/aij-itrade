import { BadRequestException, Inject, Injectable, ServiceUnavailableException, UnauthorizedException } from "@nestjs/common";
import type { AdminRequest } from "../../../auth/auth.types";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import { ITRADE_BUSINESS_ACCESS, type ITradeBusinessAccess } from "../marketing-tasks/business-access.port";
import { MarketingEnterpriseQueryDto } from "../marketing-tasks/marketing-tasks.dto";
import { leadInput } from "../leads/leads.dto";
import type { PluginSettingsOwnerSnapshot } from "../plugin-settings/owner.port";
import { COMMUNICATION_CAPABILITIES, defaultCommunicationSettings, deserializeCommunicationSettings, parseCommunicationSettingsSnapshot, parseSaveCommunicationSettings, serializeCommunicationSettings } from "./contract";
import { ITRADE_COMMUNICATION_SETTINGS_OWNER, type CommunicationSettingsOwner } from "./owner.port";
export function projectCommunicationSettingsSnapshot(s: PluginSettingsOwnerSnapshot) {
  if ((s.configValue === null) !== (s.version === 0)) throw new ServiceUnavailableException("Communication settings unavailable");
  try { return parseCommunicationSettingsSnapshot({ settings: s.configValue === null ? defaultCommunicationSettings() : deserializeCommunicationSettings(s.configValue), version: s.version, source: s.version === 0 ? "default" : "saved",
    updatedAt: s.updatedAt === null ? null : new Date(s.updatedAt).toISOString(), auditLogId: s.auditLogId, canEdit: s.canEdit, capabilities: COMMUNICATION_CAPABILITIES }); }
  catch { throw new ServiceUnavailableException("Communication settings unavailable"); }
}
function emptyQuery(q: unknown) { if (!q || typeof q !== "object" || Array.isArray(q) || Reflect.ownKeys(q).length) throw new BadRequestException("Invalid communication settings query"); }
function admin(r: AdminRequest) { if (!r.user?.id || r.user.id !== r.adminSession?.sub) throw new UnauthorizedException("Administrator session required"); }
@Injectable()
export class CommunicationSettingsService {
  constructor(@Inject(ITRADE_COMMUNICATION_SETTINGS_OWNER) private readonly owner: CommunicationSettingsOwner, @Inject(ITRADE_BUSINESS_ACCESS) private readonly access: ITradeBusinessAccess) {}
  async read(request: AdminRequest, query: unknown) { admin(request); emptyQuery(query); return projectCommunicationSettingsSnapshot(await this.owner.read(request)); }
  async save(request: AdminRequest, input: unknown, query: unknown) {
    admin(request); emptyQuery(query); let parsed; try { parsed = parseSaveCommunicationSettings(input); } catch { throw new BadRequestException("Invalid communication settings"); }
    const configValue = serializeCommunicationSettings(parsed.settings), result = projectCommunicationSettingsSnapshot(await this.owner.save(request, { expectedVersion: parsed.expectedVersion, configValue }));
    if (result.version !== parsed.expectedVersion + 1 || serializeCommunicationSettings(result.settings) !== configValue) throw new ServiceUnavailableException("Communication settings unavailable"); return result;
  }
  client(request: ClientRequest, input: unknown) { const q = leadInput(MarketingEnterpriseQueryDto, input);
    return this.access.run(request, "view", { enterpriseId: q.enterpriseId, kind: "marketing-task", event: "marketing-task.communication-settings" }, async s => (await this.owner.readInTransaction(s.tx, s.projectId)).settings);
  }
}
