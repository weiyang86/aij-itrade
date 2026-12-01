import { Injectable } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import type { IndexContext, KnowledgeIndexRepository } from "./ports";
import type { IndexRecord, StoredChunk } from "./types";

const scope = (c: IndexContext) => Prisma.sql`i.project_id=${c.projectId} AND i.enterprise_id=${c.enterpriseId} AND i.workspace_id=${c.workspaceId}`;
const columns = Prisma.sql`i.id::text,i.project_id AS "projectId",i.enterprise_id AS "enterpriseId",i.workspace_id AS "workspaceId",
  i.actor_member_id AS "actorMemberId",i.source_key AS "sourceKey",i.request_key AS "requestKey",i.fingerprint,
  jsonb_build_object('kind',i.source_kind,'documentId',i.document_id,'sourceRevision',i.source_revision,'publicationId',i.publication_id::text) AS source,
  i.title,i.content_digest AS "contentDigest",i.index_version AS "indexVersion",i.chunker_version AS "chunkerVersion",i.state,i.active,
  i.chunk_count AS "chunkCount",i.failure_code AS "failureCode",i.created_at AS "createdAt",i.updated_at AS "updatedAt"`;
type DbIndex = Omit<IndexRecord, "createdAt" | "updatedAt"> & { createdAt: Date | string; updatedAt: Date | string };
const wire = (i: DbIndex): IndexRecord => ({ ...i, createdAt: new Date(i.createdAt).toISOString(), updatedAt: new Date(i.updatedAt).toISOString() });
/** Stateless, parameterized SQL; ONLY caller BusinessAccess transaction. No content/body column. */
@Injectable()
export class SqlKnowledgeIndexRepository implements KnowledgeIndexRepository {
  async lockRequest(c: IndexContext, key: string) {
    await c.tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${JSON.stringify(["itrade.index.request", c.projectId, c.enterpriseId, c.workspaceId, c.memberId, key])},0))`;
  }
  async lockSource(c: IndexContext, key: string) {
    await c.tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${JSON.stringify(["itrade.index.source", c.projectId, c.enterpriseId, c.workspaceId, key])},0))`;
  }
  private async one(c: IndexContext, condition: Prisma.Sql) {
    const rows = await c.tx.$queryRaw<DbIndex[]>(Prisma.sql`SELECT ${columns} FROM public.ai_itrade_knowledge_index i WHERE ${scope(c)} AND ${condition} LIMIT 1`);
    return rows.length ? wire(rows[0]) : null;
  }
  byKey(c: IndexContext, key: string) { return this.one(c, Prisma.sql`i.actor_member_id=${c.memberId} AND i.request_key=${key}`); }
  byId(c: IndexContext, id: string) { return this.one(c, Prisma.sql`i.id=${id}::uuid`); }
  latest(c: IndexContext, key: string) {
    return this.one(c, Prisma.sql`i.source_key=${key} AND i.index_version=(SELECT max(x.index_version) FROM public.ai_itrade_knowledge_index x
      WHERE x.project_id=i.project_id AND x.enterprise_id=i.enterprise_id AND x.workspace_id=i.workspace_id AND x.source_key=i.source_key)`);
  }
  active(c: IndexContext, key: string) { return this.one(c, Prisma.sql`i.source_key=${key} AND i.active`); }
  async insert(c: IndexContext, i: IndexRecord) {
    await c.tx.$executeRaw`INSERT INTO public.ai_itrade_knowledge_index
      (id,project_id,enterprise_id,workspace_id,actor_member_id,source_key,request_key,fingerprint,source_kind,document_id,source_revision,publication_id,
       title,content_digest,index_version,chunker_version,state,active,chunk_count,failure_code,created_at,updated_at)
      VALUES (${i.id}::uuid,${c.projectId},${c.enterpriseId},${c.workspaceId},${c.memberId},${i.sourceKey},${i.requestKey},${i.fingerprint},
        ${i.source.kind},${i.source.documentId},${i.source.sourceRevision},${i.source.publicationId}::uuid,${i.title},${i.contentDigest},${i.indexVersion},
        ${i.chunkerVersion},'building',false,0,NULL,${new Date(i.createdAt)},${new Date(i.updatedAt)})`;
  }
  async complete(c: IndexContext, i: IndexRecord, chunks: readonly StoredChunk[], at: string) {
    const latest = await this.latest(c, i.sourceKey);
    if (!latest || latest.id !== i.id || latest.state !== "building") return false;
    // One bounded insert, then switch. ANY insert/CAS/audit failure rolls ALL writes back.
    await c.tx.$executeRaw`INSERT INTO public.ai_itrade_knowledge_index_chunk (index_id,id,ordinal,start_offset,end_offset,terms,pages,paragraphs)
      SELECT ${i.id}::uuid,x.id::uuid,x.ordinal,x.start,x."end",x.terms,x.pages,x.paragraphs
      FROM jsonb_to_recordset(${JSON.stringify(chunks)}::jsonb) AS x(id text,ordinal int,start int,"end" int,terms jsonb,pages jsonb,paragraphs jsonb)`;
    await c.tx.$executeRaw`UPDATE public.ai_itrade_knowledge_index SET active=false WHERE project_id=${c.projectId}
      AND enterprise_id=${c.enterpriseId} AND workspace_id=${c.workspaceId} AND source_key=${i.sourceKey} AND active`;
    const changed = await c.tx.$executeRaw`UPDATE public.ai_itrade_knowledge_index SET state='ready',active=true,chunk_count=${chunks.length},updated_at=${new Date(at)}
      WHERE project_id=${c.projectId} AND enterprise_id=${c.enterpriseId} AND workspace_id=${c.workspaceId} AND id=${i.id}::uuid
        AND state='building' AND index_version=${i.indexVersion} AND actor_member_id=${c.memberId}`;
    if (changed !== 1) throw new Error("INDEX_COMMIT_CAS_FAILED");
    return true;
  }
  async fail(c: IndexContext, i: IndexRecord, code: string, at: string) {
    const n = await c.tx.$executeRaw`UPDATE public.ai_itrade_knowledge_index SET state='failed',failure_code=${code},updated_at=${new Date(at)}
      WHERE project_id=${c.projectId} AND enterprise_id=${c.enterpriseId} AND workspace_id=${c.workspaceId} AND id=${i.id}::uuid
        AND actor_member_id=${c.memberId} AND index_version=${i.indexVersion} AND state='building' AND NOT active`;
    return n === 1;
  }
  async candidates(c: IndexContext, activeOnly: boolean, limit: number) {
    const rows = await c.tx.$queryRaw<DbIndex[]>(Prisma.sql`SELECT ${columns} FROM public.ai_itrade_knowledge_index i
      WHERE ${scope(c)} AND ${activeOnly ? Prisma.sql`i.active AND i.state='ready'` : Prisma.sql`(i.active OR NOT EXISTS (
        SELECT 1 FROM public.ai_itrade_knowledge_index newer WHERE newer.project_id=i.project_id AND newer.enterprise_id=i.enterprise_id
          AND newer.workspace_id=i.workspace_id AND newer.source_key=i.source_key AND newer.index_version>i.index_version))`}
      ORDER BY i.created_at DESC,i.id DESC LIMIT ${limit}`);
    return rows.map(wire);
  }
  async chunks(c: IndexContext, id: string) {
    return c.tx.$queryRaw<StoredChunk[]>(Prisma.sql`SELECT k.id::text,k.ordinal,k.start_offset AS start,k.end_offset AS "end",k.terms,k.pages,k.paragraphs
      FROM public.ai_itrade_knowledge_index_chunk k JOIN public.ai_itrade_knowledge_index i ON i.id=k.index_id
      WHERE ${scope(c)} AND i.id=${id}::uuid AND i.state='ready' ORDER BY k.ordinal LIMIT 101`);
  }
}
