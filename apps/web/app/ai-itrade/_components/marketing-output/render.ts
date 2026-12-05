import type { MarketingResultExport, MarketingResultVersion } from "../marketing-workbench/marketing-generation-api";
import type { MarketingChannel, MarketingDraft, MarketingOutputMode } from "../marketing-workbench/types";

export type MarketingChannelExport = Readonly<{ kind: "channel"; channel: MarketingChannel; representation: "text" | "poster"; action: "download" | "copy" }>;
export type MarketingOutputRepresentation = "poster" | "html" | MarketingChannelExport;
const marketingLocales: Readonly<Record<string, string>> = { "中文": "zh-CN", "英语": "en", "印尼语": "id", "泰语": "th", "越南语": "vi", "阿拉伯语": "ar", "西班牙语": "es", "葡萄牙语": "pt" };
const marketingCtas: Readonly<Record<string, string>> = { "中文": "了解产品详情", "英语": "Explore the details", "印尼语": "Lihat detail produk", "泰语": "ดูรายละเอียดผลิตภัณฑ์",
  "越南语": "Tìm hiểu sản phẩm", "阿拉伯语": "اكتشف تفاصيل المنتج", "西班牙语": "Ver detalles del producto", "葡萄牙语": "Conheça o produto" };
export type MarketingLandingTemplate = Readonly<{ heading: string; body: string; ctaText: string }>;
export type MarketingOutputRequest = Readonly<{
  enterpriseId: string; taskId: string; sourceRevision: number; generationId: string; resultRevision: number;
  language: string; outputMode: MarketingOutputMode; template: MarketingLandingTemplate;
}>;
export type MarketingOutputIntegration = Readonly<{
  canPublish: boolean; publishing?: boolean;
  publication?: Readonly<{ enterpriseId: string; taskId: string; sourceRevision: number; generationId: string; resultRevision: number;
    status: "published" | "withdrawn"; publicUrl?: string }>;
  publications?: readonly NonNullable<MarketingOutputIntegration["publication"]>[];
  onPublish?: (output: MarketingOutputRequest) => void | Promise<void>;
}>;

