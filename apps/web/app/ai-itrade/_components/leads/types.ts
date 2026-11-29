export const LEAD_STATUSES = ["new", "contacted", "qualified", "closed"] as const;
export type LeadStatus = typeof LEAD_STATUSES[number];
export const LEAD_STATUS_LABELS: Record<LeadStatus, string> = { new: "待跟进", contacted: "已联系", qualified: "有效线索", closed: "已关闭" };
export type Lead = { id: string; enterpriseId: string; publicationId: string; campaignId: string; sourceRecordId: string;
  contactName: string; email: string; company: string; phone: string; message: string; consent: true; consentAt: string;
  status: LeadStatus; note: string; revision: number; synthetic: boolean; createdAt: string; updatedAt: string };
export type LeadChange = { revision: number; status: LeadStatus; note: string; actorMemberId: string; createdAt: string };
export type LeadDetail = { lead: Lead; changes: LeadChange[] };
export type LeadPage = { items: Lead[]; total: number; page: number; pageSize: number };
export type LeadExport = { filename: string; contentType: "text/csv;charset=utf-8"; csv: string; total: number; enterpriseId: string };
export type LeadUpdate = { enterpriseId: string; expectedRevision: number; status: LeadStatus; note: string };
export type PublicLeadInput = { contactName: string; email: string; consent: true; company?: string; phone?: string; message?: string };
export type LeadPermissions = { view: boolean; operate: boolean; export: boolean };
export interface LeadApi {
  list(enterpriseId: string, page: number, status?: LeadStatus, signal?: AbortSignal): Promise<LeadPage>;
  detail(enterpriseId: string, id: string, signal?: AbortSignal): Promise<LeadDetail>;
  update(id: string, body: LeadUpdate, signal?: AbortSignal): Promise<LeadDetail>;
  export(enterpriseId: string, signal?: AbortSignal): Promise<LeadExport>;
}
export interface PublicLeadApi { submit(slug: string, input: PublicLeadInput, signal?: AbortSignal): Promise<{ received: true }> }
