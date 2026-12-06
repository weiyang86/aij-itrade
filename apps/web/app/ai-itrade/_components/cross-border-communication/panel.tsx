"use client";
import { useBusinessText } from "../business-locale/context";
import { messages } from "./messages";
import { localizeMessage } from "../business-overview/ui-text";

import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { LEAD_STATUSES, LEAD_STATUS_LABELS, type Lead, type LeadApi, type LeadPermissions, type LeadStatus } from "../leads/types";
import type { LeadState } from "../leads/state";
import { createCommunicationController, filterLoadedLeads, noteInputError, type CommunicationController } from "./state";
// Reuse the original workbench fields, buttons, typography and focus treatment.
import base from "../campaign-workbench/campaign-workbench.module.css";
import styles from "./styles.module.css";

export type CrossBorderCommunicationProps = {
  api: LeadApi;
  enterprise: { id: string; name: string; synthetic?: boolean } | null;
  sessionKey: string;
  permissions: LeadPermissions;
  onOpenSource?: (lead: Lead) => void;
};

export function CrossBorderCommunicationView({ props, state: s, controller: c }: {
  props: CrossBorderCommunicationProps; state: LeadState; controller: CommunicationController;
}) {
  const t = useBusinessText(messages);
  const [query, setQuery] = useState("");
  const labelId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const lead = props.permissions.view ? s.detail?.lead : undefined;
  const pending = !!s.pending, editing = !!lead && props.permissions.operate && !pending;
  const rows = filterLoadedLeads(s.page, query), invalidNote = noteInputError(s.editor.note);
  useEffect(() => { if (lead?.id) heading.current?.focus(); }, [lead?.id]);
  useEffect(() => {
    if (!s.dirty) return;
    const guard = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, [s.dirty]);

  return <section className={`${base.workbench} ${styles.root}`} aria-label={t("跨境沟通线索收件箱")} aria-busy={pending} data-communication-view="inbox">
    <header className={base.header}><div><p className={base.eyebrow}>{t("AI-iTrade / 跨境沟通")}</p><h2>{t("线索收件箱")}</h2>
      <p>{props.enterprise?.name ?? t("未选择企业")} · {props.enterprise?.synthetic ? t("合成数据") : t("授权企业线索")}</p></div>
      <span className={styles.scope}>{t("访客询盘 · 企业跟进")}</span></header>
    <div className={styles.channels} aria-label={t("沟通渠道")}><span className={styles.activeChannel}>{t("活动询盘")}</span>
      <button type="button" disabled>{t("WhatsApp · 未配置")}</button><button type="button" disabled>{t("邮件渠道 · 未配置")}</button>
      <p>{t("手工记录沟通草稿与跟进，外部渠道尚未接通。")}</p></div>
    {localizeMessage(t, s.error) && <p className={base.error} role="alert">{localizeMessage(t, s.error)}</p>}
    {localizeMessage(t, s.notice) && <p className={base.notice} role="status">{localizeMessage(t, s.notice)}</p>}
    {!props.permissions.view ? <p role="status">{t("当前无查看权限，请重新选择已授权企业。")}</p> : <>
      {!props.permissions.operate && <p className={base.notice} role="status">{t("当前为只读，可查看访客询盘和已保存的跟进记录。")}</p>}
      <div className={styles.layout}>
        <section className={`${base.card} ${styles.inbox}`} aria-label={t("线索收件箱")}>
          <div className={base.row}><h3>{t("收到的线索")}</h3><button type="button" disabled={pending || s.dirty} onClick={() => void c.list()}>{t("刷新列表")}</button></div>
          <label className={base.field}>{t("本页筛选")}<input type="search" maxLength={120} value={query} placeholder={t("联系人、公司或询盘")}
            aria-describedby={`${labelId}-search-help`} onChange={e => setQuery(e.currentTarget.value)} /></label>
          <p id={`${labelId}-search-help`} className={styles.help}>{t("仅筛选当前已加载页；翻页可读取其他线索。")}</p>
          <label className={base.field}>{t("跟进状态")}<select value={s.filter} disabled={pending || s.dirty} onChange={e => void c.list(1, e.currentTarget.value as LeadStatus | "")}>
            <option value="">{t("全部状态")}</option>{LEAD_STATUSES.map(value => <option key={value} value={value}>{t(LEAD_STATUS_LABELS[value])}</option>)}</select></label>
          {!s.loaded && <p role="status">{s.pending === "list" ? t("正在读取线索…") : t("列表尚未加载，请点击刷新列表重试。")}</p>}
          {s.loaded && !s.page.items.length && <p className={styles.empty} role="status">{t("当前状态暂无线索。活动收到访客询盘后会显示在这里。")}</p>}
          {s.loaded && !!s.page.items.length && !rows.length && <p className={styles.empty} role="status">{t("本页没有匹配结果，可清空筛选或翻页查看。")}</p>}
          <ul className={`${base.list} ${styles.results}`}>{rows.map(item => <li key={item.id}>
            <button type="button" disabled={pending || s.dirty} aria-pressed={lead?.id === item.id} onClick={() => void c.open(item.id)}>
              <span className={styles.leadTitle}><strong>{item.contactName}</strong><span className={styles.status}>{t(LEAD_STATUS_LABELS[item.status])}</span></span>
              <span>{item.company || t("未填写公司")}</span><span className={styles.excerpt}>{item.message || t("访客未填写询盘内容")}</span>
              <small>{item.createdAt} · {item.synthetic ? t("合成数据") : t("业务数据")}</small></button>
          </li>)}</ul>
          <nav className={styles.pager} aria-label={t("线索分页")}><button type="button" disabled={!s.loaded || pending || s.dirty || s.page.page <= 1} onClick={() => void c.list(s.page.page - 1)}>{t("上一页")}</button>
            <span>{t("第 {value0} 页", { value0: s.page.page })}</span><button type="button" disabled={!s.loaded || pending || s.dirty || s.page.page * s.page.pageSize >= s.page.total} onClick={() => void c.list(s.page.page + 1)}>{t("下一页")}</button></nav>
          {s.loaded && <p className={styles.help}>{t("最近读取的状态范围共 {value0} 条；本页载入 {value1} 条，匹配 {value2} 条。", { value0: s.page.total, value1: s.page.items.length, value2: rows.length })}</p>}
          {s.filter && s.page.items.some(item => item.status !== s.filter) && <p className={styles.help}>{t("有线索的跟进状态已更新，请刷新列表以重新匹配状态范围。")}</p>}
        </section>

        <section className={`${base.card} ${styles.thread}`} aria-label={t("访客询盘与跟进")}>
          <div className={styles.threadHeading}><h3 ref={heading} tabIndex={-1}>{lead ? t("{value0}的询盘", { value0: lead.contactName }) : t("访客询盘与跟进")}</h3>
            {lead && <span className={styles.status}>{t("{value0} · 版本 {value1}", { value0: t(LEAD_STATUS_LABELS[lead.status]), value1: lead.revision })}</span>}</div>
          {!lead ? <p className={styles.empty} role="status">{s.pending === "detail" ? t("正在读取访客询盘…") : t("从收件箱选择一条线索，查看原始询盘并记录跟进。")}</p> : <>
            {!s.page.items.some(item => item.id === lead.id) && <p className={styles.help}>{t("当前打开的线索不在本页结果内。分页不会更改已打开的询盘。")}</p>}
            <article className={styles.inquiry} aria-label={t("原始访客询盘")}><div className={base.row}><strong>{t("访客询盘")}</strong><small>{lead.createdAt}</small></div>
              <p className={base.body}>{lead.message || t("访客未填写询盘内容。")}</p></article>
            <section className={styles.history} aria-label={t("跟进记录")}><h4>{t("跟进记录")}</h4>
              <p className={styles.help}>{t("共 {value0} 次跟进，显示最近 {value1} 次。", { value0: lead.revision - 1, value1: s.detail?.changes.length ?? 0 })}</p>
              {!s.detail?.changes.length && <p className={styles.help}>{t("尚无跟进记录。")}</p>}
              <ol className={styles.timeline}>{s.detail?.changes.map(change => <li key={change.revision}>
                <div className={base.row}><strong>{t("版本 {value0} · {value1}", { value0: change.revision, value1: t(LEAD_STATUS_LABELS[change.status]) })}</strong><time>{change.createdAt}</time></div>
                <p className={base.body}>{change.note || t("未填写备注")}</p>
              </li>)}</ol></section>
            <form className={styles.composer} onSubmit={e => { e.preventDefault(); if (!invalidNote) void c.save(); }}>
              <h4>{t("沟通草稿 / 跟进备注")}</h4><p className={styles.help}>{t("手工填写，保存到当前线索；可写入准备沟通的内容或实际跟进情况。此处不提供自动翻译或对外发送。")}</p>
              <label className={base.field}>{t("草稿与备注")}<textarea rows={7} maxLength={2000} value={s.editor.note} disabled={!editing}
                aria-describedby={`${labelId}-note-help`} aria-invalid={!!invalidNote} onChange={e => c.edit("note", e.currentTarget.value)} /></label>
              <p id={`${labelId}-note-help`} className={invalidNote ? base.error : styles.help}>{invalidNote ?? t("{value0} / 2000 字 · 保存草稿不会自动更改跟进状态。", { value0: s.editor.note.length })}</p>
              <label className={base.field}>{t("明确选择跟进状态")}<select value={s.editor.status} disabled={!editing} onChange={e => c.edit("status", e.currentTarget.value)}>
                {LEAD_STATUSES.map(value => <option key={value} value={value}>{t(LEAD_STATUS_LABELS[value])}</option>)}</select></label>
              <div className={base.actions}><button type="submit" className={base.primary} disabled={!editing || !s.dirty || s.conflict || !!invalidNote}>{s.pending === "save" ? t("正在保存…") : t("保存草稿与跟进")}</button>
                <button type="button" disabled={!editing || !s.dirty} onClick={() => c.discard()}>{t("放弃未保存输入")}</button>
                <button type="button" disabled={pending} onClick={() => void c.reload()}>{t("重读并保留输入")}</button></div>
              {s.dirty && <p className={styles.dirty} role="status">{t("有未保存输入。请先保存或明确放弃，再切换线索、状态范围或页码。")}</p>}
              {s.conflict && <p className={base.notice} role="status">{t("保存结果或版本需确认，输入已保留。请先重读服务器版本，核对后再保存。")}</p>}
            </form>
          </>}
        </section>

        <aside className={`${base.card} ${styles.profile}`} aria-label={t("联系人与来源")}><h3>{t("联系人与来源")}</h3>
          {!lead ? <p className={styles.help}>{t("选择线索后显示联系资料与原营销任务。")}</p> : <>
            <p className={styles.contactName}>{lead.contactName}</p><p className={styles.help}>{lead.synthetic ? t("合成数据") : t("业务数据")}</p>
            <dl className={styles.metadata}>{[[t("公司"), lead.company || t("未填写")], [t("邮箱"), lead.email], [t("电话"), lead.phone || t("未填写")],
              [t("留资授权时间"), lead.consentAt], [t("最近更新"), lead.updatedAt]].map(([label, value], fieldIndex) => <div key={fieldIndex}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
            <div className={styles.source}><h4>{t("原营销任务")}</h4><p className={styles.help}>{t("这条询盘来自已发布的营销活动。")}</p>
              {props.onOpenSource ? <button type="button" disabled={pending || s.dirty} onClick={() => { if (!pending && !s.dirty && props.permissions.view) props.onOpenSource?.(lead); }}>{t("查看来源任务")}</button>
                : <p className={styles.help}>{t("来源导航尚未接入，可按下方任务编号在原营销记录中查找。")}</p>}
              <details><summary>{t("来源编号")}</summary><dl className={styles.metadata}>{[[t("线索编号"), lead.id], [t("营销任务编号"), lead.sourceRecordId],
                [t("活动编号"), lead.campaignId], [t("发布编号"), lead.publicationId]].map(([label, value], fieldIndex) => <div key={fieldIndex}><dt>{label}</dt><dd>{value}</dd></div>)}</dl></details></div>
          </>}
          <p className={styles.exportHelp}>{props.permissions.export ? t("需要导出时，请使用原活动线索页的授权导出入口。") : t("当前账号没有线索导出权限。")}</p>
        </aside>
      </div>
    </>}
  </section>;
}

function CommunicationSession(props: CrossBorderCommunicationProps & { enterprise: NonNullable<CrossBorderCommunicationProps["enterprise"]> }) {
  const { view, operate, export: canExport } = props.permissions;
  // A fresh API or permission scope gets a fresh controller immediately. Cleanup aborts the old owner.
  const controller = useMemo(() => createCommunicationController({ api: props.api, enterpriseId: props.enterprise.id,
    permissions: { view, operate, export: canExport } }), [props.api, props.enterprise.id, view, operate, canExport]);
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
  useEffect(() => { void controller.start(); return () => controller.dispose(); }, [controller]);
  return <CrossBorderCommunicationView props={props} state={state} controller={controller} />;
}
export function CrossBorderCommunication(props: CrossBorderCommunicationProps) {
  const t = useBusinessText(messages);
  if (!props.enterprise || !props.sessionKey) return <section className={base.workbench} aria-label={t("跨境沟通线索收件箱")}><h2>{t("线索收件箱")}</h2><p>{t("请选择已授权企业。")}</p></section>;
  return <CommunicationSession key={JSON.stringify([props.sessionKey, props.enterprise.id])} {...props} enterprise={props.enterprise} />;
}
