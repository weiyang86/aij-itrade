/** JSON-only host boundary. Workspace identity is not an enterprise business profile. */
export type ITradeNavigationItem = { id: string; label: string; href: string; permission: string };
export type ITradeScope = { kind: "workspace" | "project"; id: string; name: string; role: string; permissions: string[] };
export type ITradeHostError = { code: string; message: string; correlationId: string | null };
export type ITradePluginState = { code: "ai-itrade"; configured: boolean; enabled: boolean; installation: "enabled" };
export type ITradeHostContext = {
  audience: "admin" | "client";
  identity: { id: string; displayName: string };
  project: { id: string; name: string };
  currentScope: ITradeScope;
  navigationItems: ITradeNavigationItem[];
  permissions: string[];
  plugin: ITradePluginState;
  correlationId: string | null;
  /** Opaque UI reset fingerprint of the existing session; never an authorization credential. */
  sessionKey?: string;
};
export type ITradeHostHealth = {
  code: "ai-itrade";
  configured: boolean;
  startupLoaded: boolean;
  ready: false; // Liveness/configuration only; never certifies DB installation or a session.
  lifecycle: "not-checked";
  missing: string[];
};
export type ITradeLoadState<T> = { loading: boolean; data: T | null; error: ITradeHostError | null };
export type ITradeShellProps = ITradeLoadState<ITradeHostContext> & { activeHref: string };
export type ITradeProjectOverview = {
  project: ITradeHostContext["project"]; plugin: ITradePluginState; currentScope: ITradeScope;
  availableInterfaces: { label: string; path: string }[];
};
/** No business metric values are manufactured by the host. */
export type ITradeOperatingOverviewProps = ITradeLoadState<{
  displayName: string; currentScope: ITradeScope;
  metrics: { id: string; label: string; value: number | null; unit: string; period: string; sourceRef: string | null; status: "available" | "unconfigured" }[];
}>;
export type ITradeAccessScopeProps = {
  project: ITradeHostContext["project"] | null; currentScope: ITradeScope | null;
  authorizedScopes: ITradeScope[]; loading: boolean; error: ITradeHostError | null;
};
export type ITradeLoginMethod = "email" | "phone";
export type ITradeLoginInput = { method: ITradeLoginMethod; identifier: string; password: string };
export type ITradeLoginResult = { authenticated: true } | { authenticated: false; error: ITradeHostError };
export type ITradeLoginFormProps = {
  method: ITradeLoginMethod; pending: boolean; error: ITradeHostError | null;
  supportedMethods: ITradeLoginMethod[];
};

/** Business enterprises have an explicit mapping to a real AIJ Workspace. */
export type ITradeEnterpriseSummary = {
  id: string; code: string; name: string; workspaceId: string;
  role: "admin" | "operator" | "user";
  rights: { view: boolean; operate: boolean; export: boolean };
  synthetic: boolean;
};
export type ITradeEnterpriseDirectory = {
  project: ITradeHostContext["project"]; identity: ITradeHostContext["identity"];
  homeEnterpriseId: string | null; enterprises: ITradeEnterpriseSummary[];
  correlationId: string | null;
};
export type ITradeEnterpriseRecordSummary = {
  id: string; enterpriseId: string; kind: string; title: string; sourceRef: string;
  synthetic: boolean; access: "own" | "assigned" | "enterprise";
};
export type ITradeEnterpriseContext = {
  host: ITradeHostContext; enterprise: ITradeEnterpriseSummary;
  records: ITradeEnterpriseRecordSummary[]; correlationId: string | null;
};
