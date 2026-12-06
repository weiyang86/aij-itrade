import type { PlanContent, PlanDetail, PlanExport, PlanPage, PlanSource, PlanSummary, PlanVersion, SourceSelector } from "./types";

const invalid = (): never => { throw new Error("Invalid marketing plan response"); };
const object = (v: unknown, keys: readonly string[], optional: readonly string[] = []): Record<string, unknown> => {
  if (!v || typeof v !== "object" || Array.isArray(v)) return invalid();
  const value = v as Record<string, unknown>;
  if (keys.some(k => !Object.hasOwn(value, k)) || Object.keys(value).some(k => !keys.includes(k) && !optional.includes(k))) return invalid();
  return value;
};
export const planId = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9_-]{1,128}$(?![\s\S])/.test(v);
const integer = (v: unknown, min = 1, max = 2147483646): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= min && v <= max;
const nullableId = (v: unknown) => v === null || planId(v);
const hash = (v: unknown) => typeof v === "string" && /^[a-f0-9]{64}$(?![\s\S])/.test(v);
const date = (v: unknown) => typeof v === "string" && Number.isFinite(Date.parse(v)) && new Date(v).toISOString() === v;
export function boundedPlanText(v: unknown, max = 300): v is string {
  if (typeof v !== "string" || !v.trim() || v.length > max) return false;
  for (let i = 0; i < v.length; i++) {
    const c = v.charCodeAt(i);
    if (c < 32 && c !== 9 && c !== 10 && c !== 13) return false;
    if (c >= 0xd800 && c <= 0xdbff) { const next = v.charCodeAt(++i); if (!(next >= 0xdc00 && next <= 0xdfff)) return false; }
    else if (c >= 0xdc00 && c <= 0xdfff) return false;
  }
  return true;
}
export function validatePlanSource(raw: unknown): PlanSource {
  const v = object(raw, ["sourceId", "kind", "documentId", "sourceRevision", "publicationId", "title", "contentSha256", "authorMemberId", "fileId", "fileChecksum", "parserVersion", "pages"]);
  if (!planId(v.sourceId) || v.sourceId !== v.documentId || !integer(v.sourceRevision) || !["private", "shared"].includes(String(v.kind))
    || (v.kind === "private" ? v.publicationId !== null : !planId(v.publicationId)) || !boundedPlanText(v.title)
    || !hash(v.contentSha256) || !planId(v.authorMemberId) || !nullableId(v.fileId) || !(v.fileChecksum === null || hash(v.fileChecksum))
    || !(v.parserVersion === null || boundedPlanText(v.parserVersion, 128)) || !Array.isArray(v.pages) || v.pages.length > 20) return invalid();
  let previousEnd = -1, previousPage = 0;
  for (const rawPage of v.pages) {
    const p = object(rawPage, ["page", "start", "end"]);
    if (!integer(p.page) || p.page <= previousPage || !integer(p.start, 0, 50000) || !integer(p.end, p.start, 50000) || p.start < previousEnd) return invalid();
    previousEnd = p.end; previousPage = p.page;
  }
  return raw as PlanSource;
}
/** Range/quote structure can be checked here; exact original content.slice is rechecked by C on every read/save/export. */
export function validatePlanContent(raw: unknown, sources: readonly PlanSource[], allowEmpty = false): PlanContent {
  const v = object(raw, ["observations", "toVerify", "audienceHypotheses", "contentThemes", "nextSteps"]);
  for (const [key, items] of Object.entries(v)) {
    if (!Array.isArray(items) || items.length > 3) return invalid();
    if (key !== "observations") { if (items.some(s => !boundedPlanText(s) && !(allowEmpty && s === ""))) return invalid(); continue; }
    for (const rawItem of items) {
      const item = object(rawItem, ["text", "sourceId", "sourceRevision", "quote", "start", "end"]);
      if ((!boundedPlanText(item.text) && !(allowEmpty && item.text === "")) || !boundedPlanText(item.quote)
        || !sources.some(s => s.sourceId === item.sourceId && s.sourceRevision === item.sourceRevision)
        || !integer(item.start, 0, 50000) || !integer(item.end, item.start + 1, 50000) || item.end - item.start !== item.quote.length) return invalid();
    }
  }
  return raw as PlanContent;
}
export type PlanScope = Readonly<{ enterpriseId: string; recordId: string; taskRevision: number }>;
export function validatePlanSummary(raw: unknown, scope: PlanScope): PlanSummary {
  const v = object(raw, ["planId", "recordId", "enterpriseId", "sourceRevision", "taskDigest", "sourceIsCurrent", "sources", "status", "resultRevision", "requestedByCurrentMember", "runId", "traceId", "promptVersion", "failure", "outcomeUncertain", "capabilities", "createdAt", "updatedAt"], ["taskCompatibility"]);
  if (Object.hasOwn(v, "taskCompatibility")) {
    const compatibility = object(v.taskCompatibility, ["currentRevision", "contentUnchanged"]);
    if (!integer(compatibility.currentRevision) || typeof compatibility.contentUnchanged !== "boolean") return invalid();
  }
  const caps = object(v.capabilities, ["canRefresh", "canEdit", "canExport"]);
  if (!planId(v.planId) || v.enterpriseId !== scope.enterpriseId || v.recordId !== scope.recordId || !integer(v.sourceRevision)
    || !hash(v.taskDigest) || typeof v.sourceIsCurrent !== "boolean"
    || !Array.isArray(v.sources) || v.sources.length < 1 || v.sources.length > 3
    || !["queued", "running", "succeeded", "failed"].includes(String(v.status)) || !integer(v.resultRevision, 0, 1000)
    || typeof v.requestedByCurrentMember !== "boolean" || !nullableId(v.runId) || !nullableId(v.traceId)
    || v.promptVersion !== "itrade-marketing-plan/v1" || ![null, "MODEL_FAILED", "MODEL_REFUSED", "MODEL_OUTPUT_INVALID"].includes(v.failure as string | null)
    || typeof v.outcomeUncertain !== "boolean" || Object.values(caps).some(c => typeof c !== "boolean") || !date(v.createdAt) || !date(v.updatedAt)
    || (v.status === "succeeded" ? v.resultRevision < 1 || !v.runId || !v.traceId || v.failure !== null || v.outcomeUncertain : v.resultRevision !== 0)
    || (v.status === "failed" ? v.failure === null : v.failure !== null)) return invalid();
  v.sources.forEach(validatePlanSource);
  if (new Set(v.sources.map(s => (s as PlanSource).documentId)).size !== v.sources.length) return invalid();
  return raw as PlanSummary;
}
export function validatePlanVersion(raw: unknown, plan: PlanSummary): PlanVersion {
  const v = object(raw, ["revision", "content", "origin", "actorMemberId", "runId", "traceId", "promptVersion", "createdAt"]);
  if (!integer(v.revision, 1, plan.resultRevision) || v.origin !== (v.revision === 1 ? "generated" : "edited") || !planId(v.actorMemberId)
    || !plan.runId || v.runId !== plan.runId || v.traceId !== plan.traceId || v.promptVersion !== plan.promptVersion || !date(v.createdAt)) return invalid();
  validatePlanContent(v.content, plan.sources); return raw as PlanVersion;
}
export function validatePlanDetail(raw: unknown, scope: PlanScope, id?: string): PlanDetail {
  const v = object(raw, ["plan", "versions"]), plan = validatePlanSummary(v.plan, scope);
  if ((id && plan.planId !== id) || !Array.isArray(v.versions) || v.versions.length !== plan.resultRevision || v.versions.length > 1000) return invalid();
  v.versions.forEach((version, i) => { if (validatePlanVersion(version, plan).revision !== plan.resultRevision - i) return invalid(); });
  return raw as PlanDetail;
}
export function validatePlanPage<T>(raw: unknown, page: number, decode: (v: unknown) => T): PlanPage<T> {
  const v = object(raw, ["items", "total", "page", "pageSize"]);
  if (!Array.isArray(v.items) || !integer(v.total, 0, Number.MAX_SAFE_INTEGER) || v.page !== page || v.pageSize !== 20
    || v.items.length !== Math.min(20, Math.max(0, v.total - (page - 1) * 20))) return invalid();
  v.items.forEach(decode);
  const identities = v.items.map(item => { const r = item as Record<string, unknown>; return r.planId ?? sourceKey(item as PlanSource); });
  if (new Set(identities).size !== v.items.length) return invalid();
  return raw as PlanPage<T>;
}
export function validatePlanExport(raw: unknown, scope: PlanScope, id: string, revision: number): PlanExport {
  const v = object(raw, ["format", "exportedAt", "plan", "version"]), plan = validatePlanSummary(v.plan, scope);
  if (v.format !== "ai-itrade-marketing-plan/v1" || !date(v.exportedAt) || plan.planId !== id || validatePlanVersion(v.version, plan).revision !== revision) return invalid();
  return raw as PlanExport; // Keep the one-use ORIGINAL fence receipt identity.
}
export const sourceKey = (source: PlanSource): string => JSON.stringify([source.kind, source.documentId, source.sourceRevision, source.publicationId]);
export const sourceSelector = (s: PlanSource): SourceSelector => ({ kind: s.kind, documentId: s.documentId, sourceRevision: s.sourceRevision,
  ...(s.kind === "shared" ? { publicationId: s.publicationId! } : {}) });
