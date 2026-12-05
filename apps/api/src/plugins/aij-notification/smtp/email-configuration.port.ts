import type { EmailSettings } from "./configured-smtp.policy";

export type NotificationEmailConfiguration = Readonly<{
  settings: EmailSettings;
  usernameRef: string;
  passwordRef: string;
}>;

export abstract class NotificationEmailConfigurationPort {
  abstract read(): Promise<NotificationEmailConfiguration | null>;
}
