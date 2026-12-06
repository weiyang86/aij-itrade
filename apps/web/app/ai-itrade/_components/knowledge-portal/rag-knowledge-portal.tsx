"use client";
import { useBusinessText } from "../business-locale/context";
import { messages } from "./messages";

import { useState } from "react";
import { contextKey } from "./model";
import { RetainedTabs } from "./retained-tabs";
import type { RagKnowledgePortalProps } from "./types";
import styles from "./styles.module.css";

function RagSession(props: RagKnowledgePortalProps) {
  const t = useBusinessText(messages);
  const [active, setActive] = useState("questions");
  return <section className={styles.portal} aria-label={t("RAG 知识检索")}>
    <header className={styles.heading}>
      <div><p className={styles.eyebrow}>{t("AI-iTrade / 知识工作台")}</p><h1>{t("RAG 知识检索")}</h1>
        <p>{t("在一个对话框中检索企业内有权读取的资料，核对回答依据。")}</p></div>
      {props.onOpenLakehouse && <button className={styles.button} type="button" onClick={props.onOpenLakehouse}>{t("查看数据湖仓 ")}<span aria-hidden="true">↗</span></button>}
    </header>
    <div className={styles.ragHero}>
      <span className={styles.heroMark} aria-hidden="true">⌕</span>
      <div><h2>{props.systemKnowledgeEnabled ? t("用企业资料回答，围绕答案追问") : t("企业知识，一问即达")}</h2><p>{props.enterprise!.name} · {props.systemKnowledgeEnabled ? t("私有知识、有效共享与已保存业务资料") : t("本人资料与有效共享资料")}</p></div>
      <span className={styles.heroBadge}>{t("原文 · 版本 · 位置")}</span>
    </div>
    <p className={styles.help}>{props.systemKnowledgeEnabled
      ? t("直接提问，回答后继续追问。来源可展开核对；资料不足时会说明，一般知识会单独标记。私有资料目录与分块词项检索仍可按需打开。")
      : t("直接提问，检索本人资料与有效共享资料。当前为资料词项检索；业务记录优先问答需启用系统检索入口。资料目录与分块词项检索仍可按需打开。")}</p>
    <RetainedTabs label={t("知识检索视图")} active={active} onChange={setActive} tabs={[
      { id: "questions", label: t("知识问答"), view: props.questionView },
      { id: "catalog", label: t("资料目录"), view: props.catalogView },
      { id: "indexes", label: t("分块索引"), view: props.indexView },
    ]} />
  </section>;
}

/** Original question/catalog/index owners keep inputs, history, citations and all mutations. */
export function RagKnowledgePortal(props: RagKnowledgePortalProps) {
  const t = useBusinessText(messages);
  if (!props.enterprise || !props.sessionKey) return <section className={styles.empty} role="status">{t("请先选择已授权企业并确认当前会话。")}</section>;
  return <RagSession key={contextKey(props.sessionKey, props.enterprise.id)} {...props} />;
}
