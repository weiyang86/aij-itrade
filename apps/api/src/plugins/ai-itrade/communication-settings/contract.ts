import { BUSINESS_LANGUAGES, exactRecord, validProjectDisplayName, type BusinessLanguage } from "../plugin-settings/contract";
export { BUSINESS_LANGUAGES };
export type { BusinessLanguage };
export const COMMUNICATION_SETTINGS_KEY = "itrade.communication.settings";
export const CHANNEL_IDS = ["telegram", "whatsapp", "wecom"] as const;
export type ChannelId = typeof CHANNEL_IDS[number];
export const CHANNEL_LABELS: Record<ChannelId, string> = { telegram: "Telegram", whatsapp: "WhatsApp", wecom: "企业微信" };
export const LANGUAGE_LABELS: Record<BusinessLanguage, string> = { zh: "中文", en: "English", id: "Bahasa Indonesia", th: "ไทย", vi: "Tiếng Việt" };
export type ChannelPreparation = { displayEnabled: boolean; accountLabel: string; callbackPath: string };
export type CommunicationSettings = { channels: Record<ChannelId, ChannelPreparation>; replyMode: "project-default" | "personal-default"; templates: Record<BusinessLanguage, string> };
export const COMMUNICATION_CAPABILITIES = Object.freeze({ mode: "local-inquiry" as const, externalSend: false as const, automaticTranslation: false as const, modelReply: false as const, unread: false as const, following: false as const });
export type CommunicationSettingsSnapshot = { settings: CommunicationSettings; version: number; source: "default" | "saved"; updatedAt: string | null; auditLogId: string | null; canEdit: boolean; capabilities: typeof COMMUNICATION_CAPABILITIES };
export type SaveCommunicationSettings = { settings: CommunicationSettings; expectedVersion: number };
export type ClientCommunicationSettings = { version: number; source: "default" | "saved"; projectDefaultLanguage: BusinessLanguage; replyMode: CommunicationSettings["replyMode"]; templates: CommunicationSettings["templates"];
  channels: { id: ChannelId; label: string; displayEnabled: boolean; accountLabel: string; connection: "not-connected" }[]; capabilities: typeof COMMUNICATION_CAPABILITIES };
