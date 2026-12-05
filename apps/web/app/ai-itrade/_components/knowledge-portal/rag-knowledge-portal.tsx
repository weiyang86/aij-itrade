"use client";

import { useState } from "react";
import { contextKey } from "./model";
import { RetainedTabs } from "./retained-tabs";
import type { RagKnowledgePortalProps } from "./types";
import styles from "./styles.module.css";

function RagSession(props: RagKnowledgePortalProps) {
  const [active, setActive] = useState("questions");
  return <section className={styles.portal} aria-label="RAG 知识检索">
    <header className={styles.heading}>
      <div><p className={styles.eyebrow}>AI-iTrade / 知识工作台</p><h1>RAG 知识检索</h1>
        <p>在一个对话框中检索企业内有权读取的资料，核对回答依据。</p></div>
      {props.onOpenLakehouse && <button className={styles.button} type="button" onClick={props.onOpenLakehouse}>查看数据湖仓 <span aria-hidden="true">↗</span></button>}
    </header>
    <div className={styles.ragHero}>
      <span className={styles.heroMark} aria-hidden="true">⌕</span>
      <div><h2>{props.systemKnowledgeEnabled ? "先查系统记录，再补充一般知识" : "企业知识，一问即达"}</h2><p>{props.enterprise!.name} · {props.systemKnowledgeEnabled ? "当前账号有权业务记录与资料" : "本人资料与有效共享资料"}</p></div>
      <span className={styles.heroBadge}>原文 · 版本 · 位置</span>
    </div>
    <p className={styles.help}>{props.systemKnowledgeEnabled
      ? "可直接问刚才保存了什么，按本人归属、真实版本与时间查找。每次回答列出实际检索范围、文件元数据和来源；一般模型补充单独标记为一般知识。资料目录与分块词项检索仍可按需打开。"
      : "直接提问，检索本人资料与有效共享资料。当前为资料词项检索；业务记录优先问答需启用系统检索入口。资料目录与分块词项检索仍可按需打开。"}</p>
    <RetainedTabs label="知识检索视图" active={active} onChange={setActive} tabs={[
      { id: "questions", label: "知识问答", view: props.questionView },
      { id: "catalog", label: "资料目录", view: props.catalogView },
      { id: "indexes", label: "分块索引", view: props.indexView },
    ]} />
  </section>;
}

/** Original question/catalog/index owners keep inputs, history, citations and all mutations. */
export function RagKnowledgePortal(props: RagKnowledgePortalProps) {
  if (!props.enterprise || !props.sessionKey) return <section className={styles.empty} role="status">请先选择已授权企业并确认当前会话。</section>;
  return <RagSession key={contextKey(props.sessionKey, props.enterprise.id)} {...props} />;
}
