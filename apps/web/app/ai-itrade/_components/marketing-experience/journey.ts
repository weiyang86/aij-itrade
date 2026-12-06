import type { MarketingStep } from "../marketing-workbench/types";
import type { MarketingPlanTab } from "./plan-tabs";

export type JourneyAction = MarketingPlanTab | "save-task" | "open-plan" | "open-content" | "content" | "channels";
export type MarketingJourney = Readonly<{
  viewing: string; progress: string; title: string; description: string;
  action: JourneyAction; label: string; disabled: boolean; reason: string;
  statuses: readonly string[];
}>;
export type JourneyFacts = Readonly<{
  step: MarketingStep; tab?: MarketingPlanTab; taskSaved: boolean; sourceDirty: boolean;
  briefReady: boolean; planReady: boolean; resultReady?: boolean;
  planDirty: boolean; copyDirty: boolean; pending: boolean; pendingReason: string;
  readOnly: boolean; canOpenPlan: boolean; canOpenContent: boolean; canNavigate: boolean;
  contentReason?: string; planReason?: string; selectionReason?: string; planContentChanged?: boolean;
}>;
const viewing = { answers: "2.1 回答需求", brief: "2.2 确认简报", sources: "2.3 生成方案", review: "2.4 确认方案" };

/** Read-only projection of original owners. Visiting a tab is never completion. */
export function marketingJourney(f: JourneyFacts): MarketingJourney {
  const saved = f.taskSaved && !f.sourceDirty;
  const plan = saved && f.planReady && !f.planDirty;
  const result = plan && f.resultReady === true && !f.copyDirty;
  const statuses = [saved ? "信息已保存" : "信息待保存", plan ? "方案已保存" : "方案待确认",
    result ? "成果已保存" : !plan || f.resultReady === undefined ? "成果待核对" : "成果待生成", "发布建议"];
  const progress = !saved ? "先保存任务信息" : !plan ? "信息已保存，待确认方案"
    : result ? "成果已保存，可下载或查看发布建议" : f.resultReady === false ? "方案已保存，待生成成果" : "方案已保存，下一步核对成果";
  let action: JourneyAction, label: string, title: string, description: string;
  if (f.step === 1) {
    action = saved ? "open-plan" : "save-task";
    label = saved ? "下一步：对话定方案 →" : "去保存任务信息";
    title = saved ? "信息已保存，接着聊清营销需求" : "填好信息后，先保存任务";
    description = "整个流程：填写信息 → 对话定方案 → 生成并预览成果 → 选择渠道发布。";
  } else if (f.step === 2) {
    if (plan && f.tab !== "review") {
      action = "review"; label = "继续当前进度：2.4 确认方案 →";
      title = "已有保存方案，可以从确认方案继续";
      description = "核对已保存方案后进入成果预览；下面仍可回看或修改需求。";
    } else if (f.tab === "answers") {
      action = f.briefReady ? "brief" : "answers";
      label = f.briefReady ? "下一项：2.2 确认简报 →" : "继续回答需求";
      title = "先回答需求，再确认营销简报";
      description = "依次补充目标客户、主要卖点、发布渠道和成果形式。";
    } else if (f.tab === "brief") {
      action = !f.briefReady ? "answers" : saved ? "sources" : "brief";
      label = !f.briefReady ? "返回 2.1 补充需求" : saved ? "下一项：2.3 生成方案 →" : "去确认简报并保存";
      title = saved ? "简报已保存，接着选择参考资料" : "核对需求，保存本次简报";
      description = "保存后在 2.3 勾选资料，点击生成方案；生成完成后到 2.4 确认。";
    } else if (f.tab === "sources") {
      action = !saved ? "brief" : plan ? "review" : "sources";
      label = !saved ? "返回 2.2 保存简报" : plan ? "下一项：2.4 确认方案 →" : "去选择资料并生成方案";
      title = plan ? "已有保存方案，接着核对方案内容" : "选择参考资料，明确生成营销方案";
      description = "勾选 1–3 份资料后点击生成。生成完成后，进入 2.4 核对主题与建议。";
    } else {
      action = !saved ? "brief" : f.planDirty ? "review" : plan ? "open-content" : f.planContentChanged ? "sources" : "review";
      label = !saved ? "返回 2.2 保存简报" : f.planDirty ? "去保存方案修改" : plan ? "确认方案，进入成果预览 →"
        : f.planContentChanged ? "返回 2.3 准备新方案" : "去 2.4 选择或核对已有方案";
      title = plan ? "方案已准备好，可以进入成果预览" : f.planDirty ? "先保存方案修改，再继续" : "先准备一份当前任务可用的保存方案";
      description = plan ? "任务内容未变，可沿用现有方案。进入第 3 步后生成或查看已有成果；在此切页不会开始生成。"
        : f.selectionReason ?? "已有方案可在本页的方案历史中选择；尚无方案时，再到 2.3 选择资料生成。";
    }
  } else if (f.step === 3) {
    action = f.sourceDirty ? "brief" : f.planDirty || !plan ? "review" : result ? "channels" : "content";
    label = f.sourceDirty ? "返回第 2 步保存简报" : f.planDirty ? "返回第 2 步保存方案" : !plan ? "返回第 2 步确认方案"
      : result ? "下一步：渠道与部署 →" : "去生成或核对成果";
    title = result ? "成果已保存，接着选择发布方式" : "在这里生成并查看最终成果";
    description = "核对文案、海报或落地页；保存并下载成果后，再进入第 4 步查看各渠道的发布建议。";
  } else {
    action = "content"; label = "返回成果预览与下载"; title = "带走成果，按渠道建议发布";
    description = "点击渠道卡片查看对应文案与配图；落地页可在成果预览中查看与发布。实际发布状态以活动记录为准。";
  }
  const crossStage = ["open-plan", "open-content", "channels"].includes(action) ||
    f.step !== 2 && ["answers", "brief", "sources", "review"].includes(action) || action === "content" && f.step !== 3;
  const reason = f.pending ? f.pendingReason || "当前操作正在处理，请稍候。"
    : crossStage && !f.canNavigate ? f.pendingReason || "请先保存或处理当前未保存输入，再继续。"
      : action === "open-plan" && !f.canOpenPlan ? f.planReason || "请先保存任务并核对方案查看权限。"
        : action === "open-content" && !f.canOpenContent ? f.contentReason || "请在 2.4 选择或重新载入当前任务可用的保存方案。" : "";
  return { viewing: f.step === 2 ? viewing[f.tab ?? "answers"] : `${f.step}. ${["填写信息", "对话定方案", "成果预览", "渠道与部署"][f.step - 1]}`,
    progress, title, description, action, label, disabled: !!reason, reason: reason || (f.readOnly ? "当前为只读模式，可查看已有内容；生成或保存请由有操作权限的成员完成。" : ""), statuses };
}
