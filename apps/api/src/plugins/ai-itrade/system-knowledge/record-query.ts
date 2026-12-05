import { Prisma } from "@prisma/client";
import type { BusinessScope } from "../business-access/types";
import { tradeDocumentFileJoin, tradeDocumentVisibility } from "../trade-documents/trade-documents.service";
import { marketingTaskVisibility } from "../marketing-tasks/marketing-tasks.service";
import { excerpt, sourceText } from "./intent";
import type { SearchIntent, SystemCitation } from "./types";

type Row = { id: string; title: string; draft: unknown; savedAt: Date | string; operatedAt: Date | string; revision: number;
  synthetic: boolean; originalName?: string | null; mimeType?: string; size?: number; fileStatus?: string; uploadedAt?: Date | string | null };
const iso = (d: Date | string) => new Date(d).toISOString();
const draftText = (draft: Prisma.Sql) => Prisma.sql`jsonb_path_query_array(${draft}, '$.** ? (@.type() == "string")')::text`;
function search(text: Prisma.Sql, intent: SearchIntent) {
  return intent.terms.length ? Prisma.sql`(${Prisma.join(intent.terms.map(term => Prisma.sql`position(${term} in lower(${text})) > 0`), intent.personal || intent.recent ? " AND " : " OR ")})` : Prisma.sql`true`;
}
export function businessHref(domain: string, id: string, enterpriseId: string): string {
  const path = ({ "trade-documents": "/ai-itrade/trade-documents", "marketing-tasks": "/ai-itrade/marketing", campaigns: "/ai-itrade/campaigns", leads: "/ai-itrade/campaigns",
    knowledge: "/ai-itrade/enterprise-knowledge", "business-questions": "/ai-itrade/business-questions", files: "/client/files" } as Record<string, string>)[domain];
  return `${path}?${new URLSearchParams({ enterpriseId, [domain === "campaigns" ? "campaignId" : "recordId"]: id })}`;
}
/** Fixed SQL only; original exported predicates remain the sole record visibility implementation. */
export async function queryBusinessRecords(s: BusinessScope, intent: SearchIntent, trade: boolean, fileProjectId: string, selectedIds: readonly string[] = []): Promise<SystemCitation[]> {
  const vTable = trade ? Prisma.sql`ai_itrade_trade_document_version` : Prisma.sql`ai_itrade_marketing_task_version`;
  const table = trade ? Prisma.sql`ai_itrade_trade_document` : Prisma.sql`ai_itrade_marketing_task`;
  const visible = trade ? tradeDocumentVisibility(s) : marketingTaskVisibility(s);
  const at = trade && intent.uploaded ? Prisma.sql`f.created_at` : intent.personal ? Prisma.sql`COALESCE(v.created_at,r.created_at)` : Prisma.sql`t.updated_at`;
  const textOf = (draft: Prisma.Sql) => Prisma.sql`r.title || ' ' || ${draftText(draft)} ${trade ? Prisma.sql`|| ' ' || COALESCE(f.original_name,'')` : Prisma.empty}`;
  const selected = selectedIds.length ? Prisma.sql`r.id::text IN (${Prisma.join(selectedIds)})` : Prisma.sql`false`;
  const rank = intent.terms.length && !intent.personal && !intent.recent ? Prisma.sql`(${Prisma.join(intent.terms.map(term =>
    Prisma.sql`CASE WHEN position(${term} in lower(${textOf(Prisma.sql`COALESCE(v.draft,t.draft)`)})) > 0 THEN 1 ELSE 0 END`), " + ")}) DESC,` : Prisma.empty;
  const rows = await s.tx.$queryRaw<Row[]>(Prisma.sql`
    SELECT r.id,r.title,r.synthetic,t.updated_at AS "savedAt",COALESCE(v.created_at,r.created_at) AS "operatedAt",
      COALESCE(v.revision,t.revision) AS revision,COALESCE(v.draft,t.draft) AS draft
      ${trade ? Prisma.sql`,f.original_name AS "originalName",f.mime_type AS "mimeType",f.size,f.status AS "fileStatus",f.created_at AS "uploadedAt"` : Prisma.empty}
    FROM ai_itrade_scoped_record r JOIN ${table} t ON t.record_id=r.id
    ${trade ? tradeDocumentFileJoin(fileProjectId, Prisma.sql`t.file_asset_id`) : Prisma.empty}
    LEFT JOIN LATERAL (SELECT v.draft,v.revision,v.created_at FROM ${vTable} v WHERE v.record_id=r.id
      AND (${!intent.personal}::boolean OR v.actor_member_id=${s.memberId})
      ${intent.from && !intent.uploaded ? Prisma.sql`AND v.created_at >= ${intent.from}::timestamptz AND v.created_at < ${intent.to}::timestamptz` : Prisma.empty}
      AND (${selected} OR ${!intent.terms.length}::boolean OR ${search(textOf(Prisma.sql`v.draft`), intent)})
      ORDER BY v.created_at DESC,v.revision DESC LIMIT 1) v ON true
    WHERE ${visible} ${trade && intent.uploaded ? Prisma.sql`AND f.id IS NOT NULL AND (${!intent.personal}::boolean OR f.uploader_id=${s.memberId})` : Prisma.empty}
      AND (${!intent.personal}::boolean OR r.owner_member_id=${s.memberId} OR v.revision IS NOT NULL)
      AND (${selected} OR ${search(textOf(Prisma.sql`t.draft`), intent)} OR v.revision IS NOT NULL AND ${search(textOf(Prisma.sql`v.draft`), intent)})
      ${intent.from ? Prisma.sql`AND ${at} >= ${intent.from}::timestamptz AND ${at} < ${intent.to}::timestamptz` : Prisma.empty}
    ORDER BY ${selectedIds.length ? Prisma.sql`${selected} DESC,` : Prisma.empty}${rank} ${at} DESC,r.id DESC LIMIT 20`);
  const domain = trade ? "trade-documents" : "marketing-tasks";
  return rows.map(r => ({ id: r.id, domain, title: r.originalName ?? r.title,
    excerpt: excerpt(sourceText(r.draft), intent.terms), savedAt: iso(r.savedAt), operatedAt: iso(r.operatedAt), revision: r.revision,
    source: trade ? "贸易文档保存记录 / 版本原文" : "营销任务保存记录 / 版本原文", synthetic: r.synthetic,
    href: businessHref(domain, r.id, s.enterpriseId),
    ...(r.originalName ? { uploadedAt: r.uploadedAt ? iso(r.uploadedAt) : undefined,
      file: { originalName: r.originalName, mimeType: r.mimeType!, size: r.size!, status: r.fileStatus! } } : {}) }));
}
