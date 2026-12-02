"use client";
import { useEffect, useState, useSyncExternalStore } from "react";
import { PageHeading } from "@aij/ui";
import { Alert, Button, Descriptions, Empty, Input, Select, Space, Spin, Switch, Tag } from "antd";
import { BUSINESS_LANGUAGES, CHANNEL_IDS, CHANNEL_LABELS, LANGUAGE_LABELS, parseCommunicationSettings, type BusinessLanguage } from "./contract";
import { createCommunicationAdminStore, type CommunicationAdminApi, type CommunicationAdminStore } from "./state";
import s from "./settings.module.css";
export function CommunicationSettingsPanel(props: { api: CommunicationAdminApi; sessionKey: string; canManage: boolean }) {
  return <Session key={JSON.stringify([props.sessionKey, props.canManage])} {...props} />;
}
function Session(props: { api: CommunicationAdminApi; canManage: boolean }) {
  const [store] = useState(() => createCommunicationAdminStore(props.api, props.canManage));
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  useEffect(() => { store.resume(); void store.read(); return () => store.dispose(); }, [store]);
  return <CommunicationSettingsView state={state} store={store} />;
}
export function CommunicationSettingsView({ state, store }: { state: ReturnType<CommunicationAdminStore["getSnapshot"]>; store: CommunicationAdminStore }) {
  const [language, setLanguage] = useState<BusinessLanguage>("zh");
  const draft = state.draft, snapshot = state.snapshot, busy = state.loading || state.saving;
  const editable = !state.denied && !!snapshot?.canEdit && !busy;
  let valid = true; try { if (draft) parseCommunicationSettings(draft); } catch { valid = false; }
  return <div className={s.root}>
    <PageHeading eyebrow="AI-iTrade · 跨境沟通" title="渠道与回复设置" description="管理门户的三平台展示信息、接入准备和五语回复模板。真实平台连接单独验收。" />
    <Space wrap><Button href="/admin/plugins/ai-itrade/plugin-settings">项目与默认业务语言</Button><Button onClick={() => void store.read()} loading={state.loading} disabled={state.denied || state.saving}>重读并保留输入</Button>{state.dirty && <Tag color="orange">有未保存输入</Tag>}</Space>
    <Alert type="info" showIcon title="当前可用：活动询盘与跟进" description="Telegram、WhatsApp和企业微信尚无双向沟通适配及账号联调。显示配置、预期路径和通知配置均不代表已连接；不会创建Webhook、发送或接收外部消息。" />
    {state.error && <Alert role="alert" type="error" showIcon title={state.error} />}{state.notice && <div role="status"><Alert type="success" title={state.notice} /></div>}
    {state.loading && !snapshot && <div role="status"><Spin size="small" /> 正在读取沟通设置…</div>}
    {!snapshot && !state.loading && <Empty description={state.denied ? "当前无配置管理权限" : "配置尚未加载"} />}
    {snapshot && draft && <>
      <section className={`admin-table-panel ${s.panel}`} aria-label="沟通配置保存状态"><Descriptions column={1} size="small" items={[
        { key: "version", label: "来源 / 版本", children: `${snapshot.source === "default" ? "项目默认" : "已保存配置"} · v${snapshot.version}` },
        { key: "updated", label: "最近保存", children: snapshot.updatedAt ? new Date(snapshot.updatedAt).toLocaleString("zh-CN", { hour12: false }) : "尚未保存" },
        { key: "audit", label: "原配置审计编号", children: <span className={s.wrap}>{snapshot.auditLogId ?? "无配置变更"}</span> },
      ]} /></section>
      <section aria-label="三方渠道配置"><h2>三方渠道配置</h2><div className={s.channels}>{CHANNEL_IDS.map(id => {
        const ch = draft.channels[id]; return <article className={`admin-table-panel ${s.panel}`} key={id} aria-label={`${CHANNEL_LABELS[id]}配置`}>
          <div className={s.heading}><h3>{CHANNEL_LABELS[id]}</h3><Tag color="orange">正式联调待接入</Tag></div>
          <label className={s.field}><span>账号展示标识（客户端可见，不填密钥）</span><Input value={ch.accountLabel} maxLength={64} disabled={!editable} onChange={e => store.edit({ ...draft, channels: { ...draft.channels, [id]: { ...ch, accountLabel: e.target.value } } })} /></label>
          <label className={s.field}><span>预期 Webhook 站内路径</span><Input value={ch.callbackPath} maxLength={150} disabled={!editable} onChange={e => store.edit({ ...draft, channels: { ...draft.channels, [id]: { ...ch, callbackPath: e.target.value } } })} /></label>
          <p className={s.help}>只保存接入准备信息，路径尚未注册为收件接口。</p><div className={s.switch}><span>在门户展示此渠道</span><Switch aria-label={`展示${CHANNEL_LABELS[id]}`} checked={ch.displayEnabled} disabled={!editable} onChange={displayEnabled => store.edit({ ...draft, channels: { ...draft.channels, [id]: { ...ch, displayEnabled } } })} /></div>
          <p className={s.help}>入口显示与实际连接分开；发送始终关闭。</p>
        </article>;
      })}</div></section>
      <section className={`admin-table-panel ${s.panel}`} aria-label="回复语言与模板"><h2>回复语言与模板</h2>
        <label className={s.field}><span>默认回复选语</span><Select value={draft.replyMode} disabled={!editable} options={[{ value: "project-default", label: "跟随原项目默认业务语言" }, { value: "personal-default", label: "优先原个人默认业务语言" }]} onChange={replyMode => store.edit({ ...draft, replyMode })} /></label>
        <p className={s.help}>复用原项目和个人默认值。业务人员可在当前询盘中选择模板语言，不改写历史。</p>
        <label className={s.field}><span>编辑模板语言</span><Select value={language} options={BUSINESS_LANGUAGES.map(value => ({ value, label: LANGUAGE_LABELS[value] }))} onChange={setLanguage} /></label>
        <label className={s.field}><span>{LANGUAGE_LABELS[language]}预设回复（非模型生成）</span><Input.TextArea value={draft.templates[language]} rows={5} maxLength={1000} disabled={!editable} onChange={e => store.edit({ ...draft, templates: { ...draft.templates, [language]: e.target.value } })} /></label>
        <p className={s.help}>{draft.templates[language].length} / 1000 字。留空表示该语言未配置；采用模板仅载入原跟进草稿，保存和外发分开。</p>
      </section>
      {state.conflict && <section className={`admin-table-panel ${s.panel}`} aria-label="沟通配置冲突核对"><h2>核对最新保存值</h2><p>服务器版本：v{snapshot.version}。先重读，再明确核对后继续。</p><p>保存中的回复策略：{snapshot.settings.replyMode}；{CHANNEL_IDS.map(id => `${CHANNEL_LABELS[id]}：${snapshot.settings.channels[id].displayEnabled ? "显示" : "隐藏"}`).join(" / ")}</p>
        <Button disabled={!editable || !state.latestLoaded} onClick={store.acceptLatest}>已核对，保留输入继续编辑</Button></section>}
      <Space wrap><Button type="primary" loading={state.saving} disabled={!editable || !valid || state.conflict || !state.dirty} onClick={() => void store.save()}>保存沟通配置</Button><Button disabled={!editable || !state.dirty || state.conflict && !state.latestLoaded} onClick={store.restore}>恢复已读取保存值</Button>{!valid && <Tag color="error">检查路径、标识及模板格式</Tag>}</Space>
      <section className={`admin-table-panel ${s.panel}`} aria-label="收发与回调日志"><h2>收发与回调日志</h2><Empty description="尚无真实外部渠道事件" /><p className={s.help}>保存配置不会产生入站、发送或回调记录。当前不提供模拟发送冒充真实联调；原配置审计编号可在上方查验。</p></section>
    </>}
  </div>;
}
