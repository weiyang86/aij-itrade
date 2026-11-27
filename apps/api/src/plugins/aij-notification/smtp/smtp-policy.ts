import { LocalTestSmtpConfig, SMTP_TEST_CONFIGURATION_DENIED, SMTP_TEST_MESSAGE_DENIED, smtpTestError } from "./smtp-contract";

const CONFIG_FIELDS = ["nodeEnv", "appEnv", "projectId", "host", "port", "from", "recipientDomain", "clientOrigin"];
export const SMTP_TEST_BODY_LIMIT = 64 * 1024;
export const SMTP_TEST_DEADLINE_MS = 10_000;

/** Literal loopback only: no DNS lookup, hostname aliases, mapped IPs or public relay. */
export function validateLocalTestSmtpConfig(input: LocalTestSmtpConfig): LocalTestSmtpConfig {
  try {
    if (!input || typeof input !== "object" || Array.isArray(input) ||
        Object.keys(input).length !== CONFIG_FIELDS.length || Object.keys(input).some(key => !CONFIG_FIELDS.includes(key)) ||
        !["test", "development"].includes(input.nodeEnv) || input.appEnv !== "test" || input.projectId !== "ai-itrade" ||
        !["127.0.0.1", "::1"].includes(input.host) || !highPort(input.port) ||
        input.from !== "noreply@example.test" || input.recipientDomain !== "example.test" ||
        typeof input.clientOrigin !== "string") throw new Error();
    const origin = new URL(input.clientOrigin);
    if (input.clientOrigin !== origin.origin || origin.protocol !== "http:" ||
        !["127.0.0.1", "[::1]"].includes(origin.hostname) || !highPort(Number(origin.port)) ||
        origin.username || origin.password || origin.pathname !== "/" || origin.search || origin.hash) throw new Error();
    return Object.freeze({ ...input });
  } catch { throw smtpTestError(SMTP_TEST_CONFIGURATION_DENIED); }
}

/** Only a single canonical synthetic mailbox; never a display name or recipient list. */
export function validateSyntheticMailbox(value: unknown): string {
  if (typeof value !== "string" || value.length > 100 ||
      !/^[a-z0-9](?:[a-z0-9._+-]{0,62}[a-z0-9])?@example\.test$/.test(value) ||
      value.slice(0, value.indexOf("@")).includes("..")) throw smtpTestError(SMTP_TEST_MESSAGE_DENIED);
  return value;
}

export function validateSmtpContent(title: unknown, body: unknown, contentType: unknown): void {
  if (typeof title !== "string" || title.trim().length === 0 || title.length > 200 ||
      hasSmtpControlCharacters(title) || typeof body !== "string" || body.length === 0 ||
      body.includes("\0") || Buffer.byteLength(body, "utf8") > SMTP_TEST_BODY_LIMIT ||
      !["text", "html"].includes(contentType as string)) throw smtpTestError(SMTP_TEST_MESSAGE_DENIED);
}

export function smtpIdentity(value: unknown): boolean {
  return typeof value === "string" && /^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/.test(value);
}

export function hasSmtpControlCharacters(value: string): boolean {
  return Array.from(value).some(char => char.charCodeAt(0) <= 31 || char.charCodeAt(0) === 127);
}

function highPort(value: number): boolean { return Number.isInteger(value) && value >= 1024 && value <= 65535; }
