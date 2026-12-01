import { ConflictException, UnprocessableEntityException } from "@nestjs/common";
import type { ClientRequest } from "../../client-auth/client-auth.security";
import type { BusinessAccessPort } from "./business-access";
import type { TradeDocumentsService } from "./trade-documents/trade-documents.service";
import type { TradeReportsService } from "./trade-reports/trade-reports.service";
import type { ITradeTradePdfOwner } from "./trade-pdf-owner.bridge";
import type { TradePdfEvidenceOwner } from "./trade-pdf-evidence/owner.port";
import type { TradePdfEvidenceInput, TradePdfEvidenceSelection } from "./trade-pdf-evidence/types";

/** Sole composition bridge: one original Gate transaction and original readers.
 * No file, report, recognition, identity, audit or budget truth is copied. */
export class ITradeTradePdfEvidenceOwner implements TradePdfEvidenceOwner {
  constructor(private readonly access: BusinessAccessPort, private readonly reports: TradeReportsService,
    private readonly pdf: ITradeTradePdfOwner, private readonly documents: TradeDocumentsService) {}

  run<T>(request: ClientRequest, selected: TradePdfEvidenceSelection, operation: (input: TradePdfEvidenceInput) => Promise<T>): Promise<T> {
    return this.access.run(request, selected.action, { enterpriseId: selected.enterpriseId, kind: "trade-document", recordId: selected.recordId,
      event: "trade-document.pdf-evidence-" + (selected.action === "export" ? "export" : "read") }, async scope => {
      const report = await this.reports.readInScope(scope, selected.recordId, selected.reportId);
      if (report.snapshot.formatVersion !== 2) throw new ConflictException({ code: "PDF_EVIDENCE_UNSUPPORTED_REPORT" });
      if (report.snapshot.source.sourceMode !== "file") throw new UnprocessableEntityException({ code: "PDF_EVIDENCE_UNSUPPORTED_SOURCE" });
      const recognition = await this.reports.recognitionSourceInScope(scope, selected.recordId, report.snapshot.recognition.id);
      const source = await this.pdf.sourceForRecordInScope({ ...scope, correlationId: request.correlationId },
        selected.recordId, recognition.sourceRevision, selected.pdfImportId);
      const sourceVersion = await this.documents.versionInScope(scope, selected.recordId, recognition.sourceRevision);
      const reviewedVersion = await this.documents.versionInScope(scope, selected.recordId, recognition.reviewedRevision);
      const manualVersion = await this.documents.versionInScope(scope, selected.recordId, report.sourceRevision);
      const result = await operation({ report: { value: report, originalBytes: Buffer.from(JSON.stringify(report, null, 2) + "\n", "utf8") },
        pdf: source, recognition, sourceVersion, reviewedVersion, manualVersion });
      // Reuse the original file owner after all derivation, still as this member.
      // A scoped document assignment never grants the uploader's FileAsset access.
      const current = await this.pdf.sourceForRecordInScope({ ...scope, correlationId: request.correlationId },
        selected.recordId, recognition.sourceRevision, selected.pdfImportId);
      if (current.id !== source.id || current.file.checksum !== source.file.checksum || current.contentChecksum !== source.contentChecksum)
        throw new ConflictException({ code: "PDF_EVIDENCE_BINDING_INVALID" });
      return result; // Original success audit and final authorization commit before response.
    });
  }
}
