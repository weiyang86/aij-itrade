import { randomUUID } from "node:crypto";
import { ConflictException, ForbiddenException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Prisma } from "@prisma/client";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import { enterpriseSelection, identifier, parseCreate, parseDelete, parseQuery, parseUpdate } from "./dto";
import type { BusinessAccess, BusinessFiles, BusinessScope, TradeDocumentDto, TradeVersionDto, UpdateTradeDocumentDto } from "./types";

type DocumentRow = Omit<TradeDocumentDto, "file" | "createdAt" | "updatedAt"> & {
  fileAssetId: string | null; originalName: string | null; mimeType: string | null; size: number | null; fileStatus: string | null;
  createdAt: Date; updatedAt: Date;
};
const projection = Prisma.sql`r.id, r.enterprise_id AS "enterpriseId", r.owner_member_id AS "ownerMemberId", r.synthetic,
  r.created_at AS "createdAt", d.updated_at AS "updatedAt", d.revision, d.source_mode AS "sourceMode", d.draft, d.step,
  d.file_asset_id AS "fileAssetId", f.original_name AS "originalName", f.mime_type AS "mimeType", f.size, f.status AS "fileStatus"`;
export function tradeDocumentVisibility(scope: BusinessScope) {
  return Prisma.sql`r.project_id = ${scope.projectId} AND r.enterprise_id = ${scope.enterpriseId}
    AND r.kind = 'trade-document' AND r.status = 'active' AND r.synthetic = ${scope.synthetic}
    AND (${scope.role !== "user" && scope.recordVisibility === "enterprise"}::boolean OR r.owner_member_id = ${scope.memberId}
      OR EXISTS (SELECT 1 FROM ai_itrade_record_assignment a WHERE a.project_id = r.project_id
        AND a.enterprise_id = r.enterprise_id AND a.record_id = r.id AND a.member_id = ${scope.memberId}))`;
}
const visibility = tradeDocumentVisibility;
/** Original FileAsset namespace/ownership rule shared by trusted business retrieval. */
export function tradeDocumentFileJoin(fileProjectId: string, fileAssetId: Prisma.Sql = Prisma.sql`d.file_asset_id`) {
  return Prisma.sql`LEFT JOIN file_asset f ON f.id = ${fileAssetId}
    AND f.project_id = ${fileProjectId} AND f.owner_type='user'
    AND f.owner_id=r.owner_member_id AND f.uploader_id=r.owner_member_id
    AND f.workspace_id IS NULL AND f.plugin_code IS NULL AND f.deleted_at IS NULL`;
}
function dto(row: DocumentRow): TradeDocumentDto {
  return { id: row.id, enterpriseId: row.enterpriseId, ownerMemberId: row.ownerMemberId, revision: row.revision,
    sourceMode: row.sourceMode, draft: row.draft, step: row.step, synthetic: row.synthetic,
    file: row.fileAssetId && row.originalName !== null && row.mimeType !== null && row.size !== null && row.fileStatus !== null
      ? { id: row.fileAssetId, originalName: row.originalName, mimeType: row.mimeType, size: row.size, status: row.fileStatus } : null,
    createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString() };
}

@Injectable()
export class TradeDocumentsService {
  constructor(@Inject("ITRADE_BUSINESS_ACCESS") private readonly access: BusinessAccess,
    @Inject("ITRADE_BUSINESS_FILES") private readonly files: BusinessFiles, private readonly config: ConfigService) {}

