import { serializeMarketingPlan, serializeMarketingPlanVersion } from "./serializer";
import { MARKETING_PLAN_PROMPT_VERSION, type PlanContent, type StoredPlan } from "./types";

export const MARKETING_PLAN_SAMPLE_CONTENT: PlanContent = Object.freeze({ observations: [{ text: "产品资料提到模块化设备。",
  sourceId: "csource000000000000000001", sourceRevision: 2, quote: "模块化设备", start: 0, end: 5 }],
  toVerify: ["请核实目标客户需求。"], audienceHypotheses: ["待验证假设：区域经销商。"], contentThemes: ["模块化设备介绍"], nextSteps: ["人工确认资料后制定试投放安排。"] });
const stored: StoredPlan = { id: "20000000-0000-4000-8000-000000000001", projectId: "20000000-0000-4000-8000-000000000002",
  recordId: "20000000-0000-4000-8000-000000000003", enterpriseId: "20000000-0000-4000-8000-000000000004",
  workspaceId: "20000000-0000-4000-8000-000000000005", requesterMemberId: "20000000-0000-4000-8000-000000000006",
  sourceRevision: 3, taskDigest: "a".repeat(64), sources: [{ sourceId: "csource000000000000000001", kind: "private",
    documentId: "csource000000000000000001", sourceRevision: 2, publicationId: null, title: "合成产品资料", contentSha256: "b".repeat(64),
    authorMemberId: "20000000-0000-4000-8000-000000000006", fileId: null, fileChecksum: null, parserVersion: null, pages: [] }],
  requestIdentity: "internal-not-serialized", bindingDigest: "internal-not-serialized", idempotencyKey: "internal-not-serialized",
  promptVersion: MARKETING_PLAN_PROMPT_VERSION, status: "succeeded", resultRevision: 1, runId: "20000000-0000-4000-8000-000000000007",
  traceId: "20000000-0000-4000-8000-000000000008", failure: null, outcomeUncertain: false,
  createdAt: "2026-12-01T15:00:00.000Z", updatedAt: "2026-12-01T15:00:01.000Z" };
/** Produced by the real serializer. Simulation fixture, never runtime model evidence. */
export const MARKETING_PLAN_DETAIL_SAMPLE = { plan: serializeMarketingPlan(stored, stored.requesterMemberId, 3, { canOperate: true, canExport: true, canExecute: true }),
  versions: [serializeMarketingPlanVersion({ revision: 1, content: MARKETING_PLAN_SAMPLE_CONTENT, origin: "generated",
    actorMemberId: stored.requesterMemberId, runId: stored.runId!, traceId: stored.traceId,
    promptVersion: MARKETING_PLAN_PROMPT_VERSION, createdAt: stored.updatedAt })] };
export const MARKETING_PLAN_PAGE_SAMPLE = { items: [MARKETING_PLAN_DETAIL_SAMPLE.plan], total: 1, page: 1, pageSize: 20 };
export const MARKETING_PLAN_SOURCES_SAMPLE = { items: structuredClone(stored.sources), total: 1, page: 1, pageSize: 20 };
export const MARKETING_PLAN_SUBMIT_SAMPLE = { enterpriseId: stored.enterpriseId, expectedSourceRevision: 3,
  sources: [{ kind: "private" as const, documentId: stored.sources[0].documentId, sourceRevision: 2 }], requestKey: "simulated-request-key-001" };
export const MARKETING_PLAN_SAVE_SAMPLE = { enterpriseId: stored.enterpriseId, expectedRevision: 1, content: MARKETING_PLAN_SAMPLE_CONTENT };
