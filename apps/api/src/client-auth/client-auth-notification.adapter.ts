import { Injectable, Optional } from "@nestjs/common";
import { createTransport } from "nodemailer";
import { readApplicationEnvironment } from "../../../../scripts/runtime-environment.cjs";
import { SecretRefPort } from "../secret-center/secret-ref";
import { LocalTestSmtpNotificationProvider } from "../plugins/aij-notification/smtp";

export type ClientAuthNotificationDelivery = Readonly<{
  purpose?: "email_verification" | "password_reset";
  memberId: string;
  email: string;
  token: string;
  expiresAt: Date;
}>;

/**
 * Existing G5-02/G5-03 boundary. B5 adds a strictly local, synthetic SMTP
 * transport owned by notification; account/token/audit truth stays in ClientAuth.
 * This is not a public delivery or SMS implementation. Tokens are not stored here.
 */
@Injectable()
export class ClientAuthNotificationAdapter {
  readonly testDeliveries: ClientAuthNotificationDelivery[] = [];
  private readonly mode: "disabled" | "test" | "local-smtp";
  private readonly smtp?: LocalTestSmtpNotificationProvider;

  constructor(@Optional() secrets?: SecretRefPort) {
    const environment = readApplicationEnvironment();
    const requested = environment.CLIENT_AUTH_NOTIFICATION_ADAPTER;
    if (requested !== undefined && requested !== "" && requested !== "disabled" && requested !== "test" && requested !== "local-smtp") throw new Error("Unsupported client auth notification adapter");
    if (requested === "test" && (environment.NODE_ENV === "production" || environment.APP_ENV === "production")) {
      throw new Error("Test client auth notification adapter is forbidden in production");
    }
    this.mode = requested === "test" || requested === "local-smtp" ? requested : "disabled";
    if (this.mode === "local-smtp") {
      if (!secrets || environment.AIJ_TEST_SMTP_SECRET_REF !== "env://AIJ_SECRET_AI_ITRADE_TEST_SMTP_PASSWORD" || environment.AIJ_TEST_SMTP_USER !== "ai-itrade-test") throw new Error("Local SMTP configuration unavailable");
      this.smtp = new LocalTestSmtpNotificationProvider({ nodeEnv: environment.NODE_ENV || "development", appEnv: environment.APP_ENV || "", projectId: environment.PROJECT_ID || "",
        host: environment.AIJ_TEST_SMTP_HOST || "", port: Number(environment.AIJ_TEST_SMTP_PORT), from: "noreply@example.test", recipientDomain: "example.test", clientOrigin: environment.WEB_URL || "" },
      options => createTransport(options), async () => ({ user: "ai-itrade-test", pass: await secrets.resolveTrusted("env://AIJ_SECRET_AI_ITRADE_TEST_SMTP_PASSWORD") }));
    }
  }

  get available(): boolean {
    return this.mode === "test" || this.mode === "local-smtp";
  }

  async deliver(input: ClientAuthNotificationDelivery): Promise<"accepted" | "not_configured"> {
    if (this.smtp) { await this.smtp.deliverClientAuth(input); return "accepted"; }
    if (this.mode !== "test") return "not_configured";
    this.testDeliveries.push({ ...input });
    return "accepted";
  }
}
