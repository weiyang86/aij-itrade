import { BadRequestException, ServiceUnavailableException } from "@nestjs/common";
export type PageQuery = { page: number; pageSize: 20 };
export type Page<T> = { items: T[]; total: number; page: number; pageSize: 20 };
export type EnterpriseItem = { id: string; projectId: string; workspaceId: string; code: string; name: string;
  workspaceName: string; synthetic: boolean; status: "active"; currentMemberCount: number; canExport: false;
  createdAt: string; updatedAt: string };
export type MemberItem = { memberId: string; displayName: string; accountCode: string;
  accountStatus: string; membershipStatus: "active"; synthetic: null;
  joinedAt: string; accountCreatedAt: string; lastLoginAt: string | null };
export function entityId(input: unknown): string {
  if (typeof input !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(input)) throw new BadRequestException("Invalid enterprise");
  return input;
}
export function pageQuery(input: unknown): PageQuery {
  if (!input || typeof input !== "object" || Array.isArray(input) || Object.keys(input).some(key => !["page", "pageSize"].includes(key))) {
    throw new BadRequestException("Invalid enterprise ledger query");
  }
  const q = input as Record<string, unknown>;
  const page = q.page === undefined ? 1 : typeof q.page === "string" && /^[1-9][0-9]*$/.test(q.page) ? Number(q.page) : q.page;
  if (!Number.isSafeInteger(page) || Number(page) < 1 || Number(page) > 1000000
    || (q.pageSize !== undefined && q.pageSize !== "20" && q.pageSize !== 20)) throw new BadRequestException("Invalid enterprise ledger page");
  return { page: Number(page), pageSize: 20 };
}
export function emptyQuery(input: unknown): void {
  if (!input || typeof input !== "object" || Array.isArray(input) || Object.keys(input).length) throw new BadRequestException("Invalid enterprise ledger query");
}
export const unavailable = () => new ServiceUnavailableException("Enterprise ledger unavailable");
export function iso(input: unknown): string {
  if (!(input instanceof Date) && typeof input !== "string") throw unavailable();
  const time = new Date(input);
  if (!Number.isFinite(time.getTime())) throw unavailable();
  return time.toISOString();
}
export function count(input: unknown): number {
  if (!Number.isSafeInteger(input) || Number(input) < 0) throw unavailable();
  return Number(input);
}
