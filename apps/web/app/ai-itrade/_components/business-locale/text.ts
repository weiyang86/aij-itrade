import type { PreferenceLanguage } from "../personal-preferences/types";

/** Only explicitly marked interface copy is translated. Business content never enters this lookup. */
export type BusinessMessages = Readonly<Record<string, readonly [en: string, id: string, th: string, vi: string]>>;
export type MessageValues = Readonly<Record<string, string | number>>;
const indexes = { en: 0, id: 1, th: 2, vi: 3 } as const;
export function businessText(locale: PreferenceLanguage, messages: BusinessMessages, source: string, values: MessageValues = {}): string {
  const text = locale === "zh" ? source : messages[source]?.[indexes[locale]] ?? source;
  return text.replace(/\{([A-Za-z][A-Za-z0-9_]*)\}/g, (whole, key: string) => Object.hasOwn(values, key) ? String(values[key]) : whole);
}
