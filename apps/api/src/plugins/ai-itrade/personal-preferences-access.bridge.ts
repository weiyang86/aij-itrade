import { createHash } from "node:crypto";
import { HttpException, ServiceUnavailableException, UnauthorizedException } from "@nestjs/common";
import type { ClientAuthService } from "../../client-auth/client-auth.service";
import type { ClientRequest } from "../../client-auth/client-auth.security";
import type { ConfigurationService } from "../../configuration/configuration.service";
import type { PluginRuntimeAccessService } from "../../plugin-runtime/plugin-runtime-access.service";
import type { PrismaService } from "../../prisma/prisma.service";
import type { PersonalPreferencesAccess, PersonalPreferencesScope } from "./personal-preferences/access.port";

type PortalProjection = Awaited<ReturnType<ConfigurationService["readITradePortalSettingsInTransaction"]>>;
type Scope = PersonalPreferencesScope & { portal: PortalProjection; sessionKey: string };
/** Original auth/project/plugin/config owners in one short transaction. No Workspace or grant is fabricated. */
export class ITradePersonalPreferencesAccess implements PersonalPreferencesAccess {
  constructor(private readonly prisma: Pick<PrismaService, "$transaction" | "readiness">,
    private readonly auth: Pick<ClientAuthService, "assertSessionInTransaction">,
    private readonly plugins: Pick<PluginRuntimeAccessService, "projectId" | "assertEnabledInTransaction">,
    private readonly configuration: Pick<ConfigurationService, "readITradePortalSettingsInTransaction">) {}
  async run<T>(request: ClientRequest, action: "read" | "save", operation: (scope: Scope) => Promise<T>): Promise<T> {
    const claims = request.clientClaims;
    if (!claims || !request.client?.id || request.client.id !== claims.sub || !claims.sessionId || !Number.isSafeInteger(claims.tokenVersion) || claims.tokenVersion < 0 || !["read", "save"].includes(action)) throw new UnauthorizedException("Client session required");
    if (!(await this.prisma.readiness()).ready) throw new ServiceUnavailableException("Personal settings unavailable");
    const identity = Object.freeze({ sub: claims.sub, sessionId: claims.sessionId, tokenVersion: claims.tokenVersion });
    try {
      return await this.prisma.$transaction(async tx => {
        const projectId = await this.plugins.projectId(tx);
        const projects = await tx.$queryRaw<{ id: string }[]>`SELECT p.id FROM public.project_profile p JOIN public.organization_profile o ON o.id=p.organization_id
          WHERE p.id=${projectId} AND p.status='active' AND p.deleted_at IS NULL AND o.status='active' AND o.deleted_at IS NULL FOR SHARE OF p,o`;
        if (projects.length !== 1) throw new ServiceUnavailableException("Project unavailable");
        const check = async () => {
          if (await this.plugins.projectId(tx) !== projectId) throw new ServiceUnavailableException("Project changed");
          await this.plugins.assertEnabledInTransaction(tx, projectId, "ai-itrade");
          await this.auth.assertSessionInTransaction(tx, identity);
        };
        await check();
        const portal = await this.configuration.readITradePortalSettingsInTransaction(tx, projectId);
        const scope: Scope = { tx, projectId, memberId: identity.sub, correlationId: request.correlationId ?? null,
          defaultBusinessLanguage: portal.settings.defaultBusinessLanguage, portal,
          sessionKey: createHash("sha256").update("ai-itrade-personal-ui:" + identity.sessionId).digest("hex") };
        const result = await operation(Object.freeze(scope)); await check(); return result;
      }, { maxWait: 3000, timeout: 5000 });
    } catch (error) { if (error instanceof HttpException) throw error; throw new ServiceUnavailableException("Personal settings unavailable"); }
  }
  context(request: ClientRequest) {
    return this.run(request, "read", async scope => {
      const project = await scope.tx.projectProfile.findUnique({ where: { id: scope.projectId }, select: { name: true } });
      const member = await scope.tx.memberUser.findUnique({ where: { id: scope.memberId }, select: { nickname: true } });
      if (!project || !member) throw new ServiceUnavailableException("Personal context unavailable");
      return { projectId: scope.projectId, memberId: scope.memberId, projectName: project.name, displayName: member.nickname,
        sessionKey: scope.sessionKey, portal: scope.portal };
    });
  }
}
export type ITradePersonalPortalContext = Awaited<ReturnType<ITradePersonalPreferencesAccess["context"]>>;
