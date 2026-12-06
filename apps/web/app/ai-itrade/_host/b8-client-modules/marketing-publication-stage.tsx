"use client";

import { useBusinessText } from "../../_components/business-locale/context";
import { messages } from "./marketing-publication-messages";

import { useState, type ComponentProps } from "react";
import { CampaignWorkspaceContents } from "./campaign-workspace-contents";
import type { CampaignReviewPanel } from "../../_components/campaign-review/campaign-review";
import type { CampaignPublicationPanel } from "../../_components/campaign-publication";
import { LeadManagementPanel } from "../../_components/leads";
import { ActivityLeads } from "../../_components/campaign-workbench/activity-leads";
import { DirectPublicationPanel } from "../../_components/campaign-publication/direct-publication-panel";
import styles from "./marketing-publication-stage.module.css";

type Stage = "activities" | "edit" | "publish";
const stages: readonly { id: Stage; label: string }[] = [
  { id: "activities",label: "营销活动与线索" },{ id: "edit",label: "活动内容" },{ id: "publish",label: "发布与渠道指引" },
];

export function MarketingPublicationStage(props: {
  workspace: ComponentProps<typeof CampaignWorkspaceContents>;
  review?: ComponentProps<typeof CampaignReviewPanel>;
  publication: ComponentProps<typeof CampaignPublicationPanel>;
  leads: ComponentProps<typeof LeadManagementPanel>;
  initialCampaignId?: string;
}) {
  const t = useBusinessText(messages);
  const first: Stage = props.initialCampaignId || props.publication.initialPublication ? "publish" : "activities";
  const [active,setActive] = useState<Stage>(first);
  const [visited,setVisited] = useState<Stage[]>([first]);
  const [campaignId,setCampaignId] = useState<string | null>(props.initialCampaignId ?? props.workspace.initialCampaignId ?? null);
  const [source,setSource] = useState(false);
  const [showInitialLead,setShowInitialLead] = useState(!!props.leads.initialLeadId);
  function select(stage: Stage) { setVisited(current => current.includes(stage) ? current : [...current,stage]); setActive(stage); }
  function open(stage: Stage,selectedId: string) { setCampaignId(selectedId); select(stage); }
  return <section className={styles.stage} aria-label={t("活动与线索")}>
    <header><h1>{t("活动与线索")}</h1><p>{t("从营销活动进入，查看着陆页线索、手工录入联系信息，并记录后续跟进。")}</p></header>
    <nav className={styles.tabs} aria-label={t("活动工作区")}>{stages.map(stage => <button key={stage.id} type="button" aria-pressed={active === stage.id}
      onClick={() => select(stage.id)}>{t(stage.label)}</button>)}</nav>
    {visited.includes("activities") && <div hidden={active !== "activities"}>
    {showInitialLead && <><button type="button" onClick={() => setShowInitialLead(false)}>{t("返回活动列表")}</button><LeadManagementPanel {...props.leads} /></>}
    {!showInitialLead && <ActivityLeads key={props.workspace.identityKey} api={props.workspace.api} enterpriseId={props.workspace.enterprise.id}
      sessionKey={props.leads.sessionKey} leads={props.leads} onPublish={selectedId => open("publish",selectedId)} onEdit={selectedId => open("edit",selectedId)} />}
    </div>}
    {visited.includes("edit") && <div hidden={active !== "edit"}><div className={styles.guide}><p>{t("保存活动内容后，可在“发布与渠道指引”确认发布。")}</p>
      <button type="button" onClick={() => setSource(value => !value)}>{source ? t("返回活动内容") : t("从其他保存文案创建活动")}</button></div>
      <CampaignWorkspaceContents {...props.workspace} initialCampaignId={campaignId ?? undefined} displayStage={source ? "source" : "draft"}
        onProceedToDraft={() => setSource(false)} onSelectedCampaign={setCampaignId} />
      <div className={styles.continue}><button type="button" disabled={!campaignId} onClick={() => select("publish")}>{t("前往发布与渠道指引")}</button></div></div>}
    {visited.includes("publish") && <div hidden={active !== "publish"}><DirectPublicationPanel key={JSON.stringify([props.publication.sessionKey,props.workspace.enterprise.id,campaignId])}
      {...props.publication} campaignsApi={props.workspace.api} initialCampaignId={campaignId ?? undefined} /></div>}
  </section>;
}
