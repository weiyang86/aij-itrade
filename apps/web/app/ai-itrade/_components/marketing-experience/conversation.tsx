"use client";

import { useState } from "react";
import type { MarketingChannel, MarketingDraft } from "../marketing-workbench/types";
import { BRIEF_QUESTIONS, briefOf, briefReady, MARKETING_CHANNEL_LABELS, recordBriefAnswer } from "./brief";
import styles from "./experience.module.css";

export type MarketingConversationProps = {
  draft: MarketingDraft; disabled: boolean; saved: boolean; saving: boolean;
  onChange: (draft: MarketingDraft) => void; onSave: () => void; onEditBasics: () => void;
};

export function MarketingConversationView(props: MarketingConversationProps & { activeQuestion: number; onActiveQuestionChange: (question: number) => void }) {
  const brief = briefOf(props.draft);
  const activeQuestion = props.activeQuestion, setActiveQuestion = props.onActiveQuestionChange;
  const question = BRIEF_QUESTIONS[activeQuestion];
  const changeBrief = (patch: Partial<typeof brief>) => props.onChange({ ...props.draft, brief: { ...brief, ...patch } });
  const answerPresent = question.field === "channels" ? brief.channels.length > 0
    : question.field === "outputMode" ? !!props.draft.outputMode : !!brief[question.field].trim();
  return <section className={styles.experience} aria-label="对话整理营销简报">
    <header className={styles.intro}><span className={styles.eyebrow}>从想法到一份可用的营销成果</span>
      <h2>先聊清楚，再开始创作。</h2><p>补充客户对象和产品卖点，选好这次的成果形式。</p></header>
    <div className={styles.briefLayout}>
      <div className={styles.conversation}>
        <div className={styles.conversationHeading}><strong>营销引导</strong><span>表单问答 · 非 AI 回复</span></div>
        <p className={styles.helper}>这里整理你的输入，不调用模型。确认保存后，由下方“生成方案”和第三步的生成按钮执行 AI，可能产生费用。</p>
        <ol className={styles.transcript} aria-label="已记录的回答">{brief.conversation.map(answer => <li key={answer.field}>
          <div className={styles.guideLabel}>{BRIEF_QUESTIONS.find(item => item.field === answer.field)?.title}</div>
          <div className={styles.answer}><p>{answer.text}</p><button type="button" disabled={props.disabled}
            onClick={() => setActiveQuestion(BRIEF_QUESTIONS.findIndex(item => item.field === answer.field))}>修改回答</button></div>
        </li>)}</ol>
        <form className={styles.composer} onSubmit={event => {
          event.preventDefault();
          if (props.disabled || !answerPresent) return;
          props.onChange(recordBriefAnswer(props.draft, question.field));
          setActiveQuestion(Math.min(activeQuestion + 1, 3));
        }}>
          <label className={styles.question} htmlFor={`brief-${question.field}`}>{question.title}</label><p className={styles.helper}>{question.hint}</p>
          {question.field === "audience" || question.field === "sellingPoints" ? <textarea id={`brief-${question.field}`} rows={question.field === "audience" ? 3 : 5}
            value={brief[question.field]} maxLength={question.field === "audience" ? 240 : 600} disabled={props.disabled}
            onChange={event => changeBrief({ [question.field]: event.currentTarget.value })} />
            : question.field === "channels" ? <fieldset id="brief-channels" className={styles.channelChoices} disabled={props.disabled}><legend>选择渠道</legend>
              {(Object.keys(MARKETING_CHANNEL_LABELS) as MarketingChannel[]).map(channel => <label key={channel}>
                <input type="checkbox" checked={brief.channels.includes(channel)} onChange={event => changeBrief({ channels: event.currentTarget.checked
                  ? [...brief.channels, channel] : brief.channels.filter(value => value !== channel) })} />{MARKETING_CHANNEL_LABELS[channel]}</label>)}
            </fieldset> : <div id="brief-outputMode" className={styles.modeChoices} role="group" aria-label="成果形式">
              {(["content", "landing-page"] as const).map(mode => <button key={mode} type="button" disabled={props.disabled}
                aria-pressed={(props.draft.outputMode ?? "content") === mode} onClick={() => props.onChange({ ...props.draft, outputMode: mode })}>
                <strong>{mode === "content" ? "文案 + 营销海报" : "HTML 落地页"}</strong>
                <span>{mode === "content" ? "带走文案与可下载 SVG 配图" : "预览完整页面，发布后获得公开链接"}</span></button>)}
            </div>}
          <button className={styles.nextAnswer} type="submit" disabled={props.disabled || !answerPresent}>记录回答{activeQuestion < 3 ? "，继续" : ""}<span aria-hidden> →</span></button>
        </form>
      </div>
      <aside className={styles.briefCard} aria-label="本次营销简报"><span className={styles.eyebrow}>本次简报</span><h3>{props.draft.product}</h3>
        <p className={styles.market}>{props.draft.countries.join("、")} · {props.draft.languages.join(" / ")}</p>
        <dl>{[["目标", props.draft.goal], ["客户对象", brief.audience], ["主要卖点", brief.sellingPoints],
          ["准备投放", brief.channels.map(channel => MARKETING_CHANNEL_LABELS[channel]).join("、")],
          ["成果", props.draft.outputMode === "landing-page" ? "HTML 落地页" : "文案 + 营销海报"]].map(([label, value]) =>
          <div key={label}><dt>{label}</dt><dd>{value || "等你补充"}</dd></div>)}</dl>
        <button className={styles.primary} type="button" disabled={props.disabled || !briefReady(props.draft) || props.saved}
          onClick={props.onSave}>{props.saving ? "正在保存…" : props.saved && briefReady(props.draft) ? "简报已保存" : "确认简报并保存"}</button>
        <p className={styles.helper}>{props.saved && briefReady(props.draft) ? "接下来选择已保存资料，确认后生成方案。" : "保存只创建任务版本，不生成、不发布。"}</p>
        <button className={styles.textButton} type="button" disabled={props.disabled} onClick={props.onEditBasics}>修改产品、市场或语言</button>
      </aside>
    </div>
  </section>;
}

export function MarketingConversation(props: MarketingConversationProps) {
  const [activeQuestion, setActiveQuestion] = useState(() => Math.min(briefOf(props.draft).conversation.length, 3));
  return <MarketingConversationView {...props} activeQuestion={activeQuestion} onActiveQuestionChange={setActiveQuestion} />;
}
