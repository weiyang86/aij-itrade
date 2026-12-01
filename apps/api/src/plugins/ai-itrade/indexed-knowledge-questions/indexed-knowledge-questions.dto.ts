import { BadRequestException } from "@nestjs/common";
import { INDEX_ID, ORIGINAL_ID } from "../knowledge-index/knowledge-index.dto";
import { wellFormed } from "../knowledge-index/chunker";

const invalid = (): never => { throw new BadRequestException({ code: "INDEXED_KNOWLEDGE_INPUT_INVALID" }); };
function object(raw: unknown, allowed: readonly string[]): Record<string, unknown> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw) || ![Object.prototype, null].includes(Object.getPrototypeOf(raw))
    || Reflect.ownKeys(raw).some(k => typeof k !== "string" || !allowed.includes(k))) return invalid();
  return raw as Record<string, unknown>;
}
export function originalId(v: unknown): string { return typeof v === "string" && ORIGINAL_ID.test(v) ? v : invalid(); }
export function indexedId(v: unknown): string { return typeof v === "string" && INDEX_ID.test(v) ? v.toLowerCase() : invalid(); }
function positive(v: unknown, max: number): number {
  if ((typeof v !== "string" && typeof v !== "number") || !/^[1-9]\d{0,4}$/.test(String(v))) return invalid();
  const n = Number(v); return Number.isSafeInteger(n) && n <= max ? n : invalid();
}
export class IndexedEnterpriseDto { constructor(readonly enterpriseId: string) {} }
export class IndexedPageDto extends IndexedEnterpriseDto {
  constructor(enterpriseId: string, readonly page: number, readonly pageSize: number) { super(enterpriseId); }
}
export class IndexedSubmitDto extends IndexedEnterpriseDto {
  constructor(enterpriseId: string, readonly indexId: string, readonly query: string, readonly requestKey: string) { super(enterpriseId); }
}
export function enterpriseInput(raw: unknown) { return new IndexedEnterpriseDto(originalId(object(raw, ["enterpriseId"]).enterpriseId)); }
export function pageInput(raw: unknown) {
  const v = object(raw, ["enterpriseId", "page", "pageSize"]);
  return new IndexedPageDto(originalId(v.enterpriseId), v.page === undefined ? 1 : positive(v.page, 10000), v.pageSize === undefined ? 20 : positive(v.pageSize, 100));
}
export function submitInput(raw: unknown) {
  const v = object(raw, ["enterpriseId", "indexId", "query", "requestKey"]);
  if (typeof v.query !== "string" || v.query.length > 2000 || !wellFormed(v.query) || v.query.includes("\0")
    || typeof v.requestKey !== "string" || !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$(?![\s\S])/.test(v.requestKey)) return invalid();
  const query = v.query.trim().normalize("NFKC").trim();
  if (!query || query.length > 500 || Buffer.byteLength(query) > 2000) return invalid();
  return new IndexedSubmitDto(originalId(v.enterpriseId), indexedId(v.indexId), query, v.requestKey);
}
