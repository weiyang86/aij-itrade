// Explicit synthetic component fixtures. No HTTP, database, login or model acceptance evidence.
import { snapshot as currentSnapshot, extensionRecord, record, deferred } from "../business-overview-extension/test-fixtures.mjs";
export { deferred };
export function detail(days = 30, patch = {}) {
  const snapshot = currentSnapshot({ days }); delete snapshot.schemaVersion;
  snapshot.metrics = snapshot.metrics.map((m, index) => ({ ...m, value: index + 1, status: "ready" }));
  snapshot.sourceRecordIds = ["record-A"];
  snapshot.sources = [{ ...record(), metricId: "marketing-tasks" },
    { ...extensionRecord("lead", { publicationId: null }), metricId: "lead-records" }];
  return { question: { id: `decision-${days}`, enterpriseId: "enterprise-A", questionId: `d${days}`, title: "业务综合分析报告", days,
    status: "succeeded", runId: `run-${days}`, traceId: "trace-A", createdAt: "2026-11-29T00:00:00.000Z", updatedAt: "2026-11-29T00:00:00.000Z", errorCode: null },
    snapshot, answer: { summary: "各类业务处理已留下可追溯记录，建议先核对来源，再安排后续业务动作。",
      observations: snapshot.metrics.map(m => ({ metricId: m.id, value: m.value, text: "已保存的处理记录可作为人工核实业务进展的依据。" })),
      nextChecks: [{ metricId: "lead-records", text: "优先核对待跟进线索的来源和当前跟进安排。" },
        { metricId: "publication-records", text: "检查已撤回发布记录，确认后续内容安排。" },
        { metricId: "trade-documents", text: "复核贸易文档及关联识别结果的完整性。" }] }, ...patch };
}
export function empty(days = 30) {
  const d = detail(days); d.question.status = "empty"; d.question.runId = null; d.answer = null;
  d.snapshot.metrics = d.snapshot.metrics.map(m => ({ ...m, value: 0 })); d.snapshot.sources = []; d.snapshot.sourceRecordIds = [];
  return d;
}
export function page(items = [detail().question, detail(7).question], number = 1) { return { items, total: items.length, page: number, pageSize: 20 }; }
export function word(id = "decision-30") { return { blob: new Blob(["synthetic Word bytes, not a real document"], { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" }), originalName: `analysis-decision-${id}.docx` }; }
export function apiDouble(overrides = {}) {
  return { create: async input => detail(input.days), list: async (_e, p) => page(undefined, p),
    detail: async (_e, id) => detail(Number(id.split("-").at(-1))), refresh: async (_e, id) => detail(Number(id.split("-").at(-1))),
    word: async (_e, id) => word(id), ...overrides };
}
