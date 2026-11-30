import type { Batch, BatchSummary, Directory, Page, Row, Search, Source } from "./types";
const id = (v: unknown) => typeof v === "string" && /^[A-Za-z0-9_-]{1,128}$(?![\s\S])/.test(v);
const hash = (v: unknown) => typeof v === "string" && /^[a-f0-9]{64}$(?![\s\S])/.test(v);
const text = (v: unknown) => typeof v === "string";
const integer = (v: unknown, min = 0, max = Number.MAX_SAFE_INTEGER) => Number.isSafeInteger(v) && Number(v) >= min && Number(v) <= max;
const date = (v: unknown) => typeof v === "string" && /^\d{4}-\d\d-\d\dT/.test(v) && Number.isFinite(Date.parse(v));
const industry = (v: unknown) => ["sample-industry-1", "sample-industry-2", "sample-industry-3"].includes(String(v));
const theme = (v: unknown) => ["compliance", "overseas-market", "trade-operations"].includes(String(v));
function invalid(): never { throw new Error("目录响应格式无效，请重新加载。"); }
function record(v: unknown): Record<string, unknown> { if (!v || typeof v !== "object" || Array.isArray(v)) return invalid(); return v as Record<string, unknown>; }
export function validateDirectory(raw: unknown): Directory {
  const v = record(raw);
  if (v.sampleOnly !== true || v.maxRows !== 10 || v.pageSize !== 20 || !integer(v.maxBytes, 1, 50 * 1024) ||
    !Array.isArray(v.industries) || v.industries.length !== 3 || !Array.isArray(v.themes) || v.themes.length !== 3) return invalid();
  if (v.industries.some(x => !industry(record(x).id) || !text(record(x).name)) || new Set(v.industries.map(x => x.id)).size !== 3 ||
    v.themes.some(x => !theme(record(x).id) || !text(record(x).name)) || new Set(v.themes.map(x => x.id)).size !== 3) return invalid();
  return raw as Directory;
}
export function validateSummary(raw: unknown): BatchSummary {
  const v = record(raw);
  if (!id(v.id) || !industry(v.industry) || !theme(v.theme) || !["csv", "text"].includes(String(v.format)) || !hash(v.inputDigest) || !date(v.createdAt) ||
    !integer(v.totalRows, 1, 10) || !integer(v.importedRows, 0, 10) || !integer(v.duplicateRows, 0, 10) || !integer(v.invalidRows, 0, 10) ||
    Number(v.importedRows) + Number(v.duplicateRows) + Number(v.invalidRows) !== v.totalRows) return invalid();
  const expected = v.invalidRows === v.totalRows ? "failed" : Number(v.invalidRows) > 0 ? "partial_failed" : v.duplicateRows === v.totalRows ? "all_duplicate" : "succeeded";
  if (v.status !== expected) return invalid();
  return raw as BatchSummary;
}
export function validatePage(raw: unknown, page: number): Page<BatchSummary> {
  const v = record(raw);
  if (!Array.isArray(v.items) || v.items.length > 20 || !integer(v.total) || v.page !== page || v.pageSize !== 20 ||
    v.items.length !== Math.min(20, Math.max(0, Number(v.total) - (page - 1) * 20))) return invalid();
  v.items.forEach(validateSummary); if (new Set(v.items.map(item => item.id)).size !== v.items.length) return invalid();
  return raw as Page<BatchSummary>;
}
export function validateBatch(raw: unknown, expectedId?: string): Batch {
  validateSummary(raw); const v = record(raw);
  if ((expectedId && v.id !== expectedId) || !Array.isArray(v.rows) || v.rows.length !== v.totalRows || typeof v.idempotentReplay !== "boolean") return invalid();
  v.rows.forEach((value, i) => {
    const r = record(value);
    if (!id(r.id) || r.rowNumber !== i + 1 || !hash(r.inputDigest)) return invalid();
    if (r.status === "invalid") {
      if (r.documentId !== null || r.revision !== null || r.checksum !== null || r.errorCode !== "INVALID_DOCUMENT_FIELDS") return invalid();
    } else if (!["imported", "duplicate"].includes(String(r.status)) || !id(r.documentId) || !integer(r.revision, 1) || !hash(r.checksum) || r.errorCode !== null) return invalid();
  });
  if (new Set(v.rows.map(r => r.id)).size !== v.rows.length || v.rows.filter(r => r.status === "imported").length !== v.importedRows ||
    v.rows.filter(r => r.status === "duplicate").length !== v.duplicateRows || v.rows.filter(r => r.status === "invalid").length !== v.invalidRows) return invalid();
  return raw as Batch;
}
export async function validateSource(raw: unknown, expected: Pick<Row, "id" | "documentId" | "revision" | "checksum">): Promise<Source> {
  const v = record(raw);
  if (v.rowId !== expected.id || v.documentId !== expected.documentId || v.revision !== expected.revision || v.checksum !== expected.checksum ||
    !id(v.batchId) || !text(v.documentCode) || !text(v.title) || !text(v.content) || !date(v.savedAt) || v.sourceState !== "SAVED_VERSION") return invalid();
  const digest = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(v.content as string)))].map(b => b.toString(16).padStart(2, "0")).join("");
  if (digest !== v.checksum) return invalid(); return raw as Source;
}
export function validateSearch(raw: unknown): Search {
  const v = record(raw);
  if (!Array.isArray(v.items) || v.result !== (v.items.length ? "EVIDENCE_FOUND" : "REFUSED")) return invalid();
  v.items.forEach(value => {
    const r = record(value);
    if (!id(r.rowId) || !id(r.batchId) || !id(r.documentId) || !integer(r.revision, 1) || !hash(r.checksum) || !text(r.title) || !text(r.excerpt) || !Array.isArray(r.locations)) return invalid();
    r.locations.forEach(value => { const l = record(value); if (!integer(l.start) || !integer(l.end, Number(l.start) + 1) || !text(l.text) || (l.text as string).length !== Number(l.end) - Number(l.start)) return invalid(); });
  }); return raw as Search;
}
export const batchLabels = { succeeded: "导入成功", partial_failed: "部分字段无效", failed: "全部字段无效", all_duplicate: "全部为重复资料" };
export const rowLabels = { imported: "已导入", duplicate: "重复，沿用原版本", invalid: "字段无效，未导入" };
export function failure(error: unknown) {
  const e = error && typeof error === "object" ? error as { status?: number; name?: string } : {};
  const status = Number(e.status);
  return { denied: [401, 403].includes(status), cancelled: e.name === "AbortError", status,
    message: ({ 400: "输入不符合要求，请检查 CSV 格式与字段。", 401: "会话已失效，请重新登录。", 403: "当前权限已变化，请重新选择企业。",
      404: "原资料不可用，可能已删除或停用。", 409: "输入或原版本发生冲突，请核对后新建导入。", 503: "资料能力暂未就绪，请稍后重新加载。" } as Record<number, string>)[status] || "读取失败，请重试原请求或重新加载。" };
}
