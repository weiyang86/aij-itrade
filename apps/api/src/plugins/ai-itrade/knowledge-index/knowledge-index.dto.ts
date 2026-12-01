import { BadRequestException } from "@nestjs/common";
import type { BuildInput, PageInput, SourceSelector } from "./types";
import { wellFormed } from "./chunker";

export const ORIGINAL_ID = /^[A-Za-z0-9_-]{1,128}$(?![\s\S])/;
export const INDEX_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$(?![\s\S])/i;
const invalid = (): never => { throw new BadRequestException({ code: "KNOWLEDGE_INDEX_INPUT_INVALID" }); };
function object(raw: unknown, allowed: readonly string[]): Record<string, unknown> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw) || Object.keys(raw).some(k => !allowed.includes(k))) return invalid();
  return raw as Record<string, unknown>;
}
function id(raw: unknown, pattern = ORIGINAL_ID): string { if (typeof raw !== "string" || !pattern.test(raw)) return invalid(); return raw; }
function positive(raw: unknown, max: number): number {
  if (!(typeof raw === "number" || typeof raw === "string") || !/^[1-9]\d*$/.test(String(raw))) return invalid();
  const n = Number(raw); if (!Number.isSafeInteger(n) || n > max) return invalid(); return n;
}
export function indexId(raw: string): string { return id(raw, INDEX_ID).toLowerCase(); }
export function sourceSelector(raw: unknown): SourceSelector {
  const s = object(raw, ["kind", "documentId", "sourceRevision", "publicationId"]);
  if (s.kind !== "private" && s.kind !== "shared") return invalid();
  if (typeof s.sourceRevision !== "number") return invalid();
  const publicationId = s.publicationId === undefined || s.publicationId === null ? null : id(s.publicationId, INDEX_ID).toLowerCase();
  if ((s.kind === "private" && publicationId !== null) || (s.kind === "shared" && publicationId === null)) return invalid();
  return { kind: s.kind, documentId: id(s.documentId), sourceRevision: positive(s.sourceRevision, 2147483647), publicationId };
}
export class IndexEnterpriseDto { constructor(readonly enterpriseId: string) {} }
export class IndexPageDto extends IndexEnterpriseDto {
  constructor(enterpriseId: string, readonly page: number, readonly pageSize: number) { super(enterpriseId); }
}
export class IndexSourcesDto extends IndexPageDto {
  constructor(enterpriseId: string, page: number, pageSize: number, readonly purpose: "query" | "manage") { super(enterpriseId, page, pageSize); }
}
export class IndexSearchDto extends IndexPageDto {
  constructor(enterpriseId: string, page: number, pageSize: number, readonly query: string) { super(enterpriseId, page, pageSize); }
}
export class IndexBuildDto extends IndexEnterpriseDto implements BuildInput {
  constructor(enterpriseId: string, readonly source: SourceSelector, readonly requestKey: string, readonly expectedIndexVersion: number | null) { super(enterpriseId); }
}
const page = (v: Record<string, unknown>): PageInput => ({ page: v.page === undefined ? 1 : positive(v.page, 10000), pageSize: v.pageSize === undefined ? 20 : positive(v.pageSize, 100) });
export function enterpriseInput(raw: unknown): IndexEnterpriseDto { return new IndexEnterpriseDto(id(object(raw, ["enterpriseId"]).enterpriseId)); }
export function pageInput(raw: unknown): IndexPageDto {
  const v = object(raw, ["enterpriseId", "page", "pageSize"]), p = page(v); return new IndexPageDto(id(v.enterpriseId), p.page, p.pageSize);
}
export function sourcesInput(raw: unknown): IndexSourcesDto {
  const v = object(raw, ["enterpriseId", "page", "pageSize", "purpose"]), p = page(v);
  const purpose = v.purpose === undefined ? "query" : v.purpose;
  if (purpose !== "query" && purpose !== "manage") return invalid();
  return new IndexSourcesDto(id(v.enterpriseId), p.page, p.pageSize, purpose);
}
export function searchInput(raw: unknown): IndexSearchDto {
  const v = object(raw, ["enterpriseId", "page", "pageSize", "query"]), p = page(v);
  if (typeof v.query !== "string" || v.query.length > 500 || !v.query.trim() || !wellFormed(v.query) || v.query.includes("\0")) return invalid();
  return new IndexSearchDto(id(v.enterpriseId), p.page, p.pageSize, v.query.trim());
}
export function buildInput(raw: unknown): IndexBuildDto {
  const v = object(raw, ["enterpriseId", "source", "requestKey", "expectedIndexVersion"]);
  if (typeof v.requestKey !== "string" || !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$(?![\s\S])/.test(v.requestKey)
    || (v.expectedIndexVersion !== null && typeof v.expectedIndexVersion !== "number")) return invalid();
  return new IndexBuildDto(id(v.enterpriseId), sourceSelector(v.source), v.requestKey,
    v.expectedIndexVersion === null ? null : positive(v.expectedIndexVersion, 2147483646));
}
