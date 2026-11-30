import * as C from "./contract";
import type { AdminRequest, CampaignLeadsApi } from "./types";
export const ADMIN_CAMPAIGN_LEADS_PATH = "/admin/plugins/ai-itrade/campaign-leads";
/** Request is the original unwrapped useAdmin.request. Keep original failures/cancellation intact. */
export function createAdminCampaignLeadsApi(request: AdminRequest): CampaignLeadsApi {
  const scope = (e: string) => `enterpriseId=${encodeURIComponent(C.id(e))}`;
  const pages = (p: number) => `page=${C.pageNumber(p)}&pageSize=20`;
  return {
    async enterprises(k) { return C.directory(await request<unknown>(`${ADMIN_CAMPAIGN_LEADS_PATH}/enterprises?kind=${C.kind(k)}`)); },
    async campaigns(e, p) { return C.page(await request<unknown>(`${ADMIN_CAMPAIGN_LEADS_PATH}/campaigns?${scope(e)}&${pages(p)}`), p, v => C.campaign(v, e)); },
    async campaign(e, r) { return C.campaignDetail(await request<unknown>(`${ADMIN_CAMPAIGN_LEADS_PATH}/campaigns/${C.id(r)}?${scope(e)}`), e, r); },
    async leads(e, p) { return C.page(await request<unknown>(`${ADMIN_CAMPAIGN_LEADS_PATH}/leads?${scope(e)}&${pages(p)}`), p, v => C.lead(v, e)); },
    async lead(e, r) { return C.leadDetail(await request<unknown>(`${ADMIN_CAMPAIGN_LEADS_PATH}/leads/${C.id(r)}?${scope(e)}`), e, r); },
    async audit(k, e, r, p) { return C.page(await request<unknown>(`${ADMIN_CAMPAIGN_LEADS_PATH}/${C.kind(k) === "campaign" ? "campaigns" : "leads"}/${C.id(r)}/audit?${scope(e)}&${pages(p)}`), p, C.audit); },
  };
}
