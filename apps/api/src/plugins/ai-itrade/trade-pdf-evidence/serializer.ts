import { ConflictException, UnprocessableEntityException } from "@nestjs/common";
import { parseDraft } from "../trade-documents/dto";
import type { TradeVersionDto } from "../trade-documents/types";
import { serializeTradePdfDetail } from "../trade-pdf-import/serializer";
import { acceptedRecognition } from "../trade-reports/recognition-source";
import { AI_REPORT_TITLE, type ReportReview } from "../trade-reports/types";
import { canonicalJson, evidenceSha256 } from "./canonical";
import { evidenceIdentifier } from "./trade-pdf-evidence.dto";
import { PDF_EVIDENCE_DISCLAIMER, PDF_EVIDENCE_SCHEMA, type TradePdfEvidenceBundle, type TradePdfEvidenceCorrection,
  type TradePdfEvidenceInput, type TradePdfEvidenceManifest, type TradePdfEvidencePayload, type TradePdfEvidenceSelectors } from "./types";

const invalid = (): never => { throw new ConflictException({ code: "PDF_EVIDENCE_BINDING_INVALID" }); };
const equal = (a: unknown, b: unknown) => canonicalJson(a) === canonicalJson(b);
function iso(value: unknown): string {
  if (typeof value !== "string" || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value)
    || !Number.isFinite(Date.parse(value)) || new Date(value).toISOString() !== value) return invalid();
  return value;
}
function version(value: TradeVersionDto): TradeVersionDto {
  if (!value || !Number.isSafeInteger(value.revision) || value.revision < 1 || value.revision > 2_147_483_647
    || !Number.isInteger(value.step) || value.step < 1 || value.step > 5) return invalid();
  return { revision: value.revision, draft: parseDraft(value.draft), step: value.step,
    actorMemberId: evidenceIdentifier(value.actorMemberId), createdAt: iso(value.createdAt) };
}
type Field = ReportReview["fields"][number];
function corrections(suggested: readonly Field[], reviewed: readonly Field[], saved: readonly Field[]): TradePdfEvidenceCorrection[] {
  const index = (values: readonly Field[]) => new Map(values.map(f => [f.id, { id: f.id, label: f.label, value: f.value }]));
  const a = index(suggested), b = index(reviewed), c = index(saved);
  const ids = new Set([...a.keys(), ...b.keys(), ...c.keys()]);
  return [...ids].flatMap(id => {
    const before = a.get(id) ?? null, accepted = b.get(id) ?? null, after = c.get(id) ?? null;
    if (equal(before, accepted) && equal(accepted, after)) return [];
    return [{ id, kind: after === null ? "removed" as const : before === null ? "added" as const : "changed" as const,
      suggested: before, reviewed: accepted, saved: after }];
  });
}
const utf16Boundary = (text: string, offset: number) => !(offset > 0 && offset < text.length
  && /[\uD800-\uDBFF]/.test(text[offset - 1]) && /[\uDC00-\uDFFF]/.test(text[offset]));