// PostgreSQL JSONB may reorder object keys. Compare meaning, never object insertion order.
export const sameContent = (a: PlanContent, b: PlanContent) => {
  const normalized = (c: PlanContent) => [c.observations.map(o => [o.text, o.sourceId, o.sourceRevision, o.quote, o.start, o.end]), c.toVerify, c.audienceHypotheses, c.contentThemes, c.nextSteps];
  return JSON.stringify(normalized(a)) === JSON.stringify(normalized(b));
};
export function samePlanBinding(a: PlanSummary, b: PlanSummary): boolean {
  const normalized = (p: PlanSummary) => [p.planId, p.recordId, p.enterpriseId, p.sourceRevision, p.taskDigest,
    p.sources.map(s => [s.sourceId, s.kind, s.documentId, s.sourceRevision, s.publicationId, s.title, s.contentSha256,
      s.authorMemberId, s.fileId, s.fileChecksum, s.parserVersion, s.pages.map(page => [page.page, page.start, page.end])])];
  return JSON.stringify(normalized(a)) === JSON.stringify(normalized(b));
}
export const samePlanVersion = (a: PlanVersion, b: PlanVersion): boolean => sameContent(a.content, b.content)
  && JSON.stringify([a.revision, a.origin, a.actorMemberId, a.runId, a.traceId, a.promptVersion, a.createdAt])
    === JSON.stringify([b.revision, b.origin, b.actorMemberId, b.runId, b.traceId, b.promptVersion, b.createdAt]);
