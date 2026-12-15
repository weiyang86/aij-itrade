"use client";
import { useEffect, useMemo, useSyncExternalStore } from "react";
import {
  CHANNEL_IDS, CHANNEL_LABELS, CONNECTION_STATUS_LABELS, type ChannelId, type ConnectionStatus,
} from "./contract";
import type { ChannelConnectionsApi } from "./api";
import { createChannelConnectionsStore, type ChannelConnectionsStore } from "./state";
import s from "./styles.module.css";

export type ChannelConnectionsPanelProps = {
  api: ChannelConnectionsApi;
  enterpriseId: string;
  sessionKey: string;
  canOperate: boolean;
  /** Hide outer chrome when the panel is hosted inside a dialog. */
  embedded?: boolean;
};

const SECRET_LABELS: Record<ChannelId, Record<string, string>> = {
  telegram: { botToken: "Bot Token" },
  whatsapp: { accessToken: "访问令牌", webhookVerifyToken: "Webhook 校验令牌" },
  wecom: { appSecret: "应用 Secret", callbackToken: "回调 Token", encodingAesKey: "EncodingAESKey" },
};

const PUBLIC_LABELS: Record<ChannelId, Record<string, string>> = {
  telegram: { callbackUrl: "企业回调地址（HTTPS）" },
  whatsapp: { phoneNumberId: "Meta 电话号码 ID" },
  wecom: { corpId: "企业 ID", agentId: "应用 ID" },
};

function statusClass(status: ConnectionStatus) {
  if (status === "saved") return s.badgeSaved;
  if (status === "connected") return s.badgeConnected;
  return s.badge;
}

export function ChannelConnectionsPanel(props: ChannelConnectionsPanelProps) {
  return <Session key={JSON.stringify([props.sessionKey, props.enterpriseId, props.canOperate])} {...props} />;
}

function Session(props: ChannelConnectionsPanelProps) {
  const store = useMemo(
    () => createChannelConnectionsStore(props.api, props.enterpriseId, props.canOperate),
    [props.api, props.enterpriseId, props.canOperate],
  );
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  useEffect(() => { store.resume(); void store.read(); return () => store.dispose(); }, [store]);
  return <ChannelConnectionsView state={state} store={store} canOperate={props.canOperate} embedded={props.embedded === true} />;
}

export function ChannelConnectionsView({
  state, store, canOperate, embedded = false,
}: {
  state: ReturnType<ChannelConnectionsStore["getSnapshot"]>;
  store: ChannelConnectionsStore;
  canOperate: boolean;
  embedded?: boolean;
}) {
  const busy = state.loading || !!state.saving;
  return <section className={`${s.root}${embedded ? ` ${s.embedded}` : ""}`} aria-label="渠道对接配置">
    <header className={s.header}>
      <div>
        {!embedded && <h2>渠道对接</h2>}
        <p>为本企业单独配置 Telegram、WhatsApp、企业微信凭证。密钥只保存不回显；留空表示保留已保存密钥。保存不等于已连接。</p>
      </div>
      <div className={s.actions}>
        <button type="button" disabled={busy || state.denied} onClick={() => void store.read()}>重读</button>
      </div>
    </header>
    {state.error && <div className={s.error} role="alert">{state.error}</div>}
    {state.notice && <div className={s.notice} role="status">{state.notice}</div>}
    {state.loading && !state.value && <div className={s.empty} role="status">正在读取渠道对接…</div>}
    {state.denied && <div className={s.empty} role="status">当前访问资格不可用。</div>}
    {state.value && <div className={s.body}><div className={s.grid}>
      {CHANNEL_IDS.map(channel => {
        const view = state.value!.channels.find(item => item.id === channel)!;
        const draft = state.draft[channel];
        const editable = canOperate && !state.denied && !busy;
        return <article className={s.card} key={channel} aria-label={`${CHANNEL_LABELS[channel]}对接`}>
          <div className={s.cardHeading}>
            <h3>{CHANNEL_LABELS[channel]}</h3>
            <span className={statusClass(view.status)}>{CONNECTION_STATUS_LABELS[view.status]}</span>
          </div>
          <p className={s.help}>
            {view.status === "connected" ? "平台校验已通过。" : view.status === "saved" ? "凭证已保存，尚未完成真实平台校验。" : "尚未完成必填配置。"}
            {" "}不会因保存而显示已连接或假装外发。
          </p>
          {Object.entries(PUBLIC_LABELS[channel]).map(([field, label]) => (
            <label className={s.field} key={field}>
              <span>{label}</span>
              <input
                value={(draft.public as Record<string, string>)[field] ?? ""}
                disabled={!editable}
                maxLength={field === "callbackUrl" ? 500 : 64}
                autoComplete="off"
                onChange={e => store.editPublic(channel, { ...draft.public, [field]: e.currentTarget.value })}
              />
            </label>
          ))}
          {Object.entries(SECRET_LABELS[channel]).map(([field, label]) => {
            const present = (view.secrets as Record<string, boolean>)[field] === true;
            const clearing = draft.clear[field] === true;
            return <label className={s.field} key={field}>
              <span>{label}</span>
              <input
                type="password"
                value={clearing ? "" : draft.secrets[field] ?? ""}
                disabled={!editable || clearing}
                maxLength={4096}
                autoComplete="new-password"
                placeholder={clearing ? "将清除已保存密钥" : present ? "已保存（留空保留）" : "未保存"}
                onChange={e => store.editSecret(channel, field, e.currentTarget.value)}
              />
              <span className={s.secretMeta}>
                <span>{clearing ? "已标记清除" : present ? "已保存密钥" : "尚未保存"}</span>
                {editable && present && <button type="button" onClick={() => store.markClear(channel, field, !clearing)}>
                  {clearing ? "取消清除" : "清除已保存密钥"}
                </button>}
              </span>
            </label>;
          })}
          <div className={s.actions}>
            <button type="button" className={s.primary} disabled={!editable || !state.dirty[channel] || state.saving === channel}
              onClick={() => void store.save(channel)}>
              {state.saving === channel ? "正在保存…" : "保存此渠道"}
            </button>
            <button type="button" disabled={!editable || !state.dirty[channel]} onClick={() => store.restore(channel)}>恢复</button>
          </div>
        </article>;
      })}
    </div></div>}
  </section>;
}
