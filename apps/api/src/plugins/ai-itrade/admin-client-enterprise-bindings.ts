import { NotFoundException, ServiceUnavailableException } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import { WORKSPACE_ADMIN_READ } from "../../../../../scripts/workspace-admin-policy.cjs";
import { adminWorkspaceGrantScope } from "../../client-workspaces/admin-workspace-access.service";
import type { PluginRuntimeAccessService } from "../../plugin-runtime/plugin-runtime-access.service";

type DirectoryActor = { id: string; isSuperAdmin: boolean; effectivePermissions: readonly string[] };

/** The business affiliation is the registered home in this project. Workspace grants only scope who can see it. */
export async function readClientEnterpriseBindings(tx: Prisma.TransactionClient,
  plugins: Pick<PluginRuntimeAccessService, "projectId" | "assertEnabledInTransaction">,
  actor: DirectoryActor, namespace: string, memberIds: string[]) {
  if (!actor.isSuperAdmin && !actor.effectivePermissions.includes(WORKSPACE_ADMIN_READ)) return undefined;

  let projectId: string;
  try { projectId = await plugins.projectId(tx); }
  catch (error) {
    if (error instanceof ServiceUnavailableException) return undefined;
    throw error;
  }
  try { await plugins.assertEnabledInTransaction(tx, projectId, "ai-itrade"); }
  catch (error) {
    if (error instanceof NotFoundException) return undefined;
    throw error;
  }

  const homes = await tx.iTradeMemberHome.findMany({
    where: { projectId, memberId: { in: memberIds }, enterprise: { is: { status: "active", workspace: { is: {
      kind: "organization", status: "active", deletedAt: null, personalOwnerMemberId: null,
      ...(actor.isSuperAdmin ? {} : { adminGrants: { some: adminWorkspaceGrantScope(actor.id, projectId, namespace) } })
    } } } } },
    select: { memberId: true, enterprise: { select: { name: true } } }
  });
  return new Map(homes.map(home => [home.memberId, home.enterprise.name]));
}
