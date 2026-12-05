import { Inject, Injectable, ServiceUnavailableException } from "@nestjs/common";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import type { BusinessAccessPort } from "../business-access/types";
import { ITRADE_SYSTEM_KNOWLEDGE_OWNERS, type SystemKnowledgeOwners } from "./ports";
import { businessHref, queryBusinessRecords } from "./record-query";
import { excerpt, matches, matchesTime, sourceText } from "./intent";
import type { SearchIntent, SystemCitation, SystemCoverage, SystemDomain } from "./types";

// Every reused owner explicitly supports a 100-row page. Keep the SAME bounded
// scan size in one original page, rather than rejecting every ordinary 21-row library.
const PAGE = 100, MAX_ROWS = 100;
const unavailable = () => new ServiceUnavailableException({ code: "SYSTEM_SEARCH_UNAVAILABLE" });
type Page<T> = { items: readonly T[]; total: number };
/** Bounded server-only owner composition. Limits are explicit, never converted into an empty search. */
async function scan<T>(read: (page: number) => Promise<Page<T>>) {
  const items: T[] = []; let total = -1, limited = false;
  for (let page = 1; page <= MAX_ROWS / PAGE; page++) {
    const result = await read(page);
    if (!result || !Number.isSafeInteger(result.total) || result.total < 0 || !Array.isArray(result.items) || result.items.length > PAGE || result.items.length > result.total) throw unavailable();
    // Original public pages do not expose a shared snapshot token. A multi-page scan cannot prove absence.
    if (page > 1) limited = true;
    if (total !== -1 && total !== result.total) limited = true;
    total = result.total; items.push(...result.items);
    if (items.length >= total) break;
    if (result.items.length < PAGE) { limited = true; break; }
  }
  return { items, limited: limited || total > items.length };
}

@Injectable()
export class SystemKnowledgeSourcesService {
  constructor(@Inject("ITRADE_BUSINESS_ACCESS") private readonly access: BusinessAccessPort,
    @Inject(ITRADE_SYSTEM_KNOWLEDGE_OWNERS) private readonly owners: SystemKnowledgeOwners) {}

