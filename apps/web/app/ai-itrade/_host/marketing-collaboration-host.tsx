"use client";

import { Alert, Button, Card } from "antd";
import { useEffect, useState } from "react";
import { MarketingCollaborationPanel } from "../_components/marketing-collaboration";
import type { MarketingCollaborationApi, CollaborationPermissions } from "../_components/marketing-collaboration/types";
import type { MarketingTasksApi, MarketingTaskPage } from "../_components/marketing-workbench/marketing-tasks-api";

type Props = {
  api: MarketingCollaborationApi; tasksApi: MarketingTasksApi; enterprise: { id: string; name: string; synthetic: boolean };
  sessionKey: string; memberId: string; permissions: CollaborationPermissions; initialRecordId?: string;
};

/** Selection is a navigation hint; both original task and collaboration APIs reauthorize it. */
export function MarketingCollaborationHost(props: Props) {
  const [page, setPage] = useState(1), [refresh, setRefresh] = useState(0);
  const [tasks, setTasks] = useState<MarketingTaskPage | null>(null);
  const [recordId, setRecordId] = useState(props.initialRecordId ?? "");
  const [loading, setLoading] = useState(true), [error, setError] = useState(false);
  useEffect(() => {
    const abort = new AbortController(); let active = true;
    queueMicrotask(() => { if (active) { setLoading(true); setError(false); setTasks(null); } });
    void props.tasksApi.list(props.enterprise.id, page, 20, abort.signal).then(value => {
      if (active) { setTasks(value); setLoading(false); }
    }).catch(() => { if (active) { setError(true); setLoading(false); } });
    return () => { active = false; abort.abort(); };
  }, [props.tasksApi, props.enterprise.id, page, refresh]);
  return <>
    <Card title="选择当前企业营销任务" size="small">
      <label htmlFor="collaboration-task">服务器授权任务</label>{" "}
      <select id="collaboration-task" value={recordId} disabled={loading} style={{ maxWidth: "100%" }} onChange={event => setRecordId(event.currentTarget.value)}>
        <option value="">请选择任务</option>
        {recordId && !tasks?.items.some(task => task.id === recordId) && <option value={recordId}>当前链接任务（服务端重新核验）</option>}
        {tasks?.items.map(task => <option key={task.id} value={task.id}>{task.draft.product} · v{task.revision}</option>)}
      </select>{" "}
      <Button disabled={loading || page <= 1} onClick={() => setPage(value => value - 1)}>上一页任务</Button>{" "}
      <Button disabled={loading || !tasks || page * 20 >= tasks.total} onClick={() => setPage(value => value + 1)}>下一页任务</Button>{" "}
      <Button disabled={loading} onClick={() => setRefresh(value => value + 1)}>刷新任务</Button>
      {loading && <p role="status">正在读取当前授权任务…</p>}
      {error && <Alert role="alert" type="error" title="任务列表暂时无法读取，请重试；协作操作仍由服务端逐次核验。" />}
      {tasks && <p>第 {page} 页 · 当前授权范围共 {tasks.total} 条</p>}
    </Card>
    <MarketingCollaborationPanel {...props} task={recordId ? { recordId } : null} />
  </>;
}
