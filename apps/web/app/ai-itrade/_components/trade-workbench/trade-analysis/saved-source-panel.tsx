"use client";

import { useState } from "react";
import type { SavedTradeVersion } from "../documents-types";
import type { AnalysisPanelProps } from "./types";
import { AnalysisPanel } from "./panel";
import styles from "../trade-workbench.module.css";

/** Uses only the parent document owner's saved versions. Never interprets the editor draft as saved input. */
export function SavedSourceAnalysisPanel(props: AnalysisPanelProps & { versions: SavedTradeVersion[] }) {
  const [revision, setRevision] = useState<number | null>(null);
  const saved = props.versions.find(item => item.revision === revision);
  const document = props.document && saved ? { ...props.document, revision: saved.revision, draft: saved.draft } : props.document;
  return <section aria-label="贸易分析已保存源版本选择">
    <details className={styles.trace}><summary>分析来源：已保存版本 {document?.revision}</summary><label className={styles.typeInput}>分析请求的已保存源版本<select aria-label="分析请求的已保存源版本" value={saved?.revision ?? "current"} onChange={event => setRevision(event.target.value === "current" ? null : Number(event.target.value))}>
      <option value="current">当前已保存版本 {props.document?.revision}</option>
      {props.versions.filter(item => item.revision !== props.document?.revision).map(item => <option key={item.revision} value={item.revision}>历史已保存版本 {item.revision} · {item.createdAt}</option>)}
    </select></label>
    <p className={styles.help}>历史选项来自第 2 步“历史版本与差异对比”中的“读取历史版本”；选择历史源不会改写文档或人工确认草稿。</p></details>
    <AnalysisPanel {...props} document={document} />
  </section>;
}
