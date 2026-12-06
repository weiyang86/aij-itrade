"use client";

import { useBusinessText } from "../business-locale/context";
import { messages } from "./messages";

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
  const t = useBusinessText(messages);
  const visible = !!props.enterprise && !!props.sessionKey && !!props.task && collaborationAllowed(props.permissions) && !s.denied;
  const snapshot = visible ? s.snapshot : null, busy = !!s.pending;
  const assigned = new Set(snapshot?.assignees.map(a => a.memberId));
  return <section className={styles.panel} aria-label={t("营销任务协作分派")} aria-busy={busy}>
    <header className={styles.heading}><h2>{t("分派与协作成员")}</h2>
      <p>{props.enterprise?.name ?? t("未选择企业")} · {props.enterprise?.synthetic ? t("合成数据") : t("业务数据")}</p></header>
    <details className={styles.rules}><summary>{t("协作范围与撤销规则")}</summary><p>{t("协作范围包含本任务及其派生活动、线索。分派只增加任务范围，不附送操作、审核或导出权限。撤销后，每次读取、操作和下载都会重新核验；任务所有者或其他独立授权仍按原规则有效。")}</p></details>
    {s.error && <div role="alert"><Alert type="error" showIcon title={t(s.error)} /></div>}
    {visible && s.notice && <p role="status">{t(s.notice)}</p>}
    {!visible ? <p role="status">{t("请选择已授权任务，并在宿主完成会话及协作管理权限核验。")}</p> : <>
      <div className={styles.actions}><Button disabled={busy} loading={s.pending === "read"} onClick={() => void c.refresh()}>{t("刷新分派")}</Button>
        {s.uncertain && <Button disabled={busy} onClick={() => void c.retry()}>{t("使用原请求重试")}</Button>}</div>
      {s.uncertain && <p role="status">{t("上次修改结果尚未确认，请重试原请求或刷新最新状态。")}</p>}
      {!s.loaded && <p role="status">{busy ? t("正在读取当前任务与候选成员…") : t("尚未载入，请刷新分派。")}</p>}
      {snapshot && <>
        <Card title={snapshot.task.title} size="small"><p>{t("任务内容版本 {value1}", { value1: snapshot.task.revision })}</p>
          <details className={styles.revision}><summary>{t("查看任务编号与分派版本")}</summary><p>{snapshot.recordId}</p><code>{snapshot.revision}</code></details></Card>
        <div className={styles.grid}>
          <Card title={t("分派协作成员")} size="small"><form className={styles.form} onSubmit={e => { e.preventDefault(); void c.assign(); }}>
            <label htmlFor={`collaboration-member-${props.task!.recordId}`}>{t("当前企业有效成员")}</label>
            <select id={`collaboration-member-${props.task!.recordId}`} value={s.selectedMemberId} disabled={busy || s.uncertain}
              onChange={e => c.select(e.currentTarget.value)}>
              <option value="">{t("请选择协作成员")}</option>
              {s.members.map(m => <option key={m.memberId} value={m.memberId} disabled={assigned.has(m.memberId)}>{m.displayName || m.memberId}{assigned.has(m.memberId) ? t("（已分派）") : ""}</option>)}
            </select>
            {!s.members.length && <p>{t("当前企业暂无符合条件的协作成员。")}</p>}
            <Button type="primary" htmlType="submit" disabled={busy || s.conflict || s.uncertain || !s.members.some(m => m.memberId === s.selectedMemberId)
              || assigned.has(s.selectedMemberId)} loading={s.pending === "assign"}>{t("分派任务协作")}</Button>
            <p className={styles.muted} role="status">{busy ? t("正在处理分派，请稍候。") : s.conflict ? t("分派已被其他人修改，请刷新分派状态后重试。") : s.uncertain ? t("上次请求结果尚未确认，请使用原请求重试或刷新状态。") : !s.selectedMemberId ? t("选择一位成员后即可确认分派。") : assigned.has(s.selectedMemberId) ? t("该成员已获得本任务分派，无需重复添加。") : t("点击后将确认分派；同事可从自己的营销任务列表找到该任务。")}</p>
          </form><p className={styles.muted}>{t("候选仅含当前企业有效、已验证身份；本人和任务所有者不列入候选。")}</p></Card>
          <Card title={t("当前分派（{value1}）", { value1: snapshot.assignees.length })} size="small">
            {!snapshot.assignees.length ? <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t("暂无协作分派")} /> :
              <ul className={styles.list}>{snapshot.assignees.map(a => <li key={a.memberId}>
                <div><strong>{a.available ? a.displayName || a.memberId : t("当前不可用成员")}</strong>
                  {!a.available && <Tag color="default">{t("当前不可用")}</Tag>}<details><summary>{t("分派信息")}</summary><p>{a.memberId}</p><time dateTime={a.createdAt}>{a.createdAt}</time></details></div>
                <Button danger disabled={busy || s.conflict || s.uncertain} onClick={() => void c.revoke(a.memberId)}>{t("撤销分派")}</Button>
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
  const t = useBusinessText(messages);
  if (!props.enterprise || !props.task || !props.sessionKey || !collaborationId(props.enterprise.id) || !collaborationId(props.task.recordId)
    || !collaborationId(props.memberId) || !collaborationAllowed(props.permissions)) return <section className={styles.panel}>
      <h2>{t("选择任务后分派同事")}</h2><p role="status">{t("先从上方列表打开一项任务。只有具备该任务分派权限的维护者才能添加或撤销成员。")}</p></section>;
  return <CollaborationSession key={JSON.stringify([props.sessionKey, props.memberId, props.enterprise.id, props.enterprise.synthetic, props.task.recordId])}
    {...props} enterprise={props.enterprise} task={props.task} />;
}
