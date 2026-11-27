"use client";

import { useEffect, useState } from "react";
import { MarketingWorkbench, type MarketingDraft, type MarketingStep, type MarketingTask } from "../_components/marketing-workbench";
import { TradeWorkbench, createEmptyTradeWorkbenchValue, type TradeFileRejection } from "../_components/trade-workbench";
import styles from "./workbench-gallery.module.css";

const enterprises = [{ id: "b5-synthetic-a", name: "合成验收企业 A", canEdit: true }, { id: "b5-synthetic-b", name: "合成验收企业 B", canEdit: false }];
type Mode = "ready" | "empty" | "loading" | "error" | "readonly";
export function WorkbenchGallery() {
  const [mode, setMode] = useState<Mode>("ready");
  const [active, setActive] = useState<"marketing" | "trade">("marketing");
  const [tradeValue, setTradeValue] = useState(createEmptyTradeWorkbenchValue);
  const [fileRejections, setFileRejections] = useState<readonly TradeFileRejection[]>([]);
  const [draft, setDraft] = useState<MarketingDraft>({ enterpriseId: enterprises[0].id, product: "", markets: [], countries: [], languages: [], goal: "" });
  const [step, setStep] = useState<MarketingStep>(1), [task, setTask] = useState<MarketingTask | null>(null);
  const [selectedVersionId, setSelectedVersionId] = useState<string | null>(null);
  useEffect(() => {
    const hashChanged = () => setActive(window.location.hash === "#trade" ? "trade" : "marketing");
    const timer = setTimeout(hashChanged, 0); window.addEventListener("hashchange", hashChanged);
    return () => { clearTimeout(timer); window.removeEventListener("hashchange", hashChanged); };
  }, []);
  function changeDraft(next: MarketingDraft) {
    if (next.enterpriseId !== draft.enterpriseId) { setTask(null); setSelectedVersionId(null); }
    setDraft(next);
  }
  function selectFiles(files: readonly File[]) {
    const documents = files.map(file => ({ id: "local-selection-" + crypto.randomUUID(), name: file.name,
      sizeLabel: `${file.size.toLocaleString()} B · 仅本地选择，未上传`, draft: { documentType: "other" as const, text: "", fields: [] } }));
    setTradeValue(previous => ({ ...previous, inputMode: "document", documents: [...previous.documents, ...documents], selectedDocumentId: documents[0]?.id ?? previous.selectedDocumentId, step: 1 }));
    setFileRejections([]);
  }
  function showSyntheticHistory(checked: boolean) {
    if (!checked) { setTask(null); setSelectedVersionId(null); return; }
    setTask({ id: "synthetic-history-task", enterpriseId: draft.enterpriseId, versions: [
      { id: "synthetic-plan-v1", number: 1, kind: "plan", createdAt: "2026-11-28T00:00:00+08:00", title: "合成历史方案 · 组件展示", body: "此为合成历史版本文本，仅验收任务与版本展示。没有调用模型、生成或保存业务方案。", input: { ...draft } },
      { id: "synthetic-content-v2", number: 2, kind: "content", createdAt: "2026-11-28T00:01:00+08:00", title: "合成历史内容 · 组件展示", body: "此为合成版本组件输入，接口未接入，不能保存或发布。", input: { ...draft } }
    ] }); setSelectedVersionId("synthetic-plan-v1");
  }
  return <section className={styles.gallery} aria-label="业务组件验收画廊">
    <header className={styles.header}><p>组件验收 / 合成输入 / 接口未接入</p><strong>客户端功能组件验收</strong><p>隔离 test 预览：合成企业与历史版本不代表真实业务授权、模型结果或服务端保存。</p></header>
    <nav aria-label="组件验收导航" className={styles.tabs}>
      <a href="#marketing" aria-current={active === "marketing" ? "page" : undefined} onClick={() => { setActive("marketing"); setMode("ready"); }}>AI 营销工作台</a>
      <a href="#trade" aria-current={active === "trade" ? "page" : undefined} onClick={() => { setActive("trade"); setMode("ready"); }}>AI 贸易文档工作台</a>
    </nav>
    <div className={styles.controls}>
      <label>验收状态 <select value={mode} onChange={event => setMode(event.target.value as Mode)}><option value="ready">正常输入</option><option value="empty">无企业输入</option><option value="loading">加载中</option><option value="error">加载失败</option><option value="readonly">只读</option></select></label>
      {active === "marketing" && <label><input type="checkbox" checked={!!task} onChange={event => showSyntheticHistory(event.target.checked)} />显示合成历史版本（仅组件展示）</label>}
      <span>当前输入只在页面内保留，刷新后清空。</span>
    </div>
    {active === "marketing" ? <MarketingWorkbench enterprises={mode === "empty" ? [] : enterprises} status={mode === "loading" || mode === "error" ? mode : "ready"}
      errorMessage={mode === "error" ? "合成失败状态，用于验收重试交互；没有发起业务接口。" : undefined} readOnly={mode === "readonly"}
      draft={draft} step={step} task={task} selectedVersionId={selectedVersionId} onDraftChange={changeDraft} onStepChange={setStep} onVersionChange={setSelectedVersionId} onRetry={() => setMode("ready")} /> : <>
      <p role="note">贸易文档组件只保留页面内的本地选择与人工输入，不上传、读取或解析文件；个人附件接口与企业业务文档尚未接线。</p>
      <TradeWorkbench value={mode === "empty" ? createEmptyTradeWorkbenchValue() : tradeValue} onChange={mode === "empty" ? undefined : setTradeValue}
        status={{ kind: mode === "loading" || mode === "error" ? mode : "ready", message: mode === "error" ? "合成失败状态，未调用贸易服务。" : undefined }}
        readOnly={mode === "readonly" || mode === "empty"} onFilesSelected={selectFiles} onFilesRejected={setFileRejections} fileRejections={fileRejections} onRetry={() => setMode("ready")} />
    </>}
  </section>;
}
