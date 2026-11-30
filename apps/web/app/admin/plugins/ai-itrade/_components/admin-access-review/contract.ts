import type { AccessRequest, CreateRequest, DecisionRequest, Enterprise, Page, Target } from "./types";

const invalid = () => new Error("Invalid admin access review response/input");
function object(input: unknown, keys: readonly string[]): Record<string, unknown> {
  if (!input || typeof input !== "object" || Array.isArray(input)
    || ![Object.prototype, null].includes(Object.getPrototypeOf(input))
    || Object.keys(input).length !== keys.length || keys.some(key => !Object.hasOwn(input, key))
    || Object.keys(input).some(key => !keys.includes(key))) throw invalid();
  return input as Record<string, unknown>;
}
export function id(input: unknown): string {
  if (typeof input !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(input)) throw invalid();
  return input;
}
function name(input: unknown): string {
  if (typeof input !== "string" || !input.trim() || input.length > 256) throw invalid();
  return input;
}
export function reason(input: unknown): string {
  if (typeof input !== "string" || input !== input.trim() || !input.length || input.length > 1000
    || [...input].some(char => { const c = char.charCodeAt(0); return c < 32 && ![9, 10, 13].includes(c) || c === 127; })) throw invalid();
  return input;
}
function iso(input: unknown): string {
  if (typeof input !== "string" || !Number.isFinite(Date.parse(input)) || new Date(input).toISOString() !== input) throw invalid();
  return input;
}
export function target(input: unknown): Target {
  const q = object(input, ["sysUserId", "displayName"]);
  return { sysUserId: id(q.sysUserId), displayName: name(q.displayName) };
}
export function enterprise(input: unknown): Enterprise {
  const q = object(input, ["enterpriseId", "name", "workspaceId", "synthetic"]);
  if (typeof q.synthetic !== "boolean") throw invalid();
  return { enterpriseId: id(q.enterpriseId), name: name(q.name), workspaceId: id(q.workspaceId), synthetic: q.synthetic };
}
export function accessRequest(input: unknown, enterpriseId?: string, requestId?: string): AccessRequest {
  const q = object(input, ["id", "enterpriseId", "workspaceId", "applicant", "target", "requestedMode", "reason", "state", "revision", "createdAt", "expiresAt", "decision"]);
  if (q.requestedMode !== "read" || !["pending", "approved", "returned"].includes(String(q.state))
    || q.revision !== (q.state === "pending" ? 1 : 2)) throw invalid();
  const r: AccessRequest = { id: id(q.id), enterpriseId: id(q.enterpriseId), workspaceId: id(q.workspaceId),
    applicant: target(q.applicant), target: target(q.target), requestedMode: "read", reason: reason(q.reason),
    state: q.state as AccessRequest["state"], revision: Number(q.revision), createdAt: iso(q.createdAt), expiresAt: iso(q.expiresAt), decision: null };
  if (enterpriseId && r.enterpriseId !== enterpriseId || requestId && r.id !== requestId
    || r.applicant.sysUserId === r.target.sysUserId || Date.parse(r.expiresAt) <= Date.parse(r.createdAt)
    || Date.parse(r.expiresAt) - Date.parse(r.createdAt) > 86400000) throw invalid();
  if (q.state === "pending") { if (q.decision !== null) throw invalid(); }
  else {
    const d = object(q.decision, ["reviewer", "decision", "reason", "decidedAt"]);
    if (d.decision !== (q.state === "approved" ? "approve" : "return")) throw invalid();
    r.decision = { reviewer: target(d.reviewer), decision: d.decision as "approve" | "return", reason: reason(d.reason), decidedAt: iso(d.decidedAt) };
    if ([r.applicant.sysUserId, r.target.sysUserId].includes(r.decision.reviewer.sysUserId)
      || Date.parse(r.decision.decidedAt) < Date.parse(r.createdAt) || Date.parse(r.decision.decidedAt) >= Date.parse(r.expiresAt)) throw invalid();
  }
  return r;
}
export function pageNumber(input: number): number {
  if (!Number.isSafeInteger(input) || input < 1 || input > 1000000) throw invalid();
  return input;
}
export function page<T>(input: unknown, expectedPage: number, parse: (v: unknown) => T): Page<T> {
  const q = object(input, ["items", "total", "page", "pageSize"]);
  if (q.page !== pageNumber(expectedPage) || q.pageSize !== 20 || !Number.isSafeInteger(q.total) || Number(q.total) < 0
    || !Array.isArray(q.items) || q.items.length > 20 || q.items.length > Number(q.total)
    || q.items.length > 0 && (expectedPage - 1) * 20 + q.items.length > Number(q.total)) throw invalid();
  const items = q.items.map(v => parse(v)), keys = items.map(row => {
    const r = row as Record<string, unknown>; return r.id ?? r.enterpriseId ?? r.sysUserId;
  });
  if (new Set(keys).size !== keys.length) throw invalid();
  return { items, total: Number(q.total), page: expectedPage, pageSize: 20 };
}
export function createBody(input: unknown): CreateRequest {
  const q = object(input, ["enterpriseId", "targetSysUserId", "reason", "idempotencyKey"]);
  return { enterpriseId: id(q.enterpriseId), targetSysUserId: id(q.targetSysUserId), reason: reason(q.reason), idempotencyKey: id(q.idempotencyKey) };
}
export function decisionBody(input: unknown): DecisionRequest {
  const q = object(input, ["expectedRevision", "idempotencyKey", "decision", "reason"]);
  if (!Number.isSafeInteger(q.expectedRevision) || Number(q.expectedRevision) < 1 || Number(q.expectedRevision) > 2147483646
    || !["approve", "return"].includes(String(q.decision))) throw invalid();
  return { expectedRevision: Number(q.expectedRevision), idempotencyKey: id(q.idempotencyKey), decision: q.decision as "approve" | "return", reason: reason(q.reason) };
}
