// Explicit synthetic target doubles only. Never imported by the product entry point.
import { snapshot, record, deferred } from "../business-overview/test-fixtures.mjs";
export { deferred };
const selected = { q1: [0,1,2,3,4,5], q2: [0,1], q3: [2,3], q4: [4,5], q5: [0,1,2,3,4,5] };
const titles = { q1: "近七天业务处理记录概览", q2: "近三十天营销任务与已保存文案版本", q3: "近三十天贸易文档与有效识别", q4: "近三十天已保存报告与活动草稿", q5: "近九十天记录结构及后续人工核实建议" };
export function detail(questionId = "q1", patch = {}) {
  const days = questionId === "q1" ? 7 : questionId === "q5" ? 90 : 30;
  const s = snapshot({ days }); s.metrics = selected[questionId].map(index => ({ ...s.metrics[index], value: index + 1, status: "ready" }));
  s.sourceRecordIds = ["record-A"];
  const metricId = s.metrics[0].id, kind = metricId.startsWith("marketing-") ? "marketing" : metricId === "campaign-drafts" ? "campaign" : "trade";
  const paths = { marketing: "/ai-itrade/marketing", trade: "/ai-itrade/trade-documents", campaign: "/ai-itrade/campaigns" };
  s.sources = [{ ...record({ kind, href: paths[kind] }), metricId }];
  return { question: { id: "question-A", enterpriseId: "enterprise-A", questionId, title: titles[questionId], days, status: "succeeded", runId: "run-A", traceId: "trace-A", createdAt: "2026-11-29T00:00:00.000Z", updatedAt: "2026-11-29T00:00:00.000Z", errorCode: null },
    snapshot: s, answer: { summary: "请结合业务背景核实这些保存记录。", observations: s.metrics.map(m => ({ metricId: m.id, value: m.value, text: "记录数量仅反映本次统计范围。" })), nextChecks: [{ metricId, text: "请人工检查来源记录的完整性。" }] }, ...patch };
}
export const exported = (d = detail()) => ({ format: "ai-itrade-business-question/v1", exportedAt: "2026-11-29T00:00:00.000Z", ...d });
export function page(pageNumber = 1, patch = {}) { return { items: [detail().question], total: 1, page: pageNumber, pageSize: 20, ...patch }; }
export function apiDouble(overrides = {}) {
  return { create: async input => detail(input.questionId), list: async (_e, p) => page(p), detail: async () => detail(), refresh: async () => detail(), exportVersion: async () => exported(), ...overrides };
}
