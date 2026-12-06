"use client";

import { useEffect, useMemo, useSyncExternalStore } from "react";
import { clientApi } from "../../components/client-api.mjs";
import { MarketingTasksPanel, type MarketingTasksPanelProps } from "../_components/marketing-workbench/marketing-tasks-panel";
import type { CampaignApi } from "../_components/campaign-workbench/campaign-api";
import type { CampaignPublicationApi } from "../_components/campaign-publication/api";
import type { SideEffectFence } from "./side-effect-fence";
import { createMarketingOutputController } from "./marketing-output-controller";
import { useBusinessText } from "../_components/business-locale/context";
import { messages } from "./marketing-customer-messages";

type Props = Omit<MarketingTasksPanelProps, "generation"> & { generation: NonNullable<MarketingTasksPanelProps["generation"]>; campaignsApi: CampaignApi; publicationApi: CampaignPublicationApi;
  fence: SideEffectFence; canPublish: boolean; onOpenCampaign: (campaignId: string) => void };
export function MarketingCustomerWorkspace(props: Props) {
  const t = useBusinessText(messages);
  const controller = useMemo(() => createMarketingOutputController({ enterpriseId: props.enterprise?.id ?? "", canPublish: props.canPublish,
    fence: props.fence, tasks: props.api, generations: props.generation.api, campaigns: props.campaignsApi, publications: props.publicationApi,
    readPublic: slug => clientApi("/public/plugins/ai-itrade/campaigns/" + encodeURIComponent(slug)), onOpenCampaign: props.onOpenCampaign }),
  [props.enterprise?.id, props.canPublish, props.fence, props.api, props.generation.api, props.campaignsApi, props.publicationApi, props.onOpenCampaign]);
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
  useEffect(() => { controller.activate(); void controller.refreshPublications(); return () => controller.dispose(); }, [controller]);
  return <>
    {state.error && <p role="alert">{t(state.error)}</p>}
    <MarketingTasksPanel {...props} output={{ canPublish: props.canPublish, publishing: state.pending,
      publication: state.publication, publications: state.publications, onPublish: controller.publish }} />
  </>;
}
