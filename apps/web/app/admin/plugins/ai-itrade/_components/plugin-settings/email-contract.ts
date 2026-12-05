export type MailSettings = { enabled: boolean; host: string; port: 465 | 587; tlsMode: "implicit" | "starttls"; from: string; clientOrigin: string };
export type MailSnapshot = { settings: MailSettings; version: number; credentials: { username: boolean; password: boolean };
  updatedAt: string | null; auditLogId: string | null; canEdit: boolean; canManageSecrets: boolean; externalVerification: "not_run" };
export function parseMailSnapshot(value: unknown): MailSnapshot {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("邮件配置响应不可用");
  const snapshot = value as MailSnapshot;
  const settings = snapshot.settings;
  if (!settings || typeof settings !== "object" || Object.keys(settings).sort().join() !== "clientOrigin,enabled,from,host,port,tlsMode" ||
      typeof settings.enabled !== "boolean" || ![465, 587].includes(settings.port) || settings.tlsMode !== (settings.port === 465 ? "implicit" : "starttls") ||
      typeof settings.host !== "string" || settings.host.length > 253 || typeof settings.from !== "string" || settings.from.length > 254 ||
      typeof settings.clientOrigin !== "string" || settings.clientOrigin.length > 300 ||
      !Number.isSafeInteger(snapshot.version) || snapshot.version < 0 || typeof snapshot.canEdit !== "boolean" || typeof snapshot.canManageSecrets !== "boolean" ||
      typeof snapshot.credentials?.username !== "boolean" || typeof snapshot.credentials.password !== "boolean" || snapshot.externalVerification !== "not_run" ||
      (snapshot.version === 0 ? snapshot.updatedAt !== null || snapshot.auditLogId !== null :
        typeof snapshot.updatedAt !== "string" || !Number.isFinite(Date.parse(snapshot.updatedAt)) || typeof snapshot.auditLogId !== "string")) throw new Error("邮件配置响应不可用");
  return { settings: { ...settings }, version: snapshot.version, credentials: { username: snapshot.credentials.username, password: snapshot.credentials.password },
    updatedAt: snapshot.updatedAt, auditLogId: snapshot.auditLogId, canEdit: snapshot.canEdit, canManageSecrets: snapshot.canManageSecrets, externalVerification: "not_run" };
}
export function mailFailure(error: unknown): { message: string; conflict: boolean; denied: boolean } {
  const status = error && typeof error === "object" && "status" in error ? error.status : undefined;
  if (status === 409) return { message: "配置已被修改，输入已保留。请重新读取并核对最新配置后再保存。", conflict: true, denied: false };
  if (status === 401 || status === 403) return { message: "当前会话或权限已失效，请重新验证访问。", conflict: false, denied: true };
  if (status === 400) return { message: "配置未保存。请检查 SMTP、HTTPS 地址及已登记的密钥引用；启用邮件需要两项可用凭据。", conflict: false, denied: false };
  return { message: "邮件配置暂不可用，请重新读取或稍后重试。", conflict: false, denied: false };
}
