/** Multer/Busboy decodes a multipart filename parameter as latin1 by default.
 * Decode its UTF-8 bytes BEFORE filename controls are stripped. Already-Unicode
 * names and genuine non-UTF8 legacy names are preserved; never guess missing bytes. */
export function decodeMultipartFilename(value: string): string {
  if (!Array.from(value).every(c => c.codePointAt(0)! <= 255)) return value;
  try { return new TextDecoder("utf-8", { fatal: true }).decode(Buffer.from(value, "latin1")); }
  catch { return value; }
}
