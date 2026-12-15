import { readWebsiteCopy, websiteText, WEBSITE_DRAFT_LIMITS, type WebsiteDraft, type WebsiteEntry } from "@aij/contracts";
import { escapeMarketingText as escape } from "../marketing-output/render";
import type { PreferenceLanguage } from "../personal-preferences/types";
import { businessText } from "../business-locale/text";
import { websiteMessages } from "./messages";

const palette = {
  ocean: { dark: "#144252", pale: "#e7f1f1", ink: "#112f39", accent: "#d8f3ed" },
  forest: { dark: "#234735", pale: "#edf3e9", ink: "#192d22", accent: "#e1edcd" },
  ink: { dark: "#282936", pale: "#f0eef4", ink: "#232331", accent: "#ebe3fd" },
} as const;
const locales: Record<PreferenceLanguage, string> = { zh: "zh-CN", en: "en", id: "id", th: "th", vi: "vi" };
const hasEntry = (entry: WebsiteEntry) => !!(entry.title.trim() && entry.text.trim());

export function websiteReady(draft: WebsiteDraft): boolean {
  return !!(draft.name.trim() && draft.headline.trim() && (draft.about.trim() || draft.products.some(hasEntry) || draft.news.some(hasEntry)));
}

export function websiteFilename(name: string): string {
  const safe = Array.from(name.normalize("NFKC").replace(/[^\p{L}\p{N}_-]+/gu, "-").replace(/^-+|-+$/g, "")).slice(0, 54).join("");
  return `${safe || "company"}-website.html`;
}

export function renderWebsite(draft: WebsiteDraft, language: PreferenceLanguage): string {
  const { name, headline, intro, about, products, news } = readWebsiteCopy({
    name: draft.name, headline: draft.headline, intro: draft.intro, about: draft.about, products: draft.products, news: draft.news,
  });
  const contact = websiteText(draft.contact, WEBSITE_DRAFT_LIMITS.contact);
  const colors = Object.hasOwn(palette, draft.theme) ? palette[draft.theme] : palette.ocean;
  const t = (text: string) => escape(businessText(language, websiteMessages, text));
  const paragraphs = (text: string) => text.split(/\r?\n\s*\r?\n/u).filter(value => value.trim()).map(value => `<p>${escape(value)}</p>`).join("");
  const sections: Array<{ id: string; label: string; inner: string }> = [];
  if (about) sections.push({ id: "about", label: "企业介绍", inner: `<div class="bodycopy">${paragraphs(about)}</div>` });
  for (const [id, label, items] of [["products", "产品与服务", products], ["news", "企业新闻", news]] as const) {
    const complete = items.filter(hasEntry);
    if (complete.length) sections.push({ id, label, inner: `<div class="cards">${complete.map(row =>
      `<article><h3>${escape(row.title)}</h3>${paragraphs(row.text)}</article>`).join("")}</div>` });
  }
  if (contact) sections.push({ id: "contact", label: "联系我们", inner: `<div class="bodycopy">${paragraphs(contact)}</div>` });
  const nav = sections.map(section => `<a href="#${section.id}">${t(section.label)}</a>`).join("");
  const body = sections.map(section => `<section class="content" id="${section.id}"><h2>${t(section.label)}</h2>${section.inner}</section>`).join("");
  const nameText = escape(name) || t("企业名称"), headlineText = escape(headline) || nameText;
  return `<!doctype html>
<html lang="${locales[language] ?? "zh-CN"}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; form-action 'none'; base-uri 'none'; object-src 'none'">
<title>${nameText}</title>${intro ? `<meta name="description" content="${escape(intro)}">` : ""}
<style>
*{box-sizing:border-box}html{color-scheme:light}body{margin:0;background:#fff;color:${colors.ink};font:16px/1.7 system-ui,"PingFang SC","Microsoft YaHei",sans-serif;overflow-wrap:anywhere}
a{color:inherit;text-decoration:none}a:hover{text-decoration:underline;text-underline-offset:.28em}a:focus-visible{outline:2px solid currentColor;outline-offset:5px}
.wrap{width:min(100% - 64px,1100px);margin:auto}.bar{background:#fff;border-bottom:1px solid ${colors.pale}}
.top{min-height:70px;display:flex;align-items:center;justify-content:space-between;gap:16px;padding-block:12px}.brand{font-weight:800;line-height:1.3}
nav{display:flex;flex-wrap:wrap;gap:.4rem 1.25rem;font-size:.85rem}nav a{display:inline-flex;align-items:center;min-height:32px}
.hero{position:relative;isolation:isolate;background:${colors.dark};color:#fff}
.hero::before{position:absolute;inset:0;z-index:-1;pointer-events:none;content:"";opacity:.16;background-image:linear-gradient(90deg,${colors.dark} 12%,transparent 85%),linear-gradient(${colors.accent} 1px,transparent 1px),linear-gradient(90deg,${colors.accent} 1px,transparent 1px);background-size:auto,36px 36px,36px 36px}
.hero .wrap{padding-block:clamp(2.65rem,7vw,6rem);border-top:3px solid ${colors.accent}}
h1,h2{font-family:inherit;font-weight:770;line-height:1.2}
h1{margin:0;max-width:26ch;font-size:clamp(1.85rem,5.1vw,4.25rem);letter-spacing:-.025em;text-wrap:balance}.hero p{color:${colors.accent};max-width:62ch;margin:1.4rem 0 0}
h2{margin:0 0 1.25rem;font-size:clamp(1.55rem,3vw,2.35rem)}h3{line-height:1.35;margin:0 0 .5rem;font-size:1.12rem}
.content{padding:clamp(1.8rem,5vw,3.8rem) 0;border-bottom:1px solid ${colors.pale}}
.content p,.hero p{white-space:pre-line}.bodycopy{max-width:72ch}.bodycopy p,.cards p{margin:0 0 .7rem}.bodycopy p:last-child,.cards p:last-child{margin-bottom:0}
.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,14rem),1fr));gap:1rem}.cards article{padding:1.25rem;background:${colors.pale};border-top:2px solid ${colors.dark}}
footer{padding-block:1.5rem;font-size:.86rem}footer a{margin-inline-start:1.25rem}
@media(max-width:560px){.wrap{width:calc(100% - 36px)}.top{align-items:flex-start;flex-direction:column;gap:.4rem}.hero .wrap{padding-block:2rem}nav{gap:.2rem .85rem}}
</style></head>
<body id="top"><header class="bar"><div class="wrap top"><a class="brand" href="#top">${nameText}</a>${nav ? `<nav aria-label="${t("官网导航")}">${nav}</nav>` : ""}</div></header>
<main><section class="hero"><div class="wrap"><h1>${headlineText}</h1>${paragraphs(intro)}</div></section>${body ? `<div class="wrap">${body}</div>` : ""}</main>
<footer class="wrap"><strong>${nameText}</strong><a href="#top">${t("返回顶部")} ↑</a></footer></body></html>`;
}
