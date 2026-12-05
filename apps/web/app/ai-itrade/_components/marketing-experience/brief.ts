import type { MarketingBrief, MarketingChannel, MarketingDraft } from "../marketing-workbench/types";

export const MARKETING_CHANNEL_LABELS: Readonly<Record<MarketingChannel, string>> = {
  wechat: "微信朋友圈", x: "X", youtube: "YouTube", bilibili: "Bilibili",
};
export const BRIEF_QUESTIONS = [
  { field: "audience", title: "这次最想打动谁？", hint: "例如：越南的设备经销商，正在寻找灵活的生产配置。" },
  { field: "sellingPoints", title: "希望客户记住哪些卖点？", hint: "写下产品特点、适用场景或合作优势。只填写可以提供依据的信息。" },
  { field: "channels", title: "准备在哪里与客户见面？", hint: "可以多选。后面会按渠道给出文案、配图与发布建议。" },
  { field: "outputMode", title: "这次要带走什么成果？", hint: "选择文案与营销海报，或可预览、可下载的 HTML 落地页。" },
] as const;

export function briefOf(draft: MarketingDraft): MarketingBrief {
  return draft.brief ?? { version: "marketing-brief/v1", audience: "", sellingPoints: "", channels: [], conversation: [] };
}
export function briefReady(draft: MarketingDraft): boolean {
  const brief = draft.brief;
  return !!brief?.audience.trim() && !!brief.sellingPoints.trim() && !!brief.channels.length && !!draft.outputMode;
}
export function recordBriefAnswer(draft: MarketingDraft, field: MarketingBrief["conversation"][number]["field"]): MarketingDraft {
  const brief = briefOf(draft);
  const answer = field === "channels" ? brief.channels.map(channel => MARKETING_CHANNEL_LABELS[channel]).join("、")
    : field === "outputMode" ? draft.outputMode === "landing-page" ? "HTML 落地页" : "文案 + 营销海报" : brief[field].trim();
  if (!answer) return draft;
  return { ...draft, brief: { ...brief, conversation: [...brief.conversation.filter(item => item.field !== field), { field, text: answer }] } };
}
