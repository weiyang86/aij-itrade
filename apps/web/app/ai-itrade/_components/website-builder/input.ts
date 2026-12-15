/** Keep typing whitespace intact and never split a surrogate pair at a field limit. */
export function capWebsiteInput(value: string, limit: number): string {
  if (value.length <= limit) return value;
  const text = value.slice(0, limit);
  const last = text.charCodeAt(text.length - 1);
  return last >= 0xd800 && last <= 0xdbff ? text.slice(0, -1) : text;
}
