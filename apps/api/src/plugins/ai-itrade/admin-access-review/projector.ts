import { iso, targetItem, unavailable, type RequestItem } from "./dto";
import type { RequestRecord } from "./repository";

/** Allowlisted wire projection: internal authority/session/hash/key/grant references never spread. */
export function requestItem(r: RequestRecord): RequestItem {
  if (!r || r.schemaVersion !== 1 || !["pending", "approved", "returned"].includes(r.state)
    || r.revision !== (r.state === "pending" ? 1 : 2)) throw unavailable();
  const decision = r.state === "pending" ? null : (() => {
    if (!r.reviewerSysUserId || !r.reviewerName || !r.decisionReason || !r.decidedAt
      || r.decision !== (r.state === "approved" ? "approve" : "return")) throw unavailable();
    return { reviewer: targetItem({ sysUserId: r.reviewerSysUserId, displayName: r.reviewerName }),
      decision: r.decision, reason: r.decisionReason, decidedAt: iso(r.decidedAt) };
  })();
  return { id: r.id, enterpriseId: r.enterpriseId, workspaceId: r.workspaceId,
    applicant: targetItem({ sysUserId: r.applicantSysUserId, displayName: r.applicantName }),
    target: targetItem({ sysUserId: r.targetSysUserId, displayName: r.targetName }),
    requestedMode: "read", reason: r.reason, state: r.state, revision: r.revision,
    createdAt: iso(r.createdAt), expiresAt: iso(r.expiresAt), decision };
}
