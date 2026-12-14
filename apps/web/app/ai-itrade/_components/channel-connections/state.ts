import {
  CHANNEL_IDS, emptyPresence, emptyPublic, parseEnterpriseChannelConnections, parseSaveChannelConnection,
  type ChannelId, type EnterpriseChannelConnections,
} from "./contract";
import type { ChannelConnectionsApi } from "./api";

export type ChannelDraftItem = {
  public: Record<string, string>;
  secrets: Record<string, string>;
  clear: Record<string, boolean>;
  expectedVersion: number;
};

export type ChannelDraft = Record<ChannelId, ChannelDraftItem>;

function blankDraft(snapshot: EnterpriseChannelConnections | null): ChannelDraft {
  const draft = {} as ChannelDraft;
  for (const id of CHANNEL_IDS) {
    const channel = snapshot?.channels.find(item => item.id === id);
    const presence = (channel?.secrets ?? emptyPresence(id)) as Record<string, boolean>;
    const secrets: Record<string, string> = {};
    const clear: Record<string, boolean> = {};
    for (const key of Object.keys(presence)) {
      secrets[key] = "";
      clear[key] = false;
    }
    draft[id] = {
      public: { ...(channel?.public ?? emptyPublic(id)) } as Record<string, string>,
      secrets,
      clear,
      expectedVersion: channel?.version ?? 0,
    };
  }
  return draft;
}

export function createChannelConnectionsStore(api: ChannelConnectionsApi, enterpriseId: string, canOperate: boolean) {
  let state = {
    value: null as EnterpriseChannelConnections | null,
    draft: blankDraft(null),
    loading: false,
    saving: null as ChannelId | null,
    error: "",
    notice: "",
    denied: false,
    dirty: {} as Partial<Record<ChannelId, boolean>>,
  };
  let alive = true, sequence = 0, abort: AbortController | null = null;
  const listeners = new Set<() => void>();
  const publish = (patch: Partial<typeof state>) => {
    if (!alive) return;
    state = { ...state, ...patch };
    for (const listener of listeners) listener();
  };

  return {
    getSnapshot: () => state,
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    resume() { alive = true; },
    canOperate,
    async read() {
      if (!alive || state.denied) return;
      abort?.abort(); abort = new AbortController();
      const turn = ++sequence;
      publish({ loading: true, error: "", notice: "" });
      try {
        const value = parseEnterpriseChannelConnections(await api.read(enterpriseId, abort.signal));
        if (alive && turn === sequence) publish({ value, draft: blankDraft(value), dirty: {}, loading: false });
      } catch (error) {
        if (!alive || turn !== sequence) return;
        const denied = !!error && typeof error === "object" && "status" in error && [401, 403].includes(Number(error.status));
        publish({
          value: null, denied, loading: false,
          error: denied ? "渠道对接访问资格已失效，请重新选择授权企业。" : "渠道对接配置未能读取，请重试。",
        });
      }
    },
    editPublic(channel: ChannelId, publicConfig: Record<string, string>) {
      if (!canOperate || state.denied || state.saving) return;
      publish({
        draft: { ...state.draft, [channel]: { ...state.draft[channel], public: publicConfig } },
        dirty: { ...state.dirty, [channel]: true },
        notice: "", error: "",
      });
    },
    editSecret(channel: ChannelId, field: string, value: string) {
      if (!canOperate || state.denied || state.saving) return;
      const current = state.draft[channel];
      publish({
        draft: {
          ...state.draft,
          [channel]: {
            ...current,
            secrets: { ...current.secrets, [field]: value },
            clear: { ...current.clear, [field]: false },
          },
        },
        dirty: { ...state.dirty, [channel]: true },
        notice: "", error: "",
      });
    },
    markClear(channel: ChannelId, field: string, clear: boolean) {
      if (!canOperate || state.denied || state.saving) return;
      const current = state.draft[channel];
      publish({
        draft: {
          ...state.draft,
          [channel]: {
            ...current,
            secrets: { ...current.secrets, [field]: clear ? "" : current.secrets[field] },
            clear: { ...current.clear, [field]: clear },
          },
        },
        dirty: { ...state.dirty, [channel]: true },
        notice: "", error: "",
      });
    },
    async save(channel: ChannelId) {
      if (!alive || !canOperate || state.denied || state.saving || !state.dirty[channel]) return;
      const draft = state.draft[channel];
      const secrets: Record<string, string | null> = {};
      for (const field of Object.keys(draft.secrets)) {
        if (draft.clear[field]) secrets[field] = null;
        else if (draft.secrets[field]) secrets[field] = draft.secrets[field];
      }
      let body;
      try {
        body = parseSaveChannelConnection({
          enterpriseId, channel, expectedVersion: draft.expectedVersion,
          public: draft.public, secrets,
        });
      } catch {
        publish({ error: "请检查渠道字段格式后再保存。" });
        return;
      }
      const turn = ++sequence;
      publish({ saving: channel, error: "", notice: "" });
      try {
        const value = await api.save(body);
        if (!alive || turn !== sequence) return;
        publish({
          value, draft: blankDraft(value), dirty: {}, saving: null,
          notice: `${channel === "wecom" ? "企业微信" : channel === "whatsapp" ? "WhatsApp" : "Telegram"}对接已保存。保存不等于已连接。`,
        });
      } catch (error) {
        if (!alive || turn !== sequence) return;
        const denied = !!error && typeof error === "object" && "status" in error && [401, 403].includes(Number(error.status));
        const conflict = !!error && typeof error === "object" && "status" in error && Number(error.status) === 409;
        publish({
          saving: null, denied,
          error: denied ? "渠道对接访问资格已失效，请重新选择授权企业。"
            : conflict ? "配置版本已变化，请重读后再保存。"
              : "渠道对接未能保存，请重试。",
        });
        if (conflict) void this.read();
      }
    },
    restore(channel: ChannelId) {
      if (!canOperate || state.saving) return;
      const next = blankDraft(state.value);
      publish({
        draft: { ...state.draft, [channel]: next[channel] },
        dirty: { ...state.dirty, [channel]: false },
        error: "", notice: "",
      });
    },
    dispose() { alive = false; sequence++; abort?.abort(); listeners.clear(); },
  };
}

export type ChannelConnectionsStore = ReturnType<typeof createChannelConnectionsStore>;
