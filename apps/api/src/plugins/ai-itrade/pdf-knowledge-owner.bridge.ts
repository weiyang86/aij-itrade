import { BadRequestException, ConflictException, NotFoundException, UnauthorizedException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { createHash, randomUUID } from "node:crypto";
import type { BusinessAccessPort, BusinessScope } from "./business-access";
import type { KnowledgeOwnerContext } from "../aij-ai/knowledge-application";
import type { ITradeKnowledgeOwnerBridge } from "./enterprise-knowledge-owner.bridge";
import type { ITradeBusinessFiles } from "./business-files";
import { FileAccessAuditService } from "../../files/file-access-audit";
import { PDF_HARD_LIMITS, PDF_PARSER_VERSION, type PdfExtraction, type PdfImport, type PdfImportInput, type PdfImportPage, type PdfKnowledgeOwner, type PdfOwnerContext, type PdfPrepared, type PdfSource } from "./pdf-knowledge";

type PdfScope = KnowledgeOwnerContext & BusinessScope;
type Row = { id: string; fileId: string; checksum: string; documentId: string; sourceRevision: number;
  parserVersion: string; pageCount: number; pages: PdfExtraction["pages"]; createdAt: string; fingerprint: string };
const columns = Prisma.sql`p.id,p.file_asset_id AS "fileId",p.checksum,p.document_id AS "documentId",
  p.source_revision AS "sourceRevision",p.parser_version AS "parserVersion",p.page_count AS "pageCount",
  p.page_ranges AS pages,to_char(p.created_at,'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "createdAt",p.request_fingerprint AS fingerprint`;
const missing = () => new NotFoundException("PDF import unavailable");
const hash = (value: string) => createHash("sha256").update(value).digest("hex");

/** References only: original FileAsset bytes and knowledge versions remain their sole owners. */
export class ITradePdfKnowledgeOwner implements PdfKnowledgeOwner {
  constructor(private readonly access: BusinessAccessPort, private readonly knowledge: ITradeKnowledgeOwnerBridge,
    private readonly files: ITradeBusinessFiles,
    private readonly fileProjectId: () => string) {}

  private run<T>(c: PdfOwnerContext, event: "list" | "read" | "source" | "import", operation: (s: PdfScope) => Promise<T>) {
    const live = c.request.clientClaims;
    if (!live || c.request.client?.id !== c.claims.sub || live.sub !== c.claims.sub || live.sessionId !== c.claims.sessionId || live.tokenVersion !== c.claims.tokenVersion)
      throw new UnauthorizedException("PDF session changed");
    return this.access.run(c.request, event === "import" ? "operate" : "view",
      { enterpriseId: c.enterpriseId, kind: "enterprise-knowledge", event: `enterprise-knowledge.pdf-${event}` },
      s => operation({ ...s, claims: c.claims, correlationId: c.request.correlationId, visibility: "own" }));
  }
  private where(s: PdfScope) { return Prisma.sql`p.project_id=${s.projectId} AND p.enterprise_id=${s.enterpriseId}
    AND p.workspace_id=${s.workspaceId} AND p.member_id=${s.memberId}`; }
  private fingerprint(s: PdfScope, input: PdfImportInput, checksum: string) {
    return hash(JSON.stringify([s.projectId,s.enterpriseId,s.workspaceId,s.memberId,input.fileAssetId,checksum,input.documentCode,input.title]));
  }
  private async file(s: PdfScope, id: string) {
    // Reuse the original audit implementation on the caller transaction. The isolated
    // runtime has a one-connection pool; opening a second write here would deadlock.
    const value = await new FileAccessAuditService(s.tx).execute({ action: "download", actorKind: "client", actorId: s.memberId,
      projectId: this.fileProjectId(), resourceId: id, correlationId: s.correlationId }, () => this.files.readOwnForImport(s, id));
    if (!value.asset.checksum || !/^[a-f0-9]{64}$/.test(value.asset.checksum)) throw missing();
    return { ...value, asset: { ...value.asset, checksum: value.asset.checksum } };
  }
  private validateExtraction(e: PdfExtraction) {
    if (e.parserVersion !== PDF_PARSER_VERSION || !e.content || e.content !== e.content.trim() || e.content.length > PDF_HARD_LIMITS.maxCharacters ||
      Buffer.byteLength(e.content) > PDF_HARD_LIMITS.maxContentBytes || !Number.isSafeInteger(e.pageCount) || e.pageCount < 1 || e.pageCount > PDF_HARD_LIMITS.maxPages ||
      !Array.isArray(e.pages) || e.pages.length !== e.pageCount) throw new BadRequestException("PDF extraction invalid");
    let previous = 0;
    for (const [i,p] of e.pages.entries()) {
      if (p.page !== i+1 || !Number.isSafeInteger(p.start) || !Number.isSafeInteger(p.end) || p.start < previous || p.end < p.start || p.end > e.content.length)
        throw new BadRequestException("PDF page range invalid");
      previous = p.end;
    }
    if (e.pages[0].start !== 0 || previous !== e.content.length) throw new BadRequestException("PDF page coverage invalid");
  }
  private async row(s: PdfScope, id: string) {
    const [row] = await s.tx.$queryRaw<Row[]>(Prisma.sql`SELECT ${columns} FROM public.ai_itrade_pdf_knowledge_import p
      WHERE ${this.where(s)} AND p.id=${id}::uuid`);
    if (!row) throw missing(); return row;
  }
  private async wire(s: PdfScope, row: Row, replay = false): Promise<PdfSource> {
    const { asset } = await this.file(s, row.fileId);
    if (asset.checksum !== row.checksum || asset.mimeType !== "application/pdf" || asset.size > PDF_HARD_LIMITS.maxBytes) throw missing();
    const version = await this.knowledge.readAuthorizedVersion(s, { documentId: row.documentId, sourceRevision: row.sourceRevision,
      authorMemberId: s.memberId }, "workspace.knowledge.manage", async () => {
      const [valid] = await s.tx.$queryRaw<{ id: string }[]>(Prisma.sql`SELECT p.id FROM public.ai_itrade_pdf_knowledge_import p WHERE ${this.where(s)} AND p.id=${row.id}::uuid`);
      if (!valid) throw missing();
    });
    const original = await this.knowledge.documentVersion(s, row.documentId, row.sourceRevision);
    if (original.sourceChecksum !== row.checksum || original.sourceFilename !== asset.originalName) throw missing();
    const extraction = { content: version.content, pages: row.pages, pageCount: row.pageCount, parserVersion: row.parserVersion };
    this.validateExtraction(extraction);
    return { id: row.id, projectId: s.projectId, enterpriseId: s.enterpriseId, workspaceId: s.workspaceId, memberId: s.memberId,
      file: { id: asset.id, originalName: asset.originalName, mimeType: asset.mimeType, size: asset.size, checksum: row.checksum },
      documentId: row.documentId, documentCode: version.documentCode, title: version.title, sourceRevision: row.sourceRevision,
      parserVersion: row.parserVersion, pageCount: row.pageCount, pages: row.pages, actorMemberId: s.memberId, createdAt: row.createdAt,
      idempotentReplay: replay, content: version.content };
  }
  private metadata(source: PdfSource): PdfImport {
    const { content, ...item } = source; void content; return item;
  }
  private async prior(s: PdfScope, input: PdfImportInput, checksum: string) {
    const key = hash(JSON.stringify([s.projectId,s.enterpriseId,s.workspaceId,s.memberId,input.idempotencyKey]));
    await s.tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${"itrade-pdf:"+key},0))`;
    const [row] = await s.tx.$queryRaw<Row[]>(Prisma.sql`SELECT ${columns} FROM public.ai_itrade_pdf_knowledge_import p
      WHERE ${this.where(s)} AND p.idempotency_key=${input.idempotencyKey}`);
    if (!row) return null;
    if (row.fingerprint !== this.fingerprint(s,input,checksum)) throw new ConflictException("PDF import key conflict");
    return this.metadata(await this.wire(s,row,true));
  }
  prepare(c: PdfOwnerContext, input: PdfImportInput) {
    return this.run(c,"import",async s => {
      const { asset,bytes } = await this.file(s,input.fileAssetId);
      const prior = await this.prior(s,input,asset.checksum);
      if (prior) return { kind: "replay" as const, result: prior };
      return { kind: "prepared" as const, input, projectId:s.projectId,enterpriseId:s.enterpriseId,workspaceId:s.workspaceId,memberId:s.memberId,
        file: { id:asset.id,originalName:asset.originalName,mimeType:asset.mimeType,size:asset.size,checksum:asset.checksum },bytes:new Uint8Array(bytes) };
    });
  }
  commit(c: PdfOwnerContext, prepared: PdfPrepared, extraction: PdfExtraction) {
    this.validateExtraction(extraction);
    return this.run(c,"import",async s => {
      if (s.projectId!==prepared.projectId || s.enterpriseId!==prepared.enterpriseId || s.workspaceId!==prepared.workspaceId || s.memberId!==prepared.memberId) throw missing();
      const { asset } = await this.file(s,prepared.file.id);
      if (asset.checksum!==prepared.file.checksum || asset.mimeType!=="application/pdf" || asset.size!==prepared.file.size) throw missing();
      const replay = await this.prior(s,prepared.input,asset.checksum); if (replay) return replay;
      const document = await this.knowledge.importExtractedFile(s,{ documentCode:prepared.input.documentCode,title:prepared.input.title,content:extraction.content },
        { sourceFilename:asset.originalName,sourceChecksum:asset.checksum });
      if (document.content!==extraction.content) throw new BadRequestException("PDF stored content changed");
      const id=randomUUID();
      await s.tx.$executeRaw`INSERT INTO public.ai_itrade_pdf_knowledge_import
        (id,project_id,enterprise_id,workspace_id,member_id,file_asset_id,checksum,document_id,source_revision,parser_version,page_count,page_ranges,idempotency_key,request_fingerprint,actor_member_id)
        VALUES (${id}::uuid,${s.projectId},${s.enterpriseId},${s.workspaceId},${s.memberId},${asset.id},${asset.checksum},${document.id},1,
          ${extraction.parserVersion},${extraction.pageCount},${JSON.stringify(extraction.pages)}::jsonb,${prepared.input.idempotencyKey},
          ${this.fingerprint(s,prepared.input,asset.checksum)},${s.memberId})`;
      return this.metadata(await this.wire(s,await this.row(s,id)));
    });
  }
  list(c: PdfOwnerContext, query: {page:number;pageSize:number}): Promise<PdfImportPage> {
    return this.run(c,"list",async s => {
      // Original metadata predicates exclude stopped/deleted sources before count and pagination.
      const eligible = Prisma.sql`${this.where(s)} AND EXISTS (SELECT 1 FROM public.ai_knowledge_document d
        WHERE d.id=p.document_id AND d.workspace_id=p.workspace_id AND d.application_code='ai-itrade' AND d.application_scope_id=p.enterprise_id
        AND d.created_by_member_id=p.member_id AND d.status='active' AND d.deleted_at IS NULL)
        AND EXISTS (SELECT 1 FROM public.file_asset f WHERE f.id=p.file_asset_id AND f.project_id=${this.fileProjectId()}
          AND f.uploader_id=p.member_id AND f.owner_type='user' AND f.owner_id=p.member_id
          AND f.workspace_id IS NULL AND f.plugin_code IS NULL
          AND f.status='active' AND f.deleted_at IS NULL AND f.checksum=p.checksum)`;
      // One statement gives count AND items the same READ COMMITTED snapshot.
      // A personal-file deletion does not take the business Gate locks; two
      // statements could otherwise return total=1/items=[] to a strict client.
      const [{total,items:rows}] = await s.tx.$queryRaw<{total:number;items:Row[]}[]>(Prisma.sql`
        WITH eligible AS MATERIALIZED (SELECT ${columns} FROM public.ai_itrade_pdf_knowledge_import p WHERE ${eligible}),
          page_rows AS (SELECT * FROM eligible ORDER BY "createdAt" DESC,id DESC LIMIT ${query.pageSize} OFFSET ${(query.page-1)*query.pageSize})
        SELECT (SELECT count(*)::int FROM eligible) AS total,
          COALESCE((SELECT jsonb_agg(to_jsonb(page_rows) ORDER BY "createdAt" DESC,id DESC) FROM page_rows),'[]'::jsonb) AS items`);
      const items:PdfImport[]=[]; for(const row of rows) items.push(this.metadata(await this.wire(s,row)));
      return {...query,total,items};
    });
  }
  read(c:PdfOwnerContext,id:string) {return this.run(c,"read",async s=>this.metadata(await this.wire(s,await this.row(s,id))));}
  source(c:PdfOwnerContext,id:string) {return this.run(c,"source",async s=>this.wire(s,await this.row(s,id)));}
}
