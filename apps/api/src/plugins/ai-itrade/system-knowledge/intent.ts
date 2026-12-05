import { SYSTEM_DOMAINS, type SearchIntent, type SystemDomain } from "./types";

export function searchIntent(query: string, now = new Date()): SearchIntent {
  const recent = /刚才|刚刚|最近|最新|上次|上一份|今天|昨天|前天|昨晚|之前|recent|latest|last\s+(?:file|document)/i.test(query);
  const recordOperation = /上传|保存|存储|录入|操作|uploaded|saved/i.test(query);
  const personal = recent || /我的|本人|my\b|i\s+(?:saved|uploaded)/i.test(query) || /我/.test(query) && /文档|文件|任务|活动|线索|资料|记录|问答|合同/.test(query) ||
    recordOperation && /我|什么|哪些|哪份|what|which/i.test(query);
  const uploaded = /上传|uploaded/i.test(query);
  const day = query.match(/今天|昨天|前天|昨晚/)?.[0];
  const dayStart = Math.floor((now.getTime() + 8 * 3600000) / 86400000) * 86400000 - 8 * 3600000;
  const from = day ? dayStart - (day === "今天" ? 0 : day === "前天" ? 2 : 1) * 86400000 : undefined;
  const domains: SystemDomain[] = [];
  if (/贸易|合同|发票|报关|装箱|trade|invoice|contract/i.test(query)) domains.push("trade-documents");
  if (/营销|marketing/i.test(query)) domains.push("marketing-tasks");
  if (/活动|campaign/i.test(query)) domains.push("campaigns");
  if (/线索|lead/i.test(query)) domains.push("leads");
  if (/知识|资料|knowledge/i.test(query)) domains.push("knowledge");
  if (/业务问答|业务问题|business question/i.test(query)) domains.push("business-questions");
  if (!domains.length && /文件|文档|file|document/i.test(query)) domains.push("files", "trade-documents", "knowledge");
  const filenames: string[] = [];
  // Protect filenames before removing question words: e.g. “贸易文档.pdf” is an exact name, not a stop word.
  const protectedQuery = query.normalize("NFKC").toLowerCase().replace(/[\p{L}\p{N}_-]+\.(?:pdf|txt|csv|xlsx?|docx?|pptx?|png|jpe?g|webp)(?=$|[^a-z0-9_])/gu, token => {
    const name = token.replace(/^(?:(?:刚才|刚刚|最近|最新|我|本人|曾经|保存|存储|上传|录入|的|了|一份|一个|文件名是|文件名为|文档名是|文档名为|名为|名叫|叫作|叫|查询|查找|查看|看看|查|请|帮忙|帮我))+/u, "");
    filenames.push(name); return ` skfilename${filenames.length - 1} `;
  });
  let remaining = protectedQuery.replace(/刚才|刚刚|最近|最新|上次|上一份|今天|昨天|前天|昨晚|之前|查询|查找|搜索|告诉我|请问|请介绍|帮我|介绍|解释|说明|讲讲|概述|了解|关于|有关|一下|是什么|什么是|有什么|有哪些|什么时候|哪天|何时|时间|日期|名称|名字|什么|哪些|哪份|多少|有没有|是否|存储|保存|上传|录入|操作|记录|营销任务|贸易文档|业务问答|文档|文件|资料|内容|本人|整个数据库|数据库|整个|全部|所有|系统|本企业|本公司|企业|我的|我|中的|里面|里|的|了|吗|呢|请|\b(?:my|recent|latest|saved|uploaded|what|which|is|are|the|a|an|file|document|please|introduce|explain)\b/gi, " ");
  if (personal || recent || /有哪些|列出|查询|搜索|查找/.test(query)) remaining = remaining.replace(/营销|贸易|活动|线索|知识|任务/g, " ");
  const segmenter = new Intl.Segmenter("zh", { granularity: "word" });
  // Keep explicit filenames intact; separate Latin identifiers from Chinese question wording.
  const tokens = remaining.match(/[\p{L}\p{N}_-]+(?:\.[\p{L}\p{N}_-]+)+|[a-z0-9_-]+|[\p{Script=Han}]+/gu) ?? [];
  const terms = tokens.flatMap(token => /^skfilename\d+$/.test(token) ? [filenames[Number(token.slice(10))]] : /[a-z0-9_.-]/i.test(token) ? [token] :
    [...segmenter.segment(token)].filter(s => s.isWordLike).map(s => s.segment)).filter(v => v.length >= 2).slice(0, 12);
  // A personal or system-record question can NEVER fall back to a model inventing records.
  return { personal, recent, uploaded, system: personal || recordOperation || /系统|数据库|记录|已保存|已上传|本企业|本公司|有哪些|列出|查询|搜索|查找/.test(query),
    domains: filenames.length ? [...new Set<SystemDomain>([...domains, "files", "trade-documents", "knowledge"])] : domains.length ? domains : SYSTEM_DOMAINS, terms: [...new Set(terms)],
    ...(from !== undefined ? { from: new Date(from).toISOString(), to: new Date(from + 86400000).toISOString() } : {}) };
}
export function sourceText(value: unknown): string {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value.map(sourceText).join("\n");
  if (value && typeof value === "object") return Object.values(value).map(sourceText).filter(Boolean).join("\n");
  return "";
}
export function excerpt(text: string, terms: readonly string[]): string {
  const positions = terms.map(t => text.toLowerCase().indexOf(t)).filter(i => i >= 0);
  const start = positions.length ? Math.min(...positions) : 0;
  return text.slice(Math.max(0, start - 50), Math.max(0, start - 50) + 700).trim();
}
export function matches(text: string, intent: SearchIntent): boolean {
  return !intent.terms.length || intent.terms.every(term => text.toLowerCase().includes(term));
}
export function matchesTime(at: string | undefined, intent: SearchIntent): boolean {
  return !intent.from || !!at && at >= intent.from && at < intent.to!;
}
