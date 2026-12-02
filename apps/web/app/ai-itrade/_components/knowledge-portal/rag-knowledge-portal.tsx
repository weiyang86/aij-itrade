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
        <p>检索已保存资料，核对回答依据与准确版本。</p></div>
      {props.onOpenLakehouse && <button className={styles.button} type="button" onClick={props.onOpenLakehouse}>查看数据湖仓 <span aria-hidden="true">↗</span></button>}
    </header>
    <div className={styles.ragHero}>
      <span className={styles.heroMark} aria-hidden="true">⌕</span>
      <div><h2>检索、引用与溯源</h2><p>{props.enterprise!.name} · 分块词项检索</p></div>
      <span className={styles.heroBadge}>原文 · 版本 · 位置</span>
    </div>
    <p className={styles.help}>选择有效索引后提问。当前为词项检索，请包含原资料中的两个或更多相关词项；跨语言问题需使用资料原文关键词。历史、运行状态和引用原文可在同一面板核对。</p>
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
