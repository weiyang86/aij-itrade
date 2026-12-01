import { BadRequestException } from "@nestjs/common";
import type { BusinessSearchKind, BusinessSearchQuery } from "./types";

export const searchId = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9_-]{1,128}$(?![\s\S])/.test(v);
export const searchKind = (v: unknown): v is BusinessSearchKind => v === "marketing-task" || v === "trade-document";
const invalid = (): never => { throw new BadRequestException("Invalid business search query"); };
const validUnicode = (v: string) => !/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(v) && !v.includes("\0");
export function normalizeSearchText(value: unknown): string {
  if (typeof value !== "string" || !validUnicode(value)) return invalid();
  const q = value.normalize("NFKC").trim();
  if (Array.from(q).length < 1 || Array.from(q).length > 80) return invalid();
  return q;
}
function integer(value: unknown, fallback: number, max: number) {
  if (value === undefined) return fallback;
  if (typeof value !== "string" || !/^[1-9][0-9]*$(?![\s\S])/.test(value)) return invalid();
  const n = Number(value);
  return Number.isSafeInteger(n) && n <= max ? n : invalid();
}
export function parseBusinessSearchQuery(input: unknown): BusinessSearchQuery {
  if (!input || typeof input !== "object" || Array.isArray(input)) return invalid();
  const value = input as Record<string, unknown>;
  if (Object.keys(value).some(k => !["enterpriseId", "kind", "q", "page", "pageSize"].includes(k))
    || !searchId(value.enterpriseId) || !searchKind(value.kind)) return invalid();
  return { enterpriseId: value.enterpriseId, kind: value.kind, q: normalizeSearchText(value.q),
    page: integer(value.page, 1, 10000), pageSize: integer(value.pageSize, 20, 50) };
}
/** Parameter value only. SQL identifiers and syntax never come from q. */
export const literalTitlePattern = (q: string) => "%" + q.replace(/[\\%_]/g, char => "\\" + char) + "%";
