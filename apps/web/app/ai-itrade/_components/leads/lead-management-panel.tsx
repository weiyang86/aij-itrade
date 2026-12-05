"use client";
import { useEffect, useState, useSyncExternalStore } from "react";
import { LEAD_STATUSES, LEAD_STATUS_LABELS, type LeadApi, type LeadExport, type LeadPermissions, type LeadStatus } from "./types";
import { createLeadController, type LeadController, type LeadState } from "./state";
// Reuse the migrated campaign workbench shell, fields, focus treatment, and narrow-screen layout.
import styles from "../campaign-workbench/campaign-workbench.module.css";
import localStyles from "./leads.module.css";

export type LeadManagementPanelProps = {
  enterprise: { id: string; name: string; synthetic?: boolean } | null; sessionKey: string;
  permissions: LeadPermissions; api: LeadApi;
  /** Root's original SideEffectFence sink, consuming the unchanged receipt before Blob download. */
  onExport: (value: LeadExport) => void;
  initialLeadId?: string;
  campaign?: { id: string; heading: string };
};
export function LeadManagementView({ props, state: s, controller: c }: { props: LeadManagementPanelProps; state: LeadState; controller: LeadController }) {
  const detail = s.detail, lead = detail?.lead;
  const editing = props.permissions.view && props.permissions.operate && !s.pending && !!lead;
  return <section className={styles.workbench} aria-label="活动线索跟进" aria-busy={!!s.pending}>
    <header className={styles.header}><div><p className={styles.eyebrow}>AI 数字营销 / 活动线索</p><h2>活动线索跟进</h2>
      <p>{props.campaign?.heading ?? props.enterprise?.name ?? "未选择企业"} · {props.enterprise?.synthetic ? "合成数据" : "业务线索"}</p></div>
      <button type="button" disabled={!props.permissions.view || !props.permissions.export || !!s.pending} onClick={() => void c.export()}>导出 CSV</button></header>
    {s.error && <p className={styles.error} role="alert">{s.error}</p>}
    {s.notice && <p className={styles.notice} role="status">{s.notice}</p>}
    {!props.permissions.view ? <p role="status">当前无查看权限，请重新选择已授权企业。</p> : <>
      {!props.permissions.operate && <p className={styles.notice}>当前为只读，可查看联系人与跟进历史。</p>}
      {!props.permissions.export && <p className={styles.eyebrow}>当前账号没有线索导出权限。</p>}
      {props.permissions.export && <p className={styles.eyebrow}>CSV 导出{props.campaign ? "当前活动" : "当前企业授权范围"}内的全部状态，单次最多 2000 条。</p>}
      {props.campaign && props.permissions.operate && <details className={styles.card}><summary>手工录入线索</summary>
        <p>记录线下沟通或其他渠道的联系信息。录入记录会标明成员，不会标记为访客表单授权。</p>
        <form onSubmit={event => { event.preventDefault(); void c.createManual(); }} className={localStyles.manual}>
          {([["contactName","联系人",100],["email","邮箱",254],["company","公司",160],["phone","电话",40]] as const).map(([field,label,limit]) =>
            <label className={styles.field} key={field}>{label}<input type={field === "email" ? "email" : "text"} required={field === "contactName" || field === "email"}
              maxLength={limit} value={s.manual[field]} disabled={!!s.pending || s.manualUncertain} onChange={event => c.editManual(field,event.currentTarget.value)} /></label>)}
          <label className={styles.field}>沟通记录<textarea rows={3} maxLength={2000} value={s.manual.message} disabled={!!s.pending || s.manualUncertain}
            onChange={event => c.editManual("message",event.currentTarget.value)} /></label>
          <button type="submit" className={styles.primary} disabled={!!s.pending || s.dirty}>{s.manualUncertain ? "使用原请求重试录入" : "录入线索"}</button>
          {s.manualUncertain && <p role="status">录入结果尚未确认，保留原信息重试可避免重复创建。</p>}
        </form></details>}
      <div className={styles.layout}><aside className={styles.card} aria-label="线索列表">
        <div className={styles.row}><h3>已收到的线索</h3><button type="button" disabled={!!s.pending} onClick={() => void c.list()}>刷新列表</button></div>
        <label className={styles.field}>跟进状态<select value={s.filter} disabled={!!s.pending} onChange={e => void c.list(1, e.currentTarget.value as LeadStatus | "")}>
          <option value="">全部状态</option>{LEAD_STATUSES.map(value => <option key={value} value={value}>{LEAD_STATUS_LABELS[value]}</option>)}</select></label>
        {!s.loaded && <p role="status">{s.pending ? "正在读取线索…" : "列表尚未加载，请重试。"}</p>}
        {s.loaded && !s.page.items.length && <p role="status">当前范围暂无线索；活动收到留资后会显示在这里。</p>}
        <ul className={styles.list}>{s.page.items.map(item => <li key={item.id}><button type="button" disabled={!!s.pending || s.dirty}
          aria-pressed={lead?.id === item.id} onClick={() => void c.open(item.id)}><strong>{item.contactName}</strong><span>{LEAD_STATUS_LABELS[item.status]}</span>
          <small>{item.email}</small><small><span className={localStyles.source}>{item.source === "manual" ? "手工录入" : "着陆页表单"}</span> {item.company || "未填写公司"}</small></button></li>)}</ul>
        <div className={styles.row}><button type="button" disabled={!!s.pending || s.page.page <= 1} onClick={() => void c.list(s.page.page - 1)}>上一页</button>
          <span>第 {s.page.page} 页 · {s.page.total} 条</span><button type="button" disabled={!!s.pending || s.page.page * 20 >= s.page.total} onClick={() => void c.list(s.page.page + 1)}>下一页</button></div>
      </aside><div className={styles.main}><section className={styles.card} aria-label="线索详情">
        <h3>{lead ? `${lead.contactName} · 跟进版本 ${lead.revision}` : "联系人与跟进"}</h3>
        {!lead ? <p>从列表打开一条线索，查看联系人并记录跟进。</p> : <>
          <dl className={`${styles.metadata} ${localStyles.metadata}`}>{[["邮箱", lead.email], ["公司", lead.company || "未填写"], ["电话", lead.phone || "未填写"],
            ["留言", lead.message || "未填写"], ["来源", lead.source === "manual" ? "手工录入" : "着陆页表单"],
            ["录入成员", lead.source === "manual" ? lead.recordedByName || "已记录录入成员" : "访客自行提交"],
            ["访客表单授权", lead.consentAt ?? "无访客表单授权记录"], ["创建时间", lead.createdAt], ["数据标记", lead.synthetic ? "合成数据" : "业务数据"]].map(([label, value]) =>
            <div key={label}><dt>{label}</dt><dd className={styles.body}>{value}</dd></div>)}</dl>
          <form onSubmit={e => { e.preventDefault(); void c.save(); }}>
            <label className={styles.field}>跟进状态<select value={s.editor.status} disabled={!editing} onChange={e => c.edit("status", e.currentTarget.value)}>
              {LEAD_STATUSES.map(value => <option key={value} value={value}>{LEAD_STATUS_LABELS[value]}</option>)}</select></label>
            <label className={styles.field}>跟进备注<textarea rows={5} maxLength={2000} value={s.editor.note} disabled={!editing} onChange={e => c.edit("note", e.currentTarget.value)} /></label>
            <div className={styles.actions}><button type="submit" className={styles.primary} disabled={!editing || !s.dirty || s.conflict}>{s.pending === "save" ? "正在保存…" : "保存跟进"}</button>
              <button type="button" disabled={!!s.pending} onClick={() => void c.reload()}>重读最新保存版本（保留输入）</button></div>
          </form>
          {s.dirty && <p role="status">有未保存的跟进输入。</p>}
          {s.conflict && <p className={styles.notice} role="status">保存结果或最新保存版本需确认。请先重读，核对保留的输入后再保存。</p>}
        </>}
      </section>{detail && <section className={styles.card} aria-label="跟进历史"><h3>跟进历史</h3>
        <p>共 {detail.lead.revision - 1} 次跟进，显示最近 {detail.changes.length} 次。</p>
        {!detail.changes.length && <p>尚无跟进记录。</p>}
        <ol className={styles.list}>{detail.changes.map(change => <li key={change.revision}><strong>版本 {change.revision} · {LEAD_STATUS_LABELS[change.status]}</strong>
          <p className={styles.body}>{change.note || "未填写备注"}</p><small>{change.createdAt} · {change.actorMemberId}</small></li>)}</ol>
      </section>}</div></div>
    </>}
  </section>;
}
function LeadSession(props: LeadManagementPanelProps & { enterprise: { id: string; name: string; synthetic?: boolean } }) {
  const [controller] = useState(() => createLeadController({ api: props.api, enterpriseId: props.enterprise.id, campaignId: props.campaign?.id, permissions: props.permissions, onExport: props.onExport }));
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
  useEffect(() => { void controller.start(props.initialLeadId); return () => controller.dispose(); }, [controller, props.initialLeadId]);
  useEffect(() => { controller.setApi(props.api, props.onExport); }, [controller, props.api, props.onExport]);
  const { view, operate, export: canExport } = props.permissions;
  useEffect(() => { controller.setPermissions({ view, operate, export: canExport }); }, [controller, view, operate, canExport]);
  return <LeadManagementView props={props} state={state} controller={controller} />;
}
export function LeadManagementPanel(props: LeadManagementPanelProps) {
  if (!props.enterprise || !props.sessionKey) return <section className={styles.workbench}><h2>活动线索跟进</h2><p>请选择已授权企业。</p></section>;
  return <LeadSession key={JSON.stringify([props.sessionKey, props.enterprise.id, props.initialLeadId, props.campaign?.id])} {...props} enterprise={props.enterprise} />;
}