/** Pure derivation; all authorization and exact persisted rows belong to the original root owner. */
export function buildTradePdfEvidence(input: TradePdfEvidenceInput, selected: TradePdfEvidenceSelectors): TradePdfEvidenceBundle {
  try { return build(input, selected); }
  catch (error) {
    if (error instanceof ConflictException || error instanceof UnprocessableEntityException) throw error;
    return invalid();
  }
}
function build(input: TradePdfEvidenceInput, selected: TradePdfEvidenceSelectors): TradePdfEvidenceBundle {
  const report = input.report.value, snapshot = report.snapshot;
  if (![1, 2, 3].includes(report.formatVersion) || snapshot?.formatVersion !== report.formatVersion) return invalid();
  if (report.formatVersion !== 2 || snapshot.formatVersion !== 2) {
    throw new ConflictException({ code: "PDF_EVIDENCE_UNSUPPORTED_REPORT", message: "Only saved original JSON formatVersion 2 is supported" });
  }
  if (snapshot.source.sourceMode !== "file") throw new UnprocessableEntityException({ code: "PDF_EVIDENCE_UNSUPPORTED_SOURCE" });
  if (report.format !== "json" || snapshot.format !== "json" || report.title !== AI_REPORT_TITLE || snapshot.title !== AI_REPORT_TITLE
    || report.id !== selected.reportId || report.recordId !== selected.recordId || report.enterpriseId !== selected.enterpriseId
    || snapshot.source.recordId !== selected.recordId || snapshot.enterprise.id !== selected.enterpriseId
    || report.synthetic !== true || snapshot.enterprise.synthetic !== true || input.pdf.synthetic !== true
    || report.sourceRevision !== snapshot.source.sourceRevision || report.createdAt !== snapshot.createdAt || report.createdBy !== snapshot.createdBy
    || !equal(snapshot.source.originalFile, { recordId: selected.recordId, access: "original-document-file-endpoint", status: "requires-original-file-authorization" })
    || report.analysisId !== undefined || report.analysisRevision !== undefined || "analysis" in snapshot) return invalid();
  evidenceIdentifier(report.id); evidenceIdentifier(report.createdBy); iso(report.createdAt);
  if (!(input.report.originalBytes instanceof Uint8Array) || !Buffer.from(input.report.originalBytes).equals(Buffer.from(JSON.stringify(report, null, 2) + "\n", "utf8"))) return invalid();

  // Original validation checks source quotes and review fields against the saved source/review drafts.
  const recognition = acceptedRecognition(input.recognition, report.sourceRevision);
  if (!equal(recognition, snapshot.recognition)) return invalid();
  const source = version(input.sourceVersion), reviewed = version(input.reviewedVersion), manual = version(input.manualVersion);
  if (source.revision !== recognition.sourceRevision || reviewed.revision !== recognition.reviewedRevision
    || manual.revision !== report.sourceRevision || manual.revision < reviewed.revision
    || reviewed.actorMemberId !== input.recognition.reviewerMemberId
    || reviewed.actorMemberId !== input.recognition.reviewedActorMemberId
    || !equal(source.draft, parseDraft(input.recognition.sourceDraft)) || !equal(reviewed.draft, parseDraft(input.recognition.reviewedDraft))
    || !equal(manual.draft, parseDraft(snapshot.source.draft)) || manual.actorMemberId !== snapshot.source.versionActorMemberId
    || manual.createdAt !== snapshot.source.versionCreatedAt || manual.step !== snapshot.source.step
    || (manual.revision === reviewed.revision && !equal(manual, reviewed))) return invalid();
  const pdf = serializeTradePdfDetail(input.pdf);
  if (pdf.id !== (selected.pdfImportId ?? pdf.id) || pdf.enterpriseId !== selected.enterpriseId || pdf.recordId !== selected.recordId
    || pdf.sourceRevision !== source.revision || pdf.content !== source.draft.text || pdf.documentType !== source.draft.documentType
    || pdf.content !== parseDraft(input.recognition.sourceDraft).text) return invalid();
  const fields = recognition.suggestion.fields.map(field => {
    if (!utf16Boundary(pdf.content, field.start) || !utf16Boundary(pdf.content, field.end)) return invalid();
    const actualPages = pdf.pages.filter(page => page.start < field.end && page.end > field.start).map(page => page.page);
    if (!actualPages.length || pdf.content.slice(field.start, field.end) !== field.quote) return invalid();
    return { ...field, offsetUnit: "UTF-16" as const, actualPages };
  });
  const payload: TradePdfEvidencePayload = {
    schema: PDF_EVIDENCE_SCHEMA, synthetic: true, disclaimer: PDF_EVIDENCE_DISCLAIMER,
    enterpriseId: selected.enterpriseId, recordId: selected.recordId,
    report: { id: report.id, formatVersion: 2, originalBytesSha256: evidenceSha256(input.report.originalBytes) },
    source: { pdfImportId: pdf.id, pdfCreatedAt: pdf.createdAt, revision: source.revision, actorMemberId: source.actorMemberId, createdAt: source.createdAt,
      documentType: pdf.documentType, text: pdf.content, textChecksum: input.pdf.contentChecksum, offsetUnit: "UTF-16",
      file: pdf.file, parserVersion: pdf.parserVersion, pageCount: pdf.pageCount, pages: pdf.pages },
    recognition: { id: recognition.id, runId: recognition.runId, traceId: recognition.traceId, promptVersion: recognition.promptVersion,
      sourceRevision: recognition.sourceRevision, reviewedRevision: recognition.reviewedRevision,
      appliesToSelectedRevision: recognition.appliesToSelectedRevision, documentType: recognition.suggestion.documentType,
      summary: recognition.suggestion.summary, fields },
    manual: { selectedVersion: manual, recognitionReviewedVersion: reviewed, review: recognition.review,
      corrections: corrections(recognition.suggestion.fields, recognition.review.fields, manual.draft.fields) },
  };
  return { ...payload, evidenceDigest: { algorithm: "sha256", canonicalization: "sorted-object-keys/v1", value: evidenceSha256(canonicalJson(payload)) } };
}
export function serializeTradePdfEvidence(bundle: TradePdfEvidenceBundle): Buffer {
  return Buffer.from(canonicalJson(bundle) + "\n", "utf8");
}
export function evidenceFilename(reportId: string): string { return `evidence-${evidenceIdentifier(reportId)}.json`; }
export function serializeTradePdfEvidenceManifest(bundle: TradePdfEvidenceBundle): TradePdfEvidenceManifest {
  return { schema: bundle.schema, synthetic: bundle.synthetic, disclaimer: bundle.disclaimer, enterpriseId: bundle.enterpriseId,
    recordId: bundle.recordId, report: bundle.report, pdfImportId: bundle.source.pdfImportId, sourceRevision: bundle.source.revision,
    reviewedRevision: bundle.recognition.reviewedRevision, manualRevision: bundle.manual.selectedVersion.revision,
    pageCount: bundle.source.pageCount, fieldCount: bundle.recognition.fields.length, correctionCount: bundle.manual.corrections.length,
    evidenceDigest: bundle.evidenceDigest, download: { contentType: "application/json", originalName: evidenceFilename(bundle.report.id),
      byteLength: serializeTradePdfEvidence(bundle).length } };
}
