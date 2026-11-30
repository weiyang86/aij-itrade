import { Inject, Injectable, ServiceUnavailableException } from "@nestjs/common";
import type { AdminRequest } from "../../../auth/auth.types";
import { modelRunId, modelRunsQuery, noRunQuery } from "./dto";
import { ITRADE_ADMIN_MODEL_OPERATIONS_OWNER, type AdminModelOperationsOwner } from "./owner.port";
import { runDetail, runsPage } from "./projection";

@Injectable()
export class AdminModelOperationsService {
  constructor(@Inject(ITRADE_ADMIN_MODEL_OPERATIONS_OWNER) private readonly owner: AdminModelOperationsOwner) {}
  async list(request: AdminRequest, input: unknown) {
    const query = modelRunsQuery(input);
    return runsPage(await this.owner.list(request, query), query.page, query.pageSize);
  }
  async read(request: AdminRequest, value: string, query: unknown) {
    const id = modelRunId(value); noRunQuery(query);
    const result = runDetail(await this.owner.read(request, id));
    if (result.runId !== id) throw new ServiceUnavailableException("Run owner contract unavailable");
    return result;
  }
  async export(request: AdminRequest, value: string, query: unknown) {
    const id = modelRunId(value); noRunQuery(query);
    const result = runDetail(await this.owner.export(request, id));
    if (result.runId !== id) throw new ServiceUnavailableException("Run owner contract unavailable");
    // JSON metadata uses the original success envelope; no raw response/download bypass.
    return { format: "ai-itrade.run-metadata.v1" as const, redacted: true as const, run: result };
  }
}
