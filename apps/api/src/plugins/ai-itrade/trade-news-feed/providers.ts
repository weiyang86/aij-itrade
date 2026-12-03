import { Parser } from "htmlparser2";
import { createHash } from "node:crypto";
import { isIP } from "node:net";
export type NewsItem = { id: string; title: string; url: string; summary: string; publisher: string; publishedAt: string | null; provider: "wto" | "bocha" };
export const WTO_FEED = "https://www.wto.org/library/rss/latest_news_e.xml";
export function safeNewsUrl(value: string) {
  try { const u = new URL(value); if (!['https:', 'http:'].includes(u.protocol) || u.username || u.password || u.port || isIP(u.hostname.replace(/^\[|\]$/g,'')) || !u.hostname.includes('.') || u.hostname.endsWith('.local')) return null; return u.href; } catch { return null; }
}
function plain(value: string) { let result = ''; const p = new Parser({ ontext: t => { result += t; } }, { decodeEntities: true }); p.end(value); return result.replace(/\s+/g, ' ').trim(); }
function item(provider: NewsItem['provider'], raw: { title: string; url: string; summary: string; publisher: string; date?: string }): NewsItem | null {
  const url = safeNewsUrl(raw.url), title = plain(raw.title), date = raw.date ? new Date(raw.date) : null;
  if (!url || !title || title.length > 500) return null;
  return { id: createHash('sha256').update(provider + ':' + url).digest('hex'), title, url, summary: plain(raw.summary).slice(0, 1500),
    publisher: plain(raw.publisher).slice(0, 100) || provider, publishedAt: date && Number.isFinite(date.getTime()) ? date.toISOString() : null, provider };
}
export function parseWtoFeed(xml: string): NewsItem[] {
  if (Buffer.byteLength(xml) > 1024 * 1024 || /<!DOCTYPE|<!ENTITY/i.test(xml) || !/<rss[\s>]/i.test(xml)) throw new Error('NEWS_FEED_INVALID');
  const rows: NewsItem[] = []; let current: Record<string, string> | null = null, field = '';
  const p = new Parser({ onopentag(name) { if (name === 'item') current = {}; else if (current && ['title','link','description','pubDate'].includes(name)) { field = name; current[field] ??= ''; } },
    ontext(text) { if (current && field) current[field] += text; }, onclosetag(name) { if (name === 'item' && current) { const v = item('wto', { title: current.title ?? '', url: current.link ?? '', summary: current.description ?? '', publisher: 'WTO news', date: current.pubDate }); if (v && (new URL(v.url).hostname === 'wto.org' || new URL(v.url).hostname.endsWith('.wto.org'))) rows.push(v); current = null; field = ''; } else if (name === field) field = ''; } }, { xmlMode: true, decodeEntities: true });
  p.end(xml); if (!rows.length) throw new Error('NEWS_FEED_EMPTY'); return [...new Map(rows.map(v => [v.id, v])).values()].slice(0, 50);
}
export function parseBochaResults(raw: unknown): NewsItem[] {
  const data = raw as { code?: number; data?: { webPages?: { value?: { name?: string; url?: string; summary?: string; snippet?: string; siteName?: string; datePublished?: string; dateLastCrawled?: string }[] } } };
  if (data?.code !== 200 || !Array.isArray(data.data?.webPages?.value)) throw new Error('NEWS_PROVIDER_INVALID');
  return data.data.webPages.value.slice(0, 10).map(v => item('bocha', { title: v.name ?? '', url: v.url ?? '', summary: v.summary ?? v.snippet ?? '', publisher: v.siteName ?? '博查检索来源', date: v.datePublished })).filter((v): v is NewsItem => v !== null);
}
export async function boundedNewsResponse(response: Response) {
  if (!response.ok || !response.body) throw new Error('NEWS_PROVIDER_UNAVAILABLE');
  const reader = response.body.getReader(), chunks: Uint8Array[] = []; let size = 0;
  try { for (;;) { const r = await reader.read(); if (r.done) break; size += r.value.byteLength; if (size > 1024 * 1024) throw new Error('NEWS_RESPONSE_TOO_LARGE'); chunks.push(r.value); } }
  finally { await reader.cancel().catch(() => undefined); }
  return Buffer.concat(chunks).toString('utf8');
}