export function escapeMarketingText(value: string): string {
  const text = Array.from(value).filter(character => {
    const point = character.codePointAt(0)!;
    return [9, 10, 13].includes(point) || point >= 32 && point <= 0xd7ff || point >= 0xe000 && point <= 0xfffd || point >= 0x10000;
  }).join("");
  return text.replace(/[&<>"']/g,
    character => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]!);
}
function boundedText(value: unknown, maximum: number): string {
  if (typeof value !== "string" || !value.trim() || value.length > maximum || !escapeMarketingText(value).trim()) throw new Error("Saved marketing output unavailable");
  return value.trim();
}
export function marketingLandingTemplate(version: MarketingResultVersion, language: string): MarketingLandingTemplate {
  const text = boundedText(version.text, 20000);
  const paragraphs = text.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  let heading = "";
  for (const character of Array.from(paragraphs[0])) {
    if (heading.length + character.length > 120) break;
    heading += character;
  }
  return { heading, body: text, ctaText: marketingCtas[language] ?? marketingCtas["中文"] };
}
export function renderMarketingHtml(template: MarketingLandingTemplate, language = "中文"): string {
  const heading = escapeMarketingText(boundedText(template.heading, 120));
  const paragraphs = boundedText(template.body, 20000).split(/\r?\n/).filter(line => line.trim()).map(line => `<p>${escapeMarketingText(line)}</p>`).join("");
  const cta = escapeMarketingText(boundedText(template.ctaText, 80));
  const english = language === "英语";
  const locale = marketingLocales[language] ?? "zh-CN";
  return `<!doctype html><html lang="${locale}" dir="${locale === "ar" ? "rtl" : "ltr"}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; form-action 'none'; base-uri 'none'; frame-src 'none'"><title>${heading}</title><style>*{box-sizing:border-box}html{scroll-behavior:smooth}body{margin:0;color:#143552;background:#f5f9ff;font:16px/1.9 system-ui,'PingFang SC','Microsoft YaHei',sans-serif;overflow-wrap:anywhere}.page{max-width:1080px;margin:auto;padding:32px}header{display:flex;justify-content:space-between;gap:16px;border-bottom:1px solid #dce8f6;padding:0 0 24px;font-size:12px;color:#4a739c}.hero{padding:72px 0 64px;max-width:850px}.eyebrow{letter-spacing:.12em;color:#1976d8;font-size:12px;font-weight:700}h1{font-size:clamp(32px,5.5vw,64px);line-height:1.18;letter-spacing:-.035em;margin:24px 0 32px}a{display:inline-block;text-decoration:none;background:#166bd2;color:#fff;padding:13px 24px;border-radius:8px;font-weight:650}a:focus-visible{outline:3px solid #8fc4ff;outline-offset:4px}.copy{background:#fff;border-radius:20px;padding:40px;box-shadow:0 14px 54px #173b6409;border:1px solid #dce8f6}.copy p{white-space:pre-wrap;margin:0 0 22px}.copy p:last-child{margin:0}footer{padding:30px 0;font-size:12px;color:#6684a2}@media(max-width:600px){.page{padding:22px}.hero{padding:44px 0}.copy{padding:24px}header{flex-wrap:wrap}}@media(prefers-reduced-motion:reduce){html{scroll-behavior:auto}}</style></head><body><main class="page"><header><strong>${english ? "PRODUCT SPOTLIGHT" : "产品与合作"}</strong><span>${english ? "Discover a new possibility" : "从需求出发，探索合作可能"}</span></header><section class="hero"><span class="eyebrow">${english ? "LET’S START A CONVERSATION" : "为下一次合作，打开一页"}</span><h1>${heading}</h1><a href="#details">${cta} ↓</a></section><article class="copy" id="details">${paragraphs}</article><footer>${english ? "Product specifications and cooperation terms are subject to confirmation." : "产品配置与合作条件，请与团队确认。"}</footer></main></body></html>`;
}
function posterLines(value: string, width: number, maximum: number): string[] {
  const lines: string[] = [];
  let line = "", units = 0;
  for (const character of Array.from(value.replace(/\s+/g, " "))) {
    const weight = character.charCodeAt(0) >= 256 ? 1 : /[MW@%]/.test(character) ? 1 : /[A-Z]/.test(character) ? .8 : .65;
    if (units + weight > width) { lines.push(line); line = ""; units = 0; }
    line += character; units += weight;
  }
  if (line) lines.push(line);
  if (lines.length > maximum) return [...lines.slice(0, maximum - 1), `${lines[maximum - 1].slice(0, -1)}…`];
  return lines;
}
export function renderMarketingPoster(template: MarketingLandingTemplate, language = "中文"): string {
  const title = posterLines(boundedText(template.heading, 120), 13, 4);
  const copy = posterLines(boundedText(template.body, 20000), 25, 8);
  const titleMarkup = title.map((line, index) => `<tspan x="88" y="${240 + index * 82}">${escapeMarketingText(line)}</tspan>`).join("");
  const copyMarkup = copy.map((line, index) => `<tspan x="90" y="${760 + index * 44}">${escapeMarketingText(line)}</tspan>`).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1350" viewBox="0 0 1080 1350" role="img" aria-label="${escapeMarketingText(template.heading)}"><rect width="1080" height="1350" fill="#edf5ff"/><path d="M0 0H1080V560L0 700Z" fill="#166bd2"/><circle cx="970" cy="140" r="260" fill="#1976d8"/><circle cx="1080" cy="350" r="170" fill="#3289e6"/><path d="M85 100H190" stroke="#a4d5ff" stroke-width="8"/><text x="88" y="145" fill="#cfe7ff" font-family="sans-serif" font-size="22" letter-spacing="4">${language === "英语" ? "PRODUCT SPOTLIGHT" : "产品与合作"}</text><text fill="#fff" font-family="sans-serif" font-size="64" font-weight="700">${titleMarkup}</text><text fill="#244e78" font-family="sans-serif" font-size="32">${copyMarkup}</text><rect x="88" y="1120" width="904" height="118" rx="18" fill="#fff"/><text x="122" y="1192" fill="#166bd2" font-family="sans-serif" font-size="30" font-weight="700">${escapeMarketingText(template.ctaText)}</text><text x="88" y="1300" fill="#6684a2" font-family="sans-serif" font-size="18">${language === "英语" ? "Marketing poster · Copy excerpt" : "营销海报 · 文案节选"}</text></svg>`;
}
const channelNames = { wechat: "微信朋友圈", x: "X", youtube: "YouTube", bilibili: "Bilibili" } as const;
/** Deterministic presentation of saved text. No generation, invented claims or source truncation. */
export function marketingChannelOutput(version: MarketingResultVersion, language: string, channel: MarketingChannel) {
  if (!Object.hasOwn(channelNames, channel)) throw new Error("Unknown marketing channel");
  const template = marketingLandingTemplate(version, language);
  const original = version.text;
  const chunks = channel === "x" ? Array.from(original).reduce<string[]>((parts, character, index) => {
    if (index % 240 === 0) parts.push("");
    parts[parts.length - 1] += character; return parts;
  }, []) : [original];
  const sections = channel === "x" ? chunks.map((text, index) => ({ label: `帖子 ${index + 1} / ${chunks.length}`, text }))
    : channel === "youtube" ? [{ label: "标题建议 · 原文首行节选", text: template.heading }, { label: "视频说明 · 完整保存文案", text: original }]
      : channel === "bilibili" ? [{ label: "封面标题 · 原文首行节选", text: template.heading }, { label: "投稿简介 · 完整保存文案", text: original }]
        : [{ label: "朋友圈配文 · 完整保存文案", text: original }];
  const text = channel === "wechat" ? original : sections.map(section => `${section.label}\n${section.text}`).join("\n\n");
  const dimensions = channel === "wechat" ? [1080, 1350] : channel === "bilibili" ? [1200, 750] : [1280, 720];
  const [width, height] = dimensions;
  const poster = channel === "wechat" ? renderMarketingPoster(template, language) : (() => {
    const title = posterLines(template.heading, Math.floor((width - 144) / 58) - 1, 3);
    const excerpt = posterLines(template.body, 42, 2);
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeMarketingText(`${channelNames[channel]} 封面：${template.heading}`)}"><rect width="${width}" height="${height}" fill="#edf5ff"/><path d="M0 0H${width}V${height - 220}L0 ${height - 140}Z" fill="#166bd2"/><circle cx="${width - 80}" cy="60" r="230" fill="#1976d8"/><path d="M74 78H170" stroke="#a4d5ff" stroke-width="7"/><text x="74" y="125" fill="#cfe7ff" font-family="sans-serif" font-size="22">${escapeMarketingText(channelNames[channel])} · ${language === "英语" ? "COPY LAYOUT" : "文案排版封面"}</text><text fill="#fff" font-family="sans-serif" font-size="58" font-weight="700">${title.map((line, i) => `<tspan x="72" y="${230 + i * 78}">${escapeMarketingText(line)}</tspan>`).join("")}</text><text fill="#244e78" font-family="sans-serif" font-size="25">${excerpt.map((line, i) => `<tspan x="74" y="${height - 93 + i * 34}">${escapeMarketingText(line)}</tspan>`).join("")}</text><text x="${width - 74}" y="${height - 20}" text-anchor="end" fill="#6684a2" font-family="sans-serif" font-size="16">${language === "英语" ? "Saved copy excerpt · SVG cover" : "保存文案节选 · SVG 封面"}</text></svg>`;
  })();
  return { channel, sections, text, original, poster, width, height,
    note: channel === "x" ? "按每段 240 个字符拆成连续帖子，保留全部原文；这不是平台字数校验，发布前请按账号规则调整。"
      : channel === "wechat" ? "完整保存文案搭配竖版海报。画面文字为节选，配文保留全文。"
        : "从保存原文整理标题与简介，配横版封面；未生成视频或分镜，上传前请准备实际视频。" };
}
export function marketingOutputFile(snapshot: MarketingResultExport, representation: MarketingOutputRepresentation) {
  if (snapshot.format !== "ai-itrade-marketing-result/v1" || snapshot.source.revision !== snapshot.generation.sourceRevision
    || snapshot.source.draft.enterpriseId !== snapshot.generation.enterpriseId || snapshot.generation.status !== "succeeded"
    || snapshot.version.runId !== snapshot.generation.runId || snapshot.version.revision < 1
    || snapshot.version.revision > snapshot.generation.resultRevision) throw new Error("Saved marketing output unavailable");
  if (typeof representation === "object") {
    if (representation.kind !== "channel" || !["text", "poster"].includes(representation.representation) || representation.action !== "download")
      throw new Error("Channel copy requires the authorized host clipboard sink");
    const output = marketingChannelOutput(snapshot.version, snapshot.generation.language, representation.channel);
    return representation.representation === "text" ? { body: output.text, mime: "text/plain;charset=utf-8", extension: "txt" }
      : { body: output.poster, mime: "image/svg+xml;charset=utf-8", extension: "svg" };
  }
  const template = marketingLandingTemplate(snapshot.version, snapshot.generation.language);
  return representation === "html" ? { body: renderMarketingHtml(template, snapshot.generation.language), mime: "text/html;charset=utf-8", extension: "html" }
    : { body: renderMarketingPoster(template, snapshot.generation.language), mime: "image/svg+xml;charset=utf-8", extension: "svg" };
}
export function marketingOutputMode(draft: MarketingDraft): MarketingOutputMode { return draft.outputMode ?? "content"; }
export function safeMarketingPublicUrl(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 2048 || /[\s\\<>"']/.test(value)) return null;
  if (/^\/(?!\/)/.test(value)) return value;
  try { const url = new URL(value); return ["https:", "http:"].includes(url.protocol) && !url.username && !url.password ? url.href : null; }
  catch { return null; }
}
