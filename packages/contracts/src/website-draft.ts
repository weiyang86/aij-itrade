export const WEBSITE_DRAFT_LIMITS = { name: 100, headline: 150, intro: 800, about: 1800, contact: 300, itemTitle: 100, itemText: 650, items: 6, message: 1500, history: 6 } as const;
export const WEBSITE_THEMES = ["ocean", "forest", "ink"] as const;
export type WebsiteTheme = typeof WEBSITE_THEMES[number];
export type WebsiteEntry = Readonly<{ title: string; text: string }>;
export type WebsiteCopy = Readonly<{
  name: string; headline: string; intro: string; about: string;
  products: readonly WebsiteEntry[]; news: readonly WebsiteEntry[];
}>;
export type WebsiteDraft = WebsiteCopy & Readonly<{ contact: string; theme: WebsiteTheme }>;
export type WebsiteTurn = Readonly<{ role: "user" | "assistant"; text: string }>;
export type WebsiteSuggestion = Readonly<{ reply: string; draft: WebsiteCopy | null }>;
export type WebsiteRun =
  | Readonly<{ runId: string; status: "queued" | "running" }>
  | Readonly<{ runId: string; status: "failed"; code: string }>
  | Readonly<{ runId: string; status: "succeeded"; suggestion: WebsiteSuggestion }>;

export function websiteObject(value: unknown, keys: readonly string[]): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value) ||
    Object.keys(value).length !== keys.length || keys.some(key => !Object.hasOwn(value, key))) throw new Error("Invalid website data");
  return value as Record<string, unknown>;
}

export function websiteText(value: unknown, max: number, required = false): string {
  if (typeof value !== "string" || value.length > max) throw new Error("Invalid website text");
  const clean = Array.from(value).filter(character => {
    const code = character.codePointAt(0)!;
    return code === 9 || code === 10 || code === 13 || code >= 32 && code !== 127 && (code < 0xd800 || code > 0xdfff);
  }).join("").trim();
  if (required && !clean) throw new Error("Invalid website text");
  return clean;
}

function websiteEntries(value: unknown): WebsiteEntry[] {
  if (!Array.isArray(value) || value.length > WEBSITE_DRAFT_LIMITS.items) throw new Error("Invalid website entries");
  return value.map(row => {
    const { title, text } = websiteObject(row, ["title", "text"]);
    return { title: websiteText(title, WEBSITE_DRAFT_LIMITS.itemTitle), text: websiteText(text, WEBSITE_DRAFT_LIMITS.itemText) };
  });
}

export function readWebsiteCopy(value: unknown): WebsiteCopy {
  const { name, headline, intro, about, products, news } = websiteObject(value, ["name", "headline", "intro", "about", "products", "news"]);
  const limit = WEBSITE_DRAFT_LIMITS;
  return {
    name: websiteText(name, limit.name), headline: websiteText(headline, limit.headline),
    intro: websiteText(intro, limit.intro), about: websiteText(about, limit.about),
    products: websiteEntries(products), news: websiteEntries(news),
  };
}

export function readWebsiteSuggestion(value: unknown): WebsiteSuggestion {
  const { reply, draft } = websiteObject(value, ["reply", "draft"]);
  return { reply: websiteText(reply, WEBSITE_DRAFT_LIMITS.message, true), draft: draft === null ? null : readWebsiteCopy(draft) };
}

export function readWebsiteRun(value: unknown): WebsiteRun {
  const v = value as Partial<WebsiteRun> | null;
  if (typeof v?.runId !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(v.runId)) throw new Error("Invalid website run");
  const { runId, status } = v;
  if (status === "queued" || status === "running") return { runId, status };
  if (status === "failed") return { runId, status, code: websiteText(v.code, 80, true) };
  if (status === "succeeded") return { runId, status, suggestion: readWebsiteSuggestion(v.suggestion) };
  throw new Error("Invalid website run status");
}
