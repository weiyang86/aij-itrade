"use client";
import { useBusinessText } from "../_components/business-locale/context";
import { hostMessages } from "./messages";

import { useCallback, useState } from "react";
import { MarketingTaskHandoverPanel } from "../_components/marketing-collaboration/handover-panel";
import type { MarketingCollaborationApi, CollaborationPermissions } from "../_components/marketing-collaboration/types";
import type { MarketingTasksApi } from "../_components/marketing-workbench/marketing-tasks-api";
import { CollaborationRecordPicker } from "./collaboration-record-picker";
import styles from "./marketing-collaboration-host.module.css";

type Props = {
  api: MarketingCollaborationApi; tasksApi: MarketingTasksApi; enterprise: { id: string; name: string; synthetic: boolean };
  sessionKey: string; memberId: string; permissions: CollaborationPermissions; initialRecordId?: string;
};
const label = (task: Awaited<ReturnType<MarketingTasksApi["list"]>>["items"][number]) => `${task.draft.product} · v${task.revision}`;
/** Selection is a navigation hint; original task and collaboration APIs reauthorize. */
export function MarketingCollaborationHost(props: Props) {
  const t = useBusinessText(hostMessages);
  const [recordId, setRecordId] = useState(props.initialRecordId ?? "");
  const load = useCallback((page: number, signal: AbortSignal) => props.tasksApi.list(props.enterprise.id, page, 20, signal), [props.tasksApi, props.enterprise.id]);
  return <>
    <header className={styles.intro}><h1>{t("任务交接")}</h1><p>{t("将营销任务交给同企业的接任成员，明确谁负责后续活动与线索处理。")}</p>
      <ol><li><b>{t("1 选择任务")}</b><span>{t("查看创建人与当前负责人")}</span></li><li><b>{t("2 选择接任成员")}</b><span>{t("只显示当前已有必要权限的成员")}</span></li><li><b>{t("3 确认交接")}</b><span>{t("更新负责人，保留创建人与历史")}</span></li></ol>
      <p className={styles.note}>{t("交接保留原有有效分派，不额外授予企业或工作区权限。")}</p></header>
    <div className={styles.picker}><CollaborationRecordPicker title={t("选择当前企业营销任务")} selectionLabel={t("选择要交接的任务")} initialRecordId={props.initialRecordId} load={load} label={label} onSelect={setRecordId} /></div>
    <MarketingTaskHandoverPanel {...props} task={recordId ? { recordId } : null} />
  </>;
}
