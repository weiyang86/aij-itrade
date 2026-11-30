import type { CampaignReview } from "../campaign-review/campaign-review-api";
import { detail as knowledgeDetail, page, request as knowledgeRequest } from "../knowledge-sharing/model";
import type { BusinessReviewApi, ReviewCapability, ReviewDetail, ReviewKind, ReviewPage, ReviewRow } from "./types";

export const labels = { pending: "待审核", approved: "已通过", returned: "已退回" } as const;
export const kindLabels = { marketing: "营销活动审核", knowledge: "知识共享审核" } as const;
export const rowKey = (row: ReviewRow) => `${row.kind}:${row.value.id}`;
export const rowTitle = (row: ReviewRow) => row.kind === "marketing" ? row.value.template.heading : row.value.source.title;
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const id = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(v);
const int = (v: unknown, minimum = 1): v is number => Number.isSafeInteger(v) && Number(v) >= minimum;
const date = (v: unknown) => typeof v === "string" && Number.isFinite(Date.parse(v));
const invalid = (): never => { throw new Error("Invalid original review response"); };

/** Exact original campaign wire model. Do not infer currentness from local source versions. */
export async function marketing(v: unknown, enterpriseId: string, signal: AbortSignal, expectedId?: string, campaignId?: string): Promise<CampaignReview> {
  if (!object(v) || !id(v.id) || expectedId !== undefined && v.id !== expectedId || v.enterpriseId !== enterpriseId || !id(v.campaignId)
    || campaignId !== undefined && v.campaignId !== campaignId || !int(v.campaignRevision) || v.campaignRevision > 1000
    || !id(v.taskId) || !id(v.generationId) || !int(v.sourceTaskRevision) || !int(v.resultRevision) || v.resultRevision > 1000
    || !id(v.createdByMemberId) || !id(v.submittedByMemberId) || !date(v.submittedAt) || typeof v.synthetic !== "boolean" || typeof v.current !== "boolean"
    || typeof v.templateHash !== "string" || !/^[a-f0-9]{64}$/.test(v.templateHash) || !object(v.template)) return invalid();
  const t = v.template;
  if (Object.keys(t).length !== 3 || typeof t.heading !== "string" || !t.heading.trim() || t.heading.length > 160
    || typeof t.body !== "string" || !t.body.trim() || t.body.length > 20000 || typeof t.ctaText !== "string" || !t.ctaText.trim() || t.ctaText.length > 80) return invalid();
  if (v.status === "pending") { if (v.decision !== null || v.decisionRevision !== 0) return invalid(); }
  else {
    const d = v.decision;
    if (!["approved", "returned"].includes(String(v.status)) || v.decisionRevision !== 1 || !object(d) || d.decision !== v.status
      || typeof d.reason !== "string" || !d.reason.trim() || d.reason.length > 2000 || !id(d.reviewerMemberId) || !date(d.decidedAt)
      || d.reviewerMemberId === v.createdByMemberId || d.reviewerMemberId === v.submittedByMemberId) return invalid();
  }
  signal.throwIfAborted();
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify({ heading: t.heading, body: t.body, ctaText: t.ctaText })));
  signal.throwIfAborted();
  if (Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join("") !== v.templateHash) return invalid();
  return v as unknown as CampaignReview;
}

export async function collection(api: BusinessReviewApi, kind: ReviewKind, enterpriseId: string, n: number, signal: AbortSignal): Promise<ReviewPage> {
  if (kind === "knowledge") {
    const p = page(await api.knowledge.requests(enterpriseId, "review", n, signal), n, v => knowledgeRequest(v, enterpriseId), v => v.id);
    return { ...p, pageSize: 20, items: p.items.map(value => ({ kind, value })) };
  }
  const p = page(await api.marketing.list(enterpriseId, n, signal), n, v => v, v => object(v) ? String(v.id) : "");
  const items = await Promise.all(p.items.map(async v => ({ kind, value: await marketing(v, enterpriseId, signal) })));
  return { ...p, pageSize: 20, items };
}

export async function read(api: BusinessReviewApi, row: ReviewRow, enterpriseId: string, signal: AbortSignal): Promise<ReviewDetail> {
  return row.kind === "marketing"
    ? { kind: "marketing", value: await marketing(await api.marketing.detail(enterpriseId, row.value.campaignId, row.value.id, signal), enterpriseId, signal, row.value.id, row.value.campaignId) }
    : { kind: "knowledge", value: await knowledgeDetail(await api.knowledge.read(enterpriseId, row.value.id, signal), enterpriseId, row.value.id, signal) };
}

export function decisionBlock(detail: ReviewDetail | null, capability: ReviewCapability | undefined, memberId: string): string | null {
  if (capability?.read !== true) return "缺少当前企业的明确列表读取能力。";
  if (capability.operate !== true || capability.review !== true) return "当前只读：保存决定需要企业操作与此类型的明确审核能力。";
  if (!detail) return "请先打开申请，核对服务器保存的准确版本与来源。";
  const d = detail.value;
  if (detail.kind === "marketing" ? detail.value.createdByMemberId === memberId || detail.value.submittedByMemberId === memberId
    : detail.value.authorMemberId === memberId || detail.value.applicantMemberId === memberId) return "创建者、资料作者及申请提交者不能审核本人的申请。";
  if (d.status !== "pending") return "本申请已有不可变审核决定，可重读原记录查看。";
  if (detail.kind === "marketing" && !detail.value.current) return "营销版本或来源已变化，请回原业务修订后重新提交。";
  return null;
}

export function failure(error: unknown) {
  const code = object(error) ? Number(error.status) : 0;
  const stale = object(error) && error.code === "UI_RESPONSE_STALE";
  const cancelled = object(error) && error.name === "AbortError";
  const messages: Record<number, string> = {
    400: "请求未通过原接口校验，请核对意见后重试。", 401: "会话已失效，私有内容已清除，请在宿主重新登录。",
    403: "企业、成员、来源或权限已变化，私有内容已清除，请在宿主重新核验。",
    404: "原申请或授权来源不可读取，旧详情已收起，请刷新列表。", 409: "版本、来源或决定已变化。审核意见已保留，请重读原记录核对后显式重试。",
    410: "原来源已失效，旧详情已收起，请刷新列表。", 429: "请求过于频繁，请稍后手动重试。",
  };
  return { code, stale, cancelled, denied: !cancelled && !stale && [401, 403].includes(code), message: messages[code] ?? "请求未完成，审核意见已保留。请手动重试或重读原记录确认。" };
}
