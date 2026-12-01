import { BadRequestException } from "@nestjs/common";
import { identifier } from "../trade-documents/dto";
import type { TradePdfEvidenceSelectors } from "./types";

export function evidenceIdentifier(value: unknown): string {
  const result = identifier(value);
  if (!/^[A-Za-z0-9_-]{1,128}$(?![\s\S])/.test(result)) throw new BadRequestException({ code: "PDF_EVIDENCE_INPUT_INVALID" });
  return result;
}
/** Selectors only. No client checksums, source text, snapshot, results, Run or identity. */
export function parseEvidenceSelectors(reportId: unknown, query: unknown): TradePdfEvidenceSelectors {
  if (!query || typeof query !== "object" || Array.isArray(query)
    || Object.keys(query).some(key => !["enterpriseId", "recordId", "pdfImportId"].includes(key))) {
    throw new BadRequestException({ code: "PDF_EVIDENCE_INPUT_INVALID" });
  }
  const q = query as Record<string, unknown>;
  return { reportId: evidenceIdentifier(reportId), enterpriseId: evidenceIdentifier(q.enterpriseId), recordId: evidenceIdentifier(q.recordId),
    ...(q.pdfImportId !== undefined ? { pdfImportId: evidenceIdentifier(q.pdfImportId) } : {}) };
}
