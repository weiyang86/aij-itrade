/** Pure wire contract for enterprise channel connections. No Nest/Prisma/secrets IO. */
import { CHANNEL_IDS, CHANNEL_LABELS, type ChannelId } from "../communication-settings/contract";
import { exactRecord } from "../plugin-settings/contract";

export { CHANNEL_IDS, CHANNEL_LABELS, type ChannelId };

export const CONNECTION_STATUSES = ["unconfigured", "saved", "connected"] as const;
export type ConnectionStatus = typeof CONNECTION_STATUSES[number];
export const CONNECTION_STATUS_LABELS: Record<ConnectionStatus, string> = {
  unconfigured: "未配置",
  saved: "已保存未验证",
  connected: "已连接",
};

export type TelegramPublic = { callbackUrl: string };
export type WhatsAppPublic = { phoneNumberId: string };
export type WecomPublic = { corpId: string; agentId: string };
export type ChannelPublicConfig = { telegram: TelegramPublic; whatsapp: WhatsAppPublic; wecom: WecomPublic };

export type TelegramSecrets = { botToken: string };
export type WhatsAppSecrets = { accessToken: string; webhookVerifyToken: string };
export type WecomSecrets = { appSecret: string; callbackToken: string; encodingAesKey: string };
export type ChannelSecrets = { telegram: TelegramSecrets; whatsapp: WhatsAppSecrets; wecom: WecomSecrets };

export type TelegramSecretPresence = { botToken: boolean };
export type WhatsAppSecretPresence = { accessToken: boolean; webhookVerifyToken: boolean };
export type WecomSecretPresence = { appSecret: boolean; callbackToken: boolean; encodingAesKey: boolean };
export type ChannelSecretPresence = {
  telegram: TelegramSecretPresence;
  whatsapp: WhatsAppSecretPresence;
  wecom: WecomSecretPresence;
};

/** Secret write: omit = keep existing; null = clear; string = replace. Never echoed back. */
export type SecretWrite<T extends Record<string, string>> = { [K in keyof T]?: string | null };

export type ChannelConnectionView = {
  id: ChannelId;
  label: string;
  status: ConnectionStatus;
  version: number;
  updatedAt: string | null;
  /** Non-null only when status is connected after real platform verification. Save never sets this. */
  verifiedAt: string | null;
  public: ChannelPublicConfig[ChannelId];
  secrets: ChannelSecretPresence[ChannelId];
};

export type EnterpriseChannelConnections = {
  enterpriseId: string;
  channels: ChannelConnectionView[];
};

export type SaveChannelConnection = {
  enterpriseId: string;
  channel: ChannelId;
  expectedVersion: number;
  public: ChannelPublicConfig[ChannelId];
  secrets: SecretWrite<ChannelSecrets[ChannelId]>;
};

export type AdminEnterpriseChannelStatus = {
  enterpriseId: string;
  code: string;
  name: string;
  synthetic: boolean;
  channels: { id: ChannelId; label: string; status: ConnectionStatus; updatedAt: string | null; configured: boolean }[];
};

export type AdminChannelConnectionsSnapshot = {
  enterprises: AdminEnterpriseChannelStatus[];
};

const invalid = (): never => { throw new Error("Invalid channel connection"); };

function plainText(value: unknown, max: number): value is string {
  return typeof value === "string" && value.length <= max && value === value.trim()
    // eslint-disable-next-line no-control-regex -- reject hidden controls
    && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f<>]/.test(value);
}

function secretValue(value: unknown): value is string {
  return typeof value === "string" && value.length >= 8 && value.length <= 4096
    && value === value.trim() && !/\s/.test(value)
    && !/change.?me|replace.?me|your[_-]|example|placeholder|template/i.test(value);
}

export function emptyPublic(channel: ChannelId): ChannelPublicConfig[ChannelId] {
  if (channel === "telegram") return { callbackUrl: "" };
  if (channel === "whatsapp") return { phoneNumberId: "" };
  return { corpId: "", agentId: "" };
}

export function emptyPresence(channel: ChannelId): ChannelSecretPresence[ChannelId] {
  if (channel === "telegram") return { botToken: false };
  if (channel === "whatsapp") return { accessToken: false, webhookVerifyToken: false };
  return { appSecret: false, callbackToken: false, encodingAesKey: false };
}

