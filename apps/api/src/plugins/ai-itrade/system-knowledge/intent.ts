import { SYSTEM_DOMAINS, type SearchIntent, type SystemDomain } from "./types";

export function leadContactName(query: string): string | undefined {
  const text = query.normalize("NFKC").trim().replace(/[。!?？！]+$/u, "").replace(/[吗么呢]$/u, "").trimEnd();
  if (!/线索|\bleads?\b/i.test(text)) return;
  const tail = text.match(/(?:叫(?:作|做)?|名为|(?:姓名|联系人)\s*(?:是|为|:)|(?:named|called)\s+)(.+)$/iu)?.[1]
    ?? text.match(/线索(?:列表)?(?:中|里|里面)?\s*(?:有没有|是否有)\s*(?:(?:一[个位名])\s*)?(.+)$/u)?.[1];
  const name = tail?.trim().replace(/的(?:客户|线索|联系人)$|\s+in (?:the )?leads?$/iu, "").trim()
    .replace(/^["“‘「『]|["”’」』]$/gu, "").trim();
  if (!name || name.length > 100 || /客户|联系人|线索|记录|邮箱|电话|付款|负责|跟进|有没有|是否/u.test(name)) return;
  if (/^\p{L}[\p{L}\p{M} .·'’-]*$/u.test(name) && !/\b(?:contact|email|phone|status|campaign|leads?)\b/i.test(name)) return name;
}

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
  let remaining = protectedQuery.replace(/刚才|刚刚|最近|最新|上次|上一份|今天|昨天|前天|昨晚|之前|列出|查询|查找|搜索|告诉我|请问|请介绍|帮我|介绍|解释|说明|讲讲|概述|了解|关于|有关|一下|是什么|什么是|有什么|有哪些|什么时候|哪天|何时|时间|日期|名称|名字|什么|哪些|哪份|多少|有没有|是否|存储|保存|上传|录入|操作|记录|营销任务|贸易文档|业务问答|文档|文件|资料|内容|本人|整个数据库|数据库|整个|全部|所有|系统|本企业|本公司|企业|我的|我|中的|里面|里|的|了|吗|呢|请|\b(?:my|recent|latest|saved|uploaded|what|which|is|are|the|a|an|file|document|please|introduce|explain)\b/gi, " ");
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
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "";
  if (Array.isArray(value)) return value.map(sourceText).join("\n");
  if (value && typeof value === "object") return Object.values(value).map(sourceText).filter(Boolean).join("\n");
  return "";
}
export function excerpt(text: string, terms: readonly string[]): string {
  const positions = [...new Set(terms.map(t => text.toLowerCase().indexOf(t)).filter(i => i >= 0))].sort((a, b) => a - b);
  if (!positions.length) return text.slice(0, 2400).trim();
  const ranges: [number, number][] = [];
  for (const at of positions) {
    const start = Math.max(0, at - 180), end = Math.min(text.length, start + 1000);
    const last = ranges.at(-1);
    if (last && start <= last[1]) last[1] = Math.max(last[1], end);
    else ranges.push([start, end]);
  }
  return ranges.map(([a, b]) => text.slice(a, b).trim()).join("\n[…]\n").slice(0, 2400);
}
export function matches(text: string, intent: SearchIntent): boolean {
  // Exact identifiers in metadata questions stay strict. Natural language uses OR recall and ranked coverage.
  return !intent.terms.length || (intent.personal || intent.recent
    ? intent.terms.every(term => text.toLowerCase().includes(term))
    : intent.terms.some(term => text.toLowerCase().includes(term)));
}
export function relevance(text: string, terms: readonly string[]): number {
  const normalized = text.normalize("NFKC").toLowerCase();
  return terms.reduce((score, term) => score + (normalized.includes(term) ? 1 : 0), 0) / Math.max(1, terms.length);
}
export function metadataQuestion(query: string): boolean {
  return /(?:上传|保存|录入|操作|存储).*(?:什么文档|什么文件|哪份|哪些|有哪些|什么时候|哪天|时间|日期|名称|名字)|(?:文件名|文档名|上传时间|保存时间)|(?:最近|刚才|刚刚).*(?:是什么|有哪些|了什么)|(?:我的文件|我的文档)有哪些/.test(query) &&
    !/总结|概括|分析|风险|条款|条件|付款|交付|区别|对比|解释|为什么|怎么|如何/.test(query);
}
export function continuesSources(query: string, previous: readonly { title: string; excerpt: string }[]): boolean {
  if (/它|这份|那份|这个|那个|这些|那些|上述|前面|刚才|继续|再详细|再说|具体呢|为什么|然后呢|还有呢/.test(query)) return true;
  const followup = query.trim();
  if (/^(?:请|能否|可以|能不能)?\s*(?:再简短一点|再简洁一点|简短一点|举个例子|列成清单|用表格|整理成表格|总结成三条要点|给出行动清单|下一步怎么做|有什么风险|有哪些风险需要留意)[。！？!?\s]*$/u.test(followup) ||
      /^(?:please\s+)?(?:make (?:it|that) shorter|summari[sz]e (?:it|that)(?: in three points)?|put (?:it|that) in a table|what (?:should (?:i|we) do next|are the risks)|give (?:me|us) an example)[.!?\s]*$/i.test(followup)) return true;
  const terms = searchIntent(query).terms;
  return query.length <= 24 && terms.length > 0 && previous.some(c => terms.some(t => (c.title + "\n" + c.excerpt).toLowerCase().includes(t)));
}
export function followupRetrievalQuery(question: string, previousQuestion: string): string {
  const context = previousQuestion.slice(0, Math.max(0, Math.min(250, 499 - question.length))).trim();
  return context ? `${question} ${context}` : question;
}
export function matchesTime(at: string | undefined, intent: SearchIntent): boolean {
  return !intent.from || !!at && at >= intent.from && at < intent.to!;
}
