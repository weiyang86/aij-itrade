"use client";
import { useBusinessText } from "../business-locale/context";
import { localMessages as messages } from "./local-messages";
import { localizeMessage } from "../business-overview/ui-text";

import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { CrossBorderCommunicationProps } from "../cross-border-communication/panel";
import { createCommunicationController, filterLoadedLeads, noteInputError, type CommunicationController } from "../cross-border-communication/state";
import type { LeadState } from "../leads/state";
import { LEAD_STATUSES, LEAD_STATUS_LABELS, type LeadStatus } from "../leads/types";
import { BUSINESS_LANGUAGES, LANGUAGE_LABELS, type BusinessLanguage, type ChannelId } from "./contract";
import { createCommunicationSettingsStore, replyLanguage, type CommunicationSettingsStore } from "./state";
import type { CommunicationSettingsApi } from "./api";
import { LocalChannelTabs, LocalConversationWorkspace } from "./local-panel";
import { canBrowseLocalChannels, localChannelsRequested, localChannelSummary } from "./local-state";
import { ChannelConnectionsPanel } from "../channel-connections/panel";
import type { ChannelConnectionsApi } from "../channel-connections/api";
import s from "./styles.module.css";
export type CommunicationCenterProps = CrossBorderCommunicationProps & {
  settingsApi: CommunicationSettingsApi;
  channelConnectionsApi?: ChannelConnectionsApi;
  defaultBusinessLanguage?: BusinessLanguage;
  localChannels?: boolean;
};
const stamp = (value: string | null) => value ? new Date(value).toLocaleString("zh-CN", { hour12: false }) : "未记录";
export function CommunicationCenter(props: CommunicationCenterProps) {
  const t = useBusinessText(messages);
  if (!props.enterprise || !props.sessionKey) return <section className={s.root}><h1>{t("跨境沟通")}</h1><p>{t("请选择已授权企业。")}</p></section>;
  return <Session key={JSON.stringify([props.sessionKey, props.enterprise.id, props.permissions, props.localChannels === true, props.enterprise.synthetic === true])} {...props} enterprise={props.enterprise} />;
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
  const t = useBusinessText(messages);
  const [query, setQuery] = useState(""); const [channel, setChannel] = useState<"inquiry" | ChannelId>(() => localChannelsRequested(props) ? "telegram" : "inquiry");
  const [languageSelection, setLanguageSelection] = useState<BusinessLanguage | null>(null), [confirmation, setConfirmation] = useState<string | null>(null);
  const [connectionsOpen, setConnectionsOpen] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null), id = useId();
  const denied = config.denied || !props.permissions.view || !props.enterprise || !props.sessionKey, lead = denied ? undefined : st.detail?.lead;
  const canConfigureChannels = !denied && !!props.channelConnectionsApi && !!props.enterprise && !!props.sessionKey;
  const localRequested = localChannelsRequested(props);
  const local = canBrowseLocalChannels(props, { leadLoaded: st.loaded, configurationReady: !!config.value, denied });
  const waitingLocal = localRequested && !local && !denied && channel !== "inquiry";
  const pending = !!st.pending, editable = !!lead && props.permissions.operate && !pending;
  const rows = denied ? [] : filterLoadedLeads(st.page, query), invalidNote = noteInputError(st.editor.note);
  const settings = config.value, language = languageSelection ?? (settings ? replyLanguage(settings, props.defaultBusinessLanguage) : "zh");
  const template = settings?.templates[language] ?? "", external = channel !== "inquiry", selectedChannel = settings?.channels.find(item => item.id === channel);
  const visibleExternal = !!selectedChannel?.displayEnabled;
  const localSummary = localChannelSummary();
  const stats = local && external ? [[t("本地联系人"), localSummary.total, t("三个渠道的固定历史记录")], [t("未查看会话"), localSummary.unreviewed, t("仅本地记录，不代表平台已读状态")], [t("历史消息"), localSummary.messages, t("本地历史记录 · 不调用外部平台")]] : [[t("当前状态范围"), denied || !st.loaded ? "—" : st.page.total, t("服务器按当前授权范围返回")], [t("本页询盘"), denied || !st.loaded ? "—" : st.page.items.length, t("当前页真实载入记录")], [t("本页匹配"), denied || !st.loaded ? "—" : rows.length, t("仅当前页关键词筛选")]];
  const localNavigation = <LocalChannelTabs channel={channel} disabled={pending || st.dirty} onSelect={setChannel} />;
  const replacementKey = JSON.stringify([lead?.id, lead?.revision, language, template, st.editor.note]);
  const confirmReplacement = confirmation === replacementKey;
  useEffect(() => { if (lead?.id) heading.current?.focus(); }, [lead?.id]);
  useEffect(() => { if (!st.dirty) return; const guard = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; }; window.addEventListener("beforeunload", guard); return () => window.removeEventListener("beforeunload", guard); }, [st.dirty]);
  const adopt = () => { if (!editable || !template || config.loading || denied) return; if (st.editor.note && st.editor.note !== template && !confirmReplacement) { setConfirmation(replacementKey); return; } c.edit("note", template); setConfirmation(null); };
  return <section className={s.root} aria-label={t("跨境沟通工作台")} data-communication-view="center" aria-busy={pending || waitingLocal}>
    <header className={s.hero}><div><p className={s.eyebrow}>COMMUNICATION CENTER</p><h1>{t("跨境沟通")}</h1><p>{t("{value0} · 多语言回复辅助与客户跟进", { value0: props.enterprise?.name ?? "" })}</p></div><span className={local || !localRequested ? s.connection : s.badge}>{local || !localRequested ? <i /> : null}{t(localRequested ? (local ? "本地连接正常" : "正在核验会话访问权限…") : " 活动询盘可用 · 外部渠道需企业自行对接")}</span></header>
    <div className={s.stats} aria-label={t(local && external ? "本地会话统计" : "真实询盘范围统计")}>{stats.map(([label,value,help], index) => <div className={s.stat} key={index}><span className={s.statIcon}>{["↗","▤","⌕"][index]}</span><div><span>{label}</span><small>{help}</small></div><strong>{value}</strong></div>)}</div>
    {(localizeMessage(t, st.error) || localizeMessage(t, config.error)) && <div className={s.error} role="alert">{localizeMessage(t, st.error) || localizeMessage(t, config.error)}</div>}{localizeMessage(t, st.notice) && <div className={s.notice} role="status">{localizeMessage(t, st.notice)}</div>}
    {denied ? <div className={s.empty} role="status">{t("当前访问资格不可用，请重新选择授权企业。")}</div> : <>
      {waitingLocal ? <div className={s.empty} role="status"><p>{t("正在核验会话访问权限…")}</p><div className={s.recoveryActions}><button type="button" disabled={pending || config.loading || st.dirty} onClick={() => { void c.list(); void settingsStore.read(); }}>{t("刷新")}</button><button type="button" disabled={pending || st.dirty} onClick={() => setChannel("inquiry")}>{t("返回活动询盘")}</button></div></div> : local && external ? <LocalConversationWorkspace key={channel} channel={channel} navigation={localNavigation} headingActions={canConfigureChannels ? <button type="button" disabled={pending || st.dirty} onClick={() => setConnectionsOpen(true)}>{t("配置")}</button> : null} /> : <div className={s.layout}>
        <section className={`${s.card} ${s.inbox}`} aria-label={t("询盘收件箱")}><div className={s.panelHeading}><h2>{t("询盘收件箱")}</h2><div className={s.headingActions}>{canConfigureChannels && <button type="button" disabled={pending || st.dirty} onClick={() => setConnectionsOpen(true)}>{t("配置")}</button>}<button type="button" disabled={pending || st.dirty} onClick={() => void c.list()}>{t("刷新")}</button></div></div>
          <label className={s.search}><span aria-hidden="true">⌕</span><input type="search" aria-label={t("筛选本页询盘")} maxLength={120} placeholder={t("搜索本页联系人、公司或询盘")} value={query} onChange={e => setQuery(e.currentTarget.value)} /></label>
          {local ? localNavigation : <div className={s.channels} role="group" aria-label={t("沟通渠道")}><button type="button" aria-pressed={!external} disabled={pending || st.dirty} onClick={() => setChannel("inquiry")}>{t("活动询盘")}</button>{settings?.channels.filter(item => item.displayEnabled).map(item => <button type="button" key={item.id} aria-pressed={channel === item.id} disabled={pending || st.dirty} onClick={() => setChannel(item.id)}>{t(item.label)}</button>)}</div>}
          <label className={s.filter}>{t("跟进状态")}<select value={st.filter} disabled={pending || st.dirty} onChange={e => void c.list(1, e.currentTarget.value as LeadStatus | "")}><option value="">{t("全部状态")}</option>{LEAD_STATUSES.map(value => <option key={value} value={value}>{t(LEAD_STATUS_LABELS[value])}</option>)}</select></label>
          {external ? <div className={s.empty}>{t("此渠道尚无真实消息；请选择活动询盘处理现有线索。")}</div> : <>
            {!st.loaded && <div className={s.empty} role="status">{st.pending === "list" ? t("正在读取询盘…") : t("尚未读取列表，请刷新重试。")}</div>}
            {st.loaded && !rows.length && <div className={s.empty} role="status">{st.page.items.length ? t("本页没有匹配项，可清空搜索或翻页。") : t("当前状态暂无线索。发布活动收到访客询盘后会显示在这里。")}</div>}
            <ul className={s.results}>{rows.map(item => <li key={item.id}><button type="button" aria-pressed={lead?.id === item.id} disabled={pending || st.dirty} onClick={() => void c.open(item.id)}><span className={s.avatar}>{item.contactName.slice(0,1)}</span><span className={s.resultBody}><span className={s.resultTitle}><strong>{item.contactName}</strong><small>{t(LEAD_STATUS_LABELS[item.status])}</small></span><span>{item.company || t("未填写公司")}</span><span className={s.excerpt}>{item.message || t("未填写询盘内容")}</span><small>{t(stamp(item.createdAt))} · {t("业务")}</small></span></button></li>)}</ul>
            <nav className={s.pager} aria-label={t("询盘分页")}><button type="button" disabled={!st.loaded || pending || st.dirty || st.page.page <= 1} onClick={() => void c.list(st.page.page-1)}>{t("上一页")}</button><span>{st.page.page} / {Math.max(1,Math.ceil(st.page.total/st.page.pageSize))}</span><button type="button" disabled={!st.loaded || pending || st.dirty || st.page.page*st.page.pageSize >= st.page.total} onClick={() => void c.list(st.page.page+1)}>{t("下一页")}</button></nav>
          </>}<p className={s.help}>{t(local ? "仅当前页关键词筛选" : "关键词仅筛选已加载页；未读、关注与外部会话统计尚未接入。")}</p>
        </section>
        <section className={`${s.card} ${s.thread}`} aria-label={t("询盘与回复工作区")}>
          {external ? <div className={s.external}><span className={s.largeIcon}>↗</span><h2>{visibleExternal ? selectedChannel?.label : t("所选渠道已隐藏")}</h2><span className={s.badge}>{t("收发未接入")}</span>{visibleExternal && selectedChannel?.accountLabel && <p>{selectedChannel.accountLabel}</p>}<p>{t("凭证可在收件箱「配置」中为企业自行配置；真实收发适配尚未接入，保存配置不会建立连接或外发。")}</p><button type="button" onClick={() => setChannel("inquiry")}>{t("返回活动询盘")}</button></div> : <>
            <div className={s.threadHeading}><span className={s.avatar}>{lead?.contactName.slice(0,1) ?? "◎"}</span><div><h2 ref={heading} tabIndex={-1}>{lead?.contactName ?? t("选择一条询盘")}</h2><p>{lead?.company || t("活动访客询盘")}</p></div>{lead && <span className={s.badge}>{t(LEAD_STATUS_LABELS[lead.status])} · v{lead.revision}</span>}</div>
            {!lead ? <div className={s.empty} role="status">{st.pending === "detail" ? t("正在读取询盘…") : t("选择左侧真实询盘，查看内容和记录跟进。")}</div> : <>
              <div className={s.messages}><div className={s.day}>{t("原始询盘 · {value0}", { value0: t(stamp(lead.createdAt)) })}</div><article className={s.incoming} aria-label={t("原始访客询盘")}><small>{t("访客 · {value0}", { value0: t("业务资料") })}</small><p>{lead.message || t("访客未填写询盘内容。")}</p></article>
                <p className={s.day}>{t("原跟进历史 · 最近 {value0} 条", { value0: st.detail?.changes.length ?? 0 })}</p><ol className={s.timeline}>{st.detail?.changes.map(change => <li key={change.revision}><small>{t("已保存跟进 · v{value0} · {value1}", { value0: change.revision, value1: t(LEAD_STATUS_LABELS[change.status]) })}</small><p>{change.note || t("未填写备注")}</p><time>{t(stamp(change.createdAt))}</time></li>)}</ol>{!st.detail?.changes.length && <p className={s.help}>{t("尚无保存的跟进；下方草稿不会对外发送。")}</p>}</div>
              <section className={s.assistant} aria-label={t("回复辅助")}><div className={s.panelHeading}><h3>{t("✦ 回复辅助")}</h3><span className={s.badge}>{t("后台预设模板 · 非AI生成")}</span></div><div className={s.templateBar}><label>{t("模板语言")}<select aria-label={t("回复模板语言")} value={language} disabled={!settings || config.loading} onChange={e => { setLanguageSelection(e.currentTarget.value as BusinessLanguage); setConfirmation(null); }}>{BUSINESS_LANGUAGES.map(value => <option key={value} value={value}>{t(LANGUAGE_LABELS[value])}</option>)}</select></label><button type="button" disabled={config.loading} onClick={() => void settingsStore.read()}>{t("重读配置")}</button></div>
                <p className={s.template}>{config.loading ? t("正在读取后台模板…") : template || t("当前语言没有已配置模板。")}</p><button type="button" className={s.adopt} disabled={!editable || !template || config.loading} onClick={adopt}>{confirmReplacement ? t("确认替换当前草稿") : t("采用到草稿")}</button>{confirmReplacement && <button type="button" onClick={() => setConfirmation(null)}>{t("保留原草稿")}</button>}<small className={s.help}>{t("v{value0} · 不自动翻译，不调用模型；采用后仍需保存跟进。", { value0: settings?.version ?? "—" })}</small>
              </section>
              <form className={s.composer} onSubmit={e => { e.preventDefault(); if (!invalidNote) void c.save(); }}><label htmlFor={`${id}-draft`}>{t("沟通草稿 / 跟进备注")}</label><textarea id={`${id}-draft`} rows={4} maxLength={2000} value={st.editor.note} disabled={!editable} aria-invalid={!!invalidNote} onChange={e => { c.edit("note", e.currentTarget.value); setConfirmation(null); }} placeholder={t("记录跟进，或采用上方模板后编辑…")} />
                <div className={s.composerMeta}><label>{t("跟进状态")}<select aria-label={t("保存的跟进状态")} value={st.editor.status} disabled={!editable} onChange={e => c.edit("status", e.currentTarget.value)}>{LEAD_STATUSES.map(value => <option key={value} value={value}>{t(LEAD_STATUS_LABELS[value])}</option>)}</select></label><small>{st.editor.note.length}/2000</small></div>
                {invalidNote && <p className={s.error} role="alert">{localizeMessage(t, invalidNote)}</p>}<div className={s.actions}><button type="submit" className={s.primary} disabled={!editable || !st.dirty || st.conflict || !!invalidNote}>{st.pending === "save" ? t("正在保存…") : t("保存草稿与跟进")}</button><button type="button" disabled={!editable || !st.dirty} onClick={() => c.discard()}>{t("放弃输入")}</button><button type="button" disabled={pending} onClick={() => void c.reload()}>{t("重读并保留输入")}</button></div>
                {st.dirty && <p className={s.warning} role="status">{t("有未保存输入，请先保存或明确放弃再切换询盘。")}</p>}{st.conflict && <p className={s.warning} role="status">{t("版本需确认，输入已保留。请重读服务器版本并核对后保存。")}</p>}<p className={s.help}>{t("仅保存到企业线索，不会发送到外部平台。{value0}", { value0: !props.permissions.operate ? t("当前为只读。") : "" })}</p>
              </form>
            </>}
          </>}
        </section>
        <aside className={`${s.card} ${s.profile}`} aria-label={t("联系人与来源")}><h2>{t("客户资料")}</h2>{external || !lead ? <p className={s.empty}>{t("选择活动询盘后显示有权读取的联系人与来源。")}</p> : <><span className={`${s.avatar} ${s.profileAvatar}`}>{lead.contactName.slice(0,1)}</span><h3>{lead.contactName}</h3><p>{lead.company || t("未填写公司")}</p><span className={s.badge}>{t("业务联系人")}</span><dl>{[[t("邮箱"),lead.email],[t("电话"),lead.phone || t("未填写")],[t("跟进状态"),t(LEAD_STATUS_LABELS[lead.status])],[t("留资授权"),t(stamp(lead.consentAt))],[t("最近更新"),t(stamp(lead.updatedAt))]].map(([label, value], fieldIndex) => <div key={fieldIndex}><dt>{label}</dt><dd>{value}</dd></div>)}</dl><section className={s.source}><h3>{t("活动来源")}</h3><p className={s.help}>{t("{value0}，原任务权限仍独立验证。", { value0: lead.publicationId ? t("来自已发布活动") : t("活动内手工录入") })}</p>{props.onOpenSource && <button type="button" disabled={pending || st.dirty} onClick={() => props.onOpenSource?.(lead)}>{t("查看来源任务 ↗")}</button>}<details><summary>{t("来源编号")}</summary><dl>{[[t("线索"),lead.id],[t("任务"),lead.sourceRecordId],[t("活动"),lead.campaignId],[t("发布"),lead.publicationId]].map(([label, value], fieldIndex) => <div key={fieldIndex}><dt>{label}</dt><dd>{value}</dd></div>)}</dl></details></section></>}<div className={s.capabilities}><h3>{t("渠道能力")}</h3>{local ? <><p>{t("本地浏览 · 只读")}</p><p>{t("消息发送与平台回执不在本地会话范围。")}</p></> : <><p>{t("外部收发 · 未接入")}</p><p>{t("自动翻译 / AI建议 · 未接入")}</p><p>{t("未读 / 关注 · 未接入")}</p></>}<p>{props.permissions.export ? t("授权导出请使用原活动线索页。") : t("当前无导出权限。")}</p></div></aside>
      </div>}
      {connectionsOpen && canConfigureChannels && props.channelConnectionsApi && props.enterprise && props.sessionKey && <ChannelConnectionsDialog
        api={props.channelConnectionsApi}
        enterpriseId={props.enterprise.id}
        sessionKey={props.sessionKey}
        canOperate={!!props.permissions.operate}
        onClose={() => setConnectionsOpen(false)}
      />}
    </>}
  </section>;
}

function ChannelConnectionsDialog(props: {
  api: ChannelConnectionsApi;
  enterpriseId: string;
  sessionKey: string;
  canOperate: boolean;
  onClose: () => void;
}) {
  const t = useBusinessText(messages);
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    const trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialog?.showModal();
    return () => {
      if (dialog?.open) dialog.close();
      if (trigger?.isConnected) trigger.focus();
    };
  }, []);
  return <dialog ref={ref} className={s.dialog} aria-labelledby={titleId} onCancel={event => { event.preventDefault(); props.onClose(); }}>
    <header className={s.dialogHeading}>
      <h2 id={titleId}>{t("渠道对接")}</h2>
      <button type="button" onClick={props.onClose}>{t("关闭")}</button>
    </header>
    <div className={s.dialogBody}>
      <ChannelConnectionsPanel api={props.api} enterpriseId={props.enterpriseId} sessionKey={props.sessionKey} canOperate={props.canOperate} embedded />
    </div>
  </dialog>;
}
