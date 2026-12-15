import { HttpException, Inject, Injectable, NotFoundException, Optional, ServiceUnavailableException } from "@nestjs/common";
import { isDeepStrictEqual } from "node:util";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import type { BusinessAccessPort } from "../business-access/types";
import { ITRADE_SYSTEM_KNOWLEDGE_OWNERS, type SystemKnowledgeOwners } from "./ports";
import { ITRADE_KNOWLEDGE_SHARING_REPOSITORY, type KnowledgeSharingRepository } from "../knowledge-sharing/ports";
import { TradeDocumentsService } from "../trade-documents/trade-documents.service";
import { TradeReportsService } from "../trade-reports/trade-reports.service";
import { businessHref, queryBusinessRecords } from "./record-query";
import { excerpt, matches, matchesTime, relevance, searchIntent, sourceText } from "./intent";
import type { SearchIntent, SystemCitation, SystemCoverage, SystemDomain, SystemSearchResult, SystemSourceReference, SystemSourceSelector } from "./types";

// Every reused owner explicitly supports a 100-row page. Keep the SAME bounded
// scan size in one original page, rather than rejecting every ordinary 21-row library.
const PAGE = 100, MAX_ROWS = 100;
const unavailable = () => new ServiceUnavailableException({ code: "SYSTEM_SEARCH_UNAVAILABLE" });
export const citationId = (c: SystemSourceSelector) => `${c.domain}:${c.id}`;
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
    @Inject(ITRADE_SYSTEM_KNOWLEDGE_OWNERS) private readonly owners: SystemKnowledgeOwners,
    @Optional() @Inject(ITRADE_KNOWLEDGE_SHARING_REPOSITORY) private readonly sharing?: KnowledgeSharingRepository,
    @Optional() private readonly tradeDocuments?: TradeDocumentsService,
    @Optional() private readonly tradeReports?: TradeReportsService) {}

  async findLeadContact(request: ClientRequest, enterpriseId: string, name: string) {
    const result = await this.owners.leads.findByContactName(request, enterpriseId, name);
    return { total: result.total, citations: result.items.map((lead): SystemCitation => ({
      id: lead.id, domain: "leads", citationId: citationId({ domain: "leads", id: lead.id }), title: lead.contactName,
      excerpt: "姓名与当前保存的联系人完全匹配。", source: lead.source === "manual" ? "手工录入线索" : "活动表单线索",
      savedAt: lead.savedAt, revision: lead.revision, synthetic: lead.synthetic,
      href: `/ai-itrade/campaigns?${new URLSearchParams({ enterpriseId, campaignId: lead.campaignId, leadId: lead.id })}`,
    })) };
  }

  async search(request: ClientRequest, enterpriseId: string, intent: SearchIntent, selected: readonly SystemSourceSelector[] = []): Promise<SystemSearchResult> {
    const citations: SystemCitation[] = [], coverage: SystemCoverage[] = [];
    const references: SystemSourceReference[] = [];
    const pinned = new Set(selected.map(citationId));
    const q = { enterpriseId }, pageInput = (page: number) => ({ ...q, page, pageSize: PAGE });
    const memberId = request.clientClaims!.sub;
    const add = (domain: SystemDomain, id: string, title: string, text: string, extra: Partial<SystemCitation>) => {
      const at = intent.uploaded ? extra.uploadedAt : extra.operatedAt ?? extra.savedAt ?? extra.uploadedAt;
      if (!((pinned.has(citationId({ domain, id })) || matches(title + "\n" + text, intent)) && matchesTime(at, intent))) return false;
      citations.push({ domain, id, title, excerpt: excerpt(text, intent.terms),
        source: "系统保存记录", href: businessHref(domain, id, enterpriseId), synthetic: false, ...extra });
      return true;
    };
    for (const domain of intent.domains) {
      let limited = false, note: string | undefined;
      try {
        if (domain === "trade-documents" || domain === "marketing-tasks") {
          const kind = domain === "trade-documents" ? "trade-document" : "marketing-task";
          // A follow-up's selected IDs only affect recall, never the original SQL visibility predicates.
          citations.push(...await this.access.run(request, "view", { enterpriseId, kind, event: `${kind}.list` },
            scope => queryBusinessRecords(scope, intent, kind === "trade-document", this.owners.fileProjectId(), selected.filter(c => c.domain === domain).map(c => c.id))));
          limited = citations.filter(c => c.domain === domain).length >= 20;
          note = "检索标题、当前字段与已保存任务/文档版本；最多显示 20 条。未检索独立 AI 识别、报告及生成文案正文。";
          if (domain === "trade-documents" && !intent.personal) {
            if (this.tradeDocuments && this.tradeReports) {
              const documents = await this.tradeDocuments.list(request, { ...q, page: "1", pageSize: "20" });
              limited ||= documents.total > documents.items.length;
              for (const document of documents.items) {
                const reports = await this.tradeReports.list(request, document.id, { ...q, page: "1", pageSize: "5" });
                limited ||= reports.total > reports.items.length;
                for (const report of reports.items) {
                  const detail = await this.tradeReports.read(request, document.id, report.id, q);
                  const body = sourceText([detail.snapshot.source.draft, "recognition" in detail.snapshot ? detail.snapshot.recognition : undefined,
                    "analysis" in detail.snapshot ? detail.snapshot.analysis : undefined]);
                  add(domain, report.id, detail.snapshot.source.filename ?? report.title, body, { source: `已保存贸易报告 · 源文档版本 ${report.sourceRevision}`,
                    savedAt: report.createdAt, operatedAt: report.createdAt, revision: report.sourceRevision, synthetic: report.synthetic,
                    href: `/ai-itrade/trade-documents?${new URLSearchParams({ enterpriseId, recordId: document.id, reportId: report.id })}` });
                }
              }
              note = "检索保存文档/版本正文及最多 20 份可读文档各 5 份已保存报告（含已保存识别/分析复核正文）。不触发重新分析；未覆盖未保存模型输出。";
            } else {
              limited = true;
              note = "已检索文档/版本正文；已保存报告来源尚未装配。";
            }
          }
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
            // Original owner searches its full authorized candidate scope before its citation cap.
            // Several short lexical queries avoid requiring the whole natural-language sentence.
            const groups = Array.from({ length: Math.min(3, Math.ceil(intent.terms.length / 2)) }, (_, i) => intent.terms.slice(i * 2, i * 2 + 2).join(" "));
            const queries = [...new Set([intent.terms.join(" ") || "资料", ...groups])].filter(Boolean);
            for (const query of queries) {
              try {
                const result = await this.owners.knowledge.queryUnified(request, { ...q, query });
                for (const c of result.citations) {
                  citations.push({ id: c.documentId, domain, title: c.title, excerpt: c.excerpt,
                    savedAt: c.updatedAt, source: "原知识 owner · 本人及本企业有效共享资料的原文依据", href: businessHref(domain, c.documentId, enterpriseId), synthetic: false });
                  references.push({ citationId: citationId({ domain, id: c.documentId }), kind: "unified", documentId: c.documentId, query });
                }
                limited ||= result.citations.length >= 5;
              } catch (error) {
                if (!(error instanceof HttpException) || ![400, 409].includes(error.getStatus())) throw error;
                limited = true; // Original candidate/publication overflow is a limit, never proof of absence.
              }
            }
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
          limited ||= own.limited;
          for (const d of own.items) {
            const added = add(domain, d.documentId, d.title, d.content, { source: "本人知识资料 · 当前已保存原文版本",
              savedAt: d.savedAt, operatedAt: d.savedAt, revision: d.sourceRevision, synthetic: d.synthetic });
            if (added) references.push({ citationId: citationId({ domain, id: d.documentId }), kind: "private", documentId: d.documentId,
              sourceRevision: d.sourceRevision, sourceDigest: d.sourceDigest, authorMemberId: d.authorMemberId });
          }
          if (!intent.personal && this.sharing && this.owners.knowledgeOwner.publishedVersion) {
            const shared = await this.access.run(request, "view", { enterpriseId, kind: "enterprise-knowledge", event: "enterprise-knowledge.query" }, async scope => {
              const c = { ...scope, claims: request.clientClaims!, correlationId: request.correlationId, visibility: "own" as const };
              const publications = await this.sharing!.published({ ...scope, permissions: [] }, 101), items = [];
              for (const p of publications.slice(0, 100)) {
                const r = await this.sharing!.request({ ...scope, permissions: [] }, p.requestId);
                if (!r) throw unavailable();
                const ref = { publicationId: p.id, documentId: p.documentId, revision: p.sourceRevision, sourceDigest: p.sourceDigest, authorMemberId: r.authorMemberId };
                const d = await this.owners.knowledgeOwner.publishedVersion!(c, ref);
                items.push({ ...d, publicationId: p.id, synthetic: scope.synthetic });
              }
              return { items, limited: publications.length > 100 };
            });
            limited ||= shared.limited;
            for (const d of shared.items) {
              // Preserve the original owner's preference for the caller's matching current private version.
              if (citations.some(c => c.domain === domain && c.id === d.documentId && c.source === "本人知识资料 · 当前已保存原文版本")) continue;
              const added = add(domain, d.documentId, d.title, d.content, { source: "企业有效共享资料 · 已发布原文版本", savedAt: d.savedAt,
                revision: d.sourceRevision, synthetic: d.synthetic });
              if (added) references.push({ citationId: citationId({ domain, id: d.documentId }), kind: "shared", documentId: d.documentId,
                sourceRevision: d.sourceRevision, sourceDigest: d.sourceDigest, authorMemberId: d.authorMemberId, publicationId: d.publicationId });
            }
          } else if (!intent.personal) limited = true;
          note = "本人原文最多扫描 100 份；共享原文最多 100 份，原 queryUnified 另按词项覆盖最多 500 个候选、每次最多 5 个依据。仅返回相关片段，不代表逐字读取全库。";
        }
      } catch (error) {
        // Broad questions can use authorized domains when a different business domain is forbidden.
        // Explicit domain requests preserve the original denial; the outer enterprise/session gate still fails closed.
        if (!(error instanceof HttpException) || error.getStatus() !== 403 || intent.domains.length !== 7) throw error;
        for (let i = citations.length - 1; i >= 0; i--) if (citations[i].domain === domain) citations.splice(i, 1);
        limited = true; note = "本次授权不包含此范围，未读取其内容。";
      }
      coverage.push({ domain, status: limited ? "limited" : "searched",
        ...(limited ? { note: `${note ?? ""} 达到来源上限、跨页没有统一快照或来源未装配；本次搜索不完整。` } : note ? { note } : {}) });
    }
    const unique = [...new Map(citations.map(c => [`${c.domain}:${c.id}`, c])).values()];
    const at = (c: SystemCitation) => intent.uploaded ? c.uploadedAt ?? c.savedAt ?? c.operatedAt ?? "" : c.operatedAt ?? c.savedAt ?? c.uploadedAt ?? "";
    unique.sort((a, b) => Number(pinned.has(citationId(b))) - Number(pinned.has(citationId(a))) ||
      (intent.recent ? 0 : relevance(b.title + "\n" + b.excerpt, intent.terms) - relevance(a.title + "\n" + a.excerpt, intent.terms)) || at(b).localeCompare(at(a)) || citationId(a).localeCompare(citationId(b)));
    const cap = intent.recent ? 5 : 12;
    if (unique.length > cap) for (let i = 0; i < coverage.length; i++) coverage[i] = { ...coverage[i], status: "limited", note: `${coverage[i].note ?? ""} 本次仅选取相关性最高的 ${cap} 个来源。` };
    const chosen = unique.slice(0, cap).map(c => ({ ...c, citationId: citationId(c) }));
    const refs = new Map(references.map(r => [r.citationId, r]));
    return { citations: chosen, coverage, references: chosen.flatMap(c => refs.has(c.citationId) ? [refs.get(c.citationId)!] : []) };
  }

  /** Recheck ALL frozen evidence before and after model I/O, including sources the model did not cite. */
  async revalidate(request: ClientRequest, enterpriseId: string, retrievalQuery: string, frozen: SystemSearchResult) {
    const denied = () => new NotFoundException({ code: "SYSTEM_KNOWLEDGE_SOURCE_UNAVAILABLE" });
    const other = frozen.citations.filter(c => c.domain !== "knowledge");
    if (other.length) {
      const current = await this.search(request, enterpriseId, { ...searchIntent(retrievalQuery), personal: false, recent: false, from: undefined, to: undefined,
        domains: [...new Set(other.map(c => c.domain))] }, other);
      for (const c of other) if (!current.citations.some(v => citationId(v) === citationId(c) && isDeepStrictEqual(v, c))) throw denied();
    }
    for (const c of frozen.citations.filter(c => c.domain === "knowledge")) {
      const ref = frozen.references.find(r => r.citationId === citationId(c));
      if (!ref) throw denied();
      if (ref.kind === "unified") {
        const current = await this.owners.knowledge.queryUnified(request, { enterpriseId, query: ref.query });
        if (!current.citations.some(v => isDeepStrictEqual(c, { id: v.documentId, domain: "knowledge", title: v.title, excerpt: v.excerpt,
          savedAt: v.updatedAt, source: "原知识 owner · 本人及本企业有效共享资料的原文依据", href: businessHref("knowledge", v.documentId, enterpriseId),
          synthetic: false, citationId: citationId({ domain: "knowledge", id: v.documentId }) }))) throw denied();
      } else {
        await this.access.run(request, "view", { enterpriseId, kind: "enterprise-knowledge", event: "enterprise-knowledge.query" }, async scope => {
          const ctx = { ...scope, claims: request.clientClaims!, correlationId: request.correlationId, visibility: "own" as const };
          if (!ref.sourceRevision || !ref.sourceDigest || !ref.authorMemberId) throw denied();
          const d = ref.kind === "private" ? await this.owners.knowledgeOwner.readAuthorizedVersion(ctx, {
            documentId: ref.documentId, sourceRevision: ref.sourceRevision, sourceDigest: ref.sourceDigest, authorMemberId: ref.authorMemberId, currentOnly: true,
          }, "workspace.knowledge.query", async () => {
            if (ref.authorMemberId !== scope.memberId) throw denied();
            await this.owners.knowledgeOwner.assertQueryAccess(ctx);
          }) : this.owners.knowledgeOwner.publishedVersion && ref.publicationId ? await this.owners.knowledgeOwner.publishedVersion(ctx, {
            publicationId: ref.publicationId, documentId: ref.documentId, revision: ref.sourceRevision, sourceDigest: ref.sourceDigest, authorMemberId: ref.authorMemberId,
          }) : undefined;
          if (!d || d.documentId !== c.id || d.sourceDigest !== ref.sourceDigest || !isDeepStrictEqual(c, {
            domain: "knowledge", id: d.documentId, title: d.title, excerpt: excerpt(d.content, searchIntent(retrievalQuery).terms),
            source: ref.kind === "private" ? "本人知识资料 · 当前已保存原文版本" : "企业有效共享资料 · 已发布原文版本",
            href: businessHref("knowledge", d.documentId, enterpriseId), synthetic: scope.synthetic,
            savedAt: d.savedAt, ...(ref.kind === "private" ? { operatedAt: d.savedAt } : {}), revision: d.sourceRevision, citationId: citationId(c),
          })) throw denied();
        });
      }
    }
  }
}
