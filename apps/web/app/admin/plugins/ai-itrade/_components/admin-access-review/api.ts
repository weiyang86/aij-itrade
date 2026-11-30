import { accessRequest, createBody, decisionBody, enterprise, id, page, pageNumber, target } from "./contract";
import type { AccessReviewApi, AdminRequest } from "./types";
export const ADMIN_ACCESS_REVIEW_PATH = "/admin/plugins/ai-itrade/admin-access-review";
/** Original request returns unwrapped data and rejects with original RequestFailure/AuthException.
 * Deliberately no catch/401 conversion, fetch, cookie, CSRF, role or grant implementation here. */
export function createAdminAccessReviewApi(request: AdminRequest): AccessReviewApi {
  const scoped = (enterpriseId: string) => `enterpriseId=${encodeURIComponent(id(enterpriseId))}`;
  const paged = (value: number) => `page=${pageNumber(value)}&pageSize=20`;
  return {
    async enterprises(p) { return page(await request<unknown>(`${ADMIN_ACCESS_REVIEW_PATH}/enterprises?${paged(p)}`), p, enterprise); },
    async targets(e, p) { return page(await request<unknown>(`${ADMIN_ACCESS_REVIEW_PATH}/targets?${scoped(e)}&${paged(p)}`), p, target); },
    async requests(e, p) { return page(await request<unknown>(`${ADMIN_ACCESS_REVIEW_PATH}/requests?${scoped(e)}&${paged(p)}`), p, v => accessRequest(v, e)); },
    async detail(e, r) { return accessRequest(await request<unknown>(`${ADMIN_ACCESS_REVIEW_PATH}/requests/${encodeURIComponent(id(r))}?${scoped(e)}`), e, r); },
    async create(input) { const body = createBody(input); return accessRequest(await request<unknown>(`${ADMIN_ACCESS_REVIEW_PATH}/requests`, "POST", body), body.enterpriseId); },
    async decide(e, r, input) { return accessRequest(await request<unknown>(`${ADMIN_ACCESS_REVIEW_PATH}/requests/${encodeURIComponent(id(r))}/decision?${scoped(e)}`, "POST", decisionBody(input)), e, r); },
  };
}
