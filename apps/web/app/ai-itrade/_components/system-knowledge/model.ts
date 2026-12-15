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
    MODEL_NOT_CONFIGURED: "知识回答服务尚未启用，请联系管理员。已找到的资料仍可展开查看。",
    MODEL_CONFIGURATION_UNAVAILABLE: "知识回答服务暂不可用，请联系管理员核对配置。",
    MODEL_ACCESS_DENIED: "AI 回答需要企业操作与 AI 执行权限；检索到的来源已保留。",
    MODEL_CONTEXT_LIMIT: "AI 上下文容量暂不足，请联系管理员检查模型配置。",
    MODEL_OUTCOME_UNKNOWN: "本次回答状态尚未确认，请继续查看本次回答。",
    MODEL_EXECUTION_FAILED: "本次回答未完成。可查看状态，或明确发送下一个问题。",
  } as Record<string, string>)[code ?? ""] ?? "回答暂不可用，请使用原请求重试。";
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
        (c.citationId !== undefined && c.citationId !== `${c.domain}:${c.id}`) ||
        (c.revision !== undefined && (!Number.isSafeInteger(c.revision) || c.revision < 1)) ||
        (c.file && (typeof c.file.originalName !== "string" || typeof c.file.mimeType !== "string" || !Number.isSafeInteger(c.file.size) || c.file.size < 0))) return fail();
  }
  for (const c of v.coverage) if (!Object.hasOwn(domainLabels, c.domain) || !["searched", "limited"].includes(c.status)) return fail();
  const g = v.general;
  if (g && (g.label !== "一般知识，非本系统记录" || !["queued", "running", "succeeded", "failed", "unavailable"].includes(g.status) ||
      (g.runId !== undefined && !/^[A-Za-z0-9_-]{1,128}$/.test(g.runId)) || (expectedRun && g.runId !== expectedRun) ||
      (g.status !== "unavailable" && !g.runId) || (g.status === "succeeded" && (typeof g.text !== "string" || !g.text.trim() || g.text.length > 64000)) ||
      (g.status !== "succeeded" && g.text !== undefined))) return fail();
  const chat = v.chat;
  if (v.lookup !== undefined && (v.lookup !== "lead-contact" || chat || g || v.coverage.length !== 1 || v.coverage[0].domain !== "leads"
      || v.citations.some(c => c.domain !== "leads"))) return fail();
  if (chat && (g || !["sources", "general"].includes(chat.basis) || !["queued", "running", "succeeded", "failed", "unavailable"].includes(chat.status) ||
      (chat.runId !== undefined && !/^[A-Za-z0-9_-]{1,128}$/.test(chat.runId)) || expectedRun && chat.runId !== expectedRun ||
      chat.status !== "unavailable" && !chat.runId || chat.status === "succeeded" &&
      (!Array.isArray(chat.citationIds) || chat.citationIds.length > 12 || new Set(chat.citationIds).size !== chat.citationIds.length ||
        chat.citationIds.some(id => !v.citations.some(c => c.citationId === id)) || (chat.basis === "sources") !== (chat.citationIds.length > 0)))) return fail();
  if ((v.systemStatus === "records" && !v.citations.length) || (["no_records", "not_rechecked"].includes(v.systemStatus) && v.citations.length) ||
      (g && !["no_records", "not_rechecked"].includes(v.systemStatus)) || (expectedRun && !chat && (v.systemStatus !== "not_rechecked" || !g))) return fail();
  return v;
}
/** Remove a standalone conversational preface while keeping the original answer for history and requests. */
export function displayAnswer(text: string): string {
  const answer = text.trim();
  const concise = answer.replace(/^(?:当然可以|可以的|好的|没问题|Sure|Of course)[！!。.]\s*\n\s*/i, "");
  return concise || answer;
}