  async search(request: ClientRequest, enterpriseId: string, intent: SearchIntent) {
    const citations: SystemCitation[] = [], coverage: SystemCoverage[] = [];
    const q = { enterpriseId }, pageInput = (page: number) => ({ ...q, page, pageSize: PAGE });
    const memberId = request.clientClaims!.sub;
    const add = (domain: SystemDomain, id: string, title: string, text: string, extra: Partial<SystemCitation>) => {
      const at = intent.uploaded ? extra.uploadedAt : extra.operatedAt ?? extra.savedAt ?? extra.uploadedAt;
      if (matches(title + "\n" + text, intent) && matchesTime(at, intent)) citations.push({ domain, id, title, excerpt: excerpt(text, intent.terms),
        source: "系统保存记录", href: businessHref(domain, id, enterpriseId), synthetic: false, ...extra });
    };
    for (const domain of intent.domains) {
      let limited = false, note: string | undefined;
      if (domain === "trade-documents" || domain === "marketing-tasks") {
        const kind = domain === "trade-documents" ? "trade-document" : "marketing-task";
        citations.push(...await this.access.run(request, "view", { enterpriseId, kind, event: `${kind}.list` },
          scope => queryBusinessRecords(scope, intent, kind === "trade-document", this.owners.fileProjectId())));
        note = "检索标题、当前字段与已保存任务/文档版本；最多显示 20 条。未检索独立 AI 识别、报告及生成文案正文。";
      } else if (domain === "files") {
        const rows = await scan(page => this.owners.files.list({ page, pageSize: PAGE }, request.client!)); limited = rows.limited;
        for (const f of rows.items) add(domain, f.id, f.originalName, "仅文件元数据；未读取附件正文。", {
          source: "本人文件库 · 上传元数据", uploadedAt: new Date(f.createdAt).toISOString(),
          file: { originalName: f.originalName, mimeType: f.mimeType, size: f.size, status: f.status },
        });
        note = "本人文件库的名称和上传元数据；附件原文需已保存到相应业务记录。";
      } else if (domain === "campaigns") {
        const rows = await scan(page => this.owners.campaigns.list(request, pageInput(page))); limited = rows.limited;
        for (const c of rows.items) {
          const d = await this.owners.campaigns.detail(request, c.id, q);
          const versions = await scan(page => this.owners.campaigns.versions(request, c.id, pageInput(page))); limited ||= versions.limited;
          const mine = versions.items.filter(v => v.actorMemberId === memberId);
          if (intent.personal && c.createdByMemberId !== memberId && !mine.length) continue;
          const versionsInScope = intent.personal ? mine : versions.items;
          const selected = versionsInScope.filter(v => matchesTime(v.createdAt, intent) && matches(sourceText([v.template, d.sourceText]), intent))
            .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.revision - a.revision)[0];
          if (selected) add(domain, c.id, selected.template.heading, sourceText([selected.template, d.sourceText]), {
            source: "活动保存版本原文；资料保存时间为当前草稿时间", savedAt: c.updatedAt,
            operatedAt: selected.createdAt, revision: selected.revision, synthetic: c.synthetic });
          else if (!intent.personal || c.createdByMemberId === memberId) add(domain, c.id, d.template.heading, sourceText([d.template, d.sourceText]), {
            source: "活动当前草稿 · 创建归属记录", savedAt: c.updatedAt, operatedAt: intent.personal ? c.createdAt : c.updatedAt,
            revision: c.revision, synthetic: c.synthetic });
        }
      } else if (domain === "leads") {
        const rows = await scan(page => this.owners.leads.list(request, pageInput(page))); limited = rows.limited;
        for (const l of rows.items) {
          const d = await this.owners.leads.detail(request, l.id, q);
          // Original detail is capped at 100 changes. Mark that boundary rather than implying all history.
          if (d.changes.length >= 100) limited = true;
          const changes = intent.personal ? d.changes.filter(v => v.actorMemberId === memberId) : d.changes;
          if (intent.personal && l.recordedByMemberId !== memberId && !changes.length) continue;
          const title = `${l.contactName}${l.company ? " · " + l.company : ""}`;
          const selected = changes.filter(v => matchesTime(v.createdAt, intent) && matches(sourceText([title, l.message, l.email, l.phone, v.note]), intent))
            .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.revision - a.revision)[0];
          if (intent.personal && !selected && l.recordedByMemberId !== memberId) continue;
          add(domain, l.id, title, sourceText([l.message, selected?.note ?? l.note, l.email, l.phone]),
            { source: l.source === "manual" ? "人工线索及跟进版本" : "活动表单线索及跟进版本", savedAt: l.updatedAt,
              operatedAt: selected?.createdAt ?? l.createdAt, revision: selected?.revision ?? l.revision, synthetic: l.synthetic,
              href: `/ai-itrade/campaigns?${new URLSearchParams({ enterpriseId, campaignId: l.campaignId, leadId: l.id })}` });
        }
      } else if (domain === "business-questions") {
        const rows = await scan(page => this.owners.questions.list(request, pageInput(page))); limited = rows.limited;
        for (const item of rows.items) {
          const d = await this.owners.questions.detail(request, item.id, q);
          add(domain, item.id, item.title, sourceText(d.answer ?? { summary: "该业务问答尚无已保存答案。" }),
            { source: "本人业务问答 · 已保存答案", savedAt: item.updatedAt, operatedAt: item.createdAt, synthetic: d.snapshot.synthetic });
        }
      } else if (domain === "knowledge") {
        if (!intent.personal) {
          const result = await this.owners.knowledge.queryUnified(request, { ...q, query: intent.terms.join(" ") || "资料" });
          for (const c of result.citations) citations.push({ id: c.documentId, domain, title: c.title, excerpt: c.excerpt,
            savedAt: c.updatedAt, source: "原知识 owner · 本人及本企业有效共享资料的原文依据", href: businessHref(domain, c.documentId, enterpriseId), synthetic: false });
        }
        // The existing query-source owner permits read-only users WITHOUT knowledge.manage.
        const own = await this.access.run(request, "view", { enterpriseId, kind: "enterprise-knowledge", event: "enterprise-knowledge.query" }, async scope => {
          const c = { ...scope, claims: request.clientClaims!, correlationId: request.correlationId, visibility: "own" as const };
          const rows = await scan(page => this.owners.knowledgeOwner.listQueryableVersionSources(c, { page, pageSize: PAGE }));
          const items = [];
          for (const ref of rows.items) {
            if (ref.authorMemberId !== scope.memberId) throw unavailable();
            const d = await this.owners.knowledgeOwner.readAuthorizedVersion(c, { ...ref, currentOnly: true }, "workspace.knowledge.query",
              () => this.owners.knowledgeOwner.assertQueryAccess(c));
            items.push({ ...d, synthetic: scope.synthetic });
          }
          return { ...rows, items };
        });
        limited = own.limited;
        for (const d of own.items) add(domain, d.documentId, d.title, d.content, { source: "本人知识资料 · 当前已保存原文版本",
          savedAt: d.savedAt, operatedAt: d.savedAt, revision: d.sourceRevision, synthetic: d.synthetic });
        note = "本人当前有效原文版本及原 queryUnified 有效共享检索；不扫描撤回共享、失效资料或知识旧版本。";
      }
      coverage.push({ domain, status: limited ? "limited" : "searched",
        ...(limited ? { note: "原服务跨页读取没有统一快照，或记录/版本超过 100 条、期间数据变化；搜索不完整。" } : note ? { note } : {}) });
    }
    const unique = [...new Map(citations.map(c => [`${c.domain}:${c.id}`, c])).values()];
    const at = (c: SystemCitation) => intent.uploaded ? c.uploadedAt ?? c.savedAt ?? c.operatedAt ?? "" : c.operatedAt ?? c.savedAt ?? c.uploadedAt ?? "";
    unique.sort((a, b) => at(b).localeCompare(at(a)));
    return { citations: unique.slice(0, intent.recent ? 5 : 12), coverage };
  }
}
