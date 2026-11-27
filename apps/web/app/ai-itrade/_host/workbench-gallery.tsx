"use client";

import { useState } from "react";
import { MarketingWorkbench, type MarketingDraft, type MarketingStep, type MarketingTask } from "../_components/marketing-workbench";
import styles from "./workbench-gallery.module.css";

const enterprises = [{ id: "b5-synthetic-a", name: "合成验收企业 A", canEdit: true }, { id: "b5-synthetic-b", name: "合成验收企业 B", canEdit: false }];
type Mode = "ready" | "empty" | "loading" | "error" | "readonly";
export function WorkbenchGallery() {
  const [mode, setMode] = useState<Mode>("ready");
  const [draft, setDraft] = useState<MarketingDraft>({ enterpriseId: enterprises[0].id, product: "", markets: [], countries: [], languages: [], goal: "" });
  const [step, setStep] = useState<MarketingStep>(1), [task, setTask] = useState<MarketingTask | null>(null);
  const [selectedVersionId, setSelectedVersionId] = useState<string | null>(null);
  function showSyntheticHistory(checked: boolean) {
    if (!checked) { setTask(null); setSelectedVersionId(null); return; }
    setTask({ id: "synthetic-history-task", enterpriseId: draft.enterpriseId, versions: [
      { id: "synthetic-plan-v1", number: 1, kind: "plan", createdAt: "2026-11-28T00:00:00+08:00", title: "合成历史方案 · 组件展示", body: "此为合成历史版本文本，仅验收任务与版本展示。没有调用模型、生成或保存业务方案。", input: { ...draft } },
      { id: "synthetic-content-v2", number: 2, kind: "content", createdAt: "2026-11-28T00:01:00+08:00", title: "合成历史内容 · 组件展示", body: "此为合成版本组件输入，接口未接入，不能保存或发布。", input: { ...draft } }
    ] }); setSelectedVersionId("synthetic-plan-v1");
  }
  return <section className={styles.gallery} aria-label="业务组件验收画廊">
    <header className={styles.header}><p>组件验收 / 合成输入 / 接口未接入</p><h1>客户端功能组件验收</h1><p>这是隔离 test 环境的独立组件画廊。下面的企业与历史版本是合成输入，不代表真实业务授权、模型结果或服务端保存。</p></header>
    <nav aria-label="组件验收导航" className={styles.tabs}><a href="#marketing" aria-current="page">AI 营销工作台</a></nav>
    <div className={styles.controls}>
      <label>验收状态 <select value={mode} onChange={event => setMode(event.target.value as Mode)}><option value="ready">正常输入</option><option value="empty">无企业输入</option><option value="loading">加载中</option><option value="error">加载失败</option><option value="readonly">只读</option></select></label>
      <label><input type="checkbox" checked={!!task} onChange={event => showSyntheticHistory(event.target.checked)} />显示合成历史版本（仅组件展示）</label>
      <span>当前输入只在页面内保留，刷新后清空。</span>
    </div>
    <MarketingWorkbench enterprises={mode === "empty" ? [] : enterprises} status={mode === "loading" || mode === "error" ? mode : "ready"}
      errorMessage={mode === "error" ? "合成失败状态，用于验收重试交互；没有发起业务接口。" : undefined} readOnly={mode === "readonly"}
      draft={draft} step={step} task={task} selectedVersionId={selectedVersionId} onDraftChange={setDraft} onStepChange={setStep} onVersionChange={setSelectedVersionId} onRetry={() => setMode("ready")} />
  </section>;
}
