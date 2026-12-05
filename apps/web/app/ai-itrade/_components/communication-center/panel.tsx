"use client";
import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { CrossBorderCommunicationProps } from "../cross-border-communication/panel";
import { createCommunicationController, filterLoadedLeads, noteInputError, type CommunicationController } from "../cross-border-communication/state";
import type { LeadState } from "../leads/state";
import { LEAD_STATUSES, LEAD_STATUS_LABELS, type LeadStatus } from "../leads/types";
import { BUSINESS_LANGUAGES, LANGUAGE_LABELS, type BusinessLanguage, type ChannelId } from "./contract";
import { createCommunicationSettingsStore, replyLanguage, type CommunicationSettingsStore } from "./state";
import type { CommunicationSettingsApi } from "./api";
import s from "./styles.module.css";
export type CommunicationCenterProps = CrossBorderCommunicationProps & { settingsApi: CommunicationSettingsApi; defaultBusinessLanguage?: BusinessLanguage };
const stamp = (value: string | null) => value ? new Date(value).toLocaleString("zh-CN", { hour12: false }) : "未记录";
export function CommunicationCenter(props: CommunicationCenterProps) {
  if (!props.enterprise || !props.sessionKey) return <section className={s.root}><h1>跨境沟通</h1><p>请选择已授权企业。</p></section>;
  return <Session key={JSON.stringify([props.sessionKey, props.enterprise.id, props.permissions])} {...props} enterprise={props.enterprise} />;
}
function Session(props: CommunicationCenterProps & { enterprise: NonNullable<CommunicationCenterProps["enterprise"]> }) {
  const { view, operate, export: canExport } = props.permissions;
  const controller = useMemo(() => createCommunicationController({ api: props.api, enterpriseId: props.enterprise.id, permissions: { view, operate, export: canExport } }), [props.api, props.enterprise.id, view, operate, canExport]);
  const settings = useMemo(() => createCommunicationSettingsStore(props.settingsApi, props.enterprise.id), [props.settingsApi, props.enterprise.id]);
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
  const configuration = useSyncExternalStore(settings.subscribe, settings.getSnapshot, settings.getSnapshot);
  useEffect(() => { settings.resume(); if (view) { void controller.start(); void settings.read(); } return () => { controller.dispose(); settings.dispose(); }; }, [controller, settings, view]);
  return <CommunicationCenterView props={props} state={state} controller={controller} configuration={configuration} settingsStore={settings} />;
}
export function CommunicationCenterView({ props, state: st, controller: c, configuration: config, settingsStore }: {
  props: CommunicationCenterProps; state: LeadState; controller: CommunicationController;
  configuration: ReturnType<CommunicationSettingsStore["getSnapshot"]>; settingsStore: CommunicationSettingsStore;
}) {
  const [query, setQuery] = useState(""); const [channel, setChannel] = useState<"inquiry" | ChannelId>("inquiry");
  const [languageSelection, setLanguageSelection] = useState<BusinessLanguage | null>(null), [confirmation, setConfirmation] = useState<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null), id = useId();
  const denied = config.denied || !props.permissions.view, lead = denied ? undefined : st.detail?.lead;
  const pending = !!st.pending, editable = !!lead && props.permissions.operate && !pending;
  const rows = denied ? [] : filterLoadedLeads(st.page, query), invalidNote = noteInputError(st.editor.note);
  const settings = config.value, language = languageSelection ?? (settings ? replyLanguage(settings, props.defaultBusinessLanguage) : "zh");
  const template = settings?.templates[language] ?? "", external = channel !== "inquiry", selectedChannel = settings?.channels.find(item => item.id === channel);
  const visibleExternal = !!selectedChannel?.displayEnabled;
  const replacementKey = JSON.stringify([lead?.id, lead?.revision, language, template, st.editor.note]);
  const confirmReplacement = confirmation === replacementKey;
  useEffect(() => { if (lead?.id) heading.current?.focus(); }, [lead?.id]);
  useEffect(() => { if (!st.dirty) return; const guard = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; }; window.addEventListener("beforeunload", guard); return () => window.removeEventListener("beforeunload", guard); }, [st.dirty]);
  const adopt = () => { if (!editable || !template || config.loading || denied) return; if (st.editor.note && st.editor.note !== template && !confirmReplacement) { setConfirmation(replacementKey); return; } c.edit("note", template); setConfirmation(null); };
  return <section className={s.root} aria-label="跨境沟通工作台" data-communication-view="center" aria-busy={pending}>
    <header className={s.hero}><div><p className={s.eyebrow}>COMMUNICATION CENTER</p><h1>跨境沟通</h1><p>{props.enterprise?.name} · 多语言回复辅助与客户跟进</p></div><span className={s.connection}><i /> 活动询盘可用 · 外部渠道未连接</span></header>
    <div className={s.stats} aria-label="真实询盘范围统计">{[["当前状态范围", denied || !st.loaded ? "—" : st.page.total, "服务器按当前授权范围返回"], ["本页询盘", denied || !st.loaded ? "—" : st.page.items.length, "当前页真实载入记录"], ["本页匹配", denied || !st.loaded ? "—" : rows.length, "仅当前页关键词筛选"]].map(([label,value,help], index) => <div className={s.stat} key={label}><span className={s.statIcon}>{["↗","▤","⌕"][index]}</span><div><span>{label}</span><small>{help}</small></div><strong>{value}</strong></div>)}</div>
    {(st.error || config.error) && <div className={s.error} role="alert">{st.error || config.error}</div>}{st.notice && <div className={s.notice} role="status">{st.notice}</div>}
    {denied ? <div className={s.empty} role="status">当前访问资格不可用，请重新选择授权企业。</div> : <>
      <div className={s.layout}>
        <section className={`${s.card} ${s.inbox}`} aria-label="询盘收件箱"><div className={s.panelHeading}><h2>询盘收件箱</h2><button type="button" disabled={pending || st.dirty} onClick={() => void c.list()}>刷新</button></div>
          <label className={s.search}><span aria-hidden="true">⌕</span><input type="search" aria-label="筛选本页询盘" maxLength={120} placeholder="搜索本页联系人、公司或询盘" value={query} onChange={e => setQuery(e.currentTarget.value)} /></label>
          <div className={s.channels} role="group" aria-label="沟通渠道"><button type="button" aria-pressed={!external} disabled={pending || st.dirty} onClick={() => setChannel("inquiry")}>活动询盘</button>{settings?.channels.filter(item => item.displayEnabled).map(item => <button type="button" key={item.id} aria-pressed={channel === item.id} disabled={pending || st.dirty} onClick={() => setChannel(item.id)}>{item.label}<small>待接入</small></button>)}</div>
          <label className={s.filter}>跟进状态<select value={st.filter} disabled={pending || st.dirty} onChange={e => void c.list(1, e.currentTarget.value as LeadStatus | "")}><option value="">全部状态</option>{LEAD_STATUSES.map(value => <option key={value} value={value}>{LEAD_STATUS_LABELS[value]}</option>)}</select></label>
          {external ? <div className={s.empty}>此渠道尚无真实消息；请选择活动询盘处理现有线索。</div> : <>
            {!st.loaded && <div className={s.empty} role="status">{st.pending === "list" ? "正在读取询盘…" : "尚未读取列表，请刷新重试。"}</div>}
            {st.loaded && !rows.length && <div className={s.empty} role="status">{st.page.items.length ? "本页没有匹配项，可清空搜索或翻页。" : "当前状态暂无线索。发布活动收到访客询盘后会显示在这里。"}</div>}
            <ul className={s.results}>{rows.map(item => <li key={item.id}><button type="button" aria-pressed={lead?.id === item.id} disabled={pending || st.dirty} onClick={() => void c.open(item.id)}><span className={s.avatar}>{item.contactName.slice(0,1)}</span><span className={s.resultBody}><span className={s.resultTitle}><strong>{item.contactName}</strong><small>{LEAD_STATUS_LABELS[item.status]}</small></span><span>{item.company || "未填写公司"}</span><span className={s.excerpt}>{item.message || "未填写询盘内容"}</span><small>{stamp(item.createdAt)} · {item.synthetic ? "合成" : "业务"}</small></span></button></li>)}</ul>
            <nav className={s.pager} aria-label="询盘分页"><button type="button" disabled={!st.loaded || pending || st.dirty || st.page.page <= 1} onClick={() => void c.list(st.page.page-1)}>上一页</button><span>{st.page.page} / {Math.max(1,Math.ceil(st.page.total/st.page.pageSize))}</span><button type="button" disabled={!st.loaded || pending || st.dirty || st.page.page*st.page.pageSize >= st.page.total} onClick={() => void c.list(st.page.page+1)}>下一页</button></nav>
          </>}<p className={s.help}>关键词仅筛选已加载页；未读、关注与外部会话统计尚未接入。</p>
        </section>
        <section className={`${s.card} ${s.thread}`} aria-label="询盘与回复工作区">
          {external ? <div className={s.external}><span className={s.largeIcon}>↗</span><h2>{visibleExternal ? selectedChannel?.label : "所选渠道已隐藏"}</h2><span className={s.badge}>未连接</span>{visibleExternal && selectedChannel?.accountLabel && <p>{selectedChannel.accountLabel}</p>}<p>尚未配置真实平台账号和双向消息适配。后台保存展示标识与路径不会建立连接。</p><button type="button" onClick={() => setChannel("inquiry")}>返回活动询盘</button></div> : <>
            <div className={s.threadHeading}><span className={s.avatar}>{lead?.contactName.slice(0,1) ?? "◎"}</span><div><h2 ref={heading} tabIndex={-1}>{lead?.contactName ?? "选择一条询盘"}</h2><p>{lead?.company || "活动访客询盘"}</p></div>{lead && <span className={s.badge}>{LEAD_STATUS_LABELS[lead.status]} · v{lead.revision}</span>}</div>
            {!lead ? <div className={s.empty} role="status">{st.pending === "detail" ? "正在读取询盘…" : "选择左侧真实询盘，查看内容和记录跟进。"}</div> : <>
              <div className={s.messages}><div className={s.day}>原始询盘 · {stamp(lead.createdAt)}</div><article className={s.incoming} aria-label="原始访客询盘"><small>访客 · {lead.synthetic ? "合成资料" : "业务资料"}</small><p>{lead.message || "访客未填写询盘内容。"}</p></article>
                <p className={s.day}>原跟进历史 · 最近 {st.detail?.changes.length ?? 0} 条</p><ol className={s.timeline}>{st.detail?.changes.map(change => <li key={change.revision}><small>已保存跟进 · v{change.revision} · {LEAD_STATUS_LABELS[change.status]}</small><p>{change.note || "未填写备注"}</p><time>{stamp(change.createdAt)}</time></li>)}</ol>{!st.detail?.changes.length && <p className={s.help}>尚无保存的跟进；下方草稿不会对外发送。</p>}</div>
              <section className={s.assistant} aria-label="回复辅助"><div className={s.panelHeading}><h3>✦ 回复辅助</h3><span className={s.badge}>后台预设模板 · 非AI生成</span></div><div className={s.templateBar}><label>模板语言<select aria-label="回复模板语言" value={language} disabled={!settings || config.loading} onChange={e => { setLanguageSelection(e.currentTarget.value as BusinessLanguage); setConfirmation(null); }}>{BUSINESS_LANGUAGES.map(value => <option key={value} value={value}>{LANGUAGE_LABELS[value]}</option>)}</select></label><button type="button" disabled={config.loading} onClick={() => void settingsStore.read()}>重读配置</button></div>
                <p className={s.template}>{config.loading ? "正在读取后台模板…" : template || "当前语言没有已配置模板。"}</p><button type="button" className={s.adopt} disabled={!editable || !template || config.loading} onClick={adopt}>{confirmReplacement ? "确认替换当前草稿" : "采用到草稿"}</button>{confirmReplacement && <button type="button" onClick={() => setConfirmation(null)}>保留原草稿</button>}<small className={s.help}>v{settings?.version ?? "—"} · 不自动翻译，不调用模型；采用后仍需保存跟进。</small>
              </section>
              <form className={s.composer} onSubmit={e => { e.preventDefault(); if (!invalidNote) void c.save(); }}><label htmlFor={`${id}-draft`}>沟通草稿 / 跟进备注</label><textarea id={`${id}-draft`} rows={4} maxLength={2000} value={st.editor.note} disabled={!editable} aria-invalid={!!invalidNote} onChange={e => { c.edit("note", e.currentTarget.value); setConfirmation(null); }} placeholder="记录跟进，或采用上方模板后编辑…" />
                <div className={s.composerMeta}><label>跟进状态<select aria-label="保存的跟进状态" value={st.editor.status} disabled={!editable} onChange={e => c.edit("status", e.currentTarget.value)}>{LEAD_STATUSES.map(value => <option key={value} value={value}>{LEAD_STATUS_LABELS[value]}</option>)}</select></label><small>{st.editor.note.length}/2000</small></div>
                {invalidNote && <p className={s.error} role="alert">{invalidNote}</p>}<div className={s.actions}><button type="submit" className={s.primary} disabled={!editable || !st.dirty || st.conflict || !!invalidNote}>{st.pending === "save" ? "正在保存…" : "保存草稿与跟进"}</button><button type="button" disabled={!editable || !st.dirty} onClick={() => c.discard()}>放弃输入</button><button type="button" disabled={pending} onClick={() => void c.reload()}>重读并保留输入</button></div>
                {st.dirty && <p className={s.warning} role="status">有未保存输入，请先保存或明确放弃再切换询盘。</p>}{st.conflict && <p className={s.warning} role="status">版本需确认，输入已保留。请重读服务器版本并核对后保存。</p>}<p className={s.help}>仅保存到企业线索，不会发送到外部平台。{!props.permissions.operate && "当前为只读。"}</p>
              </form>
            </>}
          </>}
        </section>
        <aside className={`${s.card} ${s.profile}`} aria-label="联系人与来源"><h2>客户资料</h2>{external || !lead ? <p className={s.empty}>选择活动询盘后显示有权读取的联系人与来源。</p> : <><span className={`${s.avatar} ${s.profileAvatar}`}>{lead.contactName.slice(0,1)}</span><h3>{lead.contactName}</h3><p>{lead.company || "未填写公司"}</p><span className={s.badge}>{lead.synthetic ? "合成联系人" : "业务联系人"}</span><dl>{[["邮箱",lead.email],["电话",lead.phone || "未填写"],["跟进状态",LEAD_STATUS_LABELS[lead.status]],["留资授权",stamp(lead.consentAt)],["最近更新",stamp(lead.updatedAt)]].map(([label,value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl><section className={s.source}><h3>活动来源</h3><p className={s.help}>{lead.publicationId ? "来自已发布活动" : "活动内手工录入"}，原任务权限仍独立验证。</p>{props.onOpenSource && <button type="button" disabled={pending || st.dirty} onClick={() => props.onOpenSource?.(lead)}>查看来源任务 ↗</button>}<details><summary>来源编号</summary><dl>{[["线索",lead.id],["任务",lead.sourceRecordId],["活动",lead.campaignId],["发布",lead.publicationId]].map(([label,value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl></details></section></>}<div className={s.capabilities}><h3>渠道能力</h3><p>外部收发 · 未接入</p><p>自动翻译 / AI建议 · 未接入</p><p>未读 / 关注 · 未接入</p><p>{props.permissions.export ? "授权导出请使用原活动线索页。" : "当前无导出权限。"}</p></div></aside>
      </div>
    </>}
  </section>;
}
