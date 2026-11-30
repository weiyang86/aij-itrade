import { ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { Prisma } from "@prisma/client";
import { WORKSPACE_ADMIN_READ, WORKSPACE_ADMIN_MANAGE } from "../../../../scripts/workspace-admin-policy.cjs";
import { AuthService } from "../auth/auth.service";
import type { AdminSessionClaims } from "../auth/auth.types";
import { PrismaService } from "../prisma/prisma.service";
import { ManagementAccessService } from "../rbac/management-access.service";
import { PermissionsService } from "../rbac/permissions.service";
import { WorkspaceContextService } from "./workspace-context.service";
import { AuditProjectContext } from "../audit-log/audit-project-context";

@Injectable()
export class AdminWorkspaceAccessService {
  constructor(private readonly prisma: PrismaService, private readonly access: ManagementAccessService, private readonly permissions: PermissionsService,
    private readonly auth: AuthService, private readonly config: ConfigService, private readonly contexts: WorkspaceContextService, private readonly projects: AuditProjectContext) {}
  scope(operator: string, projectId: string):Prisma.AdminWorkspaceGrantWhereInput { return {sysUserId:operator,projectId,namespace:this.config.getOrThrow<string>("namespace"),status:"active",deletedAt:null,
    mode:{in:["read","manage"]},workspace:{is:{kind:"organization",status:"active",deletedAt:null,personalOwnerMemberId:null}}}; }
  run<T>(claims: AdminSessionClaims, workspaceId: string | null, write: boolean, operation:(tx:Prisma.TransactionClient, context:{projectId:string;canManage:boolean})=>Promise<T>, extraPermissions:string[]=[], beforeCommit?:(tx:Prisma.TransactionClient)=>Promise<void>):Promise<T> {
    if (!claims || (workspaceId!==null && !/^[A-Za-z0-9_-]{1,128}$/.test(workspaceId))) throw new ForbiddenException("Organization access denied");
    return this.access.database(()=>this.prisma.$transaction(async tx=>{
      const context=await this.assertInTransaction(tx,claims,workspaceId,write,extraPermissions);
      const value=await operation(tx,context);await this.auth.assertSessionInTransaction(tx,claims);if(beforeCommit)await beforeCommit(tx);return value;
    },{maxWait:3000,timeout:5000}));
  }
  /** Original authorization owner, usable inside the original Runtime transaction. */
  async assertInTransaction(tx:Prisma.TransactionClient, claims:AdminSessionClaims, workspaceId:string|null, write:boolean, extraPermissions:string[]=[]):Promise<{projectId:string;canManage:boolean}> {
      if (!claims || (workspaceId!==null && !/^[A-Za-z0-9_-]{1,128}$/.test(workspaceId))) throw new ForbiddenException("Organization access denied");
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('aij-admin-users-write'))`;
      await this.contexts.assertCurrentProjectInTransaction(tx);await this.auth.assertSessionInTransaction(tx,claims);
      const actor=await this.permissions.authorizeInTransaction(tx,claims.sub,[WORKSPACE_ADMIN_READ,...(write?[WORKSPACE_ADMIN_MANAGE]:[]),...extraPermissions]);
      const projectId=await this.projects.projectId(tx);let canManage=false;
      if(workspaceId!==null){
        const key="aij-client-workspace-membership:"+workspaceId;await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key},0))`;
        await tx.$queryRaw`SELECT g.id FROM public.admin_workspace_grant g JOIN public.client_workspace w ON w.id=g.workspace_id
          WHERE g.sys_user_id=${claims.sub} AND g.project_id=${projectId} AND g.namespace=${this.config.getOrThrow<string>("namespace")}
          AND g.workspace_id=${workspaceId} AND g.status='active' AND g.deleted_at IS NULL
          AND w.kind='organization' AND w.status='active' AND w.deleted_at IS NULL FOR SHARE OF g,w`;
        const grant=await tx.adminWorkspaceGrant.findFirst({where:{...this.scope(claims.sub,projectId),workspaceId}});
        if(!grant)throw new NotFoundException("Organization unavailable");
        canManage=grant.mode==='manage'&&actor.effectivePermissions.includes(WORKSPACE_ADMIN_MANAGE);
        if(write&&!canManage)throw new ForbiddenException("Organization maintenance denied");
      }
      return {projectId,canManage};
  }
}
