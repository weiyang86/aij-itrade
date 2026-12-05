import { Injectable, Optional } from "@nestjs/common";
import { createTransport } from "nodemailer";
import { readApplicationEnvironment } from "../../../../scripts/runtime-environment.cjs";
import { SecretRefPort } from "../secret-center/secret-ref";
import { LocalTestSmtpNotificationProvider } from "../plugins/aij-notification/smtp";
import { ConfiguredSmtpNotificationProvider } from "../plugins/aij-notification/smtp/configured-smtp-notification-provider";
import { NotificationEmailConfigurationPort } from "../plugins/aij-notification/smtp/email-configuration.port";
import { singleMailbox } from "../plugins/aij-notification/smtp/configured-smtp.policy";
import { validateSyntheticMailbox } from "../plugins/aij-notification/smtp/smtp-policy";

export type ClientEmailDeliveryCapability = Readonly<{
  mode: "unavailable" | "local_test" | "test" | "smtp";
  recipientSupported: boolean;
}>;

export type ClientAuthNotificationDelivery = Readonly<{
  purpose?: "email_verification" | "password_reset";
  memberId: string;
  email: string;
  token: string;
  expiresAt: Date;
}>;

@Injectable()
export class ClientAuthNotificationAdapter {
  readonly testDeliveries: ClientAuthNotificationDelivery[] = [];
  private readonly mode: "disabled" | "test" | "local-smtp" | "smtp";
  private readonly smtp?: LocalTestSmtpNotificationProvider;

  constructor(@Optional() private readonly secrets?: SecretRefPort,
    @Optional() private readonly emailConfiguration?: NotificationEmailConfigurationPort) {
    const environment = readApplicationEnvironment();
    const requested = environment.CLIENT_AUTH_NOTIFICATION_ADAPTER;
    if (requested !== undefined && requested !== "" && requested !== "disabled" && requested !== "test" && requested !== "local-smtp" && requested !== "smtp") throw new Error("Unsupported client auth notification adapter");
    if (requested === "test" && (environment.NODE_ENV === "production" || environment.APP_ENV === "production")) {
      throw new Error("Test client auth notification adapter is forbidden in production");
    }
    this.mode = requested === "test" || requested === "local-smtp" || requested === "smtp" ? requested : "disabled";
    if (this.mode === "local-smtp") {
      if (!secrets || environment.AIJ_TEST_SMTP_SECRET_REF !== "env://AIJ_SECRET_AI_ITRADE_TEST_SMTP_PASSWORD" || environment.AIJ_TEST_SMTP_USER !== "ai-itrade-test") throw new Error("Local SMTP configuration unavailable");
      this.smtp = new LocalTestSmtpNotificationProvider({ nodeEnv: environment.NODE_ENV || "development", appEnv: environment.APP_ENV || "", projectId: environment.PROJECT_ID || "",
        host: environment.AIJ_TEST_SMTP_HOST || "", port: Number(environment.AIJ_TEST_SMTP_PORT), from: "noreply@example.test", recipientDomain: "example.test", clientOrigin: environment.WEB_URL || "" },
      options => createTransport(options), async () => ({ user: "ai-itrade-test", pass: await secrets.resolveTrusted("env://AIJ_SECRET_AI_ITRADE_TEST_SMTP_PASSWORD") }));
    }
  }

  get available(): boolean {
    return this.mode === "test" || this.mode === "local-smtp" || this.mode === "smtp" && !!this.emailConfiguration && !!this.secrets;
  }

  async capability(email: string): Promise<ClientEmailDeliveryCapability> {
    if (this.mode === "local-smtp") {
      try { validateSyntheticMailbox(email); return { mode: "local_test", recipientSupported: true }; }
      catch { return { mode: "local_test", recipientSupported: false }; }
    }
    if (this.mode === "test") return { mode: "test", recipientSupported: true };
    if (this.mode === "smtp" && this.emailConfiguration && this.secrets) {
      try {
        const configuration = await this.emailConfiguration.read();
        if (configuration?.settings.enabled) {
          singleMailbox(email);
          return { mode: "smtp", recipientSupported: true };
        }
      } catch { return { mode: "unavailable", recipientSupported: false }; }
    }
    return { mode: "unavailable", recipientSupported: false };
  }

  async deliver(input: ClientAuthNotificationDelivery): Promise<"accepted" | "not_configured"> {
    if (this.mode === "smtp") {
      if (!this.emailConfiguration || !this.secrets) return "not_configured";
      const configuration = await this.emailConfiguration.read();
      if (!configuration?.settings.enabled) return "not_configured";
      await new ConfiguredSmtpNotificationProvider(configuration, this.secrets, options => createTransport(options)).deliverClientAuth(input);
      return "accepted";
    }
    if (this.smtp) { await this.smtp.deliverClientAuth(input); return "accepted"; }
    if (this.mode !== "test") return "not_configured";
    this.testDeliveries.push({ ...input });
    return "accepted";
  }
}
