import { GovernanceError } from "./errors";
import { RULE_IDS, type GovernanceMutation, type RuleId } from "./types";

const ID = /^[A-Za-z0-9_-]{1,128}$(?![\s\S])/;
export const REQUEST_KEY = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$(?![\s\S])/;
function fail(): never { throw new GovernanceError(400, "Invalid governance exercise request"); }
function object(raw: unknown, keys: readonly string[]): Record<string, unknown> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw) || Object.keys(raw).some(k => !keys.includes(k))) fail();
  return raw as Record<string, unknown>;
}
function enterprise(r: Record<string, unknown>): string { if (typeof r.enterpriseId !== "string" || !ID.test(r.enterpriseId)) fail(); return r.enterpriseId; }
function integer(value: unknown, fallback: number, max: number): number {
  if (value === undefined) return fallback;
  if (!(typeof value === "number" && Number.isSafeInteger(value)) && !(typeof value === "string" && /^[1-9]\d{0,2}$(?![\s\S])/.test(value))) fail();
  const n = Number(value); if (n < 1 || n > max) fail(); return n;
}
export function governanceViewDto(raw: unknown) {
  const r = object(raw, ["enterpriseId", "page", "pageSize"]);
  return { enterpriseId: enterprise(r), page: integer(r.page, 1, 500), pageSize: integer(r.pageSize, 20, 100) };
}
export function governanceExportDto(raw: unknown) { const r = object(raw, ["enterpriseId"]); return { enterpriseId: enterprise(r) }; }
export function governanceMutationDto(raw: unknown): GovernanceMutation {
  const r = object(raw, ["enterpriseId", "expectedRevision", "requestKey"]);
  if (Object.keys(r).length !== 3 || typeof r.expectedRevision !== "number" || !Number.isSafeInteger(r.expectedRevision) || r.expectedRevision < 0 || r.expectedRevision > 500 ||
    typeof r.requestKey !== "string" || !REQUEST_KEY.test(r.requestKey)) fail();
  return { enterpriseId: enterprise(r), expectedRevision: r.expectedRevision, requestKey: r.requestKey };
}
export function governanceRuleId(raw: unknown): RuleId { if (!RULE_IDS.includes(raw as RuleId)) fail(); return raw as RuleId; }
