import type { ClientApi } from "@aij/sdk";
import type { ReactNode } from "react";

export const AUDIT_KINDS = ["marketing-task", "trade-document", "marketing-campaign", "marketing-task-lead"] as const;
export type AuditKind = typeof AUDIT_KINDS[number];
export const AUDIT_KIND_LABELS: Record<AuditKind, string> = {
  "marketing-task": "营销任务", "trade-document": "贸易单据", "marketing-campaign": "营销活动", "marketing-task-lead": "营销线索",
};
export const AUDIT_KIND_PERMISSIONS: Record<AuditKind, string> = {
  "marketing-task": "plugin.ai-itrade.marketing-ledger.view", "trade-document": "plugin.ai-itrade.trade-ledger.view",
  "marketing-campaign": "plugin.ai-itrade.campaign-ledger.view", "marketing-task-lead": "plugin.ai-itrade.lead-ledger.view",
};
export type AuditAuthority = { canReadAudit: boolean; canViewBusinessAudit: boolean; allowedKinds: readonly AuditKind[] };
export type EnterpriseDirectory = { projectId: string; enterprises: { id: string; name: string; synthetic: boolean }[] };
export type AuditSource = { kind: AuditKind; recordId: string; enterpriseId: string; available: boolean; reason?: string };
export type AuditRow = {
  id: string; createdAt: string; module: "ai-itrade-business"; action: string; status: "success" | "failed";
  actor: { id: string | null; identityType: "SysUser" | "ClientMember" | "unclassified" };
  resourceType: string; resourceId: string; correlationId: string | null; source: AuditSource | null;
};
export type AuditDraft = { resourceId: string; correlationId: string; status: "" | "success" | "failed"; from: string; to: string };
export type AuditQuery = { enterpriseId: string; resourceId?: string; correlationId?: string; status?: "success" | "failed";
  from: string; to: string; page: number; pageSize: number };
export type AuditPage = { items: AuditRow[]; total: number; page: number; pageSize: number;
  scope: { enterpriseId: string; kind: AuditKind; from: string; to: string } };
export type AuditApi = {
  enterprises(kind: AuditKind, signal: AbortSignal): Promise<EnterpriseDirectory>;
  list(kind: AuditKind, query: AuditQuery, signal: AbortSignal): Promise<AuditPage>;
  detail(kind: AuditKind, id: string, query: AuditQuery, signal: AbortSignal): Promise<AuditRow>;
};
export type AuditTransport = ClientApi;
/** URL inputs are selectors only. Authority comes from the original Admin context. */
export type AuditSelectors = Record<string, unknown>;
export type EnterpriseBusinessAuditProps = AuditAuthority & {
  identityKey: string; api?: AuditApi; initialSelectors?: AuditSelectors;
  onSelectionChange?: (query: string) => void;
  onAccessRejected?: (status: 401 | 403) => void;
  canOpenSource?: (source: AuditSource) => boolean;
  /** The host rechecks the original source API before navigating to the fixed ledger URL. */
  onOpenSource?: (source: AuditSource, signal: AbortSignal) => Promise<void>;
  renderExport?: (value: { kind: AuditKind | null; query: AuditQuery | null; draft: AuditDraft; ready: boolean }) => ReactNode;
};
