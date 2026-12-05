import { BadRequestException } from "@nestjs/common";
import type { CreateTradeDocumentDto, TradeDraft, TradeStep, UpdateTradeDocumentDto } from "./types";

function invalid(): never { throw new BadRequestException({ code: "TRADE_DOCUMENT_INPUT_INVALID" }); }
function object(value: unknown, allowed: readonly string[]): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value) || Object.keys(value).some(key => !allowed.includes(key))) return invalid();
  return value as Record<string, unknown>;
}
function text(value: unknown, max: number, nonblank = true): string {
  if (typeof value !== "string" || value.length > max || (nonblank && !value.trim()) || value.includes("\0")) return invalid();
  return value;
}
export function identifier(value: unknown): string {
  const result = text(value, 128);
  return /^[A-Za-z0-9_-]+$/.test(result) ? result : invalid();
}
/** Only extracts an untrusted selector for the gate; it is never a server scope. */
export function enterpriseSelection(value: unknown): string {
  return value && typeof value === "object" && "enterpriseId" in value && typeof value.enterpriseId === "string" ? value.enterpriseId : "";
}
function step(value: unknown): TradeStep {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 5 ? value as TradeStep : invalid();
}
export function parseDraft(value: unknown): TradeDraft {
  const draft = object(value, ["documentType", "text", "fields"]);
  if (typeof draft.documentType !== "string" || !["contract", "invoice", "packing-list", "customs", "other"].includes(draft.documentType)) return invalid();
  if (!Array.isArray(draft.fields) || draft.fields.length > 50) return invalid();
  const ids = new Set<string>();
  const fields = draft.fields.map(value => {
    const field = object(value, ["id", "label", "value", "provenance"]);
    const id = identifier(field.id);
    if (ids.has(id) || field.provenance !== "manual") return invalid();
    ids.add(id);
    return { id, label: text(field.label, 80).trim(), value: text(field.value, 4000), provenance: "manual" as const };
  });
  return { documentType: draft.documentType as TradeDraft["documentType"], text: text(draft.text, 100_000, false), fields };
}
function sourceText(draft: TradeDraft, sourceMode: string) {
  if (sourceMode === "text" && !draft.text.trim()) invalid();
}
export function parseCreate(value: unknown): CreateTradeDocumentDto {
  const body = object(value, ["enterpriseId", "sourceMode", "fileAssetId", "draft", "step"]);
  if (body.sourceMode !== "text" && body.sourceMode !== "file") return invalid();
  const draft = parseDraft(body.draft);
  sourceText(draft, body.sourceMode);
  if (body.sourceMode === "text" && "fileAssetId" in body) return invalid();
  return { enterpriseId: identifier(body.enterpriseId), sourceMode: body.sourceMode,
    ...(body.sourceMode === "file" ? { fileAssetId: identifier(body.fileAssetId) } : {}), draft, step: step(body.step) };
}
export function parseUpdate(value: unknown, sourceMode: string): UpdateTradeDocumentDto {
  const body = object(value, ["enterpriseId", "expectedRevision", "draft", "step"]);
  if (typeof body.expectedRevision !== "number" || !Number.isSafeInteger(body.expectedRevision) || body.expectedRevision < 1 || body.expectedRevision >= 2_147_483_647) return invalid();
  const draft = parseDraft(body.draft);
  sourceText(draft, sourceMode);
  return { enterpriseId: identifier(body.enterpriseId), expectedRevision: body.expectedRevision, draft, step: step(body.step) };
}
export function parseDelete(value: unknown) {
  const body = object(value, ["enterpriseId", "expectedRevision"]);
  if (typeof body.expectedRevision !== "number" || !Number.isSafeInteger(body.expectedRevision)
    || body.expectedRevision < 1 || body.expectedRevision >= 2_147_483_647) return invalid();
  return { enterpriseId: identifier(body.enterpriseId), expectedRevision: body.expectedRevision };
}
export function parseQuery(value: unknown, paginated = false) {
  const query = object(value, paginated ? ["enterpriseId", "page", "pageSize"] : ["enterpriseId"]);
  const integer = (value: unknown, fallback: number, max: number) => {
    if (value === undefined) return fallback;
    if (typeof value !== "string" || !/^[1-9]\d{0,6}$/.test(value) || Number(value) > max) return invalid();
    return Number(value);
  };
  return { enterpriseId: identifier(query.enterpriseId), page: integer(query.page, 1, 100_000), pageSize: integer(query.pageSize, 20, 100) };
}
