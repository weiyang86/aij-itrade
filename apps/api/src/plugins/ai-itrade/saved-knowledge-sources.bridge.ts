import { BadRequestException, ForbiddenException, NotFoundException } from "@nestjs/common";
import { createHash } from "node:crypto";
import type { KnowledgeOwnerContext } from "../aij-ai/knowledge-application";
import type { WorkspaceContextService } from "../../client-workspaces/workspace-context.service";
import { clientFileAssetScope } from "../../files/client-files.service";
import type { ITradeKnowledgeOwnerBridge } from "./enterprise-knowledge-owner.bridge";
import type { KnowledgeSharingRepository, SharingScope } from "./knowledge-sharing/ports";

export type SavedKnowledgeSelector = { kind: "private" | "shared"; documentId: string; sourceRevision: number; publicationId?: string };
export type SavedKnowledgeSource = SavedKnowledgeSelector & { title: string; documentCode: string; content: string;
  sourceChecksum: string; authorMemberId: string; savedAt: string;
  pages: { page: number; start: number; end: number }[]; parserVersion: string | null;
  fileId: string | null; fileChecksum: string | null };
const missing = () => new NotFoundException("Saved knowledge source unavailable");
const digest = (body: string) => createHash("sha256").update(body, "utf8").digest("hex");

/** Composition of ORIGINAL private-version, publication and file scopes. No new source ACL or body store. */
export class ITradeSavedKnowledgeSources {
  constructor(private readonly owner: ITradeKnowledgeOwnerBridge, private readonly publications: KnowledgeSharingRepository,
    private readonly workspaces: Pick<WorkspaceContextService, "permissionsInTransaction" | "assertWritePermissionInTransaction">,
    private readonly fileProjectId: () => string) {}

