"use client";

import { useCallback, useState } from "react";
import { MarketingCollaborationPanel } from "../_components/marketing-collaboration";
import type { MarketingCollaborationApi, CollaborationPermissions } from "../_components/marketing-collaboration/types";
import type { MarketingTasksApi } from "../_components/marketing-workbench/marketing-tasks-api";
import { CollaborationRecordPicker } from "./collaboration-record-picker";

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
    <CollaborationRecordPicker title="选择当前企业营销任务" initialRecordId={props.initialRecordId} load={load} label={label} onSelect={setRecordId} />
    <MarketingCollaborationPanel {...props} task={recordId ? { recordId } : null} />
  </>;
}
