import type { ReactNode } from "react";
import type { GovernanceExport, GovernanceMutation, GovernanceResult, GovernanceView, RuleId } from "./contract";
export type * from "./contract";
/** Root supplies its original authenticated ClientApi and SAME SideEffectFence adapter. */
export interface LakehouseGovernanceApi {
  read(enterpriseId: string, page: number, signal?: AbortSignal): Promise<GovernanceView>;
  check(body: GovernanceMutation, signal?: AbortSignal): Promise<GovernanceResult>;
  repair(ruleId: RuleId, body: GovernanceMutation, signal?: AbortSignal): Promise<GovernanceResult>;
  export(enterpriseId: string, signal?: AbortSignal): Promise<GovernanceExport>;
}
export type GovernancePermissions = Readonly<{ view: boolean; operate: boolean; export: boolean; manage: boolean }>;
export type LakehouseCockpitProps = Readonly<{
  enterprise: { id: string; name: string } | null;
  sessionKey: string;
  api: LakehouseGovernanceApi | null;
  permissions: GovernancePermissions;
  industryOverview?: ReactNode;
  batchView: ReactNode;
  initialBatch?: boolean;
  onOpenRag?: () => void;
  /** Only static catalog route keys are emitted; root enforces its current-enterprise whitelist. */
  onOpenBusiness?: (route: string) => void;
  /** Unchanged fenced response; root consumes the original receipt before Blob creation. */
  onExport?: (response: GovernanceExport) => void;
}>;