  private async scope(c: KnowledgeOwnerContext): Promise<SharingScope> {
    return { ...c, permissions: await this.workspaces.permissionsInTransaction(c.tx, c.memberId, c.workspaceId) };
  }
  async read(c: KnowledgeOwnerContext, input: SavedKnowledgeSelector, mode: "query" | "manage" = "query"): Promise<SavedKnowledgeSource> {
    if (!input || !["private", "shared"].includes(input.kind) || !/^[A-Za-z0-9_-]{1,128}$/.test(input.documentId) ||
      !Number.isSafeInteger(input.sourceRevision) || input.sourceRevision < 1 ||
      (input.kind === "shared" ? !/^[a-f0-9-]{36}$/.test(input.publicationId ?? "") : input.publicationId !== undefined))
      throw new BadRequestException("Invalid saved source selector");
    await this.owner.assertQueryAccess(c);
    if (mode === "manage") await this.workspaces.assertWritePermissionInTransaction(c.tx, c.memberId, c.workspaceId, "workspace.knowledge.manage");
    let source;
    if (input.kind === "private") {
      source = await this.owner.readAuthorizedVersion(c, { documentId: input.documentId, sourceRevision: input.sourceRevision,
        authorMemberId: c.memberId, currentOnly: true }, "workspace.knowledge.query", async () => {
        if (c.visibility !== "own") throw new ForbiddenException("Private source scope required");
      });
    } else {
      const s = await this.scope(c), p = await this.publications.publication(s, input.publicationId!);
      if (!p || p.documentId !== input.documentId || p.sourceRevision !== input.sourceRevision) throw missing();
      const r = await this.publications.request(s, p.requestId);
      if (!r) throw missing();
      // Original released() callback verifies approval, publication, source and current actor twice, with original locks.
      source = await this.owner.publishedVersion(c, { publicationId: p.id, documentId: p.documentId,
        revision: p.sourceRevision, sourceDigest: p.sourceDigest, authorMemberId: r.authorMemberId });
    }
    const sourceChecksum = digest(source.content);
    if (source.sourceDigest !== sourceChecksum) throw missing();
    const [pdf] = await c.tx.$queryRaw<{ fileId: string; fileChecksum: string; parserVersion: string; pages: SavedKnowledgeSource["pages"]; pageCount: number }[]>`
      SELECT file_asset_id AS "fileId",checksum AS "fileChecksum",parser_version AS "parserVersion",page_ranges AS pages,page_count AS "pageCount"
      FROM public.ai_itrade_pdf_knowledge_import WHERE project_id=${c.projectId} AND enterprise_id=${c.enterpriseId}
        AND workspace_id=${c.workspaceId} AND document_id=${source.documentId} AND source_revision=${source.sourceRevision}
        AND member_id=${source.authorMemberId} LIMIT 1`;
    let pages: SavedKnowledgeSource["pages"] = [], parserVersion: string | null = null, fileId: string | null = null, fileChecksum: string | null = null;
    if (pdf) {
      if (!Array.isArray(pdf.pages) || pdf.pages.length !== pdf.pageCount || pdf.pageCount < 1 || pdf.pageCount > 20) throw missing();
      let previous = 0;
      for (const [i, p] of pdf.pages.entries()) {
        if (p.page !== i + 1 || !Number.isSafeInteger(p.start) || !Number.isSafeInteger(p.end) || p.start < previous || p.end < p.start || p.end > source.content.length) throw missing();
        previous = p.end;
      }
      if (pdf.pages[0].start !== 0 || previous !== source.content.length) throw missing();
      pages = pdf.pages; parserVersion = pdf.parserVersion;
      // Shared text/page references do not grant the author's personal-file metadata or download qualification.
      if (source.authorMemberId === c.memberId) {
        const own = await c.tx.fileAsset.findFirst({ where: { ...clientFileAssetScope(this.fileProjectId(), c.memberId, pdf.fileId),
          uploaderId: c.memberId, checksum: pdf.fileChecksum, mimeType: "application/pdf" }, select: { id: true, checksum: true } });
        if (own) { fileId = own.id; fileChecksum = own.checksum; }
      }
    }
    return { ...input, title: source.title, documentCode: source.documentCode, content: source.content, sourceChecksum,
      authorMemberId: source.authorMemberId, savedAt: source.savedAt, pages, parserVersion, fileId, fileChecksum };
  }
  async list(c: KnowledgeOwnerContext, query: { kind: "private" | "shared"; page: number; pageSize: number }) {
    await this.owner.assertQueryAccess(c);
    if (query.kind === "private") {
      const page = await this.owner.listQueryableVersionSources(c, query);
      return { ...page, items: page.items.map(x => ({ kind: "private" as const, ...x, sourceChecksum: x.sourceDigest })) };
    }
    const scope = await this.scope(c), rows = await this.publications.published(scope, 501);
    if (rows.length > 500) throw new BadRequestException("Shared source selection exceeds bounded scope");
    const items = [];
    // Do not count records that fail the ORIGINAL live publication/source contract.
    for (const p of rows) {
      try {
        const resolved = await this.read(c, { kind: "shared", documentId: p.documentId, sourceRevision: p.sourceRevision, publicationId: p.id });
        const { content, pages, fileId, fileChecksum, parserVersion, ...metadata } = resolved;
        void content; void pages; void fileId; void fileChecksum; void parserVersion; items.push(metadata);
      } catch (error) { if (!(error instanceof NotFoundException)) throw error; }
    }
    return { ...query, total: items.length, items: items.slice((query.page - 1) * query.pageSize, query.page * query.pageSize) };
  }
  /** Bounded source selector, then the caller paginates this SAME currently authorized set. */
  async candidates(c: KnowledgeOwnerContext, mode: "query" | "manage") {
    const first = await this.owner.listQueryableVersionSources(c, { page: 1, pageSize: 100 });
    if (first.total > 500) throw new BadRequestException("Private source selection exceeds bounded scope");
    const privateRows = [...first.items];
    for (let page = 2; privateRows.length < first.total; page++) {
      const next = await this.owner.listQueryableVersionSources(c, { page, pageSize: 100 });
      if (next.total !== first.total || !next.items.length) throw new BadRequestException("Source list changed; retry");
      privateRows.push(...next.items);
    }
    const scope = await this.scope(c), shared = await this.publications.published(scope, 501);
    if (shared.length + privateRows.length > 500) throw new BadRequestException("Source selection exceeds bounded scope");
    const selectors: SavedKnowledgeSelector[] = [
      ...privateRows.map(x => ({ kind: "private" as const, documentId: x.documentId, sourceRevision: x.sourceRevision })),
      ...shared.map(p => ({ kind: "shared" as const, documentId: p.documentId, sourceRevision: p.sourceRevision, publicationId: p.id })),
    ];
    const result: SavedKnowledgeSource[] = [];
    for (const selector of selectors) {
      try { result.push(await this.read(c, selector, mode)); }
      catch (error) { if (!(error instanceof NotFoundException)) throw error; }
    }
    return result;
  }
}
