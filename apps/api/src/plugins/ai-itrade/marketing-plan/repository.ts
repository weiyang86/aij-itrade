import { ConflictException, NotFoundException, ServiceUnavailableException } from "@nestjs/common";
import type { BusinessScope } from "../marketing-tasks/business-access.port";
import type { StoredPlan, StoredPlanVersion, StoredTask } from "./types";

export const ITRADE_MARKETING_PLAN_STORE = "ITRADE_MARKETING_PLAN_STORE";
export type PlanTaskVersion = StoredTask & { currentRevision: number };
export interface MarketingPlanStore {
  task(scope: BusinessScope, recordId: string, revision?: number): Promise<PlanTaskVersion>;
  insert(scope: BusinessScope, row: StoredPlan): Promise<void>;
  byIdentity(scope: BusinessScope, recordId: string, requestIdentity: string): Promise<StoredPlan>;
  read(scope: BusinessScope, recordId: string, id: string): Promise<StoredPlan>;
  list(scope: BusinessScope, recordId: string, page: number, pageSize: number): Promise<{ items: StoredPlan[]; total: number }>;
  versions(scope: BusinessScope, row: StoredPlan, revision?: number): Promise<StoredPlanVersion[]>;
  update(scope: BusinessScope, expected: StoredPlan, updated: StoredPlan): Promise<void>;
  append(scope: BusinessScope, row: StoredPlan, version: StoredPlanVersion): Promise<void>;
}
const unavailable = () => new ServiceUnavailableException("Marketing plans unavailable");
const unique = <T>(rows: T[]): T => { if (rows.length !== 1) throw new NotFoundException("Marketing plan unavailable"); return rows[0]; };
const cas = (count: number) => { if (count !== 1) throw new ConflictException({ code: "MARKETING_PLAN_REVISION_CONFLICT" }); };

/** Real parameterized persistence. All methods run ONLY inside original BusinessAccess transactions.
 * No owner, task, knowledge, AI Run or audit truth is copied into another implementation. */
