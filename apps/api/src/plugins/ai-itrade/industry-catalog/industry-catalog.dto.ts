import { BadRequestException } from "@nestjs/common";
import { INDUSTRIES, THEMES, type Industry, type Theme } from "./types";

const ID = /^[A-Za-z0-9_-]{1,128}$(?![\s\S])/;
export const CATALOG_MAX_BYTES = 50 * 1024;
export const digestPattern = /^[a-f0-9]{64}$(?![\s\S])/;
export function catalogId(value: string): string {
  if (!ID.test(value)) throw new BadRequestException("Invalid catalog identifier");
  return value;
}
function object(raw: unknown, keys: readonly string[]): Record<string, unknown> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw) || Object.keys(raw).some(k => !keys.includes(k)) || Object.values(raw).some(v => v === null)) {
    throw new BadRequestException("Invalid industry catalog request");
  }
  return raw as Record<string, unknown>;
}
function required(raw: Record<string, unknown>, key: string): string {
  if (typeof raw[key] !== "string") throw new BadRequestException("Invalid industry catalog field");
  return raw[key] as string;
}
function choice<T extends string>(value: unknown, values: readonly { id: T }[]): T {
  if (!values.some(item => item.id === value)) throw new BadRequestException("Invalid catalog selection");
  return value as T;
}
export class CatalogEnterpriseDto {
  constructor(readonly enterpriseId: string) {}
  static parse(raw: unknown) { const r = object(raw, ["enterpriseId"]); return new CatalogEnterpriseDto(catalogId(required(r, "enterpriseId"))); }
}
export class CatalogListDto extends CatalogEnterpriseDto {
  readonly pageSize = 20 as const;
  constructor(enterpriseId: string, readonly page: number, readonly industry?: Industry, readonly theme?: Theme) { super(enterpriseId); }
  static parse(raw: unknown) {
    const r = object(raw, ["enterpriseId", "page", "pageSize", "industry", "theme"]);
    // Reject arrays, booleans, whitespace and fractional/unsafe page coercions.
    if (r.page !== undefined && !(typeof r.page === "number" && Number.isInteger(r.page)) && !(typeof r.page === "string" && /^[1-9]\d{0,4}$/.test(r.page))) throw new BadRequestException("Invalid catalog page");
    const page = r.page === undefined ? 1 : Number(r.page);
    if (page < 1 || page > 10000 || (r.pageSize !== undefined && r.pageSize !== 20 && r.pageSize !== "20")) throw new BadRequestException("Invalid catalog page");
    return new CatalogListDto(catalogId(required(r, "enterpriseId")), page,
      r.industry === undefined ? undefined : choice(r.industry, INDUSTRIES), r.theme === undefined ? undefined : choice(r.theme, THEMES));
  }
}
export type CatalogImport = { enterpriseId: string; industry: Industry; theme: Theme; idempotencyKey: string } &
  ({ format: "csv"; csv: string } | { format: "text"; documentCode: string; title: string; content: string });
export function importDto(raw: unknown): CatalogImport {
  const r = object(raw, ["enterpriseId", "industry", "theme", "idempotencyKey", "format", "csv", "documentCode", "title", "content"]);
  const common = { enterpriseId: catalogId(required(r, "enterpriseId")), industry: choice(r.industry, INDUSTRIES), theme: choice(r.theme, THEMES), idempotencyKey: required(r, "idempotencyKey") };
  if (!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$(?![\s\S])/.test(common.idempotencyKey)) throw new BadRequestException("Invalid catalog idempotency key");
  let result: CatalogImport;
  if (r.format === "csv" && r.documentCode === undefined && r.title === undefined && r.content === undefined) result = { ...common, format: "csv", csv: required(r, "csv") };
  else if (r.format === "text" && r.csv === undefined) result = { ...common, format: "text", documentCode: required(r, "documentCode"), title: required(r, "title"), content: required(r, "content") };
  else throw new BadRequestException("Invalid catalog import format");
  const text = result.format === "csv" ? result.csv : result.documentCode + result.title + result.content;
  // JSON transports Unicode strings. Reject unpaired UTF16 surrogates rather than silently
  // replacing invalid UTF8 bytes; the UI file decoder uses TextDecoder(fatal:true).
  const fields = result.format === "csv" ? [result.csv] : [result.documentCode, result.title, result.content];
  if (!text || Buffer.byteLength(text, "utf8") > CATALOG_MAX_BYTES || fields.some(value => Buffer.from(value, "utf8").toString("utf8") !== value)) throw new BadRequestException("Catalog import requires UTF-8 up to 50KiB");
  return result;
}
export function queryDto(raw: unknown) {
  const r = object(raw, ["enterpriseId", "query"]), query = required(r, "query");
  if (!query.trim() || query.length > 500 || Buffer.byteLength(query, "utf8") > 2000) throw new BadRequestException("Invalid catalog query");
  return { enterpriseId: catalogId(required(r, "enterpriseId")), query };
}
