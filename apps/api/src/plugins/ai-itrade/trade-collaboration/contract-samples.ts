import { collaborationRevision } from "../marketing-collaboration/collaboration.service";
import type { CollaborationMembers, CollaborationSnapshot } from "./types";

/** Synthetic T1 wire samples, asserted against the actual Controller + service projection.
 * This is a contract fixture, never a storage/runtime implementation or real HTTP evidence.
 */
const query = { enterpriseId: "enterprise-A" } as const;
const document = { title: "合成贸易文档", revision: 3 } as const;
const row = { memberId: "member-B", createdAt: "2026-11-30T00:00:00.000Z" } as const;
const read: CollaborationSnapshot = { recordId: "record-A", ...query, revision: collaborationRevision([]), document,
  changed: false, assignees: [] };
const assigned: CollaborationSnapshot = { ...read, revision: collaborationRevision([row]), changed: true,
  assignees: [{ ...row, displayName: "协作乙", available: true }] };
const members: CollaborationMembers = { recordId: "record-A", ...query,
  members: [{ memberId: "member-B", displayName: "协作乙" }, { memberId: "member-C", displayName: "协作丙" }] };
export const tradeCollaborationContractSamples = {
  base: "/client/plugins/ai-itrade/trade-documents/record-A/collaboration", query, read, members,
  assignRequest: { ...query, expectedRevision: read.revision }, assigned,
  revokeRequest: { ...query, expectedRevision: assigned.revision }, revoked: { ...read, changed: true },
} as const;
