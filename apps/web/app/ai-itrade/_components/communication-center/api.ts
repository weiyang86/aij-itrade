import type { ClientApi } from "@aij/sdk";
import type { SideEffectFence } from "../../_host/side-effect-fence";
import { parseClientCommunicationSettings, type ClientCommunicationSettings } from "./contract";
export interface CommunicationSettingsApi { read(enterpriseId: string, signal?: AbortSignal): Promise<ClientCommunicationSettings> }
/** Original SDK/CSRF and the SAME host fence as inquiries. No channel credential transport. */
export function createCommunicationSettingsApi(api: ClientApi, fence: SideEffectFence, onDenied?: () => void): CommunicationSettingsApi {
  return { async read(enterpriseId, signal) {
    const generation = fence.begin(), correlationId = crypto.randomUUID();
    try { const value = parseClientCommunicationSettings(await api("/client/plugins/ai-itrade/communication-settings?" + new URLSearchParams({ enterpriseId }), { signal, headers: { "X-Correlation-Id": correlationId } })); return fence.issue(value, generation); }
    catch (error) { fence.issue({}, generation); if (error && typeof error === "object" && "status" in error && [401,403].includes(Number(error.status))) { fence.invalidate(); onDenied?.(); } throw error; }
  } };
}
