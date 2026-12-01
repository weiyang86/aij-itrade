import { auditKind, auditQuery, directory as originalDirectory } from "../../../components/ai-itrade/enterprise-business-audit/contract";
import type { AuditKind } from "../../../components/ai-itrade/enterprise-business-audit/types";
import type { AuditExportDirectory, AuditExportQuery, EnterpriseAuditExport, EnterpriseAuditExportToolbarProps } from "./types";

export const AUDIT_EXPORT_HEADER = '\ufeff"id","createdAt","module","action","status","actorId","resourceId","correlationId"\r\n';
const invalid = (): never => { throw new Error("Invalid audit export response"); };
function object(value: unknown, keys: readonly string[]): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value) || Object.keys(value).some(key => !keys.includes(key))) return invalid();
  return value as Record<string, unknown>;
}
export function exportQuery(value: unknown): AuditExportQuery {
  const q = object(value, ["enterpriseId", "resourceId", "correlationId", "status", "from", "to"]);
  const query = auditQuery({ ...q, page: 1, pageSize: 50 });
  return { enterpriseId: query.enterpriseId, from: query.from, to: query.to,
    ...(query.resourceId === undefined ? {} : { resourceId: query.resourceId }),
    ...(query.correlationId === undefined ? {} : { correlationId: query.correlationId }),
    ...(query.status === undefined ? {} : { status: query.status }) };
}
/** The host deliberately removes original list pagination, keeping every applied filter. */
export function exportQueryFromAuditQuery(query: import("../../../components/ai-itrade/enterprise-business-audit/types").AuditQuery): AuditExportQuery {
  const q = auditQuery(query);
  return exportQuery({ enterpriseId: q.enterpriseId, from: q.from, to: q.to,
    ...(q.resourceId === undefined ? {} : { resourceId: q.resourceId }),
    ...(q.correlationId === undefined ? {} : { correlationId: q.correlationId }),
    ...(q.status === undefined ? {} : { status: q.status }) });
}
export function exportDirectory(value: unknown, kind: AuditKind): AuditExportDirectory {
  const d = object(value, ["projectId", "enterprises", "kind"]);
  if (d.kind !== auditKind(kind)) return invalid();
  return { ...originalDirectory({ projectId: d.projectId, enterprises: d.enterprises }), kind };
}
export function validateAuditExport(value: unknown, kind: AuditKind, query: AuditExportQuery): EnterpriseAuditExport {
  const r = object(value, ["filename", "contentType", "csv", "total", "scope"]), q = exportQuery(query);
  const s = object(r.scope, ["enterpriseId", "kind", "from", "to"]);
  if (r.filename !== `business-audit-${auditKind(kind)}-${q.enterpriseId}.csv` || r.contentType !== "text/csv;charset=utf-8"
    || !Number.isSafeInteger(r.total) || Number(r.total) < 0 || Number(r.total) > 500
    || typeof r.csv !== "string" || r.csv.length > 750_000 || !r.csv.startsWith(AUDIT_EXPORT_HEADER) || !r.csv.endsWith("\r\n")
    || r.csv.split("\r\n").length !== Number(r.total) + 2
    || s.enterpriseId !== q.enterpriseId || s.kind !== kind || s.from !== q.from || s.to !== q.to) return invalid();
  return value as EnterpriseAuditExport; // Keep the original one-use identity-fence receipt.
}
export function exportDisabledReason(p: Pick<EnterpriseAuditExportToolbarProps, "kind" | "query" | "directory" | "canExport" | "pending" | "onExport">): string {
  if (!p.canExport) return "当前账号缺少业务审计导出权限。";
  if (!p.onExport) return "原审计导出接口尚未接入。";
  if (!p.kind || !p.query) return "请先应用当前企业、业务类型和时间筛选。";
  try {
    const q = exportQuery(p.query), d = p.directory && exportDirectory(p.directory, p.kind);
    if (!d || !d.enterprises.some(e => e.id === q.enterpriseId)) return "请先重新验证当前功能的导出企业授权。";
  } catch { return "请检查当前筛选和最多 90 天的明确时间范围。"; }
  return p.pending ? "正在重新验证授权并导出…" : "";
}
export function exportFailure(error: unknown): string {
  const status = error && typeof error === "object" && "status" in error ? Number(error.status) : 0;
  return ({ 400: "请检查 ID 和含时区的起止时间，范围不得超过 90 天。", 401: "登录已失效，请重新登录后验证导出授权。",
    403: "当前企业或功能的导出授权已失效，请重新验证。", 404: "当前企业或业务类型不可用，请重新验证。",
    409: "导出范围超过 500 条，请缩短时间范围或增加精确筛选后重试。",
    422: "导出范围超过限制，请缩短时间范围或增加精确筛选后重试。" } as Record<number, string>)[status]
    ?? "导出未完成，请重新验证授权后重试。";
}
