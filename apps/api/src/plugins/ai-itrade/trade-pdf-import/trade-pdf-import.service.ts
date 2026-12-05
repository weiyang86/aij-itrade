import { ConflictException, Inject, Injectable, Optional, UnauthorizedException } from "@nestjs/common";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import { PdfKnowledgeParser } from "../pdf-knowledge/pdf-parser";
import { PdfRejection } from "../pdf-knowledge/pdf-error";
import { ITRADE_TRADE_PDF_OWNER, type TradePdfOwner, type TradePdfPrepared } from "./owner.port";
import { TradePdfCreateDto, TradePdfEnterpriseDto, TradePdfListDto, TradePdfPreviewDto, tradePdfImportId, tradePdfInput } from "./trade-pdf-import.dto";
import { serializeTradePdfDetail, serializeTradePdfFile, serializeTradePdfSummary, tradePdfHash, tradePdfLimits, tradePdfUnavailable, validateTradePdfExtraction } from "./serializer";
import type { TradePdfCreateInput, TradePdfDetail, TradePdfExtraction, TradePdfPage, TradePdfPreview, TradePdfPreviewInput, TradePdfStoredSource } from "./types";

@Injectable()
export class TradePdfImportService {
  constructor(private readonly parser: PdfKnowledgeParser,
    @Optional() @Inject(ITRADE_TRADE_PDF_OWNER) private readonly owner?: TradePdfOwner) {}
  private configured(request: ClientRequest): TradePdfOwner {
    if (!request.clientClaims || request.clientClaims.sub !== request.client?.id) throw new UnauthorizedException();
    if (!this.owner) throw tradePdfUnavailable();
    return this.owner;
  }
  private prepared(request: ClientRequest, input: TradePdfPreviewInput | TradePdfCreateInput, value: TradePdfPrepared): TradePdfPrepared {
    const claims = request.clientClaims, identity = value?.identity;
    if (!claims || !identity?.claims || !value.input || !value.file || identity.claims.sub !== claims.sub || identity.claims.sessionId !== claims.sessionId
      || identity.claims.tokenVersion !== claims.tokenVersion || identity.memberId !== claims.sub || request.client?.id !== claims.sub
      || identity.enterpriseId !== input.enterpriseId || !identity.projectId || !identity.workspaceId || typeof identity.synthetic !== "boolean"
      || Object.entries(input).some(([key, v]) => value.input[key as keyof typeof value.input] !== v)
      || value.file.id !== input.fileAssetId) throw tradePdfUnavailable();
    const limits = tradePdfLimits(value.limits), bytes = value.bytes;
    if (!(bytes instanceof Uint8Array) || !bytes.length || bytes.length > limits.maxBytes) throw new PdfRejection("PDF_BYTES_LIMIT");
    if (value.file.size !== bytes.length || value.file.mimeType !== "application/pdf" || tradePdfHash(bytes) !== value.file.checksum
      || !Buffer.from(bytes.subarray(0, 1024)).includes(Buffer.from("%PDF-"))) throw new PdfRejection("PDF_INVALID_FILE");
    if ("expectedChecksum" in input && input.expectedChecksum !== value.file.checksum) throw new ConflictException({ code: "VERSION_CONFLICT" });
    // Copy caller-owned objects/buffer before awaiting the parser. Nothing is persisted here.
    return Object.freeze({ input: Object.freeze({ ...input }), identity: Object.freeze({ ...identity, claims: Object.freeze({ ...identity.claims }) }),
      file: Object.freeze(serializeTradePdfFile(value.file)), limits, bytes: Uint8Array.from(bytes) });
  }
  private async extract(prepared: TradePdfPrepared): Promise<TradePdfExtraction> {
    const result = await this.parser.extractTrade(prepared.bytes, prepared.limits);
    validateTradePdfExtraction(result, prepared.limits);
    return Object.freeze({ content: result.content, parserVersion: result.parserVersion, pageCount: result.pageCount,
      pages: Object.freeze(result.pages.map(p => Object.freeze({ page: p.page, start: p.start, end: p.end }))), contentChecksum: tradePdfHash(result.content) });
  }
  async preview(request: ClientRequest, raw: unknown): Promise<TradePdfPreview> {
    const input = tradePdfInput(TradePdfPreviewDto, raw), owner = this.configured(request);
    const prepared = this.prepared(request, input, await owner.prepare(request, input)), extraction = await this.extract(prepared);
    // Parsing has no open transaction. Recheck current rights and exact original bytes before disclosing text.
    const current = this.prepared(request, input, await owner.prepare(request, input));
    if (current.identity.projectId !== prepared.identity.projectId || current.identity.enterpriseId !== prepared.identity.enterpriseId
      || current.identity.workspaceId !== prepared.identity.workspaceId || current.identity.memberId !== prepared.identity.memberId
      || current.identity.synthetic !== prepared.identity.synthetic || current.identity.claims.sub !== prepared.identity.claims.sub
      || current.identity.claims.sessionId !== prepared.identity.claims.sessionId || current.identity.claims.tokenVersion !== prepared.identity.claims.tokenVersion
      || current.file.checksum !== prepared.file.checksum) throw new ConflictException({ code: "VERSION_CONFLICT" });
    return { file: serializeTradePdfFile(current.file), documentType: input.documentType, parserVersion: extraction.parserVersion,
      pageCount: extraction.pageCount, pages: extraction.pages, content: extraction.content };
  }
  async create(request: ClientRequest, raw: unknown): Promise<TradePdfDetail> {
    const input = tradePdfInput(TradePdfCreateDto, raw), owner = this.configured(request);
    const prepared = this.prepared(request, input, await owner.prepare(request, input)), extraction = await this.extract(prepared);
    const stored = await owner.commit(request, prepared, extraction);
    this.bound(stored, input.enterpriseId);
    if (!stored.file || !Array.isArray(stored.pages) || stored.file.id !== input.fileAssetId || stored.file.checksum !== input.expectedChecksum || stored.documentType !== input.documentType
      || stored.content !== extraction.content || stored.contentChecksum !== extraction.contentChecksum
      || stored.pages.length !== extraction.pages.length || stored.pages.some((p, i) => !p || p.page !== extraction.pages[i].page
        || p.start !== extraction.pages[i].start || p.end !== extraction.pages[i].end) || stored.parserVersion !== extraction.parserVersion) throw tradePdfUnavailable();
    return serializeTradePdfDetail(stored);
  }
  private bound(stored: TradePdfStoredSource, enterpriseId: string, id?: string): void {
    if (!stored || stored.enterpriseId !== enterpriseId || (id !== undefined && stored.id !== id)) throw tradePdfUnavailable();
  }
  async list(request: ClientRequest, raw: unknown): Promise<TradePdfPage> {
    const input = tradePdfInput(TradePdfListDto, raw), page = await this.configured(request).list(request, input);
    if (!page || page.page !== input.page || page.pageSize !== input.pageSize || !Number.isSafeInteger(page.total) || page.total < 0
      || !Array.isArray(page.items) || page.items.length > input.pageSize || page.items.length > page.total
      || new Set(page.items.map(item => item.id)).size !== page.items.length) throw tradePdfUnavailable();
    return { items: page.items.map(item => { this.bound(item, input.enterpriseId); return serializeTradePdfSummary(item); }),
      total: page.total, page: page.page, pageSize: page.pageSize };
  }
  async read(request: ClientRequest, id: string, raw: unknown) {
    const input = tradePdfInput(TradePdfEnterpriseDto, raw); tradePdfImportId(id);
    const stored = await this.configured(request).read(request, id, input); this.bound(stored, input.enterpriseId, id);
    return serializeTradePdfSummary(stored);
  }
  async source(request: ClientRequest, id: string, raw: unknown): Promise<TradePdfDetail> {
    const input = tradePdfInput(TradePdfEnterpriseDto, raw); tradePdfImportId(id);
    const stored = await this.configured(request).source(request, id, input); this.bound(stored, input.enterpriseId, id);
    return serializeTradePdfDetail(stored);
  }
}
