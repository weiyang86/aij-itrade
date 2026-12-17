import type { SharingCitation, SharingLocation, SharingPage, SharingPublication, SharingPublishedItem, SharingPublishedSource, SharingRequest, SharingRequestDetail, SharingSearch, SharingSourceMetadata } from "./types";

const invalid = (): never => { throw new Error("Invalid knowledge sharing response"); };
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const text = (v: unknown): v is string => typeof v === "string";
const id = (v: unknown): v is string => text(v) && v.length > 0 && v.length <= 256;
const revision = (v: unknown): v is number => Number.isSafeInteger(v) && Number(v) > 0;
const digest = (v: unknown): v is string => text(v) && /^[a-f0-9]{64}$/.test(v);
const date = (v: unknown): v is string => text(v) && /^\d{4}-\d\d-\d\dT/.test(v) && v.endsWith("Z") && Number.isFinite(Date.parse(v));
const coverage = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 1;
export const formatTime = (v: string) => new Date(v).toLocaleString("zh-CN", { timeZone: "Asia/Shanghai", hour12: false });
export const requestStatus = { pending: "待审核 · 不可检索", approved: "已批准", returned: "已退回 · 不可检索" } as const;
export function publicationStatus(v: SharingPublication | null) {
  return !v ? "尚未发布 · 不可检索" : v.status === "withdrawn" ? "已撤回 · 不可检索" : v.current ? "当前已发布版本" : "旧发布版本 · 已被替换";
}
export function metadata(v: unknown): SharingSourceMetadata {
  if (!object(v) || !id(v.documentId) || !text(v.documentCode) || !text(v.title) || !v.title.trim() || !revision(v.sourceRevision)
    || !digest(v.sourceDigest) || !id(v.authorMemberId) || !date(v.savedAt)) return invalid();
  return v as unknown as SharingSourceMetadata;
}
function sameVersion(a: SharingSourceMetadata, b: Pick<SharingSourceMetadata, "documentId" | "sourceRevision" | "sourceDigest">) {
  return a.documentId === b.documentId && a.sourceRevision === b.sourceRevision && a.sourceDigest === b.sourceDigest;
}
export function page<T>(v: unknown, expectedPage: number, row: (v: unknown) => T, key: (v: T) => string): SharingPage<T> {
  if (!object(v) || v.page !== expectedPage || v.pageSize !== 20 || !Number.isSafeInteger(v.total) || Number(v.total) < 0
    || !Array.isArray(v.items) || v.items.length > 20 || v.items.length > Number(v.total)) return invalid();
  const items = v.items.map(row);
  if (new Set(items.map(key)).size !== items.length) return invalid();
  return { items, total: Number(v.total), page: expectedPage, pageSize: 20 };
}
function publication(v: unknown): SharingPublication {
  if (!object(v) || !id(v.id) || !id(v.requestId) || !id(v.documentId) || !revision(v.sourceRevision) || !digest(v.sourceDigest)
    || !["published", "withdrawn"].includes(String(v.status)) || typeof v.current !== "boolean" || !revision(v.revision)
    || !id(v.publishedByMemberId) || !date(v.publishedAt)) return invalid();
  if (v.status === "withdrawn" ? v.current || !id(v.withdrawnByMemberId) || !date(v.withdrawnAt) || !text(v.withdrawalReason) || !v.withdrawalReason.trim()
    : v.withdrawnByMemberId !== null || v.withdrawnAt !== null || v.withdrawalReason !== null) return invalid();
  return v as unknown as SharingPublication;
}
export function request(v: unknown, enterpriseId: string, expectedId?: string): SharingRequest {
  if (!object(v) || !id(v.id) || expectedId !== undefined && v.id !== expectedId || v.enterpriseId !== enterpriseId || !id(v.documentId)
    || !revision(v.sourceRevision) || !digest(v.sourceDigest) || !text(v.purpose) || !v.purpose.trim() || v.scope !== "enterprise"
    || !id(v.authorMemberId) || !id(v.applicantMemberId) || !["pending", "approved", "returned"].includes(String(v.status))
    || !revision(v.revision) || !date(v.createdAt)) return invalid();
  const source = metadata(v.source);
  if (!sameVersion(source, v as unknown as SharingRequest) || source.authorMemberId !== v.authorMemberId) return invalid();
  if (v.status === "pending") { if (v.decision !== null || v.publication !== null) return invalid(); }
  else {
    const d = v.decision;
    if (!object(d) || d.decision !== (v.status === "approved" ? "approve" : "return") || !text(d.reason)
      || !id(d.reviewerMemberId) || !date(d.decidedAt) || d.reviewerMemberId === v.authorMemberId || d.reviewerMemberId === v.applicantMemberId
      || d.decision === "return" && !d.reason.trim()) return invalid();
  }
  if (v.publication !== null) {
    const p = publication(v.publication);
    if (v.status !== "approved" || p.requestId !== v.id || !sameVersion(source, p)) return invalid();
  }
  return v as unknown as SharingRequest;
}
async function verifyBody(source: SharingSourceMetadata & { content: string }, signal: AbortSignal) {
  if (!text(source.content)) return invalid();
  signal.throwIfAborted();
  const bytes = new TextEncoder().encode(source.content);
  const hash = await crypto.subtle.digest("SHA-256", bytes); signal.throwIfAborted();
  if (Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, "0")).join("") !== source.sourceDigest) return invalid();
}
export async function detail(v: unknown, enterpriseId: string, expectedId: string | undefined, signal: AbortSignal): Promise<SharingRequestDetail> {
  const result = request(v, enterpriseId, expectedId) as SharingRequestDetail;
  await verifyBody(result.source, signal); return result;
}
export function published(v: unknown, enterpriseId: string, expectedPage = 1): SharingPage<SharingPublishedItem> {
  const result = page(v, expectedPage, raw => {
    const p = publication(raw);
    if (!object(raw) || raw.enterpriseId !== enterpriseId || !text(raw.purpose) || !raw.purpose.trim() || p.status !== "published" || !p.current
      || !sameVersion(metadata(raw.source), p)) return invalid();
    return raw as unknown as SharingPublishedItem;
  }, p => p.id);
  if (new Set(result.items.map(p => p.documentId)).size !== result.items.length) return invalid();
  return result;
}
function locations(v: unknown, content?: string): SharingLocation[] {
  if (!Array.isArray(v)) return invalid();
  let previous = 0;
  for (const l of v) {
    if (!object(l) || !Number.isSafeInteger(l.start) || !Number.isSafeInteger(l.end) || Number(l.start) < previous || Number(l.end) <= Number(l.start)
      || !text(l.text) || l.text.length !== Number(l.end) - Number(l.start) || content !== undefined && content.slice(Number(l.start), Number(l.end)) !== l.text) return invalid();
    previous = Number(l.end);
  }
  return v as SharingLocation[];
}
function citation(v: unknown): SharingCitation {
  metadata(v);
  if (!object(v) || !id(v.publicationId) || !id(v.requestId) || !text(v.excerpt) || !v.excerpt.trim() || !coverage(v.evidenceCoverage) || !locations(v.locations).length) return invalid();
  return v as unknown as SharingCitation;
}
export function search(v: unknown): SharingSearch {
  if (!object(v) || !coverage(v.evidenceCoverage) || !Array.isArray(v.citations)) return invalid();
  v.citations.forEach(citation);
  if (new Set(v.citations.map(c => c.publicationId)).size !== v.citations.length
    || (v.result === "REFUSED" ? v.refusalCode !== "INSUFFICIENT_EVIDENCE" || v.citations.length !== 0
      : v.result !== "EVIDENCE_FOUND" || v.refusalCode !== null || !v.citations.length)) return invalid();
  return v as unknown as SharingSearch;
}
async function verifySource(v: unknown, expected: SharingSourceMetadata, publicationId: string, requestId: string, signal: AbortSignal): Promise<SharingPublishedSource> {
  const m = metadata(v);
  if (!object(v) || v.sourceState !== "PUBLISHED_VERSION" || !sameVersion(m, expected) || m.title !== expected.title || m.documentCode !== expected.documentCode
    || m.authorMemberId !== expected.authorMemberId || m.savedAt !== expected.savedAt || v.publicationId !== publicationId || v.requestId !== requestId
    || !text(v.content) || !text(v.excerpt)) return invalid();
  const result = v as unknown as SharingPublishedSource;
  locations(result.locations, result.content);
  await verifyBody(result, signal); return result;
}
export async function source(v: unknown, expected: SharingCitation, signal: AbortSignal): Promise<SharingPublishedSource> {
  const result = await verifySource(v, expected, expected.publicationId, expected.requestId, signal);
  if (result.excerpt !== expected.excerpt || result.locations.length !== expected.locations.length || result.locations.some((l, i) => l.start !== expected.locations[i].start
    || l.end !== expected.locations[i].end || l.text !== expected.locations[i].text)) return invalid();
  return result;
}
export function publishedSource(v: unknown, expected: SharingPublishedItem, signal: AbortSignal): Promise<SharingPublishedSource> {
  return verifySource(v, expected.source, expected.id, expected.requestId, signal);
}
export function failure(error: unknown) {
  const status = object(error) ? Number(error.status) : 503;
  const cancelled = object(error) && (error.name === "AbortError" || error.code === "UI_RESPONSE_STALE");
  const messages: Record<number, string> = {
    400: "请检查共享用途、理由或关键词后重试。", 401: "登录会话已变化，请重新登录。", 403: "企业或知识权限已变化，请重新确认访问。",
    404: "申请或已发布来源已失效，可能已撤回、替换、停用或删除。请重新读取。",
    409: "版本或发布状态已变化，用途、理由和查询输入已保留。请重新读取准确版本后再操作。",
    410: "该来源已失效，请刷新已发布目录并重新检索。", 429: "请求过于频繁，请稍后手动重试。",
  };
  return { status, cancelled, denied: !cancelled && (status === 401 || status === 403), message: messages[status] ?? "知识共享服务暂时不可用，请稍后手动重试。" };
}
