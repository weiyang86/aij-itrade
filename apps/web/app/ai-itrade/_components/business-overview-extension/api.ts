import type { ClientApi } from "@aij/sdk";
import type { SideEffectFence } from "../../_host/side-effect-fence";
import { createOverviewReadTransport } from "../business-overview/api";
import type { BusinessOverviewApiV2, BusinessOverviewSnapshotV2, MetricIdV2, OverviewDetailsV2 } from "./types";

export function createBusinessOverviewApiV2(api: ClientApi, fence: SideEffectFence, onDenied?: () => void): BusinessOverviewApiV2 {
  return createOverviewReadTransport<MetricIdV2, BusinessOverviewSnapshotV2, OverviewDetailsV2>(api, fence, onDenied, 2);
}
