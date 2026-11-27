/** Trusted host-only boundary. Never bind these options to an HTTP DTO. */
export type LocalTestSmtpConfig = Readonly<{
  nodeEnv: string;
  appEnv: string;
  projectId: string;
  host: string;
  port: number;
  from: string;
  recipientDomain: string;
  clientOrigin: string;
}>;

/** Resolve per send using the existing SecretRef owner; do not persist here. */
export type SmtpAuthResolver = () => Promise<Readonly<{ user: string; pass: string }>>;

/** Deliberately excludes service/URL/proxy/pool/custom TLS/logger options. */
export type SmtpTransportOptions = Readonly<{
  host: string;
  port: number;
  auth: Readonly<{ user: string; pass: string }>;
  secure: false;
  ignoreTLS: true;
  requireTLS: false;
  pool: false;
  logger: false;
  debug: false;
  disableFileAccess: true;
  disableUrlAccess: true;
  connectionTimeout: number;
  greetingTimeout: number;
  socketTimeout: number;
  name: "ai-itrade.example.test";
}>;

/** Explicit envelope and scalar addresses prevent address-list/header injection. */
export type SmtpMailMessage = Readonly<{
  envelope: Readonly<{ from: string; to: string[] }>;
  from: string;
  to: string;
  subject: string;
  messageId: string;
  text?: string;
  html?: string;
  disableFileAccess: true;
  disableUrlAccess: true;
}>;

/** Inject nodemailer.createTransport(options); never implement SMTP here. */
export interface SmtpTransportPort {
  sendMail(message: SmtpMailMessage): Promise<unknown>;
  close?(): void;
}
export type SmtpTransportFactory = (options: SmtpTransportOptions) => SmtpTransportPort;

/** Structural subset of ClientAuthNotificationDelivery; lifecycle stays in ClientAuthService. */
export type ClientAuthSmtpDelivery = Readonly<{
  purpose?: "email_verification" | "password_reset";
  memberId: string;
  email: string;
  token: string;
  expiresAt: Date;
}>;

export const SMTP_TEST_CONFIGURATION_DENIED = "SMTP_TEST_CONFIGURATION_DENIED";
export const SMTP_TEST_MESSAGE_DENIED = "SMTP_TEST_MESSAGE_DENIED";
export const SMTP_TEST_DELIVERY_FAILED = "SMTP_TEST_DELIVERY_FAILED";

export function smtpTestError(code: typeof SMTP_TEST_CONFIGURATION_DENIED | typeof SMTP_TEST_MESSAGE_DENIED | typeof SMTP_TEST_DELIVERY_FAILED): Error {
  // A transport failure may occur after SMTP acceptance; never blindly replay it.
  return Object.assign(new Error(code), { runtimeRetryable: false });
}
