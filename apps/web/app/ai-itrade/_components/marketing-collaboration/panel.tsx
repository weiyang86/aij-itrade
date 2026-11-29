"use client";

import { Alert, Button, Card, Empty, Tag } from "antd";
import { useEffect, useMemo, useSyncExternalStore } from "react";
import { collaborationAllowed, collaborationId, createMarketingCollaborationController,
  type CollaborationState, type MarketingCollaborationController } from "./state";
import type { CollaborationPermissions, MarketingCollaborationApi } from "./types";
import styles from "./styles.module.css";

export type MarketingCollaborationProps = {
  api: MarketingCollaborationApi; enterprise: { id: string; name: string; synthetic: boolean } | null;
  sessionKey: string; memberId: string; task: { recordId: string } | null; permissions: CollaborationPermissions;
};
export function MarketingCollaborationView({ props, state: s, controller: c }: {
  props: MarketingCollaborationProps; state: CollaborationState; controller: MarketingCollaborationController;
}) {
  const visible = !!props.enterprise && !!props.sessionKey && !!props.task && collaborationAllowed(props.permissions) && !s.denied;
  const snapshot = visible ? s.snapshot : null, busy = !!s.pending;
  const assigned = new Set(snapshot?.assignees.map(a => a.memberId));
  return <section className={styles.panel} aria-label="营销任务协作分派" aria-busy={busy}>
    <header className={styles.heading}><p>AI 数字营销 / 任务协作</p><h2>营销任务协作分派</h2>
      <p>{props.enterprise?.name ?? "未选择企业"} · {props.enterprise?.synthetic ? "合成数据" : "业务数据"}</p></header>
    <Alert type="info" showIcon title="协作范围包含本任务及其派生活动、线索的授权范围。"
      description="分派只增加任务范围，不附送操作、审核或导出权限；访问仍须具有对应权限。撤销后，每次读取、操作和下载都会重新核验；任务所有者或其他独立授权仍按原规则有效。" />
    {s.error && <div role="alert"><Alert type="error" showIcon title={s.error} /></div>}
    {visible && s.notice && <p role="status">{s.notice}</p>}
    {!visible ? <p role="status">请选择已授权任务，并在宿主完成会话及协作管理权限核验。</p> : <>
      <div className={styles.actions}><Button disabled={busy} loading={s.pending === "read"} onClick={() => void c.refresh()}>刷新服务器分派</Button>
        {s.uncertain && <Button disabled={busy} onClick={() => void c.retry()}>使用原请求重试</Button>}</div>
      {s.uncertain && <p role="status">上次修改结果尚未确认，请重试原请求或刷新服务器状态。</p>}
      {!s.loaded && <p role="status">{busy ? "正在读取当前任务与候选成员…" : "尚未载入，请刷新服务器分派。"}</p>}
      {snapshot && <>
        <Card title={snapshot.task.title} size="small"><p>任务 {snapshot.recordId} · 内容 v{snapshot.task.revision}</p>
          <p className={styles.revision}>分派集合版本 <code>{snapshot.revision}</code></p></Card>
        <div className={styles.grid}>
          <Card title="分派协作成员" size="small"><form className={styles.form} onSubmit={e => { e.preventDefault(); void c.assign(); }}>
            <label htmlFor={`collaboration-member-${props.task!.recordId}`}>当前企业有效成员</label>
            <select id={`collaboration-member-${props.task!.recordId}`} value={s.selectedMemberId} disabled={busy || s.uncertain}
              onChange={e => c.select(e.currentTarget.value)}>
              <option value="">请选择协作成员</option>
              {s.members.map(m => <option key={m.memberId} value={m.memberId} disabled={assigned.has(m.memberId)}>{m.displayName || m.memberId}{assigned.has(m.memberId) ? "（已分派）" : ""}</option>)}
            </select>
            {!s.members.length && <p>当前企业暂无符合条件的协作成员。</p>}
            <Button type="primary" htmlType="submit" disabled={busy || s.conflict || s.uncertain || !s.members.some(m => m.memberId === s.selectedMemberId)
              || assigned.has(s.selectedMemberId)} loading={s.pending === "assign"}>分派任务协作</Button>
          </form><p className={styles.muted}>候选仅含当前企业有效、已验证身份；本人和任务所有者不列入候选。</p></Card>
          <Card title={`当前分派（${snapshot.assignees.length}）`} size="small">
            {!snapshot.assignees.length ? <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="暂无协作分派" /> :
              <ul className={styles.list}>{snapshot.assignees.map(a => <li key={a.memberId}>
                <div><strong>{a.available ? a.displayName || a.memberId : "当前不可用成员"}</strong>
                  {!a.available && <Tag color="default">当前不可用</Tag>}<p>{a.memberId}</p><time dateTime={a.createdAt}>{a.createdAt}</time></div>
                <Button danger disabled={busy || s.conflict || s.uncertain} onClick={() => void c.revoke(a.memberId)}>撤销分派</Button>
              </li>)}</ul>}
          </Card>
        </div>
      </>}
    </>}
  </section>;
}
function CollaborationSession(props: MarketingCollaborationProps & { enterprise: NonNullable<MarketingCollaborationProps["enterprise"]>; task: NonNullable<MarketingCollaborationProps["task"]> }) {
  const { view, operate, assign } = props.permissions;
  const controller = useMemo(() => createMarketingCollaborationController({ api: props.api, enterpriseId: props.enterprise.id,
    recordId: props.task.recordId, memberId: props.memberId, permissions: { view, operate, assign } }),
  [props.api, props.enterprise.id, props.task.recordId, props.memberId, view, operate, assign]);
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
  useEffect(() => { void controller.start(); return () => controller.dispose(); }, [controller]);
  return <MarketingCollaborationView props={props} state={state} controller={controller} />;
}
export function MarketingCollaborationPanel(props: MarketingCollaborationProps) {
  if (!props.enterprise || !props.task || !props.sessionKey || !collaborationId(props.enterprise.id) || !collaborationId(props.task.recordId)
    || !collaborationId(props.memberId) || !collaborationAllowed(props.permissions)) return <section className={styles.panel}>
      <h2>营销任务协作分派</h2><p role="status">请选择已授权任务，并在宿主完成会话及协作管理权限核验。</p></section>;
  return <CollaborationSession key={JSON.stringify([props.sessionKey, props.memberId, props.enterprise.id, props.enterprise.synthetic, props.task.recordId])}
    {...props} enterprise={props.enterprise} task={props.task} />;
}
