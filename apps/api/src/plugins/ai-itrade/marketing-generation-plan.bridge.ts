import { BadRequestException, ConflictException, NotFoundException, UnauthorizedException } from "@nestjs/common";
import { createHash } from "node:crypto";
import type { ClientRequest } from "../../client-auth/client-auth.security";
import type { BusinessScope } from "./marketing-tasks/business-access.port";
import type { MarketingPlanService } from "./marketing-plan/marketing-plan.service";
import type { PlanGenerationBinding, SubmitPlanGeneration } from "./marketing-plan-generation/owner.port";

export const ITRADE_GENERATION_PLAN_BINDINGS = "ITRADE_GENERATION_PLAN_BINDINGS";
const digest = (v: unknown) => createHash("sha256").update(JSON.stringify(v)).digest("hex");
type Generation = { id: string; recordId: string; enterpriseId: string; sourceRevision: number; language: string; idempotencyKey: string };
export type PreparedGenerationPlan = Omit<PlanGenerationBinding, "generationId" | "recordId" | "enterpriseId" | "boundAt"> & { goal: string };
export type BoundGenerationPlan = { binding: PlanGenerationBinding; goal: string };
export interface GenerationPlanBindings {
  prepare(scope: BusinessScope, request: ClientRequest, recordId: string, input: SubmitPlanGeneration, current?: boolean): Promise<PreparedGenerationPlan>;
  bind(scope: BusinessScope, request: ClientRequest, row: Generation, plan: PreparedGenerationPlan, inserted: number): Promise<BoundGenerationPlan>;
  read(scope: BusinessScope, request: ClientRequest, row: Generation): Promise<BoundGenerationPlan | null>;
}

/** Association only. Saved plans/sources and canonical copy/version/Run stay with original owners. */
export class ITradeGenerationPlanBindings implements GenerationPlanBindings {
  constructor(private readonly plans: MarketingPlanService) {}
  async prepare(scope: BusinessScope, request: ClientRequest, recordId: string, input: SubmitPlanGeneration, current = true): Promise<PreparedGenerationPlan> {
    const claims = request.clientClaims;
    if (!claims || claims.sub !== scope.memberId || request.client?.id !== claims.sub) throw new UnauthorizedException();
    const saved = await this.plans.generationSource({ ...scope, claims, correlationId: request.correlationId }, recordId, input.planId, input.planRevision, current);
    if (input.expectedSourceRevision !== saved.plan.sourceRevision || saved.task.revision !== saved.plan.sourceRevision) throw new ConflictException("MARKETING_PLAN_TASK_CHANGED");
    const v = saved.version;
    const planVersionDigest = saved.versionDigest;
    const requestDigest = digest(["saved-plan-goal-json/v1", recordId, saved.plan.sourceRevision, input.language, saved.plan.id, v.revision, saved.plan.taskDigest, planVersionDigest]);
    const goal = JSON.stringify({ inputMode: "saved-plan-goal-json/v1", originalGoal: saved.task.draft.goal,
      selectedSavedPlan: { planId: saved.plan.id, revision: v.revision, content: v.content } });
    // Exact complete saved plan context, never hidden truncation. Original fixed agent field cap remains2000.
    if (goal.length > 2000) throw new BadRequestException({ code: "MARKETING_PLAN_GENERATION_CONTEXT_TOO_LARGE", message: "Saved plan exceeds the original copy input limit" });
    return { inputMode: "saved-plan-goal-json/v1", sourceRevision: saved.plan.sourceRevision, planId: saved.plan.id,
      planRevision: v.revision, taskDigest: saved.plan.taskDigest, planVersionDigest, sources: [...saved.plan.sources], requestDigest, goal };
  }
  async bind(scope: BusinessScope, request: ClientRequest, row: Generation, plan: PreparedGenerationPlan, inserted: number): Promise<BoundGenerationPlan> {
    const previous = await this.read(scope, request, row);
    if (previous) {
      if (previous.binding.requestDigest !== plan.requestDigest) throw new ConflictException("MARKETING_PLAN_GENERATION_REQUEST_CONFLICT");
      return previous;
    }
    if (inserted !== 1) throw new ConflictException("MARKETING_PLAN_GENERATION_REQUEST_CONFLICT");
    await scope.tx.$executeRaw`INSERT INTO public.ai_itrade_marketing_generation_plan_binding
      (generation_id, plan_id, plan_revision, request_identity, request_digest, plan_version_digest, input_mode)
      VALUES (${row.id}, ${plan.planId}, ${plan.planRevision}, ${row.idempotencyKey}, ${plan.requestDigest}, ${plan.planVersionDigest}, ${plan.inputMode})`;
    const saved = await this.read(scope, request, row);
    if (!saved) throw new NotFoundException("Marketing plan binding unavailable");
    return saved;
  }
  async read(scope: BusinessScope, request: ClientRequest, row: Generation): Promise<BoundGenerationPlan | null> {
    const rows = await scope.tx.$queryRaw<{ planId: string; planRevision: number; requestDigest: string; planVersionDigest: string; inputMode: string; boundAt: Date }[]>`
      SELECT b.plan_id AS "planId", b.plan_revision AS "planRevision", b.request_digest AS "requestDigest",
        b.plan_version_digest AS "planVersionDigest", b.input_mode AS "inputMode", b.bound_at AS "boundAt"
      FROM public.ai_itrade_marketing_generation_plan_binding b JOIN public.ai_itrade_marketing_generation g ON g.id=b.generation_id
      WHERE b.generation_id=${row.id} AND g.project_id=${scope.projectId} AND g.enterprise_id=${scope.enterpriseId}
        AND g.workspace_id=${scope.workspaceId} AND g.record_id=${row.recordId} AND b.request_identity=${row.idempotencyKey}`;
    if (!rows.length) return null;
    if (rows.length !== 1) throw new NotFoundException("Marketing plan binding unavailable");
    const b = rows[0];
    if (b.inputMode !== "saved-plan-goal-json/v1") throw new NotFoundException("Marketing plan binding unavailable");
    const current = await this.prepare(scope, request, row.recordId, { enterpriseId: scope.enterpriseId, planId: b.planId,
      planRevision: b.planRevision, expectedSourceRevision: row.sourceRevision, language: row.language, requestKey: "binding-read-only" }, false);
    if (current.requestDigest !== b.requestDigest || current.planVersionDigest !== b.planVersionDigest) {
      throw new ConflictException("MARKETING_PLAN_GENERATION_SOURCE_CHANGED");
    }
    const { goal, ...metadata } = current;
    return { binding: { ...metadata, generationId: row.id, recordId: row.recordId, enterpriseId: row.enterpriseId, boundAt: b.boundAt.toISOString() }, goal };
  }
}
