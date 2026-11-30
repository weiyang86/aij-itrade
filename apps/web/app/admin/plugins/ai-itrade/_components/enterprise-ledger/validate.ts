import type { EnterpriseItem, MemberItem, Page } from "./types";

const fail = (): never => { throw new Error("Enterprise ledger response unavailable"); };
function object(value: unknown, keys: readonly string[]): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return fail();
  const row = value as Record<string, unknown>;
  if (Object.keys(row).length !== keys.length || keys.some(key => !Object.hasOwn(row, key))) return fail();
  return row;
}
const id = (value: unknown): value is string => typeof value === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(value);
const text = (value: unknown): value is string => typeof value === "string" && value.length <= 512;
const count = (value: unknown): value is number => Number.isSafeInteger(value) && Number(value) >= 0;
const date = (value: unknown) => typeof value === "string" && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
export function enterpriseItem(value: unknown): EnterpriseItem {
  const row = object(value, ["id", "projectId", "workspaceId", "code", "name", "workspaceName", "synthetic", "status", "currentMemberCount", "canExport", "createdAt", "updatedAt"]);
  if (!id(row.id) || !id(row.projectId) || !id(row.workspaceId) || !text(row.code) || !text(row.name) || !text(row.workspaceName)
    || typeof row.synthetic !== "boolean" || row.status !== "active" || !count(row.currentMemberCount) || row.canExport !== false
    || !date(row.createdAt) || !date(row.updatedAt)) return fail();
  return row as EnterpriseItem;
}
export function memberItem(value: unknown): MemberItem {
  const row = object(value, ["memberId", "displayName", "accountCode", "accountStatus", "membershipStatus", "synthetic", "joinedAt", "accountCreatedAt", "lastLoginAt"]);
  if (!id(row.memberId) || row.accountCode !== row.memberId || !text(row.displayName) || !text(row.accountStatus)
    || row.membershipStatus !== "active" || row.synthetic !== null || !date(row.joinedAt) || !date(row.accountCreatedAt)
    || !(row.lastLoginAt === null || date(row.lastLoginAt))) return fail();
  return row as MemberItem;
}
export function pageResult<T>(value: unknown, requestedPage: number, parse: (item: unknown) => T): Page<T> {
  const row = object(value, ["items", "total", "page", "pageSize"]);
  if (!Array.isArray(row.items) || !count(row.total) || row.page !== requestedPage || row.pageSize !== 20
    || row.items.length > 20 || row.items.length > Number(row.total)) return fail();
  return { items: row.items.map(parse), total: Number(row.total), page: requestedPage, pageSize: 20 };
}
/** Only host-authorized local navigation; no client-built account routes or export URLs. */
export function safeHref(value: unknown): string | null {
  return typeof value === "string" && value.startsWith("/") && !value.startsWith("//") && !/[\\\s]/.test(value)
    && ![...value].some(char => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127) ? value : null;
}
