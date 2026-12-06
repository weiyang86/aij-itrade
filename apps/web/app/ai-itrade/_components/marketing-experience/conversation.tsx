"use client";

import { useBusinessText } from "../business-locale/context";
import { messages } from "./messages";

import { useState } from "react";
import type { MarketingChannel, MarketingDraft } from "../marketing-workbench/types";
import { BRIEF_QUESTIONS, briefOf, briefReady, MARKETING_CHANNEL_LABELS, recordBriefAnswer } from "./brief";
import { MarketingFlowHeading } from "./flow-heading";
import { MarketingPlanTabActions, planTabPanel, selectPlanTab, type MarketingPlanNavigation } from "./plan-tabs";
import styles from "./experience.module.css";

export type MarketingConversationProps = {
  draft: MarketingDraft; disabled: boolean; saved: boolean; saving: boolean;
  onChange: (draft: MarketingDraft) => void; onSave: () => void; onEditBasics: () => void;
  navigation?: MarketingPlanNavigation;
};

export function MarketingConversationView(props: MarketingConversationProps & { activeQuestion: number; onActiveQuestionChange: (question: number) => void }) {
  const t = useBusinessText(messages);
  const brief = briefOf(props.draft);
  const activeQuestion = props.activeQuestion, setActiveQuestion = props.onActiveQuestionChange;
  const question = BRIEF_QUESTIONS[activeQuestion];
  const changeBrief = (patch: Partial<typeof brief>) => props.onChange({ ...props.draft, brief: { ...brief, ...patch } });
  const answerPresent = question.field === "channels" ? brief.channels.length > 0
    : question.field === "outputMode" ? !!props.draft.outputMode : !!brief[question.field].trim();
  const saved = props.saved && briefReady(props.draft) && !props.saving;
  return <section className={styles.experience} aria-label={t("对话整理营销简报")}>
    <div className={styles.briefLayout}>
      <section className={styles.conversation} aria-label={t("回答营销需求")} {...planTabPanel(props.navigation, "answers")}>
        <MarketingFlowHeading number="2.1" title={t("回答需求")} description={t("依次补充客户对象、主要卖点、准备投放的渠道与成果形式。")} />
        <div className={styles.conversationHeading}><strong>{t("营销引导")}</strong><span>{t("表单问答 · 非 AI 回复")}</span></div>
        <p className={styles.helper}>{t("回答只整理输入。完成四问后，前往“确认简报”核对并保存。")}</p>
        <ol className={styles.transcript} aria-label={t("已记录的回答")}>{brief.conversation.map(answer => <li key={answer.field}>
          <div className={styles.guideLabel}>{t(BRIEF_QUESTIONS.find(item => item.field === answer.field)?.title ?? "")}</div>
          <div className={styles.answer}><p>{answer.text}</p><button type="button" disabled={props.disabled}
            onClick={() => setActiveQuestion(BRIEF_QUESTIONS.findIndex(item => item.field === answer.field))}>{t("修改回答")}</button></div>
        </li>)}</ol>
        <form className={styles.composer} onSubmit={event => {
          event.preventDefault();
          if (props.disabled || !answerPresent) return;
          const next = recordBriefAnswer(props.draft, question.field);
          props.onChange(next);
          setActiveQuestion(Math.min(activeQuestion + 1, 3));
          if (activeQuestion === 3 && briefReady(next) && props.navigation) selectPlanTab(props.navigation, "brief");
        }}>
          <span className={styles.questionProgress}>{t("问题 {value1} / {value2}", { value1: activeQuestion + 1, value2: BRIEF_QUESTIONS.length })}</span>
          <label className={styles.question} htmlFor={`brief-${question.field}`}>{t(question.title)}</label><p className={styles.helper}>{t(question.hint)}</p>
          {question.field === "audience" || question.field === "sellingPoints" ? <textarea id={`brief-${question.field}`} rows={question.field === "audience" ? 3 : 5}
            value={brief[question.field]} maxLength={question.field === "audience" ? 240 : 600} disabled={props.disabled}
            onChange={event => changeBrief({ [question.field]: event.currentTarget.value })} />
            : question.field === "channels" ? <fieldset id="brief-channels" className={styles.channelChoices} disabled={props.disabled}><legend>{t("选择渠道")}</legend>
              {(Object.keys(MARKETING_CHANNEL_LABELS) as MarketingChannel[]).map(channel => <label key={channel}>
                <input type="checkbox" checked={brief.channels.includes(channel)} onChange={event => changeBrief({ channels: event.currentTarget.checked
                  ? [...brief.channels, channel] : brief.channels.filter(value => value !== channel) })} />{t(MARKETING_CHANNEL_LABELS[channel])}</label>)}
            </fieldset> : <div id="brief-outputMode" className={styles.modeChoices} role="group" aria-label={t("成果形式")}>
              {(["content", "landing-page"] as const).map(mode => <button key={mode} type="button" disabled={props.disabled}
                aria-pressed={(props.draft.outputMode ?? "content") === mode} onClick={() => props.onChange({ ...props.draft, outputMode: mode })}>
                <strong>{mode === "content" ? t("文案 + 营销海报") : t("HTML 落地页")}</strong>
                <span>{mode === "content" ? t("带走文案与可下载 SVG 配图") : t("预览完整页面，发布后获得公开链接")}</span></button>)}
            </div>}
          <button className={styles.nextAnswer} type="submit" disabled={props.disabled || !answerPresent}>{activeQuestion < 3 ? t("记录回答，继续下一问") : t("记录回答，查看简报")}<span aria-hidden> →</span></button>
        </form>
        <MarketingPlanTabActions navigation={props.navigation} tab="answers" />
      </section>
      <section className={styles.briefCard} aria-label={t("本次营销简报")} data-marketing-location="brief" {...planTabPanel(props.navigation, "brief")}>
        <MarketingFlowHeading number="2.2" title={t("确认简报并保存")} description={t("核对本次需求；有调整时，返回“回答需求”修改。")}
          status={props.saving ? t("正在保存简报…") : saved ? t("简报已保存") : briefReady(props.draft) ? t("简报有待保存的输入") : props.navigation ? t("请先补充需求") : t("请先补充上方需求")} />
        <h4 className={styles.briefProduct}>{props.draft.product}</h4>
        <p className={styles.market}>{props.draft.countries.join("、")} · {props.draft.languages.join(" / ")}</p>
        <dl>{[["目标", props.draft.goal], ["客户对象", brief.audience], ["主要卖点", brief.sellingPoints],
          ["准备投放", brief.channels.map(channel => t(MARKETING_CHANNEL_LABELS[channel])).join("、")],
          ["成果", props.draft.outputMode === "landing-page" ? t("HTML 落地页") : t("文案 + 营销海报")]].map(([label, value]) =>
          <div key={label}><dt>{t(label)}</dt><dd>{value || t("等你补充")}</dd></div>)}</dl>
        <div className={styles.briefActions}><button className={styles.primary} type="button" disabled={props.disabled || props.saving || !briefReady(props.draft) || saved}
          onClick={props.onSave}>{props.saving ? t("正在保存…") : saved ? t("简报已保存") : t("确认简报并保存")}</button>
          <button className={styles.textButton} type="button" disabled={props.disabled} onClick={props.onEditBasics}>{t("返回修改产品、市场或语言")}</button></div>
        <p className={styles.helper}>{saved ? t("简报已保存，接着在 2.3 选择来源资料并生成方案。") : t("保存简报后继续选择资料；点击“生成新方案”才会调用 AI，可能产生费用。")}</p>
        <MarketingPlanTabActions navigation={props.navigation} tab="brief" nextLabel={saved ? t("下一项：选择资料") : t("查看下一项：选择资料（生成前需保存）")} />
      </section>
    </div>
  </section>;
}

export function MarketingConversation(props: MarketingConversationProps) {
  const [activeQuestion, setActiveQuestion] = useState(() => Math.min(briefOf(props.draft).conversation.length, 3));
  return <MarketingConversationView {...props} activeQuestion={activeQuestion} onActiveQuestionChange={setActiveQuestion} />;
}
