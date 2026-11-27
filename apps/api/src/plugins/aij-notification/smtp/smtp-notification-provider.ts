import { randomUUID } from "node:crypto";
import type { NotificationDeliveryContext, NotificationDeliveryReceipt, NotificationProvider } from "../notification-provider";
import { ClientAuthSmtpDelivery, LocalTestSmtpConfig, SmtpAuthResolver, SmtpMailMessage, SmtpTransportFactory,
  SmtpTransportPort, SMTP_TEST_CONFIGURATION_DENIED, SMTP_TEST_DELIVERY_FAILED, SMTP_TEST_MESSAGE_DENIED, smtpTestError } from "./smtp-contract";
import { SMTP_TEST_DEADLINE_MS, hasSmtpControlCharacters, smtpIdentity, validateLocalTestSmtpConfig, validateSmtpContent, validateSyntheticMailbox } from "./smtp-policy";

/** Local acceptance only; no outbox, token store, auth state, retries or logging. */
export class LocalTestSmtpNotificationProvider implements NotificationProvider {
  readonly channelType = "email" as const;
  readonly requiresSecretRef = true;
  private readonly config: LocalTestSmtpConfig;

  constructor(config: LocalTestSmtpConfig, private readonly transportFactory: SmtpTransportFactory, private readonly resolveAuth: SmtpAuthResolver) {
    this.config = validateLocalTestSmtpConfig(config);
    if (typeof transportFactory !== "function" || typeof resolveAuth !== "function") throw smtpTestError(SMTP_TEST_CONFIGURATION_DENIED);
  }

  async deliver(context: NotificationDeliveryContext): Promise<NotificationDeliveryReceipt> {
    if (!context || context.projectId !== this.config.projectId || context.attemptNo !== 1 ||
        ![context.messageId, context.recipientId, context.idempotencyKey].every(smtpIdentity)) throw smtpTestError(SMTP_TEST_MESSAGE_DENIED);
    const to = validateSyntheticMailbox(context.recipientAddress);
    validateSmtpContent(context.title, context.body, context.contentType);
    return this.send(to, context.title, context.contentType === "text" ? { text: context.body } : { html: context.body });
  }

  /** The existing auth adapter may call this directly; no plugin activation or new auth truth. */
  async deliverClientAuth(input: ClientAuthSmtpDelivery): Promise<NotificationDeliveryReceipt> {
    if (!input || !smtpIdentity(input.memberId) ||
        ![undefined, "email_verification", "password_reset"].includes(input.purpose) ||
        typeof input.token !== "string" || !/^[A-Za-z0-9_-]{40,100}$/.test(input.token) ||
        !(input.expiresAt instanceof Date) || !Number.isFinite(input.expiresAt.getTime()) ||
        input.expiresAt.getTime() <= Date.now() || input.expiresAt.getTime() > Date.now() + 30 * 60 * 1000) {
      throw smtpTestError(SMTP_TEST_MESSAGE_DENIED);
    }
    const to = validateSyntheticMailbox(input.email);
    const reset = input.purpose === "password_reset";
    const link = new URL(reset ? "/client/reset-password" : "/client/verify-email", this.config.clientOrigin);
    // Fragment is consumed and cleared by the existing client page, never sent in an HTTP request URL.
    link.hash = new URLSearchParams({ token: input.token }).toString();
    const title = reset ? "AI-iTrade 密码重置（本地测试）" : "AI-iTrade 邮箱验证（本地测试）";
    const text = [reset ? "请使用以下一次性链接重置 AI-iTrade 密码：" : "请使用以下一次性链接验证 AI-iTrade 邮箱：",
      link.href, `有效期至：${input.expiresAt.toISOString()}`, "链接仅可使用一次，重新申请后旧链接失效。",
      "如非本人操作，请忽略此邮件。此邮件仅用于 AI-iTrade 本地测试。"].join("\n\n");
    return this.send(to, title, { text });
  }

  private async send(to: string, subject: string, content: Pick<SmtpMailMessage, "text" | "html">): Promise<NotificationDeliveryReceipt> {
    let transport: SmtpTransportPort | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let expired = false;
    const deadline = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => { expired = true; reject(smtpTestError(SMTP_TEST_DELIVERY_FAILED)); }, SMTP_TEST_DEADLINE_MS);
    });
    const bounded = <T>(work: Promise<T>) => Promise.race([work, deadline]);
    try {
      const auth = await bounded(this.resolveAuth());
      if (expired || !auth || typeof auth !== "object" || auth.user !== "ai-itrade-test" ||
          typeof auth.pass !== "string" || auth.pass.length < 16 || auth.pass.length > 1024 ||
          hasSmtpControlCharacters(auth.pass) || Object.keys(auth).some(key => !["user", "pass"].includes(key))) {
        throw smtpTestError(SMTP_TEST_DELIVERY_FAILED);
      }
      transport = this.transportFactory({ host: this.config.host, port: this.config.port, auth: { user: auth.user, pass: auth.pass },
        secure: false, ignoreTLS: true, requireTLS: false, pool: false, logger: false, debug: false,
        disableFileAccess: true, disableUrlAccess: true, connectionTimeout: 5_000, greetingTimeout: 5_000, socketTimeout: 5_000,
        name: "ai-itrade.example.test" });
      if (!transport || typeof transport.sendMail !== "function" || expired) throw smtpTestError(SMTP_TEST_DELIVERY_FAILED);
      const id = randomUUID();
      const info = await bounded(transport.sendMail({ from: this.config.from, to, envelope: { from: this.config.from, to: [to] },
        subject, ...content, messageId: `<${id}@example.test>`, disableFileAccess: true, disableUrlAccess: true }));
      if (expired || !acceptedFor(info, to)) throw smtpTestError(SMTP_TEST_DELIVERY_FAILED);
      // Ignore SMTP response/messageId: neither is trusted or safe to persist/return.
      return { providerMessageId: `smtp-test:${id}` };
    } catch {
      // Never attach original errors/causes: provider messages may contain tokens or AUTH values.
      throw smtpTestError(SMTP_TEST_DELIVERY_FAILED);
    } finally {
      if (timer) clearTimeout(timer);
      try { transport?.close?.(); } catch { /* Never expose transport cleanup errors. */ }
    }
  }
}

function acceptedFor(info: unknown, to: string): boolean {
  if (!info || typeof info !== "object" || !("accepted" in info) || !("rejected" in info)) return false;
  return Array.isArray(info.accepted) && info.accepted.length === 1 && info.accepted[0] === to &&
    Array.isArray(info.rejected) && info.rejected.length === 0 &&
    (!("pending" in info) || Array.isArray(info.pending) && info.pending.length === 0);
}
