"use client";

import { useBusinessText } from "../business-locale/context";
import { messages } from "./messages";

import { useEffect, useMemo, useSyncExternalStore } from "react";
import type { MarketingCollaborationProps } from "./panel";
import { createHandoverController, type HandoverState } from "./handover-state";
import styles from "./styles.module.css";

type ActiveHandoverProps = MarketingCollaborationProps & { enterprise: NonNullable<MarketingCollaborationProps["enterprise"]>; task: NonNullable<MarketingCollaborationProps["task"]> };
function HandoverSession(props: ActiveHandoverProps) {
  const controller = useMemo(() => createHandoverController({ api: props.api,enterpriseId: props.enterprise.id,recordId: props.task.recordId,
    canView: props.permissions.view,canOperate: props.permissions.operate }), [props.api,props.enterprise.id,props.task.recordId,props.permissions.view,props.permissions.operate]);
  const state = useSyncExternalStore(controller.subscribe,controller.getSnapshot,controller.getSnapshot);
  useEffect(() => { void controller.start(); return () => controller.dispose(); }, [controller]);
  return <HandoverView props={props} state={state} controller={controller} />;
}

export function HandoverView({ props,state,controller }: { props: ActiveHandoverProps; state: HandoverState; controller: ReturnType<typeof createHandoverController> }) {
  const t = useBusinessText(messages);
  const snapshot = state.snapshot,selected = state.members.find(member => member.memberId === state.selectedMemberId);
  const name = (memberId: string) => [snapshot?.creator,snapshot?.responsible,...state.members].find(member => member?.memberId === memberId)?.displayName || t("历史成员");
  return <section className={`${styles.panel} ${styles.handover}`} aria-label={t("任务交接")} aria-busy={state.pending}>
    <header className={styles.heading}><h2>{t("任务交接")}</h2><p>{t("{value1} · 选择接任成员，确认当前责任归属。", { value1: props.enterprise.name })}</p></header>
    {state.error && <p role="alert">{t(state.error)}</p>}{state.notice && <p role="status">{t(state.notice)}</p>}
    <button type="button" disabled={state.pending || state.denied} onClick={() => void controller.refresh()}>{t("刷新负责人")}</button>
    {snapshot && <><h3>{snapshot.title}</h3><dl className={styles.people}>
      <div><dt>{t("创建人")}</dt><dd>{snapshot.creator.displayName || t("原创建成员")}</dd></div>
      <div><dt>{t("当前负责人")}</dt><dd>{snapshot.responsible.displayName || t("当前成员不可用")}</dd></div></dl>
      <p className={styles.muted}>{t("交接后，创建人继续保留查看范围；原有有效分派与私有结果归属保留。")}</p>
      {snapshot.canHandover && props.permissions.operate ? <form className={styles.form} onSubmit={event => { event.preventDefault(); void controller.confirm(); }}>
        <label htmlFor="handover-member">{t("接任成员")}</label><select id="handover-member" value={state.selectedMemberId} disabled={state.pending || state.uncertain}
          onChange={event => controller.select(event.currentTarget.value)}><option value="">{t("选择当前企业可处理任务的成员")}</option>
          {state.members.map(member => <option key={member.memberId} value={member.memberId}>{member.displayName || t("未设置姓名的成员")}</option>)}</select>
        {!state.members.length && <p role="status">{t("暂无已具备必要权限的接任成员。")}</p>}
        {selected && <p className={styles.confirm}>{t("将由")} <strong>{selected.displayName || t("所选成员")}</strong> {t("负责后续处理，当前负责人为 {value1}。", { value1: snapshot.responsible.displayName || t("原负责人") })}</p>}
        <button type="submit" className={styles.primary} disabled={state.pending || state.conflict || state.uncertain || !selected}>{t("确认交接{value1}", { value1: selected?.displayName ? t("给 {part1}", { part1: selected.displayName }) : "" })}</button>
        {(state.conflict || state.uncertain) && <p role="status">{t("先刷新负责人并核对，再确认交接。")}</p>}
      </form> : <p role="status">{t("创建人、当前负责人或具有明确分派权限的成员，且具备操作权限时可以交接。")}</p>}
      <details className={styles.rules}><summary>{t("交接历史 · 最近 {value1} 条", { value1: snapshot.history.length })}</summary>
        {!snapshot.history.length && <p>{t("尚无交接记录。")}</p>}<ol>{snapshot.history.map(entry => <li key={entry.revision}>
          {name(entry.fromMemberId)} → {name(entry.toMemberId)} · <time dateTime={entry.createdAt}>{entry.createdAt.slice(0,16).replace("T"," ")}</time>
        </li>)}</ol></details>
    </>}
  </section>;
}

export function MarketingTaskHandoverPanel(props: MarketingCollaborationProps) {
  const t = useBusinessText(messages);
  if (!props.enterprise || !props.task || !props.sessionKey || !props.permissions.view) return <section className={styles.panel}><h2>{t("选择任务后交接")}</h2><p>{t("从上方列表选择要交接的任务。")}</p></section>;
  return <HandoverSession key={JSON.stringify([props.sessionKey,props.memberId,props.enterprise.id,props.task.recordId])} {...props} enterprise={props.enterprise} task={props.task} />;
}
