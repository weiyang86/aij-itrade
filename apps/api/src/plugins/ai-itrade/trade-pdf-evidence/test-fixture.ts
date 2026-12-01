import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { TradeVersionDto } from "../trade-documents/types";
import type { TradePdfStoredSource } from "../trade-pdf-import/types";
import { tradePdfHash } from "../trade-pdf-import/serializer";
import { parseRecognitionOutput } from "../trade-recognition/recognition-output";
import { acceptedRecognition, type RecognitionSourceRow } from "../trade-reports/recognition-source";
import { AI_REPORT_TITLE, type TradeReportDto } from "../trade-reports/types";
import type { TradePdfEvidenceInput, TradePdfEvidenceSelectors } from "./types";

/** Reuses B17's saved synthetic PDF producer text/metadata and the ORIGINAL recognition parser.
 * No DB, provider, model admission or paid call. Owner transport in unit tests is a double.
 */
export function evidenceFixture(manualRevision = 2): { input: TradePdfEvidenceInput; selectors: TradePdfEvidenceSelectors } {
  const sample = JSON.parse(readFileSync(join(__dirname, "../trade-pdf-import/contract-samples.json"), "utf8")) as { detail: TradePdfStoredSource };
  const pdf: TradePdfStoredSource = { ...sample.detail, contentChecksum: tradePdfHash(sample.detail.content) };
  const quote = pdf.content.slice(pdf.pages[1].start, pdf.pages[1].end);
  const suggestion = parseRecognitionOutput(JSON.stringify({ documentType: "contract", summary: "合成贸易金额，待人工核对",
    fields: [{ id: "amount", label: "Amount", value: "USD 1250", quote, occurrence: 1 }] }), pdf.content, "contract");
  const sourceVersion: TradeVersionDto = { revision: 1, draft: { documentType: "contract", text: pdf.content, fields: [] }, step: 1,
    actorMemberId: "b17-member-1", createdAt: "2026-12-01T00:00:00.000Z" };
  const reviewedVersion: TradeVersionDto = { revision: 2, draft: { documentType: "contract", text: pdf.content,
    fields: [{ id: "amount", label: "Amount", value: "USD 1200", provenance: "manual" }] }, step: 3,
    actorMemberId: "b17-member-1", createdAt: "2026-12-01T00:01:00.000Z" };
  const manualVersion: TradeVersionDto = manualRevision === 2 ? structuredClone(reviewedVersion) : { ...structuredClone(reviewedVersion), revision: manualRevision,
    createdAt: "2026-12-01T00:02:00.000Z", draft: { ...structuredClone(reviewedVersion.draft),
      fields: [{ id: "amount", label: "Amount", value: "USD 1190", provenance: "manual" }] } };
  const recognition: RecognitionSourceRow = { id: "b17-recognition-1", runId: "b17-run-1", traceId: "b17-trace-1", promptVersion: "itrade-trade-recognition/v1",
    sourceRevision: 1, reviewedRevision: 2, suggestion, review: { documentType: "contract", summary: "人工金额修订", fields: [{ id: "amount", label: "Amount", value: "USD 1200" }] },
    bindingValid: true, sourceDraft: structuredClone(sourceVersion.draft), reviewedDraft: structuredClone(reviewedVersion.draft),
    reviewerMemberId: "b17-member-1", reviewedActorMemberId: "b17-member-1", parseErrorCode: null };
  const value: TradeReportDto = { id: "b17-report-1", recordId: pdf.recordId, enterpriseId: pdf.enterpriseId, sourceRevision: manualRevision,
    format: "json", formatVersion: 2, title: AI_REPORT_TITLE, synthetic: true, createdBy: "b17-member-1", createdAt: "2026-12-01T00:03:00.000Z",
    snapshot: { title: AI_REPORT_TITLE, format: "json", formatVersion: 2, enterprise: { id: pdf.enterpriseId, name: "B17 合成企业", synthetic: true },
      source: { recordId: pdf.recordId, sourceRevision: manualRevision, sourceMode: "file", versionActorMemberId: manualVersion.actorMemberId,
        versionCreatedAt: manualVersion.createdAt, step: manualVersion.step, draft: structuredClone(manualVersion.draft),
        originalFile: { recordId: pdf.recordId, access: "original-document-file-endpoint", status: "requires-original-file-authorization" } },
      createdBy: "b17-member-1", createdAt: "2026-12-01T00:03:00.000Z", recognition: acceptedRecognition(recognition, manualRevision) } };
  return { input: { report: { value, originalBytes: Buffer.from(JSON.stringify(value, null, 2) + "\n", "utf8") }, pdf,
    recognition, sourceVersion, reviewedVersion, manualVersion }, selectors: { enterpriseId: pdf.enterpriseId, recordId: pdf.recordId, reportId: value.id } };
}
