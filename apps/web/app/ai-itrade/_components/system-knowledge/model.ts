import type { SystemKnowledgeAnswer, SystemDomain } from "./types";

export const domainLabels: Record<SystemDomain, string> = { "trade-documents": "贸易文档与版本", "marketing-tasks": "营销任务与版本",
  files: "本人文件元数据", campaigns: "活动草稿与版本", leads: "活动线索与跟进", knowledge: "本人及有效共享知识", "business-questions": "本人业务问答" };
export function domainHref(domain: SystemDomain, enterpriseId: string) {
  const paths: Record<SystemDomain, string> = { "trade-documents": "/ai-itrade/trade-documents", "marketing-tasks": "/ai-itrade/marketing", files: "/client/files",
    campaigns: "/ai-itrade/campaigns", leads: "/ai-itrade/campaigns", knowledge: "/ai-itrade/enterprise-knowledge", "business-questions": "/ai-itrade/business-questions" };
  return `${paths[domain]}?${new URLSearchParams({ enterpriseId })}`;
}
export function generalNotice(code?: string): string {
  return ({ MODEL_REQUEST_LIMIT_REACHED: "累计调用次数已用尽，请联系管理员调整实际调用次数限制，再使用原请求重试。",
    MODEL_BUDGET_EXHAUSTED: "AI 预算额度不足，请联系管理员核对项目和企业预算。",
    MODEL_RATE_LIMITED: "AI 当前受到调用限制，请稍后使用原请求重试。",
    MODEL_NOT_CONFIGURED: "一般知识补充尚未装配，请联系管理员启用。",
    MODEL_CONFIGURATION_UNAVAILABLE: "一般知识模型配置暂不可用，请联系管理员核对已发布配置。",
    MODEL_ACCESS_DENIED: "一般知识补充需要企业操作与 AI 执行权限；系统查询结果已保留。",
    MODEL_CONTEXT_LIMIT: "AI 上下文容量暂不足，请联系管理员检查模型配置。",
    MODEL_OUTCOME_UNKNOWN: "原 AI 请求结果尚不确定，请同步原 Run；不要另起付费请求。",
    MODEL_EXECUTION_FAILED: "原 AI 请求执行失败。可以同步原 Run 核对状态。",
  } as Record<string, string>)[code ?? ""] ?? "一般知识补充暂不可用，原请求状态可能尚未确认。请保留原请求重试，不会自动新增付费请求。";
}
export function formatTime(value?: string): string {
  return value ? new Date(value).toLocaleString("zh-CN", { timeZone: "Asia/Shanghai", hour12: false }) + "（北京时间）" : "";
}
export function validateAnswer(raw: unknown, expectedRun?: string): SystemKnowledgeAnswer {
  const fail = (): never => { throw new Error("SYSTEM_KNOWLEDGE_RESPONSE_INVALID"); };
  if (!raw || typeof raw !== "object") return fail();
  const v = raw as SystemKnowledgeAnswer;
  if (!["records", "no_records", "incomplete", "not_rechecked"].includes(v.systemStatus) || typeof v.answer !== "string" || v.answer.length > 10000 ||
      !Array.isArray(v.citations) || v.citations.length > 12 || !Array.isArray(v.coverage) || v.coverage.length > 7) return fail();
  const time = (s?: string) => s === undefined || typeof s === "string" && Number.isFinite(Date.parse(s));
  for (const c of v.citations) {
    if (!c || !Object.hasOwn(domainLabels, c.domain) || !/^[A-Za-z0-9_-]{1,128}$/.test(c.id) || typeof c.title !== "string" || !c.title ||
        typeof c.excerpt !== "string" || c.excerpt.length > 10000 || typeof c.source !== "string" || typeof c.synthetic !== "boolean" ||
        typeof c.href !== "string" || !/^\/(?:ai-itrade\/(?:trade-documents|marketing|campaigns|enterprise-knowledge|business-questions)|client\/files)\?/.test(c.href) ||
        !time(c.savedAt) || !time(c.uploadedAt) || !time(c.operatedAt) ||
        (c.revision !== undefined && (!Number.isSafeInteger(c.revision) || c.revision < 1)) ||
        (c.file && (typeof c.file.originalName !== "string" || typeof c.file.mimeType !== "string" || !Number.isSafeInteger(c.file.size) || c.file.size < 0))) return fail();
  }
  for (const c of v.coverage) if (!Object.hasOwn(domainLabels, c.domain) || !["searched", "limited"].includes(c.status)) return fail();
  const g = v.general;
  if (g && (g.label !== "一般知识，非本系统记录" || !["queued", "running", "succeeded", "failed", "unavailable"].includes(g.status) ||
      (g.runId !== undefined && !/^[A-Za-z0-9_-]{1,128}$/.test(g.runId)) || (expectedRun && g.runId !== expectedRun) ||
      (g.status !== "unavailable" && !g.runId) || (g.status === "succeeded" && (typeof g.text !== "string" || !g.text.trim() || g.text.length > 64000)) ||
      (g.status !== "succeeded" && g.text !== undefined))) return fail();
  if ((v.systemStatus === "records" && !v.citations.length) || (["no_records", "not_rechecked"].includes(v.systemStatus) && v.citations.length) ||
      (g && !["no_records", "not_rechecked"].includes(v.systemStatus)) || (expectedRun && (v.systemStatus !== "not_rechecked" || !g))) return fail();
  return v;
}
