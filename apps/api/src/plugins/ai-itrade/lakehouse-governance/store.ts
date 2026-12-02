import type { BusinessScope } from "../business-access/types";
import type { GovernancePage, GovernanceRunRecord, GovernanceState } from "./types";

export const ITRADE_LAKEHOUSE_GOVERNANCE_REPOSITORY = "ITRADE_LAKEHOUSE_GOVERNANCE_REPOSITORY";
export const GOVERNANCE_MAX_RUNS = 500;
export type GovernanceAudit = Readonly<{
  event: "check" | "repair" | "export"; runId?: string; ruleId?: string;
  revision: number; total?: number;
}>;
/** Root implements every operation using c.tx, and ALL FOUR scope keys, including memberId.
 * lock must serialize even a scope with no state row (e.g. transaction advisory lock).
 * No nested transaction, connection, raw request storage, business document or permission owner.
 * write/appendRun/audit MUST throw on failure; Gate alone commits or rolls them all back.
 * history returns an exact count (never a truncated total), ordered revisionAfter DESC.
 */
export interface GovernanceRepository {
  lock(c: BusinessScope): Promise<void>;
  read(c: BusinessScope): Promise<GovernanceState | null>;
  write(c: BusinessScope, state: GovernanceState): Promise<void>;
  findRun(c: BusinessScope, key: string): Promise<GovernanceRunRecord | null>;
  appendRun(c: BusinessScope, run: GovernanceRunRecord): Promise<void>;
  history(c: BusinessScope, page: number, pageSize: number): Promise<GovernancePage<GovernanceRunRecord>>;
  audit(c: BusinessScope, event: GovernanceAudit): Promise<void>;
}
