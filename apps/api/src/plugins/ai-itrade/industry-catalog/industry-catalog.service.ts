import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException, ServiceUnavailableException, UnauthorizedException } from "@nestjs/common";
import { createHash, randomUUID } from "node:crypto";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import { ITRADE_KNOWLEDGE_ACCESS, type EnterpriseKnowledgeAccess, type KnowledgeEvent, type KnowledgeOwnerContext } from "../enterprise-knowledge/owner.port";
import { CatalogEnterpriseDto, CatalogListDto, CATALOG_MAX_BYTES, catalogId, importDto, queryDto } from "./industry-catalog.dto";
import { ITRADE_INDUSTRY_CATALOG_OWNER, ITRADE_INDUSTRY_CATALOG_PARSER, ITRADE_INDUSTRY_CATALOG_REPOSITORY,
  type CatalogRecord, type IndustryCatalogOwner, type IndustryCatalogParser, type IndustryCatalogRepository } from "./ports";
import { INDUSTRIES, THEMES, type BatchSummary, type CatalogBatch, type CatalogDirectory, type CatalogMatch, type CatalogRow, type CatalogSource } from "./types";

export const catalogDigest = (text: string): string => createHash("sha256").update(text, "utf8").digest("hex");
const normalized = (text: string) => text.replaceAll("\r\n", "\n").trim().normalize("NFC");
const validText = (text: string, bytes: number) => !!text && Buffer.from(text, "utf8").toString("utf8") === text && Buffer.byteLength(text, "utf8") <= bytes &&
  [...text].every(char => { const code = char.codePointAt(0)!; return (code >= 32 || code === 9 || code === 10) && (code < 127 || code > 159); });
/** Explicit serializer prevents idempotency keys or scope columns leaking in responses. */
export function summaryWire(record: BatchSummary): BatchSummary {
  return { id: record.id, industry: record.industry, theme: record.theme, format: record.format, inputDigest: record.inputDigest,
    status: record.status, totalRows: record.totalRows, importedRows: record.importedRows, duplicateRows: record.duplicateRows,
    invalidRows: record.invalidRows, createdAt: record.createdAt };
}
export function batchWire(record: CatalogRecord, replay = false): CatalogBatch {
  return { ...summaryWire(record), rows: record.rows.map(r => ({ id: r.id, rowNumber: r.rowNumber,
      inputDigest: r.inputDigest, status: r.status, documentId: r.documentId, revision: r.revision, checksum: r.checksum, errorCode: r.errorCode })), idempotentReplay: replay };
}

