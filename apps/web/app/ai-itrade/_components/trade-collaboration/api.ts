import type { ClientApi } from "@aij/sdk";
import type { SideEffectFence } from "../../_host/side-effect-fence";
import { createMarketingCollaborationApi } from "../marketing-collaboration/api";
import type { TradeCollaborationApi } from "./types";

/** Reuse the original SDK/fence/verbs/body handling. Only the fixed business route differs. */
export function createTradeCollaborationApi(api: ClientApi, fence: SideEffectFence, onDenied?: () => void): TradeCollaborationApi {
  const routed: ClientApi = (path, options) => api(path.replace(
    "/client/plugins/ai-itrade/marketing-tasks/", "/client/plugins/ai-itrade/trade-documents/"), options);
  // The adapter never reads a response field; the T1 state adapter validates document below.
  const original = createMarketingCollaborationApi(routed, fence, onDenied);
  return original as unknown as TradeCollaborationApi;
}
