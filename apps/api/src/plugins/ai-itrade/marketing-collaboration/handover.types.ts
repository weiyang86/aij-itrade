import type { BusinessScope } from "../business-access/types";

export type HandoverScope = BusinessScope & { assignAuthorized?: boolean };
export type HandoverMember = { memberId: string; displayName: string | null };
export type HandoverSnapshot = {
  recordId: string; enterpriseId: string; title: string; revision: number;
  creator: HandoverMember; responsible: HandoverMember; canHandover: boolean;
  history: { fromMemberId: string; toMemberId: string; actorMemberId: string; revision: number; createdAt: string }[];
};
