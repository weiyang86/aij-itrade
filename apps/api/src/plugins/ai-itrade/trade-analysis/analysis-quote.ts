const han = (value: string) => /^\p{Unified_Ideograph}$/u.test(value);
const whitespace = (value: string) => /^\s$/u.test(value);

/** Index each canonical UTF-16 unit back into the unchanged saved source. */
function canonical(text: string) {
  let value = "";
  const starts: number[] = [], ends: number[] = [];
  for (let offset = 0; offset < text.length;) {
    const character = String.fromCodePoint(text.codePointAt(offset)!);
    if (whitespace(character)) {
      let end = offset + character.length;
      while (end < text.length && whitespace(String.fromCodePoint(text.codePointAt(end)!))) end++;
      // Only Han-to-Han layout gaps disappear. ASCII words and numbers retain a separator.
      const previous = Array.from(text.slice(Math.max(0, offset - 2), offset)).at(-1) ?? "";
      const next = end < text.length ? String.fromCodePoint(text.codePointAt(end)!) : "";
      if (!han(previous) || !han(next)) { value += " "; starts.push(offset); ends.push(end); }
      offset = end;
    } else {
      value += character;
      for (let unit = 0; unit < character.length; unit++) { starts.push(offset + unit); ends.push(offset + unit + 1); }
      offset += character.length;
    }
  }
  return { value, starts, ends };
}

export function exactAnalysisQuote(source: string, quote: string, occurrence: unknown): { quote: string; occurrence: number; start: number; end: number } | null {
  if (!quote.trim() || quote.length > 500) return null;
  const first = source.indexOf(quote);
  if (first >= 0) {
    const selected = occurrence === undefined && source.indexOf(quote, first + 1) < 0 ? 1 : occurrence;
    if (typeof selected !== "number" || !Number.isSafeInteger(selected) || selected < 1 || selected > source.length) return null;
    let start = first;
    for (let index = 1; index < selected; index++) { start = source.indexOf(quote, start + 1); if (start < 0) return null; }
    return { quote, occurrence: selected, start, end: start + quote.length };
  }
  if (occurrence !== undefined && occurrence !== 1) return null;
  const mapped = canonical(source), expected = canonical(quote).value;
  if (!expected.trim()) return null;
  const position = mapped.value.indexOf(expected);
  if (position < 0 || mapped.value.indexOf(expected, position + 1) >= 0) return null;
  const start = mapped.starts[position], end = mapped.ends[position + expected.length - 1];
  const original = source.slice(start, end);
  if (original.length > 500 || !original.trim() || source.indexOf(original) !== start || source.indexOf(original, start + 1) >= 0) return null;
  return { quote: original, occurrence: 1, start, end };
}
