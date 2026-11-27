import type { ITradeHostContext, ITradeLoadState } from "@aij/contracts";

/** C1 local JSON types; shared contracts remain coordinator-owned. */
export type EnterpriseSummary = {
  id: string;
  code: string;
  name: string;
  workspaceId: string;
  role: "admin" | "operator" | "user";
  rights: { view: boolean; operate: boolean; export: boolean };
  synthetic: boolean;
};
export type EnterpriseDirectory = {
  project: { id: string; name: string };
  identity: { id: string; displayName: string };
  homeEnterpriseId: string | null;
  enterprises: EnterpriseSummary[];
  correlationId: string | null;
};
export type EnterpriseRecordSummary = {
  id: string;
  enterpriseId: string;
  kind: string;
  title: string;
  sourceRef: string;
  synthetic: boolean;
  access: "own" | "assigned" | "enterprise";
};
export type EnterpriseContext = {
  host: ITradeHostContext;
  enterprise: EnterpriseSummary;
  records: EnterpriseRecordSummary[];
  correlationId: string | null;
};
export type EnterpriseWorkspaceProps = {
  directory: ITradeLoadState<EnterpriseDirectory>;
  context: ITradeLoadState<EnterpriseContext>;
  selectedEnterpriseId: string | null;
  onSelect?: (id: string) => void;
  onRetry?: () => void;
};
