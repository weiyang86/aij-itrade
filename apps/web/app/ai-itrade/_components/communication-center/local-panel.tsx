"use client";
import { useEffect, useMemo, useRef, useSyncExternalStore, type ReactNode } from "react";
import { useBusinessLocale, useBusinessText } from "../business-locale/context";
import type { BusinessLanguage, ChannelId } from "./contract";
import { CHANNEL_IDS, CHANNEL_LABELS } from "./contract";
import { LOCAL_CHANNEL_FIXTURE } from "./local-fixtures.v1";
import { localMessages } from "./local-messages";
import { createLocalConversationBrowser, filterLocalConversations, localChannelSummary } from "./local-state";
import s from "./styles.module.css";

export type CenterChannel = "inquiry" | ChannelId;
export function LocalChannelTabs({ channel, onSelect, disabled = false }: { channel: CenterChannel; onSelect: (channel: CenterChannel) => void; disabled?: boolean }) {
  const t = useBusinessText(localMessages);
  return <div className={`${s.channels} ${s.localTabs}`} role="group" aria-label={t("沟通渠道")}>
    <button type="button" aria-pressed={channel === "inquiry"} disabled={disabled} onClick={() => onSelect("inquiry")}>{t("活动询盘")}</button>
    {CHANNEL_IDS.map(id => <button type="button" key={id} aria-pressed={channel === id} disabled={disabled} onClick={() => onSelect(id)}><span className={s.channelDot} aria-hidden="true" />{t(CHANNEL_LABELS[id])}</button>)}
  </div>;
}
export function formatLocalTimestamp(value: string, locale: BusinessLanguage): string {
  const locales = { zh: "zh-CN", en: "en-GB", id: "id-ID", th: "th-TH", vi: "vi-VN" };
  return new Intl.DateTimeFormat(locales[locale], { dateStyle: "medium", timeStyle: "short", timeZone: "UTC", calendar: "gregory" }).format(new Date(value));
}
export function LocalConversationWorkspace({ channel, navigation, headingActions }: { channel: ChannelId; navigation: ReactNode; headingActions?: ReactNode }) {
  const browser = useMemo(() => createLocalConversationBrowser(channel), [channel]);
  const state = useSyncExternalStore(browser.subscribe, browser.getSnapshot, browser.getSnapshot);
  useEffect(() => { browser.resume(); return () => browser.dispose(); }, [browser]);
  return <LocalConversationView channel={channel} navigation={navigation} headingActions={headingActions} browser={browser} state={state} />;
}
export function LocalConversationView({ channel, navigation, headingActions, browser, state }: {
  channel: ChannelId; navigation: ReactNode; headingActions?: ReactNode; browser: ReturnType<typeof createLocalConversationBrowser>; state: ReturnType<ReturnType<typeof createLocalConversationBrowser>["getSnapshot"]>;
}) {
  const t = useBusinessText(localMessages), locale = useBusinessLocale();
  const rows = filterLocalConversations(channel, state.query, state.unreviewedOnly), summary = localChannelSummary(channel);
  const selected = rows.find(row => row.id === state.selectedId), heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (selected) heading.current?.focus(); }, [selected]);
  const at = (value: string) => formatLocalTimestamp(value, locale);
  return <div className={s.layout} data-local-transport={LOCAL_CHANNEL_FIXTURE.transport} data-fixture-version={LOCAL_CHANNEL_FIXTURE.version}>
    <section className={`${s.card} ${s.inbox}`} aria-label={t("会话收件箱")}>
      <div className={s.panelHeading}><h2>{t("会话收件箱")}</h2><div className={s.headingActions}>{headingActions}<span className={s.localCount}>{summary.total}</span></div></div>
      {navigation}
      <label className={s.search}><span aria-hidden="true">⌕</span><input type="search" maxLength={120} aria-label={t("搜索联系人、公司、产品或消息")} placeholder={t("搜索联系人、公司、产品或消息")} value={state.query} onChange={event => browser.search(event.currentTarget.value)} /></label>
      <div className={s.localFilters} role="group" aria-label={t("筛选本地会话")}><button type="button" aria-pressed={!state.unreviewedOnly} onClick={() => browser.filter(false)}>{t("全部会话")} <span>{summary.total}</span></button><button type="button" aria-pressed={state.unreviewedOnly} onClick={() => browser.filter(true)}>{t("仅未查看")} <span>{summary.unreviewed}</span></button></div>
      <ul className={`${s.results} ${s.localResults}`}>{rows.map(row => <li key={row.id}><button type="button" aria-pressed={selected?.id === row.id} onClick={() => browser.open(row.id)}>
        <span className={s.avatar}>{row.contact.slice(0, 1)}</span><span className={s.resultBody}><span className={s.resultTitle}><strong>{row.contact}</strong>{row.unreviewed && <small className={s.unreviewed}>{t("未查看")}</small>}</span><span>{row.company}</span><span className={s.productLabel}>{row.product}</span><span className={s.excerpt}>{row.messages[row.messages.length - 1].text}</span><time dateTime={row.messages[row.messages.length - 1].at}>{at(row.messages[row.messages.length - 1].at)} UTC</time></span>
      </button></li>)}</ul>
      {!rows.length && <div className={s.empty} role="status"><p>{t("没有匹配会话，请调整关键词或筛选。")}</p><button type="button" onClick={() => { browser.search(""); browser.filter(false); }}>{t("清空筛选")}</button></div>}
      <p className={s.help}>{t("{value0} 位联系人 · {value1} 条历史消息", { value0: summary.total, value1: summary.messages })}</p><p className={s.localFootnote}>{t("只读本地记录")}</p>
    </section>
    <section className={`${s.card} ${s.thread}`} aria-label={t("本地会话历史")}>
      {selected ? <>
        <div className={s.threadHeading}><span className={s.avatar}>{selected.contact.slice(0, 1)}</span><div><h2 ref={heading} tabIndex={-1}>{selected.contact}</h2><p>{t(CHANNEL_LABELS[channel])} · {selected.company}</p></div><span className={s.localStatus}><i />{t("本地连接正常")}</span></div>
        <div className={s.threadSubject}><strong>{selected.product}</strong><span>{selected.subject}</span></div>
        <div className={`${s.messages} ${s.localMessages}`} key={selected.id}><p className={s.day}>{t("本地历史记录")} · UTC</p><ol className={s.transcript}>{selected.messages.map(message => <li key={message.at} className={message.direction === "outbound" ? s.outboundRow : s.inboundRow}>
          <article className={message.direction === "outbound" ? s.outgoing : s.incoming}><small>{message.direction === "outbound" ? t("业务团队") : t("客户")}</small><p>{message.text}</p><time dateTime={message.at}>{at(message.at)} UTC</time></article>
        </li>)}</ol></div>
        <div className={s.readonlyFooter}><strong>{t("只读会话")}</strong><p>{t("历史消息仅供查阅。活动询盘可继续记录跟进。")}</p></div>
      </> : <div className={s.empty} role="status">{t("选择会话后查看历史消息。")}</div>}
    </section>
    <aside className={`${s.card} ${s.profile}`} aria-label={t("客户资料")}><h2>{t("客户资料")}</h2>
      {selected && <><span className={`${s.avatar} ${s.profileAvatar}`}>{selected.contact.slice(0, 1)}</span><h3>{selected.contact}</h3><p>{selected.company}</p><dl>{[
        [t("业务角色"), t(selected.role)], [t("市场"), selected.market], [t("关注产品"), selected.product], [t("邮箱"), selected.email], [t("本地记录时间"), `${at(selected.messages[selected.messages.length - 1].at)} UTC`],
      ].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl></>}
      <section className={s.source}><h3>{t("记录来源")}</h3><p className={s.help}>{t("本地业务联系人，未关联企业线索。")}</p><p className={s.fixtureVersion}>{LOCAL_CHANNEL_FIXTURE.version}</p><time className={s.help} dateTime={LOCAL_CHANNEL_FIXTURE.snapshotAt}>{at(LOCAL_CHANNEL_FIXTURE.snapshotAt)} UTC</time></section>
      <div className={s.capabilities}><h3>{t("本地浏览 · 只读")}</h3><p>{t("消息发送与平台回执不在本地会话范围。")}</p><p>{t("仅本地记录，不代表平台已读状态")}</p></div>
    </aside>
  </div>;
}