const invalid = (): never => { throw new Error("Invalid communication settings"); };
export function validCallbackPath(value: unknown): value is string { return typeof value === "string" && value.length <= 150 && /^\/[a-z0-9_-]+(?:\/[a-z0-9_-]+)*$/.test(value); }
export function validReplyTemplate(value: unknown): value is string {
  return typeof value === "string" && value.length <= 1000 && value === value.trim()
    // Same plain-text boundary as the original lead writer; no credentials in shared templates.
    // eslint-disable-next-line no-control-regex -- reject hidden controls without rejecting ordinary newlines.
    && !/[<>\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value)
    && !/Bearer\s+[A-Za-z0-9._-]+|sk-[A-Za-z0-9]{12,}|-----BEGIN|eyJ[A-Za-z0-9_-]{8,}\./i.test(value);
}
export function defaultCommunicationSettings(): CommunicationSettings {
  return { channels: Object.fromEntries(CHANNEL_IDS.map(id => [id, { displayEnabled: true, accountLabel: "", callbackPath: `/webhooks/ai-itrade/${id}` }])) as CommunicationSettings["channels"], replyMode: "personal-default",
    templates: { zh: "感谢您的咨询。我们会核对产品参数、报价和交付安排，再向您确认。", en: "Thank you for your inquiry. We will check the product specifications, quotation and delivery arrangements before confirming.",
      id: "Terima kasih atas pertanyaan Anda. Kami akan memeriksa spesifikasi produk, penawaran, dan pengiriman sebelum mengonfirmasi.", th: "ขอบคุณสำหรับคำถาม เราจะตรวจสอบรายละเอียดสินค้า ราคา และการจัดส่งก่อนยืนยัน", vi: "Cảm ơn bạn đã liên hệ. Chúng tôi sẽ kiểm tra thông số sản phẩm, báo giá và kế hoạch giao hàng trước khi xác nhận." } };
}
export function parseCommunicationSettings(value: unknown): CommunicationSettings {
  const r = exactRecord(value, ["channels", "replyMode", "templates"]), channels = exactRecord(r.channels, CHANNEL_IDS), templates = exactRecord(r.templates, BUSINESS_LANGUAGES);
  if (!["project-default", "personal-default"].includes(String(r.replyMode))) invalid();
  const output = {} as CommunicationSettings["channels"];
  for (const id of CHANNEL_IDS) { const ch = exactRecord(channels[id], ["displayEnabled", "accountLabel", "callbackPath"]);
    if (typeof ch.displayEnabled !== "boolean" || !(ch.accountLabel === "" || validProjectDisplayName(ch.accountLabel)) || !validCallbackPath(ch.callbackPath)) invalid();
    output[id] = { displayEnabled: ch.displayEnabled as boolean, accountLabel: ch.accountLabel as string, callbackPath: ch.callbackPath as string };
  }
  const replies = {} as CommunicationSettings["templates"]; for (const language of BUSINESS_LANGUAGES) { if (!validReplyTemplate(templates[language])) invalid(); replies[language] = templates[language] as string; }
  return { channels: output, replyMode: r.replyMode as CommunicationSettings["replyMode"], templates: replies };
}
export function serializeCommunicationSettings(value: unknown): string { const json = JSON.stringify(parseCommunicationSettings(value)); if (new TextEncoder().encode(json).byteLength > 24576) invalid(); return json; }
export function deserializeCommunicationSettings(raw: string): CommunicationSettings { if (typeof raw !== "string" || new TextEncoder().encode(raw).byteLength > 24576) invalid(); return parseCommunicationSettings(JSON.parse(raw)); }
export function parseSaveCommunicationSettings(value: unknown): SaveCommunicationSettings { const r = exactRecord(value, ["settings", "expectedVersion"]); if (!Number.isSafeInteger(r.expectedVersion) || Number(r.expectedVersion) < 0 || Number(r.expectedVersion) >= 2147483647) invalid(); return { settings: parseCommunicationSettings(r.settings), expectedVersion: r.expectedVersion as number }; }
function capabilities(value: unknown) { const r = exactRecord(value, Object.keys(COMMUNICATION_CAPABILITIES)); if (Object.entries(COMMUNICATION_CAPABILITIES).some(([k,v]) => r[k] !== v)) invalid(); return COMMUNICATION_CAPABILITIES; }
export function parseCommunicationSettingsSnapshot(value: unknown): CommunicationSettingsSnapshot {
  const r = exactRecord(value, ["settings", "version", "source", "updatedAt", "auditLogId", "canEdit", "capabilities"]);
  if (!Number.isSafeInteger(r.version) || Number(r.version) < 0 || Number(r.version) > 2147483647 || r.source !== (r.version === 0 ? "default" : "saved") || typeof r.canEdit !== "boolean"
    || (r.version === 0 ? r.updatedAt !== null || r.auditLogId !== null : typeof r.updatedAt !== "string" || !Number.isFinite(Date.parse(r.updatedAt)) || new Date(r.updatedAt).toISOString() !== r.updatedAt || typeof r.auditLogId !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(r.auditLogId))) invalid();
  return { settings: parseCommunicationSettings(r.settings), version: r.version as number, source: r.source as "default" | "saved", updatedAt: r.updatedAt as string | null, auditLogId: r.auditLogId as string | null, canEdit: r.canEdit as boolean, capabilities: capabilities(r.capabilities) };
}
export function clientCommunicationSettings(snapshot: CommunicationSettingsSnapshot, projectDefaultLanguage: BusinessLanguage): ClientCommunicationSettings {
  return { version: snapshot.version, source: snapshot.source, projectDefaultLanguage, replyMode: snapshot.settings.replyMode, templates: snapshot.settings.templates,
    channels: CHANNEL_IDS.map(id => ({ id, label: CHANNEL_LABELS[id], displayEnabled: snapshot.settings.channels[id].displayEnabled, accountLabel: snapshot.settings.channels[id].accountLabel, connection: "not-connected" })), capabilities: COMMUNICATION_CAPABILITIES };
}
export function parseClientCommunicationSettings(value: unknown): ClientCommunicationSettings {
  const r = exactRecord(value, ["version", "source", "projectDefaultLanguage", "replyMode", "templates", "channels", "capabilities"]);
  if (!Number.isSafeInteger(r.version) || Number(r.version) < 0 || r.source !== (r.version === 0 ? "default" : "saved") || !BUSINESS_LANGUAGES.includes(r.projectDefaultLanguage as BusinessLanguage) || !["project-default", "personal-default"].includes(String(r.replyMode)) || !Array.isArray(r.channels) || r.channels.length !== 3) invalid();
  const channels = (r.channels as unknown[]).map((value, i) => { const c = exactRecord(value, ["id", "label", "displayEnabled", "accountLabel", "connection"]); const id = CHANNEL_IDS[i];
    if (c.id !== id || c.label !== CHANNEL_LABELS[id] || typeof c.displayEnabled !== "boolean" || !(c.accountLabel === "" || validProjectDisplayName(c.accountLabel)) || c.connection !== "not-connected") invalid();
    return { id, label: c.label as string, displayEnabled: c.displayEnabled as boolean, accountLabel: c.accountLabel as string, connection: "not-connected" as const }; });
  const t = exactRecord(r.templates, BUSINESS_LANGUAGES), templates = {} as CommunicationSettings["templates"];
  for (const language of BUSINESS_LANGUAGES) { if (!validReplyTemplate(t[language])) invalid(); templates[language] = t[language] as string; }
  return { version: r.version as number, source: r.source as "default" | "saved", projectDefaultLanguage: r.projectDefaultLanguage as BusinessLanguage, replyMode: r.replyMode as CommunicationSettings["replyMode"], templates, channels, capabilities: capabilities(r.capabilities) };
}
