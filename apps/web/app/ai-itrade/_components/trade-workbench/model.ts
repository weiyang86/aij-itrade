import type { TradeDraft, TradeField, TradeResults, TradeStep, TradeWorkbenchValue } from "./types";

export const tradeSteps = [
  { step: 1, title: "导入资料", detail: "选择文档或粘贴文本" },
  { step: 2, title: "AI 识别", detail: "摘要与字段复核" },
  { step: 3, title: "经营分析", detail: "交易背景与商业价值" },
  { step: 4, title: "合规/物流风险", detail: "风险识别与建议" },
  { step: 5, title: "保存/导出", detail: "生成报告与记录" },
] as const;
export const documentTypes = [
  { value: "contract", label: "贸易合同" }, { value: "invoice", label: "商业发票" },
  { value: "packing-list", label: "装箱单" }, { value: "customs", label: "报关资料" }, { value: "other", label: "其他文档" },
] as const;
export const MAX_TEXT_LENGTH = 100_000;
export const MAX_FIELDS = 50;
export const ACCEPTED_FILES = ".pdf,.txt,.png,.jpg,.jpeg,.webp";
export const MAX_FILE_BYTES = 5 * 1024 * 1024;
export const apiUnavailableReasons = {
  recognize: "识别服务尚未接入，当前不能进行 OCR、摘要或字段提取。",
  analyze: "经营分析与合规风险服务尚未接入，当前不能生成分析结果。",
  save: "保存接口尚未接入，人工草稿尚未保存。",
  export: "报告导出接口尚未接入，当前不能生成或下载报告。",
} as const;

export function createEmptyTradeWorkbenchValue(): TradeWorkbenchValue {
  return { step: 1, inputMode: "document", selectedDocumentId: null, documents: [],
    textDraft: { documentType: "other", text: "", fields: [] }, resultTab: "fields" };
}
export function activeSource(value: TradeWorkbenchValue): { id: string; name: string; draft: TradeDraft } | null {
  if (value.inputMode === "text") return { id: "text", name: "粘贴文本", draft: value.textDraft };
  const document = value.documents.find(item => item.id === value.selectedDocumentId);
  return document ? { id: document.id, name: document.name, draft: document.draft } : null;
}
export function hasSource(value: TradeWorkbenchValue): boolean {
  const source = activeSource(value);
  return !!source && (value.inputMode === "document" || !!source.draft.text.trim());
}
export function moveTradeStep(value: TradeWorkbenchValue, step: TradeStep): TradeWorkbenchValue {
  return Number.isInteger(step) && step >= 1 && step <= 5 && (step === 1 || hasSource(value)) ? { ...value, step } : value;
}
export function updateTradeDraft(value: TradeWorkbenchValue, update: (draft: TradeDraft) => TradeDraft): TradeWorkbenchValue {
  if (value.inputMode === "text") return { ...value, textDraft: update(value.textDraft) };
  if (!activeSource(value)) return value;
  return { ...value, documents: value.documents.map(document => document.id === value.selectedDocumentId
    ? { ...document, draft: update(document.draft) } : document) };
}
export function correctTradeField(value: TradeWorkbenchValue, id: string, patch: Pick<Partial<TradeField>, "label" | "value">): TradeWorkbenchValue {
  return updateTradeDraft(value, draft => ({ ...draft, fields: draft.fields.map(field => field.id === id
    ? { ...field, label: patch.label?.slice(0, 80) ?? field.label, value: patch.value?.slice(0, 4000) ?? field.value,
      provenance: "manual" } : field) }));
}
export function addManualTradeField(value: TradeWorkbenchValue): TradeWorkbenchValue {
  return updateTradeDraft(value, draft => {
    if (draft.fields.length >= MAX_FIELDS) return draft;
    let index = 1;
    while (draft.fields.some(field => field.id === `manual-${index}`)) index++;
    return { ...draft, fields: [...draft.fields, { id: `manual-${index}`, label: "", value: "", provenance: "manual" }] };
  });
}
const fieldSnapshot = (fields: readonly TradeField[]) => JSON.stringify(fields.map(({ id, label, value, provenance }) => ({ id, label, value, provenance })));
/** Exact business content, preserving text and field order without depending on object key order. */
export function sameTradeDraft(left: TradeDraft, right: TradeDraft): boolean {
  return left.documentType === right.documentType && left.text === right.text && fieldSnapshot(left.fields) === fieldSnapshot(right.fields);
}
export function matchingTradeResults(value: TradeWorkbenchValue, results?: TradeResults | null): TradeResults | null {
  const source = activeSource(value);
  return hasSource(value) && source && results?.inputMode === value.inputMode && results.sourceId === source.id
    && results.sourceText === source.draft.text && results.documentType === source.draft.documentType
    && fieldSnapshot(results.fieldsSnapshot) === fieldSnapshot(source.draft.fields) && results.sourceLabel.trim() ? results : null;
}
export function validateTradeFiles<T extends { name: string; size: number }>(files: readonly T[]) {
  const accepted: T[] = [];
  const rejected: { name: string; reason: string }[] = [];
  for (const file of files) {
    const extension = `.${file.name.split(".").pop()?.toLowerCase()}`;
    const reason = !ACCEPTED_FILES.split(",").includes(extension) ? "不支持此文件类型。"
      : file.size <= 0 ? "文件为空。" : !Number.isFinite(file.size) || file.size > MAX_FILE_BYTES ? "文件须不超过 5 MB。" : "";
    if (reason) rejected.push({ name: file.name, reason }); else accepted.push(file);
  }
  return { accepted, rejected };
}