  private origin(request: ClientRequest) {
    if (request.headers.origin !== this.config.getOrThrow<string>("webUrl") || request.headers["sec-fetch-site"] === "cross-site") throw new ForbiddenException();
  }
  private fileJoin() {
    // Metadata must not follow a FileAsset moved to another project/owner after association.
    return tradeDocumentFileJoin(this.config.getOrThrow<string>("projectId"));
  }
  private selection(input: unknown, event: string, recordId?: string, create?: boolean) {
    return { enterpriseId: enterpriseSelection(input), kind: "trade-document" as const, event, ...(recordId !== undefined ? { recordId } : {}), ...(create ? { create } : {}) };
  }
  /** Lock order is always ScopedRecord then document. The gate may already hold the first lock. */
  private async readLocked(scope: BusinessScope, id: string, write = false): Promise<DocumentRow> {
    identifier(id);
    const records = await scope.tx.$queryRaw<{ id: string }[]>(Prisma.sql`SELECT r.id FROM ai_itrade_scoped_record r
      WHERE ${visibility(scope)} AND r.id = ${id} ${write ? Prisma.sql`FOR UPDATE OF r` : Prisma.sql`FOR SHARE OF r`}`);
    if (!records.length) throw new NotFoundException();
    const rows = await scope.tx.$queryRaw<DocumentRow[]>(Prisma.sql`SELECT ${projection}
      FROM ai_itrade_trade_document d JOIN ai_itrade_scoped_record r ON r.id = d.record_id
      ${this.fileJoin()}
      WHERE ${visibility(scope)} AND r.id = ${id} ${write ? Prisma.sql`FOR UPDATE OF d` : Prisma.sql`FOR SHARE OF d`}`);
    if (!rows[0]) throw new NotFoundException();
    return rows[0];
  }
  list(request: ClientRequest, query: unknown) {
    return this.access.run(request, "view", this.selection(query, "trade-document.list"), async scope => {
      const { page, pageSize } = parseQuery(query, true);
      const counts = await scope.tx.$queryRaw<{ total: bigint }[]>(Prisma.sql`SELECT COUNT(*) AS total
        FROM ai_itrade_scoped_record r JOIN ai_itrade_trade_document d ON d.record_id = r.id WHERE ${visibility(scope)}`);
      const rows = await scope.tx.$queryRaw<DocumentRow[]>(Prisma.sql`SELECT ${projection}
        FROM ai_itrade_scoped_record r JOIN ai_itrade_trade_document d ON d.record_id = r.id
        ${this.fileJoin()} WHERE ${visibility(scope)}
        ORDER BY d.updated_at DESC, r.id ASC LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`);
      return { items: rows.map(dto), total: Number(counts[0]?.total ?? 0), page, pageSize };
    });
  }
  create(request: ClientRequest, input: unknown): Promise<TradeDocumentDto> {
    return this.access.run(request, "operate", this.selection(input, "trade-document.create", undefined, true), async scope => {
      this.origin(request);
      return this.createInTransaction(scope, input);
    });
  }
  /** Trusted composition only: caller owns the original operate/create Gate transaction and audit. */
  async createInTransaction(scope: BusinessScope, input: unknown): Promise<TradeDocumentDto> {
      const body = parseCreate(input);
      if (body.enterpriseId !== scope.enterpriseId) throw new ForbiddenException();
      const file = body.sourceMode === "file" ? await this.files.inspectForAttach(scope, body.fileAssetId!) : null;
      const id = randomUUID();
      const title = Array.from(file?.originalName ?? body.draft.text.split(/\r?\n/)[0])
        .map(char => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127 ? " " : char).join("").trim().slice(0, 160) || "人工贸易文档";
      await scope.tx.$executeRaw`INSERT INTO ai_itrade_scoped_record
        (id, project_id, enterprise_id, source_key, kind, title, source_ref, owner_member_id, synthetic, status, created_at, updated_at)
        VALUES (${id}, ${scope.projectId}, ${scope.enterpriseId}, ${"trade-document:" + id}, 'trade-document', ${title},
          ${"urn:ai-itrade:trade-document:" + id}, ${scope.memberId}, ${scope.synthetic}, 'active', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`;
      await scope.tx.$executeRaw`INSERT INTO ai_itrade_trade_document
        (record_id, file_asset_id, source_mode, revision, draft, step, updated_by, updated_at)
        VALUES (${id}, ${file?.id ?? null}, ${body.sourceMode}, 1, ${JSON.stringify(body.draft)}::jsonb, ${body.step}, ${scope.memberId}, CURRENT_TIMESTAMP)`;
      await scope.tx.$executeRaw`INSERT INTO ai_itrade_trade_document_version (record_id, revision, draft, step, actor_member_id, created_at)
        VALUES (${id}, 1, ${JSON.stringify(body.draft)}::jsonb, ${body.step}, ${scope.memberId}, CURRENT_TIMESTAMP)`;
      return dto(await this.readLocked(scope, id, true));
  }
  read(request: ClientRequest, id: string, query: unknown): Promise<TradeDocumentDto> {
    return this.access.run(request, "view", this.selection(query, "trade-document.read", id), async scope => {
      parseQuery(query);
      return dto(await this.readLocked(scope, id));
    });
  }
  update(request: ClientRequest, id: string, input: unknown): Promise<TradeDocumentDto> {
    return this.access.run(request, "operate", this.selection(input, "trade-document.update", id), async scope => {
      this.origin(request);
      return this.appendInTransaction(scope, id, input);
    });
  }
  delete(request: ClientRequest, id: string, input: unknown) {
    return this.access.run(request, "operate", this.selection(input, "trade-document.delete", id), async scope => {
      this.origin(request);
      const body = parseDelete(input);
      if (body.enterpriseId !== scope.enterpriseId) throw new ForbiddenException();
      const current = await this.readLocked(scope, id, true);
      if (body.expectedRevision !== current.revision) throw new ConflictException({ code: "VERSION_CONFLICT" });
      const changed = await scope.tx.$executeRaw(Prisma.sql`UPDATE ai_itrade_scoped_record r SET status='archived', updated_at=CURRENT_TIMESTAMP
        WHERE ${visibility(scope)} AND r.id=${id}`);
      if (changed !== 1) throw new ConflictException({ code: "VERSION_CONFLICT" });
      return { id, enterpriseId: scope.enterpriseId, revision: current.revision, status: "archived" as const };
    });
  }
  /** Trusted composition port only. The caller holds the original BusinessAccess operate transaction and audit. */
  appendReviewedVersion(scope: BusinessScope, id: string,
    input: Pick<UpdateTradeDocumentDto, "expectedRevision" | "draft" | "step">): Promise<TradeDocumentDto> {
    return this.appendInTransaction(scope, id, { enterpriseId: scope.enterpriseId,
      expectedRevision: input.expectedRevision, draft: input.draft, step: input.step });
  }
  private async appendInTransaction(scope: BusinessScope, id: string, input: unknown): Promise<TradeDocumentDto> {
    const current = await this.readLocked(scope, id, true);
    const body = parseUpdate(input, current.sourceMode);
    if (body.expectedRevision !== current.revision) throw new ConflictException({ code: "VERSION_CONFLICT" });
    const revision = current.revision + 1;
    await scope.tx.$executeRaw`UPDATE ai_itrade_trade_document SET revision = ${revision}, draft = ${JSON.stringify(body.draft)}::jsonb,
      step = ${body.step}, updated_by = ${scope.memberId}, updated_at = CURRENT_TIMESTAMP WHERE record_id = ${id}`;
    await scope.tx.$executeRaw`UPDATE ai_itrade_scoped_record SET updated_at = CURRENT_TIMESTAMP WHERE id = ${id}
      AND project_id = ${scope.projectId} AND enterprise_id = ${scope.enterpriseId}`;
    await scope.tx.$executeRaw`INSERT INTO ai_itrade_trade_document_version (record_id, revision, draft, step, actor_member_id, created_at)
      VALUES (${id}, ${revision}, ${JSON.stringify(body.draft)}::jsonb, ${body.step}, ${scope.memberId}, CURRENT_TIMESTAMP)`;
    return dto(await this.readLocked(scope, id, true));
  }
  versions(request: ClientRequest, id: string, query: unknown): Promise<TradeVersionDto[]> {
    return this.access.run(request, "view", this.selection(query, "trade-document.versions", id), async scope => {
      parseQuery(query);
      await this.readLocked(scope, id);
      const rows = await scope.tx.$queryRaw<(Omit<TradeVersionDto, "createdAt"> & { createdAt: Date })[]>`
        SELECT revision, draft, step, actor_member_id AS "actorMemberId", created_at AS "createdAt"
        FROM ai_itrade_trade_document_version WHERE record_id = ${id} ORDER BY revision DESC`;
      return rows.map(row => ({ ...row, createdAt: row.createdAt.toISOString() }));
    });
  }
  /** Exact immutable version for a caller already inside the original record Gate. */
  async versionInScope(scope: BusinessScope, id: string, revision: number): Promise<TradeVersionDto> {
    if (!Number.isSafeInteger(revision) || revision < 1) throw new NotFoundException();
    await this.readLocked(scope, id);
    const rows = await scope.tx.$queryRaw<(Omit<TradeVersionDto, "createdAt"> & { createdAt: Date })[]>`
      SELECT revision, draft, step, actor_member_id AS "actorMemberId", created_at AS "createdAt"
      FROM ai_itrade_trade_document_version WHERE record_id=${id} AND revision=${revision}`;
    if (rows.length !== 1) throw new NotFoundException();
    return { ...rows[0], createdAt: rows[0].createdAt.toISOString() };
  }
  download(request: ClientRequest, id: string, query: unknown) {
    return this.access.run(request, "export", this.selection(query, "trade-document.download", id), async scope => {
      parseQuery(query);
      const row = await this.readLocked(scope, id);
      if (row.sourceMode !== "file" || !row.fileAssetId) throw new NotFoundException({ code: "FILE_UNAVAILABLE" });
      return this.files.download(scope, id, row.fileAssetId);
    });
  }
}
