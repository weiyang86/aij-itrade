import { Injectable } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { AdminListDto } from "../admin/dto";
import { PrismaService } from "../prisma/prisma.service";
import { ManagementAccessService } from "../rbac/management-access.service";
import { PermissionsService } from "../rbac/permissions.service";

// SysUser is the administrator identity owner. Workspace membership is intentionally absent.
const accountSelect = { id: true, username: true, realName: true, status: true, isSuperAdmin: true,
  userRoles: { where: { role: { deletedAt: null } }, orderBy: { roleId: "asc" },
    select: { role: { select: { id: true, roleCode: true, roleName: true, status: true } } } } } as const;
const activeRole = { role: { status: "active", deletedAt: null } } as const;

@Injectable()
export class AuthorizationOverviewService {
  constructor(private readonly prisma: PrismaService, private readonly access: ManagementAccessService,
    private readonly permissions: PermissionsService) {}

  list(query: AdminListDto, operatorId: string) {
    const where: Prisma.SysUserWhereInput = { deletedAt: null, ...(query.status ? { status: query.status } : {}),
      ...(query.q ? { OR: [{ username: { contains: query.q, mode: "insensitive" } }, { realName: { contains: query.q, mode: "insensitive" } }] } : {}) };
    return this.access.database(() => this.prisma.$transaction(async tx => {
      // Recheck BOTH requirements in the same snapshot as the result, beyond the global route guard.
      await this.permissions.authorizeInTransaction(tx, operatorId, ["admin.user.manage", "admin.role.manage"]);
      const [users, total, totalAccounts, activeAccounts, disabledAccounts, accountsWithActiveRoles,
        unassignedActiveAccounts, activeSuperAdministrators, activeRoles] = await Promise.all([
        tx.sysUser.findMany({ where, select: accountSelect, orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          skip: (query.page - 1) * query.pageSize, take: query.pageSize }),
        tx.sysUser.count({ where }), tx.sysUser.count({ where: { deletedAt: null } }),
        tx.sysUser.count({ where: { deletedAt: null, status: "active" } }),
        tx.sysUser.count({ where: { deletedAt: null, status: "disabled" } }),
        tx.sysUser.count({ where: { deletedAt: null, status: "active", userRoles: { some: activeRole } } }),
        tx.sysUser.count({ where: { deletedAt: null, status: "active", isSuperAdmin: false, userRoles: { none: activeRole } } }),
        tx.sysUser.count({ where: { deletedAt: null, status: "active", isSuperAdmin: true } }),
        tx.sysRole.count({ where: { status: "active", deletedAt: null } })
      ]);
      const items = await Promise.all(users.map(async user => {
        // The original owner alone merges roles, filters disabled grants, expands dictionary read,
        // and resolves super administrators. Disabled accounts have no usable authorization.
        const resolved = user.status === "active" ? await this.permissions.resolveInTransaction(tx, user.id) : null;
        return { id: user.id, username: user.username, realName: user.realName, status: user.status, isSuperAdmin: user.isSuperAdmin,
          assignedRoles: user.userRoles.map(link => link.role), effectiveRoleCodes: resolved?.roles ?? [],
          effectivePermissions: resolved?.effectivePermissions ?? [],
          authorizationState: user.status !== "active" ? "disabled" : user.isSuperAdmin ? "super_admin"
            : resolved!.roles.length ? "role_assigned" : "unassigned" };
      }));
      return { items, total, page: query.page, pageSize: query.pageSize, generatedAt: new Date().toISOString(),
        summary: { scope: "all_non_deleted_administrators", totalAccounts, activeAccounts, disabledAccounts,
          accountsWithActiveRoles, unassignedActiveAccounts, activeSuperAdministrators, activeRoles,
          registeredAuthorizationPages: { status: "not_delivered", reason: "尚无授权页面覆盖统计口径。" },
          enabledDataScopePolicies: { status: "not_delivered", reason: "当前项目尚未装配通用资料范围策略及跨组织统计；企业业务仍按原显式授权执行。" } } };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, maxWait: 2000, timeout: 10000 }));
  }
}
