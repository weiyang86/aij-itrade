import { auditId, auditKind, auditPage, auditQuery, directory, row } from "./contract";
import type { AuditApi, AuditQuery, AuditTransport } from "./types";
export const BUSINESS_AUDIT_PATH = "/admin/plugins/ai-itrade/business-audit";
const queryString = (q: AuditQuery) => new URLSearchParams(Object.fromEntries(Object.entries(auditQuery(q)).map(([k, v]) => [k, String(v)]))).toString();
/** Original SDK transport owns credentials/envelope/errors; no custom fetch/auth/session here. */
export function createEnterpriseBusinessAuditApi(request: AuditTransport): AuditApi {
  return {
    async enterprises(kind, signal) { return directory(await request<unknown>(`${BUSINESS_AUDIT_PATH}/${auditKind(kind)}/enterprises`, { signal })); },
    async list(kind, query, signal) {
      const k = auditKind(kind), q = auditQuery(query);
      return auditPage(await request<unknown>(`${BUSINESS_AUDIT_PATH}/${k}?${queryString(q)}`, { signal }), k, q);
    },
    async detail(kind, id, query, signal) {
      const k = auditKind(kind), q = auditQuery(query), recordId = auditId(id);
      return row(await request<unknown>(`${BUSINESS_AUDIT_PATH}/${k}/${encodeURIComponent(recordId)}?${queryString(q)}`, { signal }), k, q, recordId);
    },
  };
}