export class MarketingPlanRepository implements MarketingPlanStore {
  async task(scope: BusinessScope, recordId: string, revision = 0): Promise<PlanTaskVersion> {
    return unique(await scope.tx.$queryRaw<PlanTaskVersion[]>`
      SELECT t.revision AS "currentRevision", v.revision, v.draft FROM ai_itrade_marketing_task t
        JOIN ai_itrade_scoped_record r ON r.id=t.record_id
        JOIN ai_itrade_marketing_task_version v ON v.record_id=t.record_id AND v.revision=CASE WHEN ${revision}::int=0 THEN t.revision ELSE ${revision}::int END
      WHERE r.id=${recordId} AND r.project_id=${scope.projectId} AND r.enterprise_id=${scope.enterpriseId}
        AND r.kind='marketing-task' AND r.status='active'
        AND (${scope.role !== "user" && scope.recordVisibility === "enterprise"}::boolean OR r.owner_member_id=${scope.memberId}
          OR EXISTS (SELECT 1 FROM ai_itrade_record_assignment a WHERE a.record_id=r.id AND a.project_id=r.project_id
            AND a.enterprise_id=r.enterprise_id AND a.member_id=${scope.memberId}))`);
  }
  async insert(scope: BusinessScope, row: StoredPlan): Promise<void> {
    const count = await scope.tx.$executeRaw`
      INSERT INTO ai_itrade_marketing_plan
        (id,project_id,enterprise_id,workspace_id,record_id,source_revision,task_digest,sources,requester_member_id,
          request_identity,binding_digest,idempotency_key,prompt_version,status,result_revision,outcome_uncertain,created_at,updated_at)
      VALUES (${row.id},${scope.projectId},${scope.enterpriseId},${scope.workspaceId},${row.recordId},${row.sourceRevision},${row.taskDigest},
        ${JSON.stringify(row.sources)}::jsonb,${scope.memberId},${row.requestIdentity},${row.bindingDigest},${row.idempotencyKey},${row.promptVersion},
        'queued',0,false,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP) ON CONFLICT (request_identity) DO NOTHING`;
    if (count !== 0 && count !== 1) throw unavailable();
  }
  async byIdentity(scope: BusinessScope, recordId: string, requestIdentity: string): Promise<StoredPlan> {
    const ids = await scope.tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM ai_itrade_marketing_plan WHERE request_identity=${requestIdentity} AND record_id=${recordId}
        AND project_id=${scope.projectId} AND enterprise_id=${scope.enterpriseId} AND workspace_id=${scope.workspaceId}`;
    return this.read(scope, recordId, unique(ids).id);
  }
  async read(scope: BusinessScope, recordId: string, id: string): Promise<StoredPlan> {
    return unique(await scope.tx.$queryRaw<StoredPlan[]>`
      SELECT id,project_id AS "projectId",enterprise_id AS "enterpriseId",workspace_id AS "workspaceId",record_id AS "recordId",
        source_revision AS "sourceRevision",task_digest AS "taskDigest",sources,requester_member_id AS "requesterMemberId",
        request_identity AS "requestIdentity",binding_digest AS "bindingDigest",idempotency_key AS "idempotencyKey",prompt_version AS "promptVersion",
        status,result_revision AS "resultRevision",ai_run_id AS "runId",ai_trace_id AS "traceId",failure,outcome_uncertain AS "outcomeUncertain",
        created_at AS "createdAt",updated_at AS "updatedAt"
      FROM ai_itrade_marketing_plan WHERE id=${id} AND record_id=${recordId} AND project_id=${scope.projectId}
        AND enterprise_id=${scope.enterpriseId} AND workspace_id=${scope.workspaceId}`);
  }
  async list(scope: BusinessScope, recordId: string, page: number, pageSize: number) {
    const [count] = await scope.tx.$queryRaw<{ total: number }[]>`
      SELECT count(*)::int AS total FROM ai_itrade_marketing_plan WHERE record_id=${recordId}
        AND project_id=${scope.projectId} AND enterprise_id=${scope.enterpriseId} AND workspace_id=${scope.workspaceId}`;
    if (!count) throw unavailable();
    const ids = await scope.tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM ai_itrade_marketing_plan WHERE record_id=${recordId} AND project_id=${scope.projectId}
        AND enterprise_id=${scope.enterpriseId} AND workspace_id=${scope.workspaceId}
      ORDER BY created_at DESC,id DESC LIMIT ${pageSize} OFFSET ${(page-1)*pageSize}`;
    const items: StoredPlan[] = [];
    for (const row of ids) items.push(await this.read(scope, recordId, row.id));
    return { items, total: count.total };
  }
  async versions(scope: BusinessScope, row: StoredPlan, revision = 0): Promise<StoredPlanVersion[]> {
    const values = await scope.tx.$queryRaw<StoredPlanVersion[]>`
      SELECT v.revision,v.content,v.origin,v.actor_member_id AS "actorMemberId",v.ai_run_id AS "runId",v.ai_trace_id AS "traceId",
        v.prompt_version AS "promptVersion",v.created_at AS "createdAt"
      FROM ai_itrade_marketing_plan_version v JOIN ai_itrade_marketing_plan p ON p.id=v.plan_id
      WHERE p.id=${row.id} AND p.record_id=${row.recordId} AND p.project_id=${scope.projectId}
        AND p.enterprise_id=${scope.enterpriseId} AND p.workspace_id=${scope.workspaceId}
        AND (${revision}::int=0 OR v.revision=${revision}::int) ORDER BY v.revision DESC LIMIT 1001`;
    if (values.length > 1000) throw unavailable();
    return values;
  }
  async update(scope: BusinessScope, expected: StoredPlan, updated: StoredPlan): Promise<void> {
    cas(await scope.tx.$executeRaw`
      UPDATE ai_itrade_marketing_plan SET status=${updated.status},result_revision=${updated.resultRevision},ai_run_id=${updated.runId},
        ai_trace_id=${updated.traceId},failure=${updated.failure},outcome_uncertain=${updated.outcomeUncertain},updated_at=CURRENT_TIMESTAMP
      WHERE id=${expected.id} AND project_id=${scope.projectId} AND enterprise_id=${scope.enterpriseId} AND workspace_id=${scope.workspaceId}
        AND record_id=${expected.recordId} AND requester_member_id=${scope.memberId} AND source_revision=${expected.sourceRevision}
        AND binding_digest=${expected.bindingDigest} AND result_revision=${expected.resultRevision} AND status=${expected.status}
        AND (ai_run_id IS NULL OR ai_run_id=${updated.runId})`);
  }
  async append(scope: BusinessScope, row: StoredPlan, v: StoredPlanVersion): Promise<void> {
    cas(await scope.tx.$executeRaw`
      INSERT INTO ai_itrade_marketing_plan_version (plan_id,revision,content,origin,actor_member_id,ai_run_id,ai_trace_id,prompt_version,created_at)
      SELECT p.id,${v.revision},${JSON.stringify(v.content)}::jsonb,${v.origin},${scope.memberId},${v.runId},${v.traceId},${v.promptVersion},CURRENT_TIMESTAMP
      FROM ai_itrade_marketing_plan p WHERE p.id=${row.id} AND p.project_id=${scope.projectId} AND p.enterprise_id=${scope.enterpriseId}
        AND p.workspace_id=${scope.workspaceId} AND p.record_id=${row.recordId} AND p.requester_member_id=${scope.memberId}
        AND p.ai_run_id=${v.runId} AND p.result_revision=${v.revision}`);
  }
}
