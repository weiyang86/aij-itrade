export const TRADE_TEXT_CHARACTERS = 60_000;
export const TRADE_TEXT_BYTES = 180_000;
export const TRADE_ANALYSIS_FIELDS_BYTES = 4_000;
export const TRADE_ANALYSIS_INPUT_BYTES = TRADE_TEXT_BYTES + TRADE_ANALYSIS_FIELDS_BYTES + 32;

export function validTradeModelText(value: unknown): value is string {
  return typeof value === "string" && !!value.trim() && value.length <= TRADE_TEXT_CHARACTERS
    && Buffer.byteLength(value, "utf8") <= TRADE_TEXT_BYTES && !value.includes("\0")
    && !/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(value);
}
