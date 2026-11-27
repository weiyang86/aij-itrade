export { LocalTestSmtpNotificationProvider } from "./smtp-notification-provider";
export { validateLocalTestSmtpConfig } from "./smtp-policy";
export { SMTP_TEST_CONFIGURATION_DENIED, SMTP_TEST_MESSAGE_DENIED, SMTP_TEST_DELIVERY_FAILED } from "./smtp-contract";
export type { LocalTestSmtpConfig, SmtpAuthResolver, SmtpTransportOptions, SmtpMailMessage, SmtpTransportPort,
  SmtpTransportFactory, ClientAuthSmtpDelivery } from "./smtp-contract";
