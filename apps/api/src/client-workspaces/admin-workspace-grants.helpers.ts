import { ServiceUnavailableException } from "@nestjs/common";
import type { AdminWorkspaceGrant } from "@prisma/client";
import { createHash } from "node:crypto";

export type GrantState = { mode: "read" | "manage"; status: "active" | "revoked" };

/** Every persisted field participates, including soft deletion and trusted scope. */
export function adminWorkspaceGrantVersion(grant: AdminWorkspaceGrant): string {
  return createHash("sha256").update(JSON.stringify([
    grant.id, grant.namespace, grant.projectId, grant.sysUserId, grant.workspaceId,
    grant.mode, grant.status, grant.createdAt.toISOString(), grant.updatedAt.toISOString(), grant.deletedAt?.toISOString() ?? null
  ])).digest("hex");
}

export function adminWorkspaceGrantState(grant: AdminWorkspaceGrant): GrantState {
  if (grant.mode !== "read" && grant.mode !== "manage") throw new ServiceUnavailableException("Grant state unavailable");
  // Legacy suspended/deleted rows remain addressable, but are never presented as effective.
  return { mode: grant.mode, status: grant.status === "active" && !grant.deletedAt ? "active" : "revoked" };
}

export function adminWorkspaceGrantView(grant: AdminWorkspaceGrant) {
  return { ...adminWorkspaceGrantState(grant), version: adminWorkspaceGrantVersion(grant) };
}

export function nextAdminWorkspaceGrantTime(current: Date): Date {
  return new Date(Math.max(Date.now(), current.getTime() + 1));
}
