import { EVIDENCE_SCHEMA, type EvidenceManifest, type EvidenceSelectors } from "./types";
const invalid = (): never => { throw new Error("Evidence response unavailable"); };
const object = (value: unknown): Record<string, unknown> => value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : invalid();
export const evidenceId = (value: unknown): string => typeof value === "string" && /^[A-Za-z0-9_-]{1,128}$(?![\s\S])/.test(value) ? value : invalid();
const integer = (v: unknown, min: number, max: number) => typeof v === "number" && Number.isSafeInteger(v) && v >= min && v <= max ? v : invalid();
const hash = (v: unknown) => typeof v === "string" && /^[a-f0-9]{64}$(?![\s\S])/.test(v) ? v : invalid();
export const evidenceName = (reportId: string) => `evidence-${evidenceId(reportId)}.json`;
export function validateEvidenceManifest(raw: unknown, selected: EvidenceSelectors): EvidenceManifest {
  const v = object(raw), report = object(v.report), digest = object(v.evidenceDigest), download = object(v.download);
  if (v.schema !== EVIDENCE_SCHEMA || v.synthetic !== true || typeof v.disclaimer !== "string" || !v.disclaimer.trim()
    || v.disclaimer.length > 1000 || v.disclaimer.includes("\0") || v.enterpriseId !== selected.enterpriseId || v.recordId !== selected.recordId
    || report.id !== selected.reportId || report.formatVersion !== 2 || digest.algorithm !== "sha256"
    || digest.canonicalization !== "sorted-object-keys/v1" || download.contentType !== "application/json"
    || download.originalName !== evidenceName(selected.reportId) || (selected.pdfImportId && selected.pdfImportId !== v.pdfImportId)) return invalid();
  const sourceRevision = integer(v.sourceRevision, 1, 2_147_483_646), reviewedRevision = integer(v.reviewedRevision, 2, 2_147_483_647), manualRevision = integer(v.manualRevision, 2, 2_147_483_647);
  if (reviewedRevision !== sourceRevision + 1 || manualRevision < reviewedRevision) return invalid();
  return { schema: EVIDENCE_SCHEMA, synthetic: true, disclaimer: v.disclaimer,
    enterpriseId: evidenceId(v.enterpriseId), recordId: evidenceId(v.recordId),
    report: { id: evidenceId(report.id), formatVersion: 2, originalBytesSha256: hash(report.originalBytesSha256) },
    pdfImportId: evidenceId(v.pdfImportId), sourceRevision, reviewedRevision, manualRevision,
    pageCount: integer(v.pageCount, 1, 20), fieldCount: integer(v.fieldCount, 1, 16), correctionCount: integer(v.correctionCount, 0, 82),
    evidenceDigest: { algorithm: "sha256", canonicalization: "sorted-object-keys/v1", value: hash(digest.value) },
    download: { contentType: "application/json", originalName: evidenceName(selected.reportId), byteLength: integer(download.byteLength, 1, 5 * 1024 * 1024) } };
}
export function validateEvidenceDownload(bytes: Uint8Array, selected: EvidenceSelectors): { digest: string } {
  const v = object(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes))), report = object(v.report), source = object(v.source), digest = object(v.evidenceDigest);
  if (v.schema !== EVIDENCE_SCHEMA || v.synthetic !== true || v.enterpriseId !== selected.enterpriseId || v.recordId !== selected.recordId
    || report.id !== selected.reportId || report.formatVersion !== 2 || digest.algorithm !== "sha256"
    || digest.canonicalization !== "sorted-object-keys/v1" || (selected.pdfImportId && selected.pdfImportId !== source.pdfImportId)) return invalid();
  return { digest: hash(digest.value) };
}
export function evidenceFailure(error: unknown): { message: string; denied: boolean; unsupported: boolean } {
  const value = error && typeof error === "object" ? error as { status?: number; code?: string; name?: string } : {};
  const denied = value.status === 401 || value.status === 403;
  const unsupported = value.code === "PDF_EVIDENCE_UNSUPPORTED_REPORT" || value.code === "PDF_EVIDENCE_UNSUPPORTED_SOURCE";
  return { denied, unsupported, message: denied ? "当前身份或文件权限已失效，请重新核验授权。" : unsupported
    ? "此报告暂不支持证据包。请选择含 PDF 识别来源的已保存 v2 人工复核报告。"
    : value.status === 404 ? "报告或原 PDF 文件当前不可用，已选报告保持不变。"
    : value.status === 409 ? "保存的证据关联未通过核验，已选报告保持不变，请刷新原报告。"
    : value.name === "AbortError" ? "本次等待已取消，可重新读取当前报告。"
    : "证据包请求未成功，已选报告保持不变，可重试。" };
}
