import type { ClientApi } from "@aij/sdk";
import type { SideEffectFence } from "../../_host/side-effect-fence";
import { auditKind } from "../../../components/ai-itrade/enterprise-business-audit/contract";
import { exportDirectory, exportQuery, validateAuditExport } from "./model";
import type { AuditExportApi, EnterpriseAuditExport } from "./types";

export const ENTERPRISE_AUDIT_EXPORT_PATH = "/admin/plugins/ai-itrade/business-audit";
/** Use the original SysUser SDK transport and host identity fence. Every click calls the server;
 * no cached CSV, new auth context, persistent URL, second download owner or client credentials.
 */
export function createEnterpriseAuditExportApi(request: ClientApi, fence: SideEffectFence,
  onDownload: (value: EnterpriseAuditExport) => void, onDenied?: () => void): AuditExportApi {
  async function call<T extends object>(signal: AbortSignal | undefined, operation: () => Promise<T>): Promise<T> {
    const ticket = fence.begin();
    const check = () => {
      if (signal?.aborted) throw Object.assign(new Error("Audit export cancelled"), { name: "AbortError" });
      fence.issue({}, ticket);
    };
    try { check(); const value = await operation(); check(); return fence.issue(value, ticket); }
    catch (error) {
      check(); // Old identity/aborted 401 and 403 cannot invalidate the current identity.
      if (error && typeof error === "object" && "status" in error && [401, 403].includes(Number(error.status))) { fence.invalidate(); onDenied?.(); }
      throw error;
    }
  }
  return {
    directory: (kind, signal) => call(signal, async () => exportDirectory(await request<unknown>(
      `${ENTERPRISE_AUDIT_EXPORT_PATH}/${auditKind(kind)}/export-directory`, { signal, cache: "no-store" }), kind)),
    export: (kind, input, signal) => call(signal, async () => {
      const query = exportQuery(input), qs = new URLSearchParams(Object.entries(query));
      return validateAuditExport(await request<unknown>(`${ENTERPRISE_AUDIT_EXPORT_PATH}/${auditKind(kind)}/export?${qs}`,
        { signal, cache: "no-store" }), kind, query);
    }),
    deliver: value => fence.deliver(value, onDownload),
  };
}
