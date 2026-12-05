import type { MarketingDraft } from "../marketing-workbench/types";
import { MARKETING_CHANNEL_LABELS } from "./brief";
import styles from "./experience.module.css";

export const CHANNEL_TIPS = [
  { channel: "wechat", format: "朋友圈文案 + 海报", steps: "下载营销海报，配一段产品介绍和沟通邀请。发布前确认面向的好友范围；需要留资时附上已发布落地页链接。" },
  { channel: "x", format: "一个观点 + 一张海报", steps: "用清晰开头说明客户能得到什么，配海报并附上已发布页面链接。长内容可自行拆成连续帖子。" },
  { channel: "youtube", format: "演示视频 + 说明文字", steps: "把文案改为演示提纲，准备产品实拍或录屏；海报可作封面素材。上传视频时，在说明中添加已发布页面链接。" },
  { channel: "bilibili", format: "场景演示 + 产品讲解", steps: "用真实使用场景组织视频，海报可作封面素材。将文案整理为简介，发布前核对账号可用的链接与推广入口。" },
] as const;

export function MarketingChannelSuggestions({ draft }: { draft: MarketingDraft }) {
  const selected = draft.brief?.channels ?? [];
  return <section className={styles.experience} aria-label="渠道与部署建议">
    <header className={styles.intro}><span className={styles.eyebrow}>带着成果，走向客户</span><h2>选择合适的发布方式。</h2>
      <p>先在第三步下载成果或明确发布落地页，再到自己的渠道账号完成投放。</p></header>
    <div className={styles.channelGrid}>{CHANNEL_TIPS.map(tip => <article key={tip.channel} className={styles.channelCard}>
      <div className={styles.channelTitle}><h3>{MARKETING_CHANNEL_LABELS[tip.channel]}</h3>{selected.includes(tip.channel) && <span>已选择</span>}</div>
      <strong>{tip.format}</strong><p>{tip.steps}</p></article>)}</div>
    <div className={styles.deployment}><h3>{draft.outputMode === "landing-page" ? "落地页怎么上线" : "内容怎么带走"}</h3>
      <p>{draft.outputMode === "landing-page" ? "在成果预览中点击“发布落地页”，由当前企业的活动发布功能生成真实公开链接。下载的 HTML 可交给网站维护人员部署；静态 HTML 不含留资表单，留资请使用原活动公开页。"
        : "在成果预览中下载 SVG 营销海报和已保存文案。需要位图的渠道可先用设计工具将 SVG 转为 PNG，再与文案一起上传。"}</p>
      <p className={styles.helper}>这些是发布建议；本页面不会代你向微信、X、YouTube 或 Bilibili 发帖。</p>
    </div>
  </section>;
}
