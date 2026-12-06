"use client";
import type { MarketingChannel, MarketingDraft } from "../marketing-workbench/types";

import { useBusinessText } from "../business-locale/context";
import { messages } from "./messages";
import { MARKETING_CHANNEL_LABELS } from "./brief";
import styles from "./experience.module.css";
import { MarketingFlowHeading } from "./flow-heading";

export const CHANNEL_TIPS = [
  { channel: "wechat", format: "朋友圈配文 + 竖版海报", steps: "完整文案搭配产品海报，适合带着介绍开启交流。" },
  { channel: "x", format: "连续帖子 + 横版配图", steps: "将保存全文拆成连续帖子，逐条查看与调整。" },
  { channel: "youtube", format: "视频说明 + 16:9 封面", steps: "整理标题与视频说明；上传时搭配自己的演示视频。" },
  { channel: "bilibili", format: "投稿简介 + 横版封面", steps: "整理投稿标题和简介；搭配真实场景讲解视频。" },
] as const;

export function MarketingChannelSuggestions({ draft, onOpen }: { draft: MarketingDraft; onOpen?: (channel: MarketingChannel) => void }) {
  const t = useBusinessText(messages);
  const selected = draft.brief?.channels ?? [];
  return <section className={styles.experience} aria-label={t("渠道与部署建议")}>
    <MarketingFlowHeading number="4.1" title={t("选择渠道，查看文案与配图")} description={t("以当前保存成果做渠道排版。打开预览不会保存、生成或发布。")} />
    <div className={styles.channelGrid}>{CHANNEL_TIPS.map(tip => <button type="button" key={tip.channel} className={styles.channelCard}
      aria-haspopup="dialog" onClick={() => onOpen?.(tip.channel)} disabled={!onOpen}>
      <span className={styles.channelTitle}><strong>{t(MARKETING_CHANNEL_LABELS[tip.channel])}</strong>{selected.includes(tip.channel) && <span>{t("已选择")}</span>}</span>
      <strong>{t(tip.format)}</strong><span className={styles.channelDescription}>{t(tip.steps)}</span><span className={styles.openChannel}>{t("查看文案与配图")} <span aria-hidden>↗</span></span>
    </button>)}</div>
    <section className={styles.channelDelivery} aria-label={t("使用渠道成果")}>
      <MarketingFlowHeading number="4.2" title={t("带走成果，前往渠道发布")} description={t("在渠道预览中复制文案、下载配图，再前往对应账号发布。")} />
      <p className={styles.helper}>{t("本页面不会代你向微信、X、YouTube 或 Bilibili 发帖。公开链接请在第三步通过原活动发布功能取得。")}</p>
    </section>
  </section>;
}
