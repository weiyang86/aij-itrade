import { MARKETING_PLAN_DETAIL_SAMPLE } from "../marketing-plan/contract-sample";
import { serializePlanGenerationDetail, serializePlanGenerationPage } from "./serializer";
import type { PlanGenerationBinding } from "./owner.port";

const plan = MARKETING_PLAN_DETAIL_SAMPLE.plan;
export const PLAN_GENERATION_BINDING_SAMPLE: PlanGenerationBinding = {
  generationId: "30000000-0000-4000-8000-000000000001", recordId: plan.recordId, enterpriseId: plan.enterpriseId,
  sourceRevision: plan.sourceRevision, planId: plan.planId, planRevision: 1, taskDigest: plan.taskDigest,
  planVersionDigest: "c".repeat(64), sources: plan.sources, requestDigest: "d".repeat(64),
  boundAt: "2026-12-01T20:00:00.000Z", inputMode: "saved-plan-goal-json/v1",
};
/** Real production serializer, synthetic queued contract fixture. No generated text or live execution evidence. */
export const PLAN_GENERATION_DETAIL_SAMPLE = serializePlanGenerationDetail({
  generation: { id: PLAN_GENERATION_BINDING_SAMPLE.generationId, recordId: plan.recordId, enterpriseId: plan.enterpriseId,
    sourceRevision: plan.sourceRevision, sourceIsCurrent: true, language: "中文", status: "queued", resultRevision: 0,
    requestedByCurrentMember: true, runId: null, promptVersion: "itrade-marketing-copy/v1", errorCode: null,
    outcomeUncertain: false, createdAt: PLAN_GENERATION_BINDING_SAMPLE.boundAt, updatedAt: PLAN_GENERATION_BINDING_SAMPLE.boundAt },
  versions: [], planBinding: PLAN_GENERATION_BINDING_SAMPLE,
});
export const PLAN_GENERATION_PAGE_SAMPLE = serializePlanGenerationPage({
  items: [{ ...PLAN_GENERATION_DETAIL_SAMPLE.generation, planBinding: PLAN_GENERATION_DETAIL_SAMPLE.planBinding }], total: 1, page: 1, pageSize: 20,
});
export const PLAN_GENERATION_SUBMIT_SAMPLE = { enterpriseId: plan.enterpriseId, planId: plan.planId,
  planRevision: 1, expectedSourceRevision: plan.sourceRevision, language: "中文", requestKey: "contract-request-key-0001" };
