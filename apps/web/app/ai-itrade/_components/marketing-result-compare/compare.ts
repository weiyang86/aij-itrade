/** Bounded, positional line comparison. No HTML parsing or quadratic diff matrix. */
export type ComparedLine = Readonly<{ number: number; left: string | null; right: string | null; changed: boolean }>;
export type TextComparison = Readonly<{ mode: "lines"; lines: readonly ComparedLine[]; changed: number }>
  | Readonly<{ mode: "columns"; reason: string }>;
export const COMPARE_LIMITS = { characters: 12000, lines: 240, lineLength: 1200 } as const;
const complexCharacter = (line: string) => Array.from(line).some(character => {
  const code = character.charCodeAt(0);
  return (code < 32 && code !== 9 && code !== 13) || code === 127 || (code >= 0x202a && code <= 0x202e) || (code >= 0x2066 && code <= 0x2069);
});

export function compareSavedText(left: string, right: string): TextComparison {
  if (left.length > COMPARE_LIMITS.characters || right.length > COMPARE_LIMITS.characters) {
    return { mode: "columns", reason: "长文使用双栏原文查看，避免比较阻塞。" };
  }
  // Preserve every original character in the fallback and line display, including CR.
  const a = left.split("\n"), b = right.split("\n");
  if (a.length > COMPARE_LIMITS.lines || b.length > COMPARE_LIMITS.lines
    || [...a, ...b].some(line => line.length > COMPARE_LIMITS.lineLength || complexCharacter(line))) {
    return { mode: "columns", reason: "行数、单行长度或复杂控制字符超出比较边界，已改为双栏原文。" };
  }
  const lines = Array.from({ length: Math.max(a.length, b.length) }, (_, i) => ({
    number: i + 1, left: a[i] ?? null, right: b[i] ?? null, changed: a[i] !== b[i],
  }));
  return { mode: "lines", lines, changed: lines.filter(line => line.changed).length };
}
