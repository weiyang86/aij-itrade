import type { ManualTradeDraft } from "../trade-workbench/documents-types";
export { compareSavedText } from "../marketing-result-compare/compare";

type Field = ManualTradeDraft["fields"][number];
export type FieldComparison = { id: string; left: Field | null; right: Field | null; change: "新增" | "删除" | "更正" | "相同" };

/** Stable field IDs, never array positions or user-visible labels, establish correspondence. */
export function compareManualFields(left: ManualTradeDraft, right: ManualTradeDraft): FieldComparison[] {
  const a = new Map(left.fields.map(field => [field.id, field]));
  const b = new Map(right.fields.map(field => [field.id, field]));
  return [...new Set([...a.keys(), ...b.keys()])].sort().map(id => {
    const old = a.get(id) ?? null, next = b.get(id) ?? null;
    return { id, left: old, right: next, change: !old ? "新增" : !next ? "删除"
      : old.label !== next.label || old.value !== next.value ? "更正" : "相同" };
  });
}
