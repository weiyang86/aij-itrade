import { createHash } from "node:crypto";

/** JSON UTF8 with recursively sorted object keys (JS UTF16 lexical order), unchanged array
 * order and JSON.stringify scalar spelling. Reject values JSON would silently drop/coerce.
 */
export function canonicalJson(value: unknown): string {
  const active = new Set<object>();
  function encode(item: unknown): string {
    if (item === null || typeof item === "boolean" || typeof item === "string") return JSON.stringify(item);
    if (typeof item === "number" && Number.isFinite(item)) return JSON.stringify(item);
    if (typeof item !== "object" || item === null || active.has(item)) throw new TypeError("Evidence must contain only finite JSON values");
    const prototype = Object.getPrototypeOf(item);
    if (!Array.isArray(item) && prototype !== Object.prototype && prototype !== null) throw new TypeError("Evidence must contain JSON objects");
    if (Object.getOwnPropertySymbols(item).length) throw new TypeError("Symbol keys are not JSON");
    active.add(item);
    try {
      if (Array.isArray(item)) {
        if (Object.getOwnPropertyNames(item).length !== item.length + 1 || Object.keys(item).length !== item.length) throw new TypeError("Sparse or extended arrays are not JSON");
        return "[" + Array.from({ length: item.length }, (_, index) => {
          const descriptor = Object.getOwnPropertyDescriptor(item, String(index));
          if (!descriptor || !("value" in descriptor)) throw new TypeError("Accessors are not JSON");
          return encode(descriptor.value);
        }).join(",") + "]";
      }
      const keys = Object.getOwnPropertyNames(item).sort();
      return "{" + keys.map(key => {
        const descriptor = Object.getOwnPropertyDescriptor(item, key)!;
        if (!descriptor.enumerable || !("value" in descriptor)) throw new TypeError("Hidden/accessor properties are not JSON");
        return JSON.stringify(key) + ":" + encode(descriptor.value);
      }).join(",") + "}";
    } finally { active.delete(item); }
  }
  return encode(value);
}
export const evidenceSha256 = (value: string | Uint8Array) => createHash("sha256").update(value).digest("hex");
