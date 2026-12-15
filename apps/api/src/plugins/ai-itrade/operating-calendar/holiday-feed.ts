const ROOT = "https://www.officeholidays.com";
const MAX_BYTES = 256_000;

export const marketFeeds = {
  CN: "china",
  SG: "singapore",
  MY: "malaysia",
  TH: "thailand",
  VN: "vietnam",
  ID: "indonesia",
  PH: "philippines",
} as const;

export type CalendarMarket = keyof typeof marketFeeds;
export type Holiday = { date: string; end: string; title: string; url: string; regional: boolean };
export type MarketHolidays = { market: CalendarMarket; fetchedAt: string; holidays: Holiday[] };
export type CalendarSnapshot = { month: string; markets: MarketHolidays[]; unavailable: CalendarMarket[] };

const dateFormat = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Shanghai", dateStyle: "short" });
export function calendarMonth(now: Date) {
  return dateFormat.format(now).slice(0, 7);
}

function isoDate(raw: string) {
  if (!/^\d{8}$/.test(raw)) return "";
  const date = raw.replace(/^(\d{4})(\d{2})(\d{2})$/, "$1-$2-$3");
  const parsed = new Date(date);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date ? date : "";
}

function safeSource(raw: string, slug: string) {
  try {
    const link = new URL(raw);
    if (link.origin === ROOT && !link.username && !link.password && link.pathname.startsWith("/holidays/" + slug + "/")) {
      return ROOT + link.pathname;
    }
  } catch { /* A missing event URL falls back to the country page. */ }
  return ROOT + "/countries/" + slug;
}

export function parseHolidayFeed(body: string, market: CalendarMarket, month: string): Holiday[] {
  const feed = body.replace(/\r?\n[ \t]/g, "").split(/\r?\n/);
  if (feed[0]?.replace(/^\uFEFF/, "") !== "BEGIN:VCALENDAR" || !feed.includes("END:VCALENDAR")) throw new Error("Invalid holiday calendar");
  const slug = marketFeeds[market], year = Number(month.slice(0, 4));
  const result = new Map<string, Holiday>();
  let fields: Record<string, string> | undefined;
  for (const line of feed) {
    if (line === "BEGIN:VEVENT") { fields = {}; continue; }
    if (!fields) continue;
    if (line === "END:VEVENT") {
      const date = isoDate(fields.DTSTART ?? ""), end = isoDate(fields.DTEND ?? "");
      const title = (fields.SUMMARY ?? "").replace(/^[^:]+:\s*/, "").replace(/\\([,;\\])/g, "$1").trim().slice(0, 150);
      const eventYear = Number(date.slice(0, 4));
      if (date && title && eventYear >= year - 1 && eventYear <= year + 1) {
        const duration = (Date.parse(end) - Date.parse(date)) / 86400_000;
        const holiday = {
          date, end: duration > 0 && duration <= 14 ? end : new Date(Date.parse(date) + 86400_000).toISOString().slice(0, 10),
          title, url: safeSource(fields.URL ?? "", slug), regional: /regional holiday/i.test(title),
        };
        result.set(date + ":" + title, holiday);
      }
      fields = undefined;
      continue;
    }
    const colon = line.indexOf(":");
    if (colon < 0) continue;
    const name = line.slice(0, colon).split(";")[0];
    if (name === "DTSTART" || name === "DTEND" || name === "SUMMARY" || name === "URL") {
      fields[name] = line.slice(colon + 1);
    }
  }
  const holidays = [...result.values()].sort((a, b) => a.date.localeCompare(b.date));
  if (!holidays.some(holiday => holiday.date.startsWith(String(year))) || holidays.length > 360) throw new Error("Incomplete holiday calendar");
  return holidays;
}

export async function fetchMarketHolidays(market: CalendarMarket, month: string, signal: AbortSignal): Promise<MarketHolidays> {
  const response = await fetch(ROOT + "/ics/" + marketFeeds[market], { signal, redirect: "error" });
  if (!response.ok || !response.body) throw new Error("Holiday calendar unavailable");
  const reader = response.body.getReader(), decoder = new TextDecoder();
  let bytes = 0, text = "";
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > MAX_BYTES) throw new Error("Holiday calendar exceeds size limit");
      text += decoder.decode(value, { stream: true });
    }
    const holidays = parseHolidayFeed(text + decoder.decode(), market, month);
    return { market, fetchedAt: new Date().toISOString(), holidays };
  } finally {
    await reader.cancel().catch(() => {});
  }
}
