import type { ClientApi } from "@aij/sdk";
import type { SideEffectFence } from "../../_host/side-effect-fence";
import type { LeadApi, PublicLeadApi } from "./types";

/** Same per-request CID pattern as original _host/adapters.ts; SDK remains the transport owner. */
function correlated(api: ClientApi): ClientApi {
  return async <T,>(path: string, options: Parameters<ClientApi>[1] = {}): Promise<T> => {
    const correlationId = crypto.randomUUID(), headers = new Headers(options.headers);
    headers.set("X-Correlation-Id", correlationId);
    try { return await api<T>(path, { ...options, headers }); }
    catch (error) { if (error instanceof Error) Object.assign(error, { correlationId }); throw error; }
  };
}

/** Existing ClientApi/CSRF/CID + the host's SAME lifecycle fence. No new auth or download owner. */
export function createLeadApi(api: ClientApi, fence: SideEffectFence, onDenied?: () => void): LeadApi {
  const request = correlated(api);
  const base = "/client/plugins/ai-itrade/leads";
  const query = (enterpriseId: string) => new URLSearchParams({ enterpriseId });
  async function guarded<T extends object>(call: () => Promise<T>): Promise<T> {
    const generation = fence.begin();
    try { return fence.issue(await call(), generation); }
    catch (error) {
      fence.issue({}, generation); // Late old denial is cancellation and cannot invalidate a newer identity.
      if (error && typeof error === "object" && "status" in error && [401, 403].includes(Number(error.status))) {
        fence.invalidate(); try { onDenied?.(); } catch { throw error; }
      }
      throw error;
    }
  }
  return {
    list: (enterpriseId, page, status, signal, campaignId) => {
      const q = query(enterpriseId); q.set("page", String(page)); q.set("pageSize", "20"); if (status) q.set("status", status);
      if (campaignId) q.set("campaignId", campaignId);
      return guarded(() => request(`${base}?${q}`, { signal }));
    },
    createManual: (body, signal) => guarded(() => request(base, { method: "POST", signal, body: JSON.stringify({ enterpriseId: body.enterpriseId,
      campaignId: body.campaignId,idempotencyKey: body.idempotencyKey,contactName: body.contactName,email: body.email,
      ...(body.company !== undefined ? { company: body.company } : {}),...(body.phone !== undefined ? { phone: body.phone } : {}),
      ...(body.message !== undefined ? { message: body.message } : {}) }) })),
    detail: (enterpriseId, id, signal) => guarded(() => request(`${base}/${encodeURIComponent(id)}?${query(enterpriseId)}`, { signal })),
    update: (id, body, signal) => guarded(() => request(`${base}/${encodeURIComponent(id)}`, { method: "PATCH", signal,
      body: JSON.stringify({ enterpriseId: body.enterpriseId, expectedRevision: body.expectedRevision, status: body.status, note: body.note }) })),
    export: (enterpriseId, signal, campaignId) => {
      const params = query(enterpriseId); if (campaignId) params.set("campaignId", campaignId);
      return guarded(() => request(`${base}/export?${params}`, { signal }));
    },
  };
}
/** Root supplies its public instance of the original SDK. Public responses carry no ClientMember context. */
export function createPublicLeadApi(api: ClientApi): PublicLeadApi {
  const request = correlated(api);
  return { submit: (slug, input, signal) => request(`/public/plugins/ai-itrade/campaigns/${encodeURIComponent(slug)}/leads`, {
    method: "POST", signal, body: JSON.stringify({ contactName: input.contactName, email: input.email, consent: input.consent,
      ...(input.company !== undefined ? { company: input.company } : {}), ...(input.phone !== undefined ? { phone: input.phone } : {}),
      ...(input.message !== undefined ? { message: input.message } : {}) }),
  }) };
}
