import { randomUUID } from "node:crypto";
import { lookup } from "node:dns/promises";
import type SMTPTransport from "nodemailer/lib/smtp-transport";
import type { SecretRefPort } from "../../../secret-center/secret-ref";
import { parseSecretRef } from "../../../secret-center/secret-ref";
import { publicWebhookAddress } from "../webhook-notification-policy";
import type { NotificationDeliveryReceipt } from "../notification-provider";
import type { ClientAuthSmtpDelivery, SmtpTransportPort } from "./smtp-contract";
import { hasSmtpControlCharacters } from "./smtp-policy";
import { parseEmailSettings, singleMailbox } from "./configured-smtp.policy";
import type { NotificationEmailConfiguration } from "./email-configuration.port";

export const SMTP_OUTCOME_UNKNOWN = "SMTP_OUTCOME_UNKNOWN_MANUAL_RECONCILIATION_REQUIRED";
export const SMTP_ADMISSION_DENIED = "SMTP_ADMISSION_DENIED";
export type PublicMailLookup = (hostname: string) => Promise<readonly { address: string; family: number }[]>;
export type ConfiguredSmtpFactory = (options: SMTPTransport.Options) => SmtpTransportPort;
const resolvePublicMail: PublicMailLookup = hostname => lookup(hostname, { all: true, verbatim: true });
function safeFailure(code: string): Error { return Object.assign(new Error(code), { runtimeRetryable: false }); }

export class ConfiguredSmtpNotificationProvider {
  constructor(private readonly configuration: NotificationEmailConfiguration, private readonly secrets: SecretRefPort,
    private readonly transportFactory: ConfiguredSmtpFactory, private readonly resolveAddresses: PublicMailLookup = resolvePublicMail,
    private readonly deadlineMs = 15_000) {}

  async deliverClientAuth(input: ClientAuthSmtpDelivery): Promise<NotificationDeliveryReceipt> {
    let transport: SmtpTransportPort | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let sendStarted = false;
    let expired = false;
    const deadline = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => { expired = true; reject(safeFailure(sendStarted ? SMTP_OUTCOME_UNKNOWN : SMTP_ADMISSION_DENIED)); }, this.deadlineMs);
    });
    const bounded = <Result>(work: Promise<Result>) => Promise.race([work, deadline]);
    try {
      const settings = parseEmailSettings(this.configuration.settings);
      if (!settings.enabled || !input || ![undefined, "email_verification", "password_reset"].includes(input.purpose) ||
          typeof input.memberId !== "string" || !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/.test(input.memberId) ||
          typeof input.token !== "string" || !/^[A-Za-z0-9_-]{40,100}$/.test(input.token) || !(input.expiresAt instanceof Date) ||
          !Number.isFinite(input.expiresAt.getTime()) || input.expiresAt.getTime() <= Date.now() ||
          input.expiresAt.getTime() > Date.now() + 30 * 60 * 1000) throw safeFailure(SMTP_ADMISSION_DENIED);
      const recipient = singleMailbox(input.email);
      const token = input.token;
      const expiresAt = input.expiresAt.toISOString();
      const reset = input.purpose === "password_reset";
      const usernameRef = parseSecretRef(this.configuration.usernameRef).ref;
      const passwordRef = parseSecretRef(this.configuration.passwordRef).ref;
      const addresses = await bounded(this.resolveAddresses(settings.host));
      if (!addresses.length || addresses.length > 32 || addresses.some(entry => !publicWebhookAddress(entry.address))) throw safeFailure(SMTP_ADMISSION_DENIED);
      const [username, password] = await bounded(Promise.all([
        this.secrets.resolveTrustedForPlugin("aij-notification", usernameRef),
        this.secrets.resolveTrustedForPlugin("aij-notification", passwordRef)
      ]));
      if (expired || typeof username !== "string" || !username.length || username.length > 254 ||
          typeof password !== "string" || !password.length || password.length > 1024 || hasSmtpControlCharacters(username + password)) throw safeFailure(SMTP_ADMISSION_DENIED);
      transport = this.transportFactory({ host: addresses[0].address, port: settings.port,
        secure: settings.tlsMode === "implicit", requireTLS: true, ignoreTLS: false,
        tls: { rejectUnauthorized: true, minVersion: "TLSv1.2", servername: settings.host },
        auth: { user: username, pass: password }, pool: false, logger: false, debug: false,
        disableFileAccess: true, disableUrlAccess: true, connectionTimeout: 5_000, greetingTimeout: 5_000, socketTimeout: 5_000 });
      if (expired || !transport || typeof transport.sendMail !== "function") throw safeFailure(SMTP_ADMISSION_DENIED);
      const link = new URL(reset ? "/client/reset-password" : "/client/verify-email", settings.clientOrigin);
      link.hash = new URLSearchParams({ token }).toString();
      const identifier = randomUUID();
      sendStarted = true;
      const receipt = await bounded(transport.sendMail({ from: settings.from, to: recipient,
        envelope: { from: settings.from, to: [recipient] }, subject: reset ? "AI-iTrade 密码重置" : "AI-iTrade 邮箱验证",
        messageId: `<${identifier}@${settings.from.split("@")[1]}>`, disableFileAccess: true, disableUrlAccess: true,
        text: [reset ? "请使用以下一次性链接重置密码：" : "请使用以下一次性链接验证邮箱：", link.href,
          `有效期至：${expiresAt}`, "链接仅可使用一次，重新申请后旧链接失效。", "如非本人操作，请忽略此邮件。"].join("\n\n") }));
      const result = receipt as { accepted?: unknown; rejected?: unknown; pending?: unknown } | null;
      if (expired || !result || !Array.isArray(result.accepted) || result.accepted.length !== 1 || result.accepted[0] !== recipient ||
          !Array.isArray(result.rejected) || result.rejected.length || result.pending !== undefined && (!Array.isArray(result.pending) || result.pending.length)) throw safeFailure(SMTP_OUTCOME_UNKNOWN);
      return { providerMessageId: `smtp:${identifier}` };
    } catch { throw safeFailure(sendStarted ? SMTP_OUTCOME_UNKNOWN : SMTP_ADMISSION_DENIED); }
    finally {
      if (timer) clearTimeout(timer);
      try { transport?.close?.(); } catch { transport = undefined; }
    }
  }
}
