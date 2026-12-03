"use client";

import { useState, type ComponentProps } from "react";
import { CampaignWorkspaceContents } from "./campaign-workspace-contents";
import { CampaignReviewPanel } from "../../_components/campaign-review/campaign-review";
import { CampaignPublicationPanel } from "../../_components/campaign-publication";
import { LeadManagementPanel } from "../../_components/leads";
import styles from "./marketing-publication-stage.module.css";

type Stage = "source" | "draft" | "review" | "publish" | "leads";
const stages: readonly { id: Stage; label: string }[] = [
  { id: "source", label: "选择文案" }, { id: "draft", label: "编辑活动" }, { id: "review", label: "提交与审核" },
  { id: "publish", label: "发布活动" }, { id: "leads", label: "跟进线索" },
];
const guide: Record<Stage, { title: string; body: string; next: string }> = {
  source: { title: "把营销文案变成可分享的获客页面", body: "活动是展示产品并收集访客联系方式的页面。先选一份保存文案作为内容来源。", next: "选任务 → 生成记录 → 保存版本 → 加入草稿来源，再进入编辑活动。" },
  draft: { title: "编辑客户将看到的活动内容", body: "选择已加入的文案来源，填写标题、正文和行动文案，保存活动。也可以打开已有活动。", next: "保存后进入“提交与审核”，选择同一个活动及准确保存版本。" },
  review: { title: "提交后由另一位有权成员审核", body: "申请人不能批准自己的版本。被退回后修改并重新提交；批准不代表已发布。", next: "审核通过后进入“发布活动”，选择批准版本并明确发布。" },
  publish: { title: "发布活动，取得公开页面链接", body: "仅有效批准版本可发布。发布后可打开页面和留资表单；撤回会使公开页面不可用。", next: "将页面链接提供给访客后，到“跟进线索”查看提交记录。" },
  leads: { title: "跟进访客留下的联系信息", body: "选择已发布活动查看线索，记录跟进状态；具有导出权限时可下载CSV。", next: "还没有线索？先确认活动已发布，并使用其公开页面中的表单提交。" },
};

/** Presentation only: every action stays with its original fenced API and business owner. */
export function MarketingPublicationStage(props: {
  workspace: ComponentProps<typeof CampaignWorkspaceContents>;
  review: ComponentProps<typeof CampaignReviewPanel>;
  publication: ComponentProps<typeof CampaignPublicationPanel>;
  leads: ComponentProps<typeof LeadManagementPanel>;
}) {
  const first: Stage = props.leads.initialLeadId ? "leads" : props.publication.initialPublication ? "publish" : props.workspace.initialCampaignId ? "draft" : "source";
  const [active, setActive] = useState<Stage>(first);
  const [visited, setVisited] = useState<readonly Stage[]>([first]);
  const [campaignId, setCampaignId] = useState<string | null>(props.workspace.initialCampaignId ?? null);
  function select(stage: Stage) {
    setVisited(value => value.includes(stage) ? value : [...value, stage]);
    setActive(stage);
  }
  return <section className={styles.stage} aria-label="活动与线索流程">
    <header><h1>活动与线索</h1><p>将已保存的营销文案制作成活动页面，经过审核发布后，收集并跟进访客线索。</p></header>
    <nav className={styles.tabs} aria-label="活动流程步骤">{stages.map((stage, index) => <button key={stage.id} type="button"
      aria-current={active === stage.id ? "step" : undefined} aria-pressed={active === stage.id} onClick={() => select(stage.id)}><span>{index + 1}</span>{stage.label}</button>)}</nav>
    <div className={styles.guide} role="note"><strong>{guide[active].title}</strong><p>{guide[active].body}</p><p><b>下一步：</b>{guide[active].next}</p>
      {campaignId && <details><summary>当前选中活动编号</summary><code>{campaignId}</code></details>}</div>
    <div hidden={active !== "source" && active !== "draft"}><CampaignWorkspaceContents {...props.workspace}
      displayStage={active === "source" ? "source" : "draft"} onProceedToDraft={() => select("draft")} onSelectedCampaign={setCampaignId} />
      {active === "draft" && <div className={styles.continue}><button type="button" onClick={() => select("source")}>重新选择文案</button><button type="button" onClick={() => select("review")}>下一步：提交与审核</button><p>此按钮只切换页面，不会自动保存或提交；请先保存草稿。</p></div>}</div>
    {visited.includes("review") && <div hidden={active !== "review"}>
      {campaignId && <p role="status">已从活动草稿带入准确编号，请核对最新保存版本后提交。</p>}
      <CampaignReviewPanel {...props.review} initialCampaignId={campaignId ?? undefined} />
    </div>}
    {visited.includes("publish") && <div hidden={active !== "publish"}><CampaignPublicationPanel {...props.publication} /></div>}
    {visited.includes("leads") && <div hidden={active !== "leads"}><LeadManagementPanel {...props.leads} /></div>}
  </section>;
}
