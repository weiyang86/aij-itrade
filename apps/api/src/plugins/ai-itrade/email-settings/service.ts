import { BadRequestException, Injectable, ServiceUnavailableException, UnauthorizedException } from "@nestjs/common";
import type { AdminRequest } from "../../../auth/auth.types";
import { parseEmailSettings, parseSaveEmailSettings, type EmailSettingsSnapshot } from "./contract";
import { EmailSettingsOwner } from "./owner.port";

function admin(request: AdminRequest, query: unknown) {
  if (!request.user?.id || request.user.id !== request.adminSession?.sub) throw new UnauthorizedException("Administrator session required");
  if (!query || typeof query !== "object" || Array.isArray(query) || Reflect.ownKeys(query).length) throw new BadRequestException("Invalid email settings query");
}
export function projectEmailSettingsSnapshot(input: EmailSettingsSnapshot): EmailSettingsSnapshot {
  try {
    const settings = parseEmailSettings(input.settings);
    if (!Number.isSafeInteger(input.version) || input.version < 0 || input.version > 2147483647 ||
        typeof input.canEdit !== "boolean" || typeof input.canManageSecrets !== "boolean" || input.externalVerification !== "not_run" ||
        typeof input.credentials?.username !== "boolean" || typeof input.credentials.password !== "boolean" ||
        (input.version === 0 ? input.updatedAt !== null || input.auditLogId !== null :
          typeof input.updatedAt !== "string" || new Date(input.updatedAt).toISOString() !== input.updatedAt ||
          typeof input.auditLogId !== "string" || !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/.test(input.auditLogId))) throw new Error();
    return { settings, version: input.version, updatedAt: input.updatedAt, auditLogId: input.auditLogId,
      credentials: { username: input.credentials.username, password: input.credentials.password },
      canEdit: input.canEdit, canManageSecrets: input.canManageSecrets, externalVerification: "not_run" };
  } catch { throw new ServiceUnavailableException("Email settings unavailable"); }
}
@Injectable()
export class EmailSettingsService {
  constructor(private readonly owner: EmailSettingsOwner) {}
  async read(request: AdminRequest, query: unknown = {}) {
    admin(request, query); return projectEmailSettingsSnapshot(await this.owner.read(request));
  }
  async save(request: AdminRequest, input: unknown, query: unknown = {}) {
    admin(request, query);
    let parsed;
    try { parsed = parseSaveEmailSettings(input); } catch { throw new BadRequestException("Invalid email settings"); }
    const result = projectEmailSettingsSnapshot(await this.owner.save(request, parsed));
    if (result.version !== parsed.expectedVersion + 1 || JSON.stringify(result.settings) !== JSON.stringify(parsed.settings)) throw new ServiceUnavailableException("Email settings unavailable");
    return result;
  }
}
