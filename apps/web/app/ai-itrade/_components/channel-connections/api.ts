import type { ClientApi } from "@aij/sdk";
import type { SideEffectFence } from "../../_host/side-effect-fence";
import {
  parseEnterpriseChannelConnections, parseSaveChannelConnection,
  type EnterpriseChannelConnections, type SaveChannelConnection,
} from "./contract";

export interface ChannelConnectionsApi {
  read(enterpriseId: string, signal?: AbortSignal): Promise<EnterpriseChannelConnections>;
  save(input: SaveChannelConnection, signal?: AbortSignal): Promise<EnterpriseChannelConnections>;
}

export function createChannelConnectionsApi(api: ClientApi, fence: SideEffectFence, onDenied?: () => void): ChannelConnectionsApi {
  return {
    async read(enterpriseId, signal) {
      const generation = fence.begin(), correlationId = crypto.randomUUID();
      try {
        const value = parseEnterpriseChannelConnections(await api(
          "/client/plugins/ai-itrade/channel-connections?" + new URLSearchParams({ enterpriseId }),
          { signal, headers: { "X-Correlation-Id": correlationId } },
        ));
        return fence.issue(value, generation);
      } catch (error) {
        fence.issue({}, generation);
        if (error && typeof error === "object" && "status" in error && [401, 403].includes(Number(error.status))) {
          fence.invalidate(); onDenied?.();
        }
        throw error;
      }
    },
    async save(input, signal) {
      const body = parseSaveChannelConnection(input);
      const generation = fence.begin(), correlationId = crypto.randomUUID();
      try {
        const value = parseEnterpriseChannelConnections(await api(
          "/client/plugins/ai-itrade/channel-connections",
          { method: "PUT", body: JSON.stringify(body), signal, headers: { "X-Correlation-Id": correlationId } },
        ));
        return fence.issue(value, generation);
      } catch (error) {
        fence.issue({}, generation);
        if (error && typeof error === "object" && "status" in error && [401, 403].includes(Number(error.status))) {
          fence.invalidate(); onDenied?.();
        }
        throw error;
      }
    },
  };
}
