import { CATALOG_MAX_BYTES } from "./industry-catalog.dto";

/** One field policy for original imports and correction attempts; no storage/authority owner. */
export const normalizeCatalogField = (text: string): string => text.replaceAll("\r\n", "\n").trim().normalize("NFC");
const validText = (text: string, bytes: number): boolean => !!text && Buffer.from(text, "utf8").toString("utf8") === text && Buffer.byteLength(text, "utf8") <= bytes &&
  [...text].every(char => { const code = char.codePointAt(0)!; return (code >= 32 || code === 9 || code === 10) && (code < 127 || code > 159); });
export function catalogFieldsValid([documentCode, title, content]: readonly string[]): boolean {
  return /^[a-z0-9][a-z0-9._-]{1,79}$(?![\s\S])/.test(documentCode) && validText(title, 640) && title.length <= 160 && validText(content, CATALOG_MAX_BYTES) && content.length <= 50000;
}
