"use client";

import { useState, type ComponentProps } from "react";
import { CampaignWorkspaceContents } from "./campaign-workspace-contents";
import { CampaignReviewPanel } from "../../_components/campaign-review/campaign-review";
import { CampaignPublicationPanel } from "../../_components/campaign-publication";
import { LeadManagementPanel } from "../../_components/leads";
import styles from "./marketing-publication-stage.module.css";

type Stage = "draft" | "review" | "publish" | "leads";
const stages: readonly { id: Stage; label: string }[] = [
  { id: "draft", label: "创建活动" }, { id: "review", label: "独立审核" },
  { id: "publish", label: "发布与撤回" }, { id: "leads", label: "线索跟进" },
];

/** Presentation only: every action stays with its original fenced API and business owner. */
export function MarketingPublicationStage(props: {
  workspace: ComponentProps<typeof CampaignWorkspaceContents>;
  review: ComponentProps<typeof CampaignReviewPanel>;
  publication: ComponentProps<typeof CampaignPublicationPanel>;
  leads: ComponentProps<typeof LeadManagementPanel>;
}) {
  const [active, setActive] = useState<Stage>("draft");
  const [visited, setVisited] = useState<readonly Stage[]>(["draft"]);
  const [campaignId, setCampaignId] = useState<string | null>(null);
  function select(stage: Stage) {
    setVisited(value => value.includes(stage) ? value : [...value, stage]);
    setActive(stage);
  }
  return <section className={styles.stage} aria-label="活动与线索流程">
    <header><h2>把保存文案转为活动</h2><p>从当前任务选取文案；活动、审核、发布与线索列表显示当前企业有权访问的记录。批准后仍需明确发布。</p></header>
    <nav className={styles.tabs} aria-label="活动流程步骤">{stages.map(stage => <button key={stage.id} type="button"
      aria-pressed={active === stage.id} onClick={() => select(stage.id)}>{stage.label}</button>)}</nav>
    <div hidden={active !== "draft"}><CampaignWorkspaceContents {...props.workspace} onSelectedCampaign={setCampaignId} /></div>
    {visited.includes("review") && <div hidden={active !== "review"}>
      {campaignId && <p role="status">已从活动草稿带入准确编号，请核对服务器版本后提交。</p>}
      <CampaignReviewPanel {...props.review} initialCampaignId={campaignId ?? undefined} />
    </div>}
    {visited.includes("publish") && <div hidden={active !== "publish"}><CampaignPublicationPanel {...props.publication} /></div>}
    {visited.includes("leads") && <div hidden={active !== "leads"}><LeadManagementPanel {...props.leads} /></div>}
  </section>;
}
