import { isIP } from "node:net";

export type EmailSettings = Readonly<{
  enabled: boolean;
  host: string;
  port: 465 | 587;
  tlsMode: "implicit" | "starttls";
  from: string;
  clientOrigin: string;
}>;

export function publicMailHostname(value: unknown): value is string {
  return typeof value === "string" && value.length <= 253 && !isIP(value) &&
    /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(value) &&
    !/(?:^|\.)(?:localhost|local|localdomain|internal|lan|home|corp|test|invalid|example|onion|arpa)$/.test(value);
}

export function singleMailbox(value: unknown): string {
  if (typeof value !== "string" || value.length > 254) throw new Error("SMTP_MESSAGE_DENIED");
  const parts = value.split("@");
  if (parts.length !== 2 || parts[0].length > 64 || !/^[A-Za-z0-9](?:[A-Za-z0-9._%+-]*[A-Za-z0-9])?$/.test(parts[0]) ||
      parts[0].includes("..") || !publicMailHostname(parts[1])) throw new Error("SMTP_MESSAGE_DENIED");
  return value;
}

export function parseEmailSettings(input: unknown): EmailSettings {
  if (!input || typeof input !== "object" || Array.isArray(input) || Object.getPrototypeOf(input) !== Object.prototype ||
      Reflect.ownKeys(input).map(String).sort().join() !== "clientOrigin,enabled,from,host,port,tlsMode") throw new Error("Invalid email settings");
  const settings = input as EmailSettings;
  if (typeof settings.enabled !== "boolean" || ![465, 587].includes(settings.port) ||
      settings.tlsMode !== (settings.port === 465 ? "implicit" : "starttls") ||
      typeof settings.host !== "string" || typeof settings.from !== "string" || typeof settings.clientOrigin !== "string") throw new Error("Invalid email settings");
  if (settings.host || settings.enabled) if (!publicMailHostname(settings.host)) throw new Error("Invalid SMTP host");
  if (settings.from || settings.enabled) singleMailbox(settings.from);
  if (settings.clientOrigin || settings.enabled) {
    const origin = new URL(settings.clientOrigin);
    if (origin.origin !== settings.clientOrigin || origin.protocol !== "https:" || !publicMailHostname(origin.hostname) ||
        origin.port || origin.username || origin.password || origin.pathname !== "/" || origin.search || origin.hash) throw new Error("Invalid client origin");
  }
  return Object.freeze({ enabled: settings.enabled, host: settings.host, port: settings.port, tlsMode: settings.tlsMode,
    from: settings.from, clientOrigin: settings.clientOrigin });
}

export function defaultEmailSettings(): EmailSettings {
  return { enabled: false, host: "", port: 465, tlsMode: "implicit", from: "", clientOrigin: "" };
}