export function planFailure(error: unknown): string {
  if (error && typeof error === "object" && (("name" in error && error.name === "AbortError") || ("code" in error && error.code === "UI_RESPONSE_STALE"))) return "操作已取消，当前输入已保留。提交结果可能尚未确认，可查看历史或用原请求重试。";
  const status = error && typeof error === "object" && "status" in error ? error.status : 503;
  const code = error && typeof error === "object" && "code" in error ? error.code : null;
  if (status === 429 && code === "MODEL_REQUEST_LIMIT_REACHED") return "AI 生成次数已达到当前累计上限。请管理员在 AI 设置中调整次数上限，保存生效后恢复此方案请求；无需重新生成一条方案。";
  if (status === 429 && code === "MODEL_BUDGET_EXHAUSTED") return "本期 AI 预算不足。请管理员核对项目和 Workspace 预算，恢复后继续此方案请求。";
  if (status === 503 && code === "MODEL_CONTEXT_LIMIT") return "所选资料超出当前模型可处理的长度。请核对模型容量或缩短来源内容，再处理原请求。";
  if (status === 429) return "AI 服务暂时限流，请稍后恢复此方案请求；不要重复创建方案。";
  if (status === 503 && code === "MARKETING_PLAN_MODEL_UNAVAILABLE") return "本次生成未能确认启动，可能是连接或模型配置问题。请求和资料已保存，请恢复此方案请求；若仍失败，请管理员核对 AI 设置。";
  if (status === 400) return "请检查来源数量、资料总长度和编辑内容：每类最多 3 项，每项最多 300 个 UTF-16 单元；资料总量最多 10000 个。输入已保留。";
  if (status === 401) return "登录已失效，请重新登录后读取已保存方案。";
  if (status === 403) return "当前权限已失效，请重新核验企业和资料权限。";
  if (status === 404) return "任务、方案或来源已不可访问，请重新载入已授权记录。";
  if (status === 409) return "任务、来源或方案版本已变化，本次未保存。编辑输入已保留；请先留存，再重新载入已保存的记录核对。";
  return "暂时无法完成操作，输入已保留。提交结果可能尚未确认，可刷新历史或用原请求重试。";
}