export function parsePublicConfig(channel: ChannelId, value: unknown): ChannelPublicConfig[ChannelId] {
  if (channel === "telegram") {
    const r = exactRecord(value, ["callbackUrl"]);
    if (!plainText(r.callbackUrl, 500)) invalid();
    if (r.callbackUrl !== "" && !/^https:\/\/[A-Za-z0-9._~:/?#[\]@!$&'()*+,;=%-]+$/.test(r.callbackUrl as string)) invalid();
    return { callbackUrl: r.callbackUrl as string };
  }
  if (channel === "whatsapp") {
    const r = exactRecord(value, ["phoneNumberId"]);
    if (!(r.phoneNumberId === "" || (/^[0-9]{5,32}$/.test(String(r.phoneNumberId))))) invalid();
    return { phoneNumberId: r.phoneNumberId as string };
  }
  const r = exactRecord(value, ["corpId", "agentId"]);
  if (!(r.corpId === "" || (/^[A-Za-z0-9_-]{2,64}$/.test(String(r.corpId))))) invalid();
  if (!(r.agentId === "" || (/^[0-9]{1,16}$/.test(String(r.agentId))))) invalid();
  return { corpId: r.corpId as string, agentId: r.agentId as string };
}

export function parseSecretPresence(channel: ChannelId, value: unknown): ChannelSecretPresence[ChannelId] {
  if (channel === "telegram") {
    const r = exactRecord(value, ["botToken"]);
    if (typeof r.botToken !== "boolean") invalid();
    return { botToken: r.botToken as boolean };
  }
  if (channel === "whatsapp") {
    const r = exactRecord(value, ["accessToken", "webhookVerifyToken"]);
    if (typeof r.accessToken !== "boolean" || typeof r.webhookVerifyToken !== "boolean") invalid();
    return { accessToken: r.accessToken as boolean, webhookVerifyToken: r.webhookVerifyToken as boolean };
  }
  const r = exactRecord(value, ["appSecret", "callbackToken", "encodingAesKey"]);
  if (typeof r.appSecret !== "boolean" || typeof r.callbackToken !== "boolean" || typeof r.encodingAesKey !== "boolean") invalid();
  return { appSecret: r.appSecret as boolean, callbackToken: r.callbackToken as boolean, encodingAesKey: r.encodingAesKey as boolean };
}

export function parseSecretWrite(channel: ChannelId, value: unknown): SecretWrite<ChannelSecrets[ChannelId]> {
  if (value === undefined) return {};
  if (!value || typeof value !== "object" || Array.isArray(value) || ![Object.prototype, null].includes(Object.getPrototypeOf(value))) invalid();
  const keys = channel === "telegram" ? ["botToken"] as const
    : channel === "whatsapp" ? ["accessToken", "webhookVerifyToken"] as const
      : ["appSecret", "callbackToken", "encodingAesKey"] as const;
  const input = value as Record<string, unknown>;
  for (const key of Reflect.ownKeys(input)) {
    if (typeof key !== "string" || !(keys as readonly string[]).includes(key)) invalid();
  }
  const out: Record<string, string | null> = {};
  for (const key of keys) {
    if (!Object.hasOwn(input, key)) continue;
    const raw = input[key];
    if (raw === null) { out[key] = null; continue; }
    if (!secretValue(raw)) invalid();
    out[key] = raw as string;
  }
  return out as SecretWrite<ChannelSecrets[ChannelId]>;
}

export function secretsFullyConfigured(channel: ChannelId, presence: ChannelSecretPresence[ChannelId], publicConfig: ChannelPublicConfig[ChannelId]): boolean {
  if (channel === "telegram") {
    const p = presence as TelegramSecretPresence, pub = publicConfig as TelegramPublic;
    return p.botToken && pub.callbackUrl.length > 0;
  }
  if (channel === "whatsapp") {
    const p = presence as WhatsAppSecretPresence, pub = publicConfig as WhatsAppPublic;
    return p.accessToken && p.webhookVerifyToken && pub.phoneNumberId.length > 0;
  }
  const p = presence as WecomSecretPresence, pub = publicConfig as WecomPublic;
  return p.appSecret && p.callbackToken && p.encodingAesKey && pub.corpId.length > 0 && pub.agentId.length > 0;
}

/** Save never promotes to connected. Connected is reserved for real platform verification. */
export function deriveStatus(presence: ChannelSecretPresence[ChannelId], publicConfig: ChannelPublicConfig[ChannelId], channel: ChannelId, verified: boolean): ConnectionStatus {
  if (verified) return "connected";
  return secretsFullyConfigured(channel, presence, publicConfig) ? "saved" : "unconfigured";
}

export function mergeSecrets<C extends ChannelId>(
  channel: C,
  previous: Partial<ChannelSecrets[C]> | null,
  write: SecretWrite<ChannelSecrets[C]>,
): Partial<ChannelSecrets[C]> {
  const keys = channel === "telegram" ? ["botToken"] as const
    : channel === "whatsapp" ? ["accessToken", "webhookVerifyToken"] as const
      : ["appSecret", "callbackToken", "encodingAesKey"] as const;
  const next: Record<string, string> = { ...(previous ?? {}) };
  for (const key of keys) {
    if (!Object.hasOwn(write, key)) continue;
    const value = (write as Record<string, string | null | undefined>)[key];
    if (value === null) delete next[key];
    else if (typeof value === "string") next[key] = value;
  }
  return next as Partial<ChannelSecrets[C]>;
}

export function presenceFromSecrets<C extends ChannelId>(channel: C, secrets: Partial<ChannelSecrets[C]> | null): ChannelSecretPresence[C] {
  const base = emptyPresence(channel) as Record<string, boolean>;
  if (!secrets) return base as ChannelSecretPresence[C];
  for (const key of Object.keys(base)) base[key] = typeof (secrets as Record<string, unknown>)[key] === "string" && String((secrets as Record<string, unknown>)[key]).length > 0;
  return base as ChannelSecretPresence[C];
}

export function parseChannelConnectionView(value: unknown): ChannelConnectionView {
  const r = exactRecord(value, ["id", "label", "status", "version", "updatedAt", "verifiedAt", "public", "secrets"]);
  if (!(CHANNEL_IDS as readonly string[]).includes(String(r.id)) || r.label !== CHANNEL_LABELS[r.id as ChannelId]
    || !(CONNECTION_STATUSES as readonly string[]).includes(String(r.status))
    || !Number.isSafeInteger(r.version) || Number(r.version) < 0 || Number(r.version) > 2147483647
    || (r.updatedAt !== null && (typeof r.updatedAt !== "string" || new Date(r.updatedAt).toISOString() !== r.updatedAt))) invalid();
  const id = r.id as ChannelId;
  const status = r.status as ConnectionStatus;
  // connected requires a verification stamp; unconfigured/saved must not carry one.
  if (status === "connected") {
    if (typeof r.verifiedAt !== "string" || new Date(r.verifiedAt).toISOString() !== r.verifiedAt) invalid();
  } else if (r.verifiedAt !== null) invalid();
  return {
    id, label: CHANNEL_LABELS[id], status, version: r.version as number,
    updatedAt: r.updatedAt as string | null, verifiedAt: r.verifiedAt as string | null,
    public: parsePublicConfig(id, r.public), secrets: parseSecretPresence(id, r.secrets),
  };
}

export function parseEnterpriseChannelConnections(value: unknown): EnterpriseChannelConnections {
  const r = exactRecord(value, ["enterpriseId", "channels"]);
  if (typeof r.enterpriseId !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(r.enterpriseId) || !Array.isArray(r.channels) || r.channels.length !== 3) invalid();
  const channels = (r.channels as unknown[]).map((item, index) => {
    const view = parseChannelConnectionView(item);
    if (view.id !== CHANNEL_IDS[index]) invalid();
    return view;
  });
  return { enterpriseId: r.enterpriseId as string, channels };
}

export function parseSaveChannelConnection(value: unknown): SaveChannelConnection {
  const r = exactRecord(value, ["enterpriseId", "channel", "expectedVersion", "public", "secrets"]);
  if (typeof r.enterpriseId !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(r.enterpriseId)
    || !(CHANNEL_IDS as readonly string[]).includes(String(r.channel))
    || !Number.isSafeInteger(r.expectedVersion) || Number(r.expectedVersion) < 0 || Number(r.expectedVersion) >= 2147483647) invalid();
  const channel = r.channel as ChannelId;
  return {
    enterpriseId: r.enterpriseId as string, channel, expectedVersion: r.expectedVersion as number,
    public: parsePublicConfig(channel, r.public), secrets: parseSecretWrite(channel, r.secrets),
  };
}

export function parseAdminChannelConnectionsSnapshot(value: unknown): AdminChannelConnectionsSnapshot {
  const r = exactRecord(value, ["enterprises"]);
  if (!Array.isArray(r.enterprises)) invalid();
  const enterprises = (r.enterprises as unknown[]).map(item => {
    const e = exactRecord(item, ["enterpriseId", "code", "name", "synthetic", "channels"]);
    if (typeof e.enterpriseId !== "string" || typeof e.code !== "string" || typeof e.name !== "string" || typeof e.synthetic !== "boolean"
      || !Array.isArray(e.channels) || e.channels.length !== 3) invalid();
    const channels = (e.channels as unknown[]).map((ch, index) => {
      const c = exactRecord(ch, ["id", "label", "status", "updatedAt", "configured"]);
      const id = CHANNEL_IDS[index];
      if (c.id !== id || c.label !== CHANNEL_LABELS[id] || !(CONNECTION_STATUSES as readonly string[]).includes(String(c.status))
        || typeof c.configured !== "boolean" || (c.status === "connected" && !c.configured)
        || (c.updatedAt !== null && (typeof c.updatedAt !== "string" || new Date(c.updatedAt).toISOString() !== c.updatedAt))) invalid();
      return { id, label: CHANNEL_LABELS[id], status: c.status as ConnectionStatus, updatedAt: c.updatedAt as string | null, configured: c.configured as boolean };
    });
    return { enterpriseId: e.enterpriseId as string, code: e.code as string, name: e.name as string, synthetic: e.synthetic as boolean, channels };
  });
  return { enterprises };
}

/** Map enterprise connection status into the client settings channel badge. */
export function clientConnectionBadge(status: ConnectionStatus): "unconfigured" | "saved" | "connected" {
  return status;
}
