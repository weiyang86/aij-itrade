import { ForbiddenException, HttpException, NotFoundException, ServiceUnavailableException, UnauthorizedException } from "@nestjs/common";
import type { ClientClaims } from "../../../client-auth/client-auth.security";
import type { InAppAccessPort, InAppAuditEvent, InAppAuditPort, InAppDatabase, InAppScope, InAppTransaction } from "./in-app.contract";
import { SqlInAppStore } from "./in-app.store";
import type { InAppStore } from "./in-app.store";
import { inAppId, inAppKey, parseInAppQuery } from "./in-app.validation";

export class InAppInboxService {
  constructor(private readonly db: InAppDatabase, private readonly access: InAppAccessPort,
    private readonly audit: InAppAuditPort, private readonly store: InAppStore = new SqlInAppStore()) {}

  private run<T>(claims: ClientClaims, action: InAppAuditEvent["action"], correlationId: string | undefined,
    work: (tx: InAppTransaction, scope: InAppScope) => Promise<{ result: T; resourceId?: string; changed?: boolean }>): Promise<T> {
    if (!claims || !inAppKey(claims.sub) || !inAppKey(claims.sessionId) || !Number.isSafeInteger(claims.tokenVersion) || claims.tokenVersion < 0) {
      throw new UnauthorizedException("Invalid client session");
    }
    return this.db.$transaction(async tx => {
      const scope = await this.access.client(tx, claims);
      if (scope.recipientId !== claims.sub) throw new UnauthorizedException("Invalid client session");
      const { result, resourceId, changed } = await work(tx, scope);
      await this.audit.record(tx, { action, ...scope, resourceId, changed, ...(inAppKey(correlationId) ? { correlationId } : {}) });
      // No body/result escapes before audit and original final auth + plugin fence pass.
      await this.access.recheckClient(tx, claims, scope);
      return result;
    }).catch((error: unknown) => {
      // A database/audit adapter may carry raw SQL/context; expose only fixed safe errors.
      const status = error instanceof HttpException ? error.getStatus() : 503;
      if (status === 401) throw new UnauthorizedException("Invalid client session");
      if (status === 403) throw new ForbiddenException("Notification inbox unavailable");
      if (status === 404) throw new NotFoundException("Notification not found");
      throw new ServiceUnavailableException("Notification inbox unavailable");
    });
  }
  list(claims: ClientClaims, rawQuery: unknown, correlationId?: string) {
    const query = parseInAppQuery(rawQuery);
    return this.run(claims, "in_app_listed", correlationId, async (tx, scope) => ({ result: await this.store.list(tx, scope, query) }));
  }
  get(claims: ClientClaims, rawId: unknown, correlationId?: string) {
    const id = inAppId(rawId);
    return this.run(claims, "in_app_opened", correlationId, async (tx, scope) => ({ result: await this.store.get(tx, scope, id), resourceId: id }));
  }
  markRead(claims: ClientClaims, rawId: unknown, correlationId?: string) {
    const id = inAppId(rawId);
    return this.run(claims, "in_app_read", correlationId, async (tx, scope) => {
      const { changed, ...result } = await this.store.markRead(tx, scope, id);
      return { result, resourceId: id, changed };
    });
  }
}
