import type { ClientApi } from "@aij/sdk";
import type { SideEffectFence } from "../../_host/side-effect-fence";
import type { MarketingCollaborationApi } from "./types";

/** Reuses the host's ClientApi and SAME original SideEffectFence. Root owns reauthorization. */
export function createMarketingCollaborationApi(api: ClientApi, fence: SideEffectFence, onDenied?: () => void): MarketingCollaborationApi {
  const base = (recordId: string) => `/client/plugins/ai-itrade/marketing-tasks/${encodeURIComponent(recordId)}/collaboration`;
  const query = (enterpriseId: string) => new URLSearchParams({ enterpriseId });
  async function guarded<T extends object>(call: () => Promise<T>): Promise<T> {
    const generation = fence.begin();
    try { return fence.issue(await call(), generation); }
    catch (error) {
      // An old identity's late rejection cannot invalidate the new session's fence.
      fence.issue({}, generation);
      if (error && typeof error === "object" && "status" in error && [401, 403].includes(Number(error.status))) { fence.invalidate(); onDenied?.(); }
      throw error;
    }
  }
  return {
    handoverRead: (enterpriseId,recordId,signal) => guarded(() => api(`${base(recordId)}/handover?${query(enterpriseId)}`,{ cache: "no-store",signal })),
    handoverMembers: (enterpriseId,recordId,signal) => guarded(() => api(`${base(recordId)}/handover/members?${query(enterpriseId)}`,{ cache: "no-store",signal })),
    handoverConfirm: (recordId,body,signal) => guarded(() => api(`${base(recordId)}/handover`,{ method: "POST",cache: "no-store",
      body: JSON.stringify({ enterpriseId: body.enterpriseId,memberId: body.memberId,expectedRevision: body.expectedRevision }),signal })),
    read: (e, r, signal) => guarded(() => api(`${base(r)}?${query(e)}`, { cache: "no-store", signal })),
    members: (e, r, signal) => guarded(() => api(`${base(r)}/members?${query(e)}`, { cache: "no-store", signal })),
    assign: (r, m, body, signal) => guarded(() => api(`${base(r)}/members/${encodeURIComponent(m)}`, { method: "PUT", cache: "no-store", body: JSON.stringify(body), signal })),
    revoke: (r, m, body, signal) => guarded(() => api(`${base(r)}/members/${encodeURIComponent(m)}`, { method: "DELETE", cache: "no-store", body: JSON.stringify(body), signal })),
  };
}
