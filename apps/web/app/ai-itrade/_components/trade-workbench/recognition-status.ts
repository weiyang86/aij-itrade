import type { RecognitionState } from "./recognition-state";

/** Snapshot status is not evidence that this page is still executing or waiting. */
export function recognitionDisplay(state: RecognitionState) {
  const row = state.detail?.recognition, suggestion = state.detail?.suggestion;
  const processing = !state.error && !!row?.runId && !row.parseErrorCode && !suggestion
    && (row.status === "queued" || row.status === "running")
    && (state.pending === "submit" || state.pending === "refresh");
  const resume = !!row || state.uncertain;
  const primaryLabel = row?.runId ? "读取原识别结果" : resume ? "重试原识别请求" : "识别文档（AI）";
  if (processing) return { processing, primaryLabel, heading: row.status === "running" ? "AI 正在识别" : "原识别已接收，正在等待", description: "正在同步同一次识别，请稍候。", phase: row.status === "running" ? "generating" as const : "queued" as const };
  const base = { processing: false, primaryLabel, phase: null };
  if (state.error) return { ...base, heading: "本次操作未完成", description: state.error };
  if (row?.parseErrorCode) return { ...base, heading: "识别结果需要核查", description: "模型输出未通过原文证据校验，没有可采用建议。请联系管理员核查原运行。" };
  if (row?.status === "failed") return { ...base, heading: "原识别未成功", description: "可以读取原运行结果，或联系管理员核查。不会自动另建识别，原运行与费用记录保留。" };
  if (row?.status === "unknown") return { ...base, heading: "原识别结果待核查", description: "结果尚不能确认，可能已产生费用。请读取原识别结果或联系管理员核查。" };
  if (row?.status === "succeeded") return { ...base, heading: suggestion ? "识别完成，请核对" : "原运行已完成，建议尚未同步", description: suggestion ? "AI 建议尚未写入文档，请核对摘要和关键字段。" : "请读取原识别结果，取得并校验建议。" };
  if (row?.runId) return { ...base, heading: "已暂停等待识别结果", description: "原运行仍在排队或执行，本页等待已停止。请读取原识别结果。" };
  if (row || state.uncertain) return { ...base, heading: row ? "识别提交尚未完成" : "识别提交尚未确认", description: "当前没有已确认的运行绑定。请重试原识别请求；系统会沿用原请求，不自动另建识别。" };
  return { ...base, heading: "从原文提取摘要与关键字段", description: "仅识别已保存原文；文字 PDF 可先提取，扫描件需提供可核对文字。" };
}
