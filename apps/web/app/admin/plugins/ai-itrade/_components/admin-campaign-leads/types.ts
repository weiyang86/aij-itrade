/** B17 C/D producer wire contract. Dates are ISO UTC; all links are stable original record IDs. */
export const CAMPAIGN_LEADS_PERMISSION = {
  campaign: "plugin.ai-itrade.campaign-ledger.view",
  lead: "plugin.ai-itrade.lead-ledger.view",
} as const;
export type LedgerKind = keyof typeof CAMPAIGN_LEADS_PERMISSION;
export type Page<T> = { items: T[]; total: number; page: number; pageSize: number };
export type EnterpriseDirectory = { projectId: string; enterprises: { id: string; name: string; synthetic: boolean }[] };
export type CurrentValidity = { currentValidity: "valid" | "invalid" | "unknown"; reason: string };
export type ReviewReference = {
  id: string; campaignRevision: number; decision: "pending" | "approved" | "returned";
  submittedAt: string; decidedAt: string | null; reviewerMemberId: string | null;
};
export type PublicationReference = CurrentValidity & {
  id: string; campaignRevision: number; reviewId: string | null; historicalState: "published" | "withdrawn";
  publishedAt: string; withdrawnAt: string | null;
};
export type CampaignSummary = {
  id: string; enterpriseId: string; marketingTaskId: string; taskCurrentRevision: number;
  sourceTaskRevision: number; generationId: string; resultRevision: number; revision: number;
  status: "draft"; heading: string; synthetic: boolean; createdAt: string; updatedAt: string;
  review: ReviewReference | null; publication: PublicationReference | null;
};
export type CampaignDetail = {
  campaign: CampaignSummary; template: { heading: string; body: string; ctaText: string };
  sourceResult: { generationId: string; resultRevision: number; text: string };
};
export type LeadState = "new" | "contacted" | "qualified" | "closed";
export type LeadSummary = {
  id: string; enterpriseId: string; campaignId: string; publicationId: string | null; marketingTaskId: string;
  synthetic: boolean; status: LeadState; revision: number; createdAt: string; updatedAt: string;
  maskedName: string | null; maskedEmail: string | null; maskedPhone: string | null;
  followup: { state: LeadState; actorMemberId: string | null; changedAt: string | null };
};
/** No campaign body is embedded: consumers fetch campaign detail under its own permission. */
export type LeadDetail = { lead: LeadSummary };
export type AuditMetadata = {
  id: string; correlationId: string | null; action: string; status: string;
  actorId: string | null; createdAt: string;
};

/** Original useAdmin.request owns /api, envelopes, session, CSRF and auth failures. */
export type AdminRequest = <T>(path: string, method?: string, body?: unknown) => Promise<T>;
export type CampaignLeadsApi = {
  enterprises(kind: LedgerKind): Promise<EnterpriseDirectory>;
  campaigns(enterpriseId: string, page: number): Promise<Page<CampaignSummary>>;
  campaign(enterpriseId: string, id: string): Promise<CampaignDetail>;
  leads(enterpriseId: string, page: number): Promise<Page<LeadSummary>>;
  lead(enterpriseId: string, id: string): Promise<LeadDetail>;
  audit(kind: LedgerKind, enterpriseId: string, id: string, page: number): Promise<Page<AuditMetadata>>;
};
export type SourceReference = {
  kind: "marketing-task" | "marketing-result" | "campaign-review" | "campaign-publication";
  enterpriseId: string; id: string; revision?: number;
};
export type Authority = {
  allowedKinds: readonly LedgerKind[];
  canViewCampaigns: boolean;
  canViewLeads: boolean;
};
export type AdminCampaignLeadsProps = Authority & {
  api?: CampaignLeadsApi;
  /** Trusted original SysUser + session + effective-rights binding; change on any change. */
  identityKey: string;
  initialKind?: LedgerKind;
  initialEnterpriseId?: string;
  initialRecordId?: string;
  /** Trusted root callback must enforce the source's own permission. No wire URLs are rendered. */
  onOpenSource?: (source: SourceReference) => void;
  canOpenSource?: (source: SourceReference) => boolean;
  onBusinessAudit?: (enterpriseId: string, correlationId: string) => void;
};
