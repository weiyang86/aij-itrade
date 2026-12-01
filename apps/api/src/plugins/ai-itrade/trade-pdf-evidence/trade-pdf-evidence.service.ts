import { Inject, Injectable, Optional, ServiceUnavailableException } from "@nestjs/common";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import { ITRADE_TRADE_PDF_EVIDENCE_OWNER, type TradePdfEvidenceOwner } from "./owner.port";
import { buildTradePdfEvidence, evidenceFilename, serializeTradePdfEvidence, serializeTradePdfEvidenceManifest } from "./serializer";
import { parseEvidenceSelectors } from "./trade-pdf-evidence.dto";

@Injectable()
export class TradePdfEvidenceService {
  constructor(@Optional() @Inject(ITRADE_TRADE_PDF_EVIDENCE_OWNER) private readonly owner?: TradePdfEvidenceOwner) {}
  private configured(): TradePdfEvidenceOwner {
    if (!this.owner) throw new ServiceUnavailableException({ code: "PDF_EVIDENCE_OWNER_UNAVAILABLE" });
    return this.owner;
  }
  read(request: ClientRequest, reportId: string, query: unknown) {
    const selected = parseEvidenceSelectors(reportId, query);
    return this.configured().run(request, { ...selected, action: "view" }, async input => serializeTradePdfEvidenceManifest(buildTradePdfEvidence(input, selected)));
  }
  download(request: ClientRequest, reportId: string, query: unknown) {
    const selected = parseEvidenceSelectors(reportId, query);
    return this.configured().run(request, { ...selected, action: "export" }, async input => {
      const bundle = buildTradePdfEvidence(input, selected);
      return { bytes: serializeTradePdfEvidence(bundle), originalName: evidenceFilename(selected.reportId) };
    });
  }
}
