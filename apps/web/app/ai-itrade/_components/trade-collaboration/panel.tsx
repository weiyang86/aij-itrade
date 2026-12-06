"use client";

import { useBusinessText } from "../business-locale/context";
import { messages } from "./messages";

import { Alert, Button, Card, Empty, Tag } from "antd";
import { useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { collaborationAllowed, collaborationId, createTradeCollaborationController,
  type CollaborationState, type TradeCollaborationController } from "./state";
import type { CollaborationPermissions, TradeCollaborationApi } from "./types";
import styles from "../marketing-collaboration/styles.module.css";

export type TradeCollaborationProps = {
  api: TradeCollaborationApi; enterprise: { id: string; name: string; synthetic: boolean } | null;
  sessionKey: string; memberId: string; document: { recordId: string } | null; permissions: CollaborationPermissions;
};
export function TradeCollaborationView({ props, state: s, controller: c }: {
  props: TradeCollaborationProps; state: CollaborationState; controller: TradeCollaborationController;
}) {
  const t = useBusinessText(messages);
  const visible = !!props.enterprise && !!props.sessionKey && !!props.document && collaborationAllowed(props.permissions) && !s.denied;
  const snapshot = visible ? s.snapshot : null, busy = !!s.pending;
  const assigned = new Set(snapshot?.assignees.map(a => a.memberId));
  const confirmRef = useRef<HTMLFormElement>(null), refreshRef = useRef<HTMLButtonElement>(null);
  const hadConfirmation = useRef(false);
  useEffect(() => {
    if (s.confirmation) { hadConfirmation.current = true; if (!busy) confirmRef.current?.focus(); }
    else if (!busy && hadConfirmation.current) { refreshRef.current?.focus(); hadConfirmation.current = false; }
  }, [s.confirmation, busy]);
  return <section className={styles.panel} aria-label={t("贸易文档协作分派")} aria-busy={busy}>
    <header className={styles.heading}><p>{t("AI 贸易 / 文档协作")}</p><h2>{t("贸易文档协作分派")}</h2>
      <p>{props.enterprise?.name ?? t("未选择企业")} · {props.enterprise?.synthetic ? t("合成数据") : t("业务数据")}</p></header>
    <Alert type="info" showIcon title={t("协作范围沿父贸易文档传递至识别、分析与报告的授权范围。")}
      description={t("分派只增加文档范围，不附送操作、审核、导出、审计或文件权限。文件下载仍须通过原文件的额外访问资格核验，不借用上传者身份，也不生成公开下载链接。撤销后，父文档及派生记录每次访问仍重新核验；所有者与其他独立授权按原规则有效。")} />
    {s.error && <div role="alert"><Alert type="error" showIcon title={t(s.error)} /></div>}
    {visible && s.notice && <p role="status">{t(s.notice)}</p>}
    {!visible ? <p role="status">{t("只读：请选择原文档列表中的已授权文档，并在宿主完成会话、操作与明确分派权限核验。普通用户不能维护协作分派。")}</p> : <>
      <div className={styles.actions}><Button ref={refreshRef} disabled={busy} loading={s.pending === "read"} onClick={() => void c.refresh()}>{t("刷新分派")}</Button>
        {s.uncertain && <Button disabled={busy} onClick={() => void c.retry()}>{t("使用原请求重试")}</Button>}</div>
      {s.confirmation && <form ref={confirmRef} tabIndex={-1} role="group" aria-label={t("确认文档协作变更")} className={styles.form}
        onKeyDown={e => { if (e.key === "Escape") { e.preventDefault(); c.cancel(); } }}
        onSubmit={e => { e.preventDefault(); void c.confirm(); }}>
        <p>{t("确认{value1}文档「{value2}」的协作成员「", { value1: s.confirmation.action === "assign" ? t("分派") : t("撤销"), value2: snapshot?.document.title ?? "" })}{
          s.members.find(m => m.memberId === s.confirmation?.memberId)?.displayName
          ?? snapshot?.assignees.find(a => a.memberId === s.confirmation?.memberId)?.displayName
          ?? t("当前不可用成员")}」（{s.confirmation.memberId}）？</p>
        <p>{t("此操作仅调整父文档及派生范围，仍须通过对应操作与文件权限核验。")}</p>
        <div className={styles.actions}><Button htmlType="submit" type="primary" danger={s.confirmation.action === "revoke"} disabled={busy}>{t("确认{value1}", { value1: s.confirmation.action === "assign" ? t("分派") : t("撤销") })}</Button>
          <Button onClick={() => c.cancel()} disabled={busy}>{t("取消")}</Button></div>
      </form>}
      {s.uncertain && <p role="status">{t("上次修改结果尚未确认，请重试原请求或刷新最新状态。")}</p>}
      {!s.loaded && <p role="status">{busy ? t("正在读取当前文档与候选成员…") : t("尚未载入，请刷新分派。")}</p>}
      {snapshot && <>
        <Card title={snapshot.document.title} size="small"><p>{t("文档 {value1} · 内容 v{value2}", { value1: snapshot.recordId, value2: snapshot.document.revision })}</p>
          <p className={styles.revision}>{t("分派集合版本")} <code>{snapshot.revision}</code></p></Card>
        <div className={styles.grid}>
          <Card title={t("分派协作成员")} size="small"><form className={styles.form} onSubmit={e => { e.preventDefault(); void c.assign(); }}>
            <label htmlFor={`collaboration-member-${props.document!.recordId}`}>{t("当前企业有效成员")}</label>
            <select id={`collaboration-member-${props.document!.recordId}`} value={s.selectedMemberId} disabled={busy || s.uncertain}
              onChange={e => c.select(e.currentTarget.value)}>
              <option value="">{t("请选择协作成员")}</option>
              {s.members.map(m => <option key={m.memberId} value={m.memberId} disabled={assigned.has(m.memberId)}>{m.displayName || m.memberId}{assigned.has(m.memberId) ? t("（已分派）") : ""}</option>)}
            </select>
            {!s.members.length && <p>{t("当前企业暂无符合条件的协作成员。")}</p>}
            <Button type="primary" htmlType="submit" disabled={busy || s.conflict || s.uncertain || !s.members.some(m => m.memberId === s.selectedMemberId)
              || assigned.has(s.selectedMemberId)} loading={s.pending === "assign"}>{t("分派文档协作")}</Button>
          </form><p className={styles.muted}>{t("候选仅含当前企业有效、已验证身份；本人和文档所有者不列入候选。")}</p></Card>
          <Card title={t("当前分派（{value1}）", { value1: snapshot.assignees.length })} size="small">
            {!snapshot.assignees.length ? <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t("暂无协作分派")} /> :
              <ul className={styles.list}>{snapshot.assignees.map(a => <li key={a.memberId}>
                <div><strong>{a.available ? a.displayName || a.memberId : t("当前不可用成员")}</strong>
                  {!a.available && <Tag color="default">{t("当前不可用")}</Tag>}<p>{a.memberId}</p><time dateTime={a.createdAt}>{a.createdAt}</time></div>
                <Button danger disabled={busy || s.conflict || s.uncertain} onClick={() => void c.revoke(a.memberId)}>{t("撤销分派")}</Button>
              </li>)}</ul>}
          </Card>
        </div>
      </>}
    </>}
  </section>;
}
function CollaborationSession(props: TradeCollaborationProps & { enterprise: NonNullable<TradeCollaborationProps["enterprise"]>; document: NonNullable<TradeCollaborationProps["document"]> }) {
  const { view, operate, assign } = props.permissions;
  const controller = useMemo(() => createTradeCollaborationController({ api: props.api, enterpriseId: props.enterprise.id,
    recordId: props.document.recordId, memberId: props.memberId, permissions: { view, operate, assign } }),
  [props.api, props.enterprise.id, props.document.recordId, props.memberId, view, operate, assign]);
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
  useEffect(() => { void controller.start(); return () => controller.dispose(); }, [controller]);
  return <TradeCollaborationView props={props} state={state} controller={controller} />;
}
export function TradeCollaborationPanel(props: TradeCollaborationProps) {
  const t = useBusinessText(messages);
  if (!props.enterprise || !props.document || !props.sessionKey || !collaborationId(props.enterprise.id) || !collaborationId(props.document.recordId)
    || !collaborationId(props.memberId) || !collaborationAllowed(props.permissions)) return <section className={styles.panel}>
      <h2>{t("贸易文档协作分派")}</h2><p role="status">{t("只读：请选择原文档列表中的已授权文档，并在宿主完成会话、操作与明确分派权限核验。普通用户不能维护协作分派。")}</p></section>;
  return <CollaborationSession key={JSON.stringify([props.sessionKey, props.memberId, props.enterprise.id, props.enterprise.synthetic, props.document.recordId])}
    {...props} enterprise={props.enterprise} document={props.document} />;
}
