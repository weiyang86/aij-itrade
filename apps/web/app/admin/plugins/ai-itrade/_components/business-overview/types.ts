import type { LedgerKind, LedgerRequest } from "../business-ledger/types";

export type LedgerTarget = { kind: LedgerKind; enterpriseId: string };
export type AdminEnterpriseOverviewProps = {
  request: LedgerRequest;
  identityKey: string;
  allowedKinds: LedgerKind[];
  onOpenLedger: (target: LedgerTarget) => void;
  onDenied?: () => void;
};
