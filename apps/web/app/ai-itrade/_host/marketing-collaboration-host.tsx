"use client";

import { useCallback, useState } from "react";
import { MarketingCollaborationPanel } from "../_components/marketing-collaboration";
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
  const [recordId, setRecordId] = useState(props.initialRecordId ?? "");
  const load = useCallback((page: number, signal: AbortSignal) => props.tasksApi.list(props.enterprise.id, page, 20, signal), [props.tasksApi, props.enterprise.id]);
  return <>
    <header className={styles.intro}><h1>营销任务协作</h1><p>把一项营销任务交给同企业的同事一起处理。同事可在原有权限内查看或编辑该任务，并跟进它产生的活动与线索。</p>
      <ol><li><b>1 选择任务</b><span>选定要协作的已保存任务</span></li><li><b>2 分派同事</b><span>选择成员，确认任务范围</span></li><li><b>3 开始协作</b><span>同事从营销任务进入，完成后可撤销分派</span></li></ol>
      <p className={styles.note}>只需自己处理时无需分派；分派用于协作，不会额外授予编辑、审核、导出或文件权限。</p></header>
    <div className={styles.picker}><CollaborationRecordPicker title="选择当前企业营销任务" selectionLabel="选择要协作的任务" initialRecordId={props.initialRecordId} load={load} label={label} onSelect={setRecordId} /></div>
    <MarketingCollaborationPanel {...props} task={recordId ? { recordId } : null} />
  </>;
}
