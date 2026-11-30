import { Inject, Injectable, Optional, ServiceUnavailableException, UnauthorizedException } from "@nestjs/common";
import { createHash } from "node:crypto";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import { ITRADE_PDF_KNOWLEDGE_OWNER, type PdfKnowledgeOwner, type PdfOwnerContext } from "./owner.port";
import { PdfCreateDto, PdfEnterpriseDto, PdfListDto, pdfImportId, pdfInput } from "./pdf-knowledge.dto";
import { PdfKnowledgeParser, effectivePdfLimits } from "./pdf-parser";
import { PdfRejection } from "./pdf-error";

@Injectable()
export class PdfKnowledgeService {
  constructor(private readonly parser: PdfKnowledgeParser,
    @Optional() @Inject(ITRADE_PDF_KNOWLEDGE_OWNER) private readonly owner?: PdfKnowledgeOwner) {}
  private context(request: ClientRequest, enterpriseId: string): PdfOwnerContext {
    const identity = request.clientClaims;
    if (!identity || identity.sub !== request.client?.id) throw new UnauthorizedException("PDF knowledge session required");
    return Object.freeze({ request, enterpriseId, claims: Object.freeze({ ...identity }) });
  }
  private configured(): PdfKnowledgeOwner {
    if (!this.owner) throw new ServiceUnavailableException({ code: "PDF_OWNER_UNAVAILABLE", message: "PDF_OWNER_UNAVAILABLE" });
    return this.owner;
  }
  async create(request: ClientRequest, raw: unknown) {
    const input = pdfInput(PdfCreateDto, raw), context = this.context(request, input.enterpriseId), owner = this.configured();
    const prepared = await owner.prepare(context, input);
    if (prepared.kind === "replay") return prepared.result;
    if (prepared.enterpriseId !== context.enterpriseId || prepared.memberId !== context.claims.sub ||
      prepared.input.enterpriseId !== input.enterpriseId || prepared.input.fileAssetId !== input.fileAssetId ||
      prepared.input.documentCode !== input.documentCode || prepared.input.title !== input.title || prepared.input.idempotencyKey !== input.idempotencyKey ||
      prepared.file.id !== input.fileAssetId || !prepared.workspaceId || !prepared.projectId) {
      throw new ServiceUnavailableException("PDF owner scope mismatch");
    }
    const limits = effectivePdfLimits(prepared.limits), bytes = prepared.bytes;
    if (!(bytes instanceof Uint8Array) || !bytes.length || bytes.length > limits.maxBytes) throw new PdfRejection("PDF_BYTES_LIMIT");
    if (prepared.file.size !== bytes.length || prepared.file.mimeType !== "application/pdf" ||
      createHash("sha256").update(bytes).digest("hex") !== prepared.file.checksum ||
      !Buffer.from(bytes.subarray(0, 1024)).includes(Buffer.from("%PDF-"))) throw new PdfRejection("PDF_INVALID_FILE");
    const extraction = await this.parser.extract(bytes, limits); // Outside every original Gate transaction.
    return owner.commit(context, prepared, extraction);
  }
  list(request: ClientRequest, raw: unknown) {
    const q = pdfInput(PdfListDto, raw), context = this.context(request, q.enterpriseId);
    return this.configured().list(context, { page: q.page, pageSize: q.pageSize });
  }
  read(request: ClientRequest, id: string, raw: unknown) {
    const q = pdfInput(PdfEnterpriseDto, raw); pdfImportId(id);
    return this.configured().read(this.context(request, q.enterpriseId), id);
  }
  source(request: ClientRequest, id: string, raw: unknown) {
    const q = pdfInput(PdfEnterpriseDto, raw); pdfImportId(id);
    return this.configured().source(this.context(request, q.enterpriseId), id);
  }
}
