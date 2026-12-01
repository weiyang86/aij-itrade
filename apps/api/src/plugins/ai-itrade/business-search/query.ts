import { Prisma } from "@prisma/client";
import type { BusinessScope } from "../business-access/types";
import { literalTitlePattern } from "./input";
import { serializeBusinessSearchPage } from "./serializer";
import type { BusinessSearchQuery, BusinessSearchRawPage } from "./types";

/** The original owner's predicate is mandatory and evaluated in the SAME access.run tx.
 * Aliases r/d are fixed here. Only the original matching detail table supplies revision/date. */
export async function queryBusinessSearchTitles(scope: BusinessScope, input: BusinessSearchQuery, ownerVisibility: Prisma.Sql) {
  const detail = input.kind === "marketing-task" ? Prisma.sql`ai_itrade_marketing_task` : Prisma.sql`ai_itrade_trade_document`;
  const [raw] = await scope.tx.$queryRaw<BusinessSearchRawPage[]>(Prisma.sql`
    WITH visible AS (
      SELECT r.id, r.enterprise_id AS "enterpriseId", r.kind, r.title, d.revision,
        d.updated_at AS "updatedAt", r.synthetic
      FROM ai_itrade_scoped_record r JOIN ${detail} d ON d.record_id = r.id
      WHERE (${ownerVisibility}) AND r.project_id = ${scope.projectId} AND r.enterprise_id = ${scope.enterpriseId}
        AND r.kind = ${input.kind} AND r.status = 'active' AND r.synthetic = ${scope.synthetic}
        AND r.title ILIKE ${literalTitlePattern(input.q)} ESCAPE E'\\\\'
    )
    SELECT (SELECT count(*)::int FROM visible) AS total,
      (SELECT COALESCE(jsonb_agg(p ORDER BY p."updatedAt" DESC, p.id DESC), '[]'::jsonb)
        FROM (SELECT * FROM visible ORDER BY "updatedAt" DESC, id DESC
          LIMIT ${input.pageSize} OFFSET ${(input.page - 1) * input.pageSize}) p) AS items`);
  return serializeBusinessSearchPage(raw, input, scope.synthetic);
}
