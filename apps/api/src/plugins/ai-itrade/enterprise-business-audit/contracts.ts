import { ITRADE_ADMIN_PERMISSIONS } from "../admin-access/types";
import { AUDIT_PERMISSION } from "../../../../../../scripts/audit-policy.cjs";

export const BUSINESS_AUDIT_PERMISSION = "plugin.ai-itrade.business-audit.view";
export const PLATFORM_AUDIT_PERMISSION = AUDIT_PERMISSION;
/** One chosen original domain permission, never an OR/union of the four. */
export const BUSINESS_AUDIT_KINDS = Object.freeze({
  "marketing-task": { ownerKind: "marketing", permission: ITRADE_ADMIN_PERMISSIONS.marketing },
  "trade-document": { ownerKind: "trade", permission: ITRADE_ADMIN_PERMISSIONS.trade },
  "marketing-campaign": { ownerKind: "campaign", permission: ITRADE_ADMIN_PERMISSIONS.campaign },
  "marketing-task-lead": { ownerKind: "lead", permission: ITRADE_ADMIN_PERMISSIONS.lead },
} as const);
export type BusinessAuditKind = keyof typeof BUSINESS_AUDIT_KINDS;
export type EnterpriseDirectory = { projectId: string; enterprises: { id: string; name: string; synthetic: boolean }[] };
export type AuditStatus = "success" | "failed";
export type BusinessAuditRow = {
  id: string; createdAt: string; module: "ai-itrade-business"; action: string; status: AuditStatus;
  actor: { id: string | null; identityType: "SysUser" | "ClientMember" | "unclassified" };
  resourceType: string; resourceId: string; correlationId: string | null;
  source: { kind: BusinessAuditKind; recordId: string; enterpriseId: string; available: boolean; reason?: string } | null;
};
export type BusinessAuditScope = { enterpriseId: string; kind: BusinessAuditKind; from: string; to: string };
export type BusinessAuditPage = {
  items: BusinessAuditRow[]; total: number; page: number; pageSize: number; scope: BusinessAuditScope;
};
/** Only this projection crosses the original AuditQueryService boundary. No raw JSON/text fields. */
export type AuditOwnerRow = {
  id: string; createdAt: Date | string; module: string; action: string; status: string;
  actorId: string | null; resourceType: string; resourceId: string; correlationId: string | null;
  sourceKind: BusinessAuditKind; sourceRecordId: string; sourceEnterpriseId: string;
};
export type AuditOwnerPage = { items: AuditOwnerRow[]; total: number };
