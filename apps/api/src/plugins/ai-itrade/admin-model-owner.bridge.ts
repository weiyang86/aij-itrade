import { ForbiddenException, NotFoundException } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import type { AdminRequest } from "../../auth/auth.types";
import { AiCenterAdministrativeReadOwner, type AdministrativeRunBinding } from "../aij-ai/ai-center-administrative-read";
import type { ITradeAdminBusinessAccess } from "./admin-access";
import { ITRADE_ADMIN_PERMISSIONS } from "./admin-access";
import type { ModelRunsQuery } from "./admin-model-operations/dto";
import { MODEL_OPERATIONS_EXPORT_PERMISSION, type AdminModelOperationsOwner, type RunSource } from "./admin-model-operations/owner.port";
import { runDetail, runsPage } from "./admin-model-operations/projection";

type Binding = { enterprise_id: string; record_id: string; prompt_version: string; kind: "marketing" | "trade" };
/** No model data store. Original AI read owner and original explicit Admin enterprise grants compose in ONE transaction. */
export class ITradeAdminModelOwnerBridge implements AdminModelOperationsOwner {
  constructor(private readonly original: AiCenterAdministrativeReadOwner, private readonly business: ITradeAdminBusinessAccess) {}
  async list(request: AdminRequest, query: ModelRunsQuery) {
    return runsPage(await this.original.list(request, query), query.page, query.pageSize);
  }
  read(request: AdminRequest, id: string) { return this.detail(request, id, []); }
  export(request: AdminRequest, id: string) { return this.detail(request, id, [MODEL_OPERATIONS_EXPORT_PERMISSION]); }
  private async detail(request: AdminRequest, id: string, required: string[]) {
    const result = await this.original.read(request, id, required, (tx, binding) => this.source(tx, request, binding));
    return runDetail(result);
  }
  private async source(tx: Prisma.TransactionClient, request: AdminRequest, binding: AdministrativeRunBinding) {
    const rows = await tx.$queryRaw<Binding[]>`
      SELECT enterprise_id,record_id,prompt_version,'marketing'::text AS kind FROM public.ai_itrade_marketing_generation
        WHERE project_id=${binding.projectId} AND ai_run_id=${binding.runId}
      UNION ALL
      SELECT enterprise_id,record_id,prompt_version,'trade'::text AS kind FROM public.ai_itrade_trade_recognition
        WHERE project_id=${binding.projectId} AND ai_run_id=${binding.runId}
      UNION ALL
      SELECT enterprise_id,record_id,prompt_version,'trade'::text AS kind FROM public.ai_itrade_trade_analysis
        WHERE project_id=${binding.projectId} AND ai_run_id=${binding.runId}`;
    if (rows.length !== 1) return { source: null, sourceStatus: "unmapped" as const };
    const row = rows[0];
    try {
      await this.business.assertRecordInTransaction(request, tx, binding.projectId, { enterpriseId: row.enterprise_id,
        permission: ITRADE_ADMIN_PERMISSIONS[row.kind], recordId: row.record_id, action: "detail" });
    } catch (error) {
      if (!(error instanceof ForbiddenException) && !(error instanceof NotFoundException)) throw error;
      return { source: null, sourceStatus: "unauthorized" as const };
    }
    const source: RunSource = { kind: row.kind, href: `/admin/plugins/ai-itrade/records/${row.kind}?enterpriseId=${encodeURIComponent(row.enterprise_id)}` };
    return { source, sourceStatus: "available" as const, promptVersion: row.prompt_version };
  }
}
