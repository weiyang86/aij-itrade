import type { AuditKind, AuditQuery, EnterpriseDirectory } from "../../../components/ai-itrade/enterprise-business-audit/types";

export type AuditExportQuery = Omit<AuditQuery, "page" | "pageSize">;
export type AuditExportDirectory = EnterpriseDirectory & { kind: AuditKind };
export type EnterpriseAuditExport = {
  filename: string; contentType: "text/csv;charset=utf-8"; csv: string; total: number;
  scope: { enterpriseId: string; kind: AuditKind; from: string; to: string };
};
export type AuditExportApi = {
  directory(kind: AuditKind, signal?: AbortSignal): Promise<AuditExportDirectory>;
  export(kind: AuditKind, query: AuditExportQuery, signal?: AbortSignal): Promise<EnterpriseAuditExport>;
  /** Root's original guarded download sink, protected by the SAME identity fence receipt. */
  deliver(value: EnterpriseAuditExport): void;
};
/** All selection and state controlled by the original audit host; no second filter or directory UI. */
export type EnterpriseAuditExportToolbarProps = {
  kind: AuditKind | null; query: AuditExportQuery | null; directory: AuditExportDirectory | null;
  canExport: boolean; pending: boolean; error?: string; notice?: string;
  onExport?: () => void;
};
