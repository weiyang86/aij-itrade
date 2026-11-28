import type { MarketingDraft, MarketingStep, MarketingWorkbenchProps } from "./types";

// Frozen AI-iTrade-Brain.html C3759–3765. No sample enterprise or business output.
export const MARKETING_OPTIONS = {
  markets: ["东南亚", "中东", "欧洲", "拉丁美洲", "北美", "非洲"],
  countries: ["印度尼西亚", "越南", "泰国", "阿联酋", "沙特阿拉伯", "德国", "巴西", "新加坡", "墨西哥"],
  languages: ["中文", "英语", "印尼语", "泰语", "越南语", "阿拉伯语", "西班牙语", "葡萄牙语"],
  goals: ["获取潜在客户询盘", "推广产品与品牌", "收集展会报名", "获取经销合作线索"],
} as const;

export const MARKETING_STEPS = [
  ["填写信息", "企业与产品信息"],
  ["生成方案", "AI 市场洞察与内容建议"],
  ["内容预览", "查看并优化营销页面"],
  ["发布与获客", "上线页面并收集线索"],
] as const;

export const SERVICE_UNAVAILABLE = "营销服务尚未接入，暂不能保存任务、生成方案或内容、发布活动。填写的信息仅由当前页面保留，离开前请自行留存。";
export type MarketingErrors = Partial<Record<keyof MarketingDraft, string>>;

function validChoices(values: readonly string[], options: readonly string[]) {
  return values.length > 0 && new Set(values).size === values.length && values.every(value => options.includes(value));
}

export function validateMarketingDraft(draft: MarketingDraft, enterpriseIds: readonly string[]): MarketingErrors {
  const errors: MarketingErrors = {};
  if (!enterpriseIds.includes(draft.enterpriseId)) errors.enterpriseId = "请选择当前账号已授权的企业。";
  if (!draft.product.trim() || draft.product.trim().length > 70) errors.product = "请填写 1–70 字的主打产品。";
  if (!validChoices(draft.markets, MARKETING_OPTIONS.markets)) errors.markets = "请至少选择一个有效目标市场。";
  if (!validChoices(draft.countries, MARKETING_OPTIONS.countries)) errors.countries = "请至少选择一个有效目标国家。";
  if (!validChoices(draft.languages, MARKETING_OPTIONS.languages)) errors.languages = "请至少选择一种有效内容语言。";
  if (!(MARKETING_OPTIONS.goals as readonly string[]).includes(draft.goal)) errors.goal = "请选择有效营销目标。";
  return errors;
}

/** Order matters for languages: the first language is the primary publication language. */
export function sameMarketingInput(left: MarketingDraft, right: MarketingDraft) {
  return left.enterpriseId === right.enterpriseId && left.product.trim() === right.product.trim() &&
    left.goal === right.goal && (["markets", "countries", "languages"] as const).every(key =>
      left[key].length === right[key].length && left[key].every((value, i) => value === right[key][i]));
}

export function marketingModel(props: MarketingWorkbenchProps) {
  const enterprise = props.status === "ready" ? props.enterprises.find(item => item.id === props.draft.enterpriseId) : undefined;
  const errors = validateMarketingDraft(props.draft, props.status === "ready" ? props.enterprises.map(item => item.id) : []);
  const canView = !!enterprise;
  const canEdit = canView && !!enterprise.canEdit && !props.readOnly && !!props.onDraftChange;
  const task = canView && props.task?.enterpriseId === enterprise.id ? props.task : null;
  const versions = enterprise && task ? task.versions.filter(version => version.input.enterpriseId === enterprise.id) : [];
  const version = versions.find(item => item.id === props.selectedVersionId) ?? null;
  return { enterprise, errors, valid: !Object.keys(errors).length, canView, canEdit, task, versions, version,
    versionMatchesDraft: !!version && sameMarketingInput(version.input, props.draft) };
}

/** All navigation is view-only; it never implies saving or running a model. */
export function requestMarketingStep(props: MarketingWorkbenchProps, next: MarketingStep) {
  const model = marketingModel(props);
  if (!model.canView || !props.onStepChange || next === props.step || next < 1 || next > 4) return;
  if (next > props.step && !model.valid) return;
  props.onStepChange(next);
}

export function changeMarketingDraft(props: MarketingWorkbenchProps, patch: Partial<MarketingDraft>) {
  if (!marketingModel(props).canEdit) return;
  // Enterprise switching is handled separately to avoid carrying another company's draft.
  if (patch.enterpriseId !== undefined && patch.enterpriseId !== props.draft.enterpriseId) return;
  props.onDraftChange?.({ ...props.draft, ...patch });
}

export function selectMarketingEnterprise(props: MarketingWorkbenchProps, enterpriseId: string) {
  if (props.status !== "ready" || props.readOnly || !props.onDraftChange ||
      !props.enterprises.some(item => item.id === enterpriseId) || enterpriseId === props.draft.enterpriseId) return;
  props.onDraftChange({ enterpriseId, product: "", markets: [], countries: [], languages: [], goal: "" });
  props.onStepChange?.(1);
}

export function selectMarketingVersion(props: MarketingWorkbenchProps, versionId: string) {
  if (marketingModel(props).versions.some(version => version.id === versionId)) props.onVersionChange?.(versionId);
}

export function saveMarketingTask(props: MarketingWorkbenchProps) {
  const model = marketingModel(props);
  if (model.canEdit && model.valid && props.persistence && !props.persistence.saving) props.persistence.onSave();
}
