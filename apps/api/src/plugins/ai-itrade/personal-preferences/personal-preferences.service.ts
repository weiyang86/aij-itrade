import { ConflictException, HttpException, Inject, Injectable, ServiceUnavailableException } from "@nestjs/common";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import { ITRADE_PERSONAL_PREFERENCES_ACCESS, type PersonalPreferencesAccess } from "./access.port";
import { personalPreferencesInput, personalPreferencesQuery, serializePersonalPreferences } from "./personal-preferences.dto";
import { PersonalPreferencesRepository } from "./personal-preferences.repository";
import type { PersonalPreferencesDto } from "./types";

@Injectable()
export class PersonalPreferencesService {
  constructor(@Inject(ITRADE_PERSONAL_PREFERENCES_ACCESS) private readonly access: PersonalPreferencesAccess,
    private readonly repository: PersonalPreferencesRepository) {}

  read(request: ClientRequest, query: unknown = {}): Promise<PersonalPreferencesDto> {
    personalPreferencesQuery(query);
    return this.available(() => this.access.run(request, "read", async scope =>
      serializePersonalPreferences(scope, await this.repository.read(scope))));
  }

  save(request: ClientRequest, input: unknown): Promise<PersonalPreferencesDto> {
    const body = personalPreferencesInput(input);
    return this.available(() => this.access.run(request, "save", async scope => {
      const before = serializePersonalPreferences(scope, await this.repository.read(scope));
      if (before.revision !== body.expectedRevision) throw new ConflictException("Personal preferences revision conflict");
      const after = serializePersonalPreferences(scope, await this.repository.save(scope, body));
      await scope.tx.auditLog.create({ data: {
        module: "ai-itrade", action: "personal-preferences.save", userId: scope.memberId,
        method: "PUT", path: "/api/client/plugins/ai-itrade/personal-preferences", status: "success",
        resourceType: "ai_itrade_personal_preference", resourceId: JSON.stringify([scope.projectId, scope.memberId]),
        requestSummary: { correlationId: scope.correlationId, projectId: scope.projectId, memberId: scope.memberId },
        beforeData: { ...before }, afterData: { ...after },
      } });
      return after;
    }));
  }

  private async available<T>(operation: () => Promise<T>): Promise<T> {
    try { return await operation(); }
    catch (error) {
      if (error instanceof HttpException) throw error;
      throw new ServiceUnavailableException("Personal preferences unavailable");
    }
  }
}
