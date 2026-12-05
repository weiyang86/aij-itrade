import { BadRequestException, ConflictException, ForbiddenException, NotFoundException, UnauthorizedException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { createHash, randomUUID } from "node:crypto";
import type { ClientRequest } from "../../client-auth/client-auth.security";
import { FileAccessAuditService } from "../../files/file-access-audit";
import type { BusinessAccessPort, BusinessScope } from "./business-access";
import type { ITradeBusinessFiles } from "./business-files";
import type { TradeDocumentsService } from "./trade-documents/trade-documents.service";
import type { TradePdfOwner, TradePdfPrepared } from "./trade-pdf-import/owner.port";
import type { TradePdfCreateInput, TradePdfExtraction, TradePdfPreviewInput, TradePdfStoredSource } from "./trade-pdf-import/types";
import { serializeTradePdfDetail, TRADE_PDF_LIMITS, tradePdfHash, validateTradePdfExtraction } from "./trade-pdf-import/serializer";
import { PdfRejection } from "./pdf-knowledge/pdf-error";

type Row = { id: string; recordId: string; sourceRevision: number; fileId: string; checksum: string; contentChecksum: string;
  documentType: TradePdfStoredSource["documentType"]; parserVersion: string; pageCount: number;
  pages: TradePdfStoredSource["pages"]; fingerprint: string; createdAt: Date | string; synthetic: boolean };
type PdfScope = BusinessScope & { correlationId?: string };
const columns = Prisma.sql`p.id,p.record_id AS "recordId",p.source_revision AS "sourceRevision",p.file_asset_id AS "fileId",
  p.checksum,p.content_checksum AS "contentChecksum",p.document_type AS "documentType",p.parser_version AS "parserVersion",
  p.page_count AS "pageCount",p.page_ranges AS pages,p.request_fingerprint AS fingerprint,p.created_at AS "createdAt",p.synthetic`;
const missing = () => new NotFoundException({ code: "FILE_UNAVAILABLE" });
const conflict = () => new ConflictException({ code: "VERSION_CONFLICT", message: "PDF source or request key changed; reload and retain your selection" });
const hash = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");

/** Root composition only: original file bytes, trade versions, authorization and audit stay unique. */
export class ITradeTradePdfOwner implements TradePdfOwner {
  constructor(private readonly access: BusinessAccessPort, private readonly files: ITradeBusinessFiles,
    private readonly documents: TradeDocumentsService, private readonly config: { webUrl: () => string; fileProjectId: () => string;
      assertOperate: (scope: BusinessScope) => Promise<void> }) {}

  private claims(request: ClientRequest) {
    const c = request.clientClaims;
    if (!c || request.client?.id !== c.sub) throw new UnauthorizedException();
    return Object.freeze({ ...c });
  }
  private origin(request: ClientRequest) {
    if (request.headers.origin !== this.config.webUrl() || request.headers["sec-fetch-site"] === "cross-site") throw new ForbiddenException();
  }
  private where(scope: BusinessScope, active = true) { return Prisma.sql`p.project_id=${scope.projectId} AND p.enterprise_id=${scope.enterpriseId}
    AND p.workspace_id=${scope.workspaceId} AND p.member_id=${scope.memberId}
    ${active ? Prisma.sql`AND EXISTS (SELECT 1 FROM public.ai_itrade_scoped_record live_record WHERE live_record.id=p.record_id
      AND live_record.project_id=p.project_id AND live_record.enterprise_id=p.enterprise_id
      AND live_record.kind='trade-document' AND live_record.status='active' AND live_record.synthetic=${scope.synthetic})` : Prisma.empty}`; }
  private fingerprint(scope: BusinessScope, input: TradePdfCreateInput, checksum: string) {
    return hash([scope.projectId,scope.enterpriseId,scope.workspaceId,scope.memberId,input.fileAssetId,checksum,input.documentType]);
  }
  private async file(scope: PdfScope, id: string) {
    const result = await new FileAccessAuditService(scope.tx).execute({ action: "download", actorKind: "client", actorId: scope.memberId,
      projectId: this.config.fileProjectId(), resourceId: id, correlationId: scope.correlationId }, () => this.files.readOwnForImport(scope, id, asset => {
        if (asset.mimeType !== "application/pdf") throw new PdfRejection("PDF_INVALID_FILE");
        if (asset.size < 1 || asset.size > 5 * 1024 * 1024) throw new PdfRejection("PDF_BYTES_LIMIT");
      }));
    if (result.asset.status !== "active" || result.asset.mimeType !== "application/pdf" || !result.asset.checksum
      || result.asset.size !== result.bytes.length || tradePdfHash(result.bytes) !== result.asset.checksum) throw missing();
    return { ...result, asset: { ...result.asset, checksum: result.asset.checksum } };
  }
  async prepare(request: ClientRequest, input: TradePdfPreviewInput | TradePdfCreateInput): Promise<TradePdfPrepared> {
    this.origin(request); const claims = this.claims(request);
    return this.access.run(request, "view", { enterpriseId: input.enterpriseId, kind: "trade-document", event: "trade-document.pdf-preview" }, async original => {
      const scope = { ...original, correlationId: request.correlationId };
      // No fake create result: view + original explicit operate check admits only a real own FileAsset.
      if ("idempotencyKey" in input) await this.config.assertOperate(scope);
      const { asset, bytes } = await this.file(scope, input.fileAssetId);
      if ("expectedChecksum" in input && input.expectedChecksum !== asset.checksum) throw conflict();
      if ("idempotencyKey" in input) await this.config.assertOperate(scope);
      return Object.freeze({ input: Object.freeze({ ...input }), identity: Object.freeze({ claims, projectId: scope.projectId,
        enterpriseId: scope.enterpriseId, workspaceId: scope.workspaceId, memberId: scope.memberId, synthetic: scope.synthetic }),
        file: Object.freeze({ id: asset.id, originalName: asset.originalName, mimeType: asset.mimeType, size: asset.size, checksum: asset.checksum }),
        bytes: new Uint8Array(bytes), limits: TRADE_PDF_LIMITS });
    });
  }
  private async row(scope: BusinessScope, id: string): Promise<Row> {
    const [row] = await scope.tx.$queryRaw<Row[]>(Prisma.sql`SELECT ${columns} FROM public.ai_itrade_trade_pdf_import p
      WHERE ${this.where(scope)} AND p.id=${id}::uuid`);
    if (!row) throw missing(); return row;
  }
  private async wire(scope: PdfScope, row: Row, replay = false): Promise<TradePdfStoredSource> {
    const { asset } = await this.file(scope, row.fileId);
    if (asset.checksum !== row.checksum || row.synthetic !== scope.synthetic) throw missing();
    const rows = await scope.tx.$queryRaw<{ content: string; documentType: string }[]>`SELECT v.draft->>'text' AS content,v.draft->>'documentType' AS "documentType"
      FROM public.ai_itrade_trade_document_version v JOIN public.ai_itrade_trade_document d ON d.record_id=v.record_id
      JOIN public.ai_itrade_scoped_record r ON r.id=d.record_id
      WHERE v.record_id=${row.recordId} AND v.revision=${row.sourceRevision} AND d.source_mode='file' AND d.file_asset_id=${row.fileId}
        AND r.project_id=${scope.projectId} AND r.enterprise_id=${scope.enterpriseId} AND r.owner_member_id=${scope.memberId}
        AND r.kind='trade-document' AND r.status='active' AND r.synthetic=${scope.synthetic}`;
    if (rows.length !== 1 || rows[0].documentType !== row.documentType || tradePdfHash(rows[0].content) !== row.contentChecksum) throw missing();
    const source: TradePdfStoredSource = { id: row.id, recordId: row.recordId, enterpriseId: scope.enterpriseId, sourceRevision: row.sourceRevision,
      documentType: row.documentType, file: { id: asset.id, originalName: asset.originalName, mimeType: asset.mimeType, size: asset.size, checksum: asset.checksum },
      parserVersion: row.parserVersion, pageCount: row.pageCount, pages: row.pages, content: rows[0].content, contentChecksum: row.contentChecksum,
      createdAt: new Date(row.createdAt).toISOString(), synthetic: row.synthetic, idempotentReplay: replay };
    serializeTradePdfDetail(source); // Validate while the original Gate/audit can still roll back.
    return source;
  }
  async commit(request: ClientRequest, prepared: TradePdfPrepared, extraction: TradePdfExtraction): Promise<TradePdfStoredSource> {
    this.origin(request); const current = this.claims(request), old = prepared.identity.claims;
    if (current.sub !== old.sub || current.sessionId !== old.sessionId || current.tokenVersion !== old.tokenVersion) throw new UnauthorizedException();
    if (!("idempotencyKey" in prepared.input)) throw new BadRequestException();
    const input = prepared.input; validateTradePdfExtraction(extraction, prepared.limits);
    if (tradePdfHash(extraction.content) !== extraction.contentChecksum) throw conflict();
    const result = await this.access.run(request, "operate", { enterpriseId: input.enterpriseId, kind: "trade-document", event: "trade-document.create", create: true }, async original => {
      const scope = { ...original, correlationId: request.correlationId };
      if (scope.projectId !== prepared.identity.projectId || scope.enterpriseId !== prepared.identity.enterpriseId
        || scope.workspaceId !== prepared.identity.workspaceId || scope.memberId !== prepared.identity.memberId || scope.synthetic !== prepared.identity.synthetic) throw missing();
      const { asset } = await this.file(scope, input.fileAssetId);
      if (asset.checksum !== prepared.file.checksum || asset.checksum !== input.expectedChecksum || asset.size !== prepared.file.size) throw conflict();
      const lock = hash([scope.projectId,scope.enterpriseId,scope.workspaceId,scope.memberId,input.idempotencyKey]);
      await scope.tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${"itrade-trade-pdf:" + lock},0))`;
      const fingerprint = this.fingerprint(scope, input, asset.checksum);
      const previous = await scope.tx.$queryRaw<Row[]>(Prisma.sql`SELECT ${columns} FROM public.ai_itrade_trade_pdf_import p
        WHERE ${this.where(scope, false)} AND p.idempotency_key=${input.idempotencyKey}`);
      if (previous.length) {
        if (previous.length !== 1 || previous[0].fingerprint !== fingerprint) throw conflict();
        const source = await this.wire(scope, previous[0], true); return { id: source.recordId, source };
      }
      const document = await this.documents.createInTransaction(scope, { enterpriseId: scope.enterpriseId, sourceMode: "file", fileAssetId: asset.id,
        draft: { documentType: input.documentType, text: extraction.content, fields: [] }, step: 1 });
      const id = randomUUID();
      await scope.tx.$executeRaw`INSERT INTO public.ai_itrade_trade_pdf_import
        (id,project_id,enterprise_id,workspace_id,member_id,record_id,source_revision,file_asset_id,checksum,content_checksum,document_type,
          parser_version,page_count,page_ranges,idempotency_key,request_fingerprint,synthetic)
        VALUES(${id}::uuid,${scope.projectId},${scope.enterpriseId},${scope.workspaceId},${scope.memberId},${document.id},${document.revision},
          ${asset.id},${asset.checksum},${extraction.contentChecksum},${input.documentType},${extraction.parserVersion},${extraction.pageCount},
          ${JSON.stringify(extraction.pages)}::jsonb,${input.idempotencyKey},${fingerprint},${scope.synthetic})`;
      return { id: document.id, source: await this.wire(scope, await this.row(scope, id)) };
    });
    return result.source;
  }
  list(request: ClientRequest, q: { enterpriseId: string; page: number; pageSize: number }) {
    this.claims(request);
    return this.access.run(request, "view", { enterpriseId: q.enterpriseId, kind: "trade-document", event: "trade-document.pdf-list" }, async original => {
      const scope = { ...original, correlationId: request.correlationId };
      const [count] = await scope.tx.$queryRaw<{ total: number }[]>(Prisma.sql`SELECT count(*)::int AS total FROM public.ai_itrade_trade_pdf_import p WHERE ${this.where(scope)}`);
      const rows = await scope.tx.$queryRaw<Row[]>(Prisma.sql`SELECT ${columns} FROM public.ai_itrade_trade_pdf_import p WHERE ${this.where(scope)}
        ORDER BY p.created_at DESC,p.id DESC LIMIT ${q.pageSize} OFFSET ${(q.page - 1) * q.pageSize}`);
      const items = []; for (const row of rows) items.push(await this.wire(scope, row));
      return { items, total: count.total, page: q.page, pageSize: q.pageSize };
    });
  }
  read(request: ClientRequest, id: string, q: { enterpriseId: string }) { return this.readSource(request, id, q, "read"); }
  source(request: ClientRequest, id: string, q: { enterpriseId: string }) { return this.readSource(request, id, q, "source"); }
  /** Internal composition only, under the caller's live original record Gate. It
   * retains this owner's member/file qualification, exact source and checksum checks. */
  async sourceForRecordInScope(scope: PdfScope, recordId: string, sourceRevision: number, pdfImportId?: string): Promise<TradePdfStoredSource> {
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(recordId) || !Number.isSafeInteger(sourceRevision) || sourceRevision < 1
      || (pdfImportId !== undefined && !/^[A-Za-z0-9_-]{1,128}$/.test(pdfImportId))) throw missing();
    const rows = await scope.tx.$queryRaw<Row[]>(Prisma.sql`SELECT ${columns} FROM public.ai_itrade_trade_pdf_import p
      WHERE ${this.where(scope)} AND p.record_id=${recordId} AND p.source_revision=${sourceRevision}
        ${pdfImportId === undefined ? Prisma.empty : Prisma.sql`AND p.id::text=${pdfImportId}`}`);
    if (rows.length !== 1) throw missing();
    return this.wire(scope, rows[0]);
  }
  private readSource(request: ClientRequest, id: string, q: { enterpriseId: string }, event: "read" | "source") {
    this.claims(request);
    return this.access.run(request, "view", { enterpriseId: q.enterpriseId, kind: "trade-document", event: "trade-document.pdf-" + event },
      async scope => this.wire({ ...scope, correlationId: request.correlationId }, await this.row(scope, id)));
  }
}
