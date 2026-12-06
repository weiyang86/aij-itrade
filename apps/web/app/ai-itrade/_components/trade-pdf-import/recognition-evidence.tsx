"use client";

import { useBusinessText } from "../business-locale/context";
import { messages } from "./messages";
import { useEffect, useRef, useState } from "react";
import type { TradeRecognitionApi } from "../trade-workbench/recognition-types";
import type { TradePdfDetail, TradePdfImportApi } from "./types";
import styles from "../trade-workbench/trade-workbench.module.css";
type Reader = Pick<TradeRecognitionApi, "list" | "detail">;
/** Read existing records only. Page numbers come from the actual PDF ranges, never model output. */
export async function loadPdfRecognitionEvidence(source: TradePdfDetail, pdf: TradePdfImportApi, reader: Reader, signal: AbortSignal) {
  const bound = async () => {
    const current = await pdf.source(source.enterpriseId, source.id, signal);
    if (current.recordId !== source.recordId || current.sourceRevision !== source.sourceRevision || current.content !== source.content
      || current.file.checksum !== source.file.checksum) throw new Error("Source changed");
  };
  await bound();
  const page = await reader.list(source.enterpriseId, source.recordId, 1, signal);
  const selected = page.items.find(r => r.recordId === source.recordId && r.enterpriseId === source.enterpriseId
    && r.sourceRevision === source.sourceRevision && r.status === "succeeded" && !r.parseErrorCode);
  if (!selected) return null;
  const result = await reader.detail(source.enterpriseId, source.recordId, selected.id, signal), r = result.recognition;
  if (r.id !== selected.id || r.recordId !== source.recordId || r.enterpriseId !== source.enterpriseId || r.sourceRevision !== source.sourceRevision
    || r.status !== "succeeded" || r.parseErrorCode || !r.runId || !result.traceId || !result.suggestion) throw new Error("Invalid recognition");
  const fields = result.suggestion.fields.map(f => {
    if (!Number.isSafeInteger(f.start) || !Number.isSafeInteger(f.end) || f.start < 0 || f.end <= f.start
      || f.end > source.content.length || source.content.slice(f.start, f.end) !== f.quote) throw new Error("Invalid quote");
    const pages = source.pages.filter(p => f.start < p.end && f.end > p.start).map(p => p.page);
    if (!pages.length) throw new Error("No actual PDF page");
    return { ...f, pages };
  });
  await bound(); if (signal.aborted) throw new DOMException("Cancelled", "AbortError");
  return { id: r.id, runId: r.runId, traceId: result.traceId, fields };
}
export function PdfRecognitionEvidence({ source, pdf, reader }: { source: TradePdfDetail; pdf: TradePdfImportApi; reader: Reader }) {
  const t = useBusinessText(messages);
  const [value, setValue] = useState<Awaited<ReturnType<typeof loadPdfRecognitionEvidence>>>(null);
  const [state, setState] = useState("尚未读取"), pending = useRef<AbortController | null>(null);
  useEffect(() => () => { pending.current?.abort(); }, []);
  async function load() {
    pending.current?.abort(); const current = new AbortController(); pending.current = current; setValue(null); setState("正在读取");
    try { const result = await loadPdfRecognitionEvidence(source, pdf, reader, current.signal);
      if (!current.signal.aborted) { setValue(result); setState(result ? "已读取原识别记录" : "最近20条中没有此准确源版本的有效识别；可到原记录查看完整历史。"); }
    } catch { if (!current.signal.aborted) setState("当前来源或识别不可读取，请重新核验来源与授权。"); }
  }
  return <section aria-label={t("PDF字段与实际页码")}><h3>{t("已保存识别字段 · 原文与页码")}</h3>
    <p className={styles.help}>{t("只读取已有识别，不触发模型调用；页码来自此准确PDF源版本。")}</p>
    <button type="button" className={styles.button} disabled={state === "正在读取"} onClick={() => void load()}>{t("读取已有识别与PDF页码依据")}</button>
    <p role="status">{t(state)}</p>{value && <><details className={styles.trace}><summary>{t("识别技术追溯")}</summary><p className={styles.help}>Run {value.runId} · Trace {value.traceId}</p></details>
      <ul>{value.fields.map(f => <li key={f.id}><strong>{f.label}</strong>：{f.value}<blockquote>{f.quote}</blockquote>
        <small>{t("原PDF第 {value1} 页 · UTF-16 [{value2}, {value3})", { value1: f.pages.join("、"), value2: f.start, value3: f.end })}</small></li>)}</ul></>}
  </section>;
}