@Injectable()
export class IndustryCatalogService {
  constructor(@Inject(ITRADE_KNOWLEDGE_ACCESS) private readonly access: EnterpriseKnowledgeAccess,
    @Inject(ITRADE_INDUSTRY_CATALOG_OWNER) private readonly owner: IndustryCatalogOwner,
    @Inject(ITRADE_INDUSTRY_CATALOG_PARSER) private readonly parser: IndustryCatalogParser,
    @Inject(ITRADE_INDUSTRY_CATALOG_REPOSITORY) private readonly repository: IndustryCatalogRepository) {}
  private run<T>(request: ClientRequest, enterpriseId: string, event: KnowledgeEvent, operation: (c: KnowledgeOwnerContext) => Promise<T>) {
    const identity = request.clientClaims;
    if (!identity || identity.sub !== request.client?.id) throw new UnauthorizedException("Knowledge session required");
    const claims = { sub: identity.sub, sessionId: identity.sessionId, tokenVersion: identity.tokenVersion };
    return this.access.run(request, event === "import" ? "operate" : "view", { enterpriseId, kind: "enterprise-knowledge", event: `enterprise-knowledge.${event}` }, async scope => {
      if (scope.enterpriseId !== enterpriseId || scope.memberId !== claims.sub || !scope.tx || !scope.workspaceId || !scope.projectId) throw new ServiceUnavailableException("Catalog scope unavailable");
      return operation({ ...scope, claims, correlationId: request.correlationId, visibility: "own" });
    });
  }
  /** Permission probe uses the original manage owner before AND after metadata operations. */
  private async managed<T>(c: KnowledgeOwnerContext, operation: () => Promise<T>): Promise<T> {
    await this.owner.list(c, { page: 1, pageSize: 1, status: "all" });
    const value = await operation();
    await this.owner.list(c, { page: 1, pageSize: 1, status: "all" });
    return value;
  }
  directory(request: ClientRequest, raw: unknown): Promise<CatalogDirectory> {
    const d = CatalogEnterpriseDto.parse(raw);
    return this.run(request, d.enterpriseId, "list", c => this.managed(c, async () => ({ industries: INDUSTRIES, themes: THEMES, sampleOnly: true, maxBytes: CATALOG_MAX_BYTES, maxRows: 10, pageSize: 20 })));
  }
  list(request: ClientRequest, raw: unknown) {
    const d = CatalogListDto.parse(raw);
    return this.run(request, d.enterpriseId, "list", c => this.managed(c, async () => {
      const p = await this.repository.list(c, d);
      return { items: p.items.map(summaryWire), total: p.total, page: p.page, pageSize: p.pageSize };
    }));
  }
  detail(request: ClientRequest, id: string, raw: unknown) {
    const d = CatalogEnterpriseDto.parse(raw); catalogId(id);
    return this.run(request, d.enterpriseId, "read", c => this.managed(c, async () => {
      const batch = await this.repository.detail(c, id);
      if (!batch) throw new NotFoundException("Catalog batch unavailable");
      return batchWire(batch);
    }));
  }
  import(request: ClientRequest, raw: unknown): Promise<CatalogBatch> {
    const d = importDto(raw);
    // Input fingerprint includes raw fields, format and selection. Same key + changed
    // bytes conflicts even if content normalization would yield the same document.
    const inputDigest = catalogDigest(JSON.stringify(d.format === "csv" ? [d.industry, d.theme, d.format, d.csv] : [d.industry, d.theme, d.format, d.documentCode, d.title, d.content]));
    return this.run(request, d.enterpriseId, "import", c => this.managed(c, async () => {
      await this.repository.lock(c);
      const prior = await this.repository.byKey(c, d.idempotencyKey);
      if (prior) {
        if (prior.inputDigest !== inputDigest) throw new ConflictException("Catalog idempotency input changed");
        return batchWire(prior, true);
      }
      let inputRows: readonly (readonly string[])[];
      if (d.format === "csv") {
        let parsed: ReturnType<IndustryCatalogParser["parseRows"]>;
        // Only original parser syntax errors become 400; infrastructure exceptions propagate.
        try { parsed = this.parser.parseRows(d.csv); }
        catch (error) {
          if (error instanceof Error && error.constructor.name === "KnowledgeCsvError") throw new BadRequestException("Invalid catalog CSV syntax or original CSV limit");
          throw error;
        }
        if (parsed.headers.length !== 3 || parsed.headers.join(",") !== "documentCode,title,content" || !parsed.rows.length || parsed.rows.length > 10 || parsed.rows.some(row => row.length !== 3)) throw new BadRequestException("CSV requires documentCode,title,content and 1–10 data rows");
        inputRows = parsed.rows;
      } else inputRows = [[d.documentCode, d.title, d.content]];
      const rows: CatalogRow[] = [];
      for (const [index, values] of inputRows.entries()) {
        const [documentCode, title, content] = values.map(normalized);
        const base = { id: randomUUID(), rowNumber: index + 1, inputDigest: catalogDigest(JSON.stringify(values)) };
        if (!/^[a-z0-9][a-z0-9._-]{1,79}$(?![\s\S])/.test(documentCode) || !validText(title, 640) || title.length > 160 || !validText(content, CATALOG_MAX_BYTES) || content.length > 50000) {
          rows.push({ ...base, status: "invalid", documentId: null, revision: null, checksum: null, errorCode: "INVALID_DOCUMENT_FIELDS" });
          continue;
        }
        const checksum = catalogDigest(content);
        const duplicate = await this.owner.findByChecksum(c, checksum);
        let reference = duplicate;
        if (!reference) {
          const created = await this.owner.create(c, { documentCode, title, content });
          reference = { documentId: created.id, revision: 1 };
        }
        // Exact owner version is checked before any metadata is saved. Owner/create/audit
        // failures deliberately escape, rolling back every row and this batch in Gate tx.
        const current = await this.owner.read(c, reference.documentId);
        const version = await this.owner.documentVersion(c, reference.documentId, reference.revision);
        if (current.status !== "active" || version.status !== "active" || version.documentId !== current.id || version.revision !== reference.revision || catalogDigest(version.content) !== checksum) throw new ConflictException("Catalog original source changed");
        rows.push({ ...base, status: duplicate ? "duplicate" : "imported", ...reference, checksum, errorCode: null });
      }
      const importedRows = rows.filter(r => r.status === "imported").length, duplicateRows = rows.filter(r => r.status === "duplicate").length, invalidRows = rows.filter(r => r.status === "invalid").length;
      const record: CatalogRecord = { id: randomUUID(), industry: d.industry, theme: d.theme, format: d.format, inputDigest,
        idempotencyKey: d.idempotencyKey, status: invalidRows === rows.length ? "failed" : invalidRows ? "partial_failed" : duplicateRows === rows.length ? "all_duplicate" : "succeeded",
        totalRows: rows.length, importedRows, duplicateRows, invalidRows, createdAt: new Date().toISOString(), rows, idempotentReplay: false };
      await this.repository.save(c, record);
      return batchWire(record);
    }));
  }
  source(request: ClientRequest, rowId: string, raw: unknown): Promise<CatalogSource> {
    const d = CatalogEnterpriseDto.parse(raw); catalogId(rowId);
    return this.run(request, d.enterpriseId, "version-read", c => this.managed(c, async () => {
      const result = await this.repository.row(c, rowId), row = result?.row;
      if (!result || !row || !row.documentId || !row.revision || !row.checksum) throw new NotFoundException("Catalog source unavailable");
      const current = await this.owner.read(c, row.documentId);
      if (current.status !== "active") throw new NotFoundException("Catalog source unavailable");
      const version = await this.owner.documentVersion(c, row.documentId, row.revision);
      if (version.status !== "active" || version.documentId !== row.documentId || version.revision !== row.revision || catalogDigest(version.content) !== row.checksum) throw new ConflictException("Catalog source version mismatch");
      return { rowId, batchId: result.batchId, documentId: row.documentId, documentCode: current.documentCode, revision: row.revision,
        checksum: row.checksum, title: version.title, content: version.content, savedAt: version.createdAt, sourceState: "SAVED_VERSION" };
    }));
  }
  query(request: ClientRequest, raw: unknown) {
    const d = queryDto(raw);
    return this.run(request, d.enterpriseId, "query", async c => {
      await this.owner.assertQueryAccess(c);
      const evidence = await this.owner.query(c, d.query), items: CatalogMatch[] = [];
      for (const citation of evidence.citations) {
        const source = await this.owner.source(c, citation.documentId, citation.updatedAt, d.query);
        const references = await this.repository.references(c, citation.documentId, source.checksum);
        for (const { batchId, row } of references) {
          if (!row.documentId || !row.revision || !row.checksum) continue;
          let current: Awaited<ReturnType<IndustryCatalogOwner["selectedSourceMetadata"]>>;
          try { current = await this.owner.selectedSourceMetadata(c, row.documentId, row.revision); }
          catch (error) {
            // The original owner uses this exact conflict for a stale revision.
            // Permission, DB, audit and all other failures must abort the Gate tx.
            if (error instanceof ConflictException && error.message === "SOURCE_CHANGED") continue;
            throw error;
          }
          items.push({ rowId: row.id, batchId, documentId: current.documentId, revision: current.revision,
            checksum: row.checksum, title: current.title, excerpt: citation.excerpt, locations: citation.locations });
        }
      }
      await this.owner.assertQueryAccess(c);
      return { items, result: items.length ? "EVIDENCE_FOUND" as const : "REFUSED" as const };
    });
  }
}
