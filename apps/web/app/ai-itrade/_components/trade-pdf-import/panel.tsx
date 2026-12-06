"use client";

import { useBusinessText } from "../business-locale/context";
import { messages } from "./messages";
import { FileUploadProgress } from "../ai-progress/file-upload-progress";
import { displayFileName } from "../file-display-name";

import { useEffect, useLayoutEffect, useState, useSyncExternalStore } from "react";
import { documentTypes } from "./model";
import { createTradePdfController, type TradePdfController, type TradePdfState } from "./state";
import type { TradePdfDocumentType, TradePdfImportProps, TradePdfPreview } from "./types";
import { PdfRecognitionEvidence } from "./recognition-evidence";
import styles from "../trade-workbench/trade-workbench.module.css";
import layout from "./panel.module.css";
import { AiProgress } from "../ai-progress/ai-progress";

function PageText({ value, page, disabled, onPage, label }: { value: Pick<TradePdfPreview, "content" | "pages" | "pageCount">; page: number;
  disabled: boolean; onPage: (page: number) => void; label: string }) {
  const t = useBusinessText(messages);
  const range = value.pages[page - 1];
  return <>
    <label className={styles.typeInput}>{t(label)}<select aria-label={t(label)} value={page} disabled={disabled} onChange={event => onPage(Number(event.target.value))}>
      {value.pages.map(p => <option key={p.page} value={p.page}>{t("第 {value1} 页 / 共 {value2} 页", { value1: p.page, value2: value.pageCount })}</option>)}
    </select></label>
    <details className={styles.trace}><summary>{t("本页原文位置")}</summary><p className={styles.help}>{t("原文 UTF-16 位置 [{value1}, {value2})，末位不含。", { value1: range.start, value2: range.end })}</p></details>
    {range.start === range.end ? <p className={styles.empty}>{t("本页未提取到文字。")}</p> : <pre className={styles.original}>{value.content.slice(range.start, range.end)}</pre>}
  </>;
}
/** Exported only for component verification. Hosts mount TradePdfImportPanel inside the original client boundary. */
export function TradePdfImportView({ props, state: s, controller, activeTab = "import", onTab }: { props: TradePdfImportProps; state: TradePdfState; controller: TradePdfController;
  activeTab?: "import" | "history"; onTab?: (tab: "import" | "history") => void }) {
  const t = useBusinessText(messages);
  const busy = !!s.pending, blocked = busy || s.denied || s.suspended, writeBlocked = blocked || !props.permissions.operate;
  const record = s.source ?? s.imported;
  return <section className={`${styles.workbench} ${layout.importPanel}`} aria-label={t("贸易PDF导入与原记录流程")} aria-busy={busy}>
    <header className={styles.heading}><div><h1>{t("贸易文字 PDF")}</h1><p>{t("{value1} · 上传文件、核对原文，再继续识别与报告", { value1: props.enterprise!.name })}</p></div></header>
    <div className={styles.workspaceTabs} role="tablist" aria-label={t("贸易PDF视图")}>
      <button type="button" role="tab" aria-selected={activeTab === "import"} aria-controls="trade-pdf-import-panel" id="trade-pdf-import-tab" onClick={() => onTab?.("import")}>{t("导入与处理")}</button>
      <button type="button" role="tab" aria-selected={activeTab === "history"} aria-controls="trade-pdf-history-panel" id="trade-pdf-history-tab" onClick={() => onTab?.("history")}>{t("导入记录 · {value1}", { value1: s.list?.total ?? "—" })}</button>
    </div>
    <details className={`${styles.trace} ${layout.limits}`}><summary>{t("支持的 PDF 与大小限制")}</summary><p className={styles.help}>{t("支持未加密的文字 PDF，最多 5MB、20 页、6 万字符（60000 个 UTF-16 单位），文本不超过 180KB（180000 个 UTF-8 字节）。超限整份拒绝，不截断；不支持扫描件 OCR。AI 识别与分析会另行检查模型容量，容量不足时拒绝提交。")}</p></details>
    <ol className={`${styles.pdfSteps} ${layout.steps}`} aria-label={t("本次新导入流程阶段")} hidden={activeTab !== "import"}>
      <li aria-current={!s.file ? "step" : undefined}><strong>{t("1 上传文件")}</strong><span>{s.file ? displayFileName(s.file.originalName) : t("选择文字PDF，并确认单据分类")}</span></li>
      <li aria-current={s.file && !s.preview ? "step" : undefined}><strong>{t("2 提取与核对")}</strong><span>{s.preview ? t("已提取 {value1} 页，请核对原文", { value1: s.preview.pageCount }) : t("保留真实页码与原文位置")}</span></li>
      <li aria-current={s.preview ? "step" : undefined}><strong>{t("3 确认导入")}</strong><span>{s.imported ? t("已导入，可继续识别、复核与报告") : s.binding ? t("结果待确认，请用原请求查询") : t("核对后保存为贸易文档")}</span></li>
    </ol>
    {s.error && <p className={styles.notice} role="alert">{t(s.error)}</p>}
    {s.notice && <p className={styles.notice} role="status">{t(s.notice)}</p>}
    {busy && s.pending?.includes("上传") ? <FileUploadProgress progress={s.uploadProgress} /> : busy && <AiProgress phase={s.pending?.includes("导入") ? "saving" : "retrieving"} detail={t("正在处理文件或读取已保存记录，请稍候。文字提取不会调用AI模型。")} onCancel={controller.cancelRequest} />}
    {s.suspended && <button className={styles.button} type="button" onClick={() => void controller.resume()}>{t("重新加载当前企业")}</button>}
    {!s.denied && !s.suspended && <div>
      <div className={styles.stage} id="trade-pdf-import-panel" role="tabpanel" aria-labelledby="trade-pdf-import-tab" hidden={activeTab !== "import"}>
        <section className={`${styles.card} ${layout.intake}`} aria-label={t("选择并核验文字PDF")}>
          <div className={layout.intakeFields}><h2>{t("选择文件，提取原文")}</h2>
          {!props.permissions.operate && <p className={styles.notice}>{t("当前为只读模式，可核验已有来源；导入需企业操作权限。")}</p>}
          <div className={layout.inputs}>
          <label className={styles.typeInput}>{t("单据分类")}<select aria-label={t("单据分类")} value={s.documentType} disabled={writeBlocked} onChange={event => controller.setType(event.target.value as TradePdfDocumentType)}>
            {Object.entries(documentTypes).map(([value, label]) => <option key={value} value={value}>{t(label)}</option>)}</select></label>
          {props.upload ? <label className={styles.fileLabel}>{t("上传 PDF 文件")}<input type="file" accept=".pdf,application/pdf" aria-label={t("上传原贸易PDF")} disabled={writeBlocked}
            onChange={event => { const file = event.currentTarget.files?.[0]; event.currentTarget.value = ""; if (file) void controller.upload(file); }} /></label> : !props.initialFile && <p className={styles.help}>{t("请选择已有文件继续。")}</p>}
          {!!props.existingFiles?.length && <label className={styles.typeInput}>{t("已有本人原文件")}<select aria-label={t("已有本人PDF")} value={s.file?.id ?? ""} disabled={writeBlocked}
            onChange={event => controller.selectFile(props.existingFiles?.find(file => file.id === event.target.value) ?? null)}>
            <option value="">{t("选择原文件")}</option>{props.existingFiles.filter(file => file.mimeType === "application/pdf" && file.status === "active" && file.size > 0 && file.size <= 5 * 1024 * 1024)
              .map(file => <option key={file.id} value={file.id}>{displayFileName(file.originalName)}</option>)}</select></label>}</div>
          {s.file && <div className={layout.currentFile}><p className={styles.excerpt}>{t("当前文件：{value1} · {value2} KB", { value1: displayFileName(s.file.originalName), value2: (s.file.size / 1024).toFixed(1) })}</p>
            <button type="button" className={styles.button} disabled={writeBlocked} onClick={() => controller.selectFile(null)}>{t("移除本次选择")}</button></div>}</div>
          <div className={layout.extractAction}><button type="button" className={`${styles.button} ${styles.primary}`} disabled={writeBlocked || !s.file} onClick={() => void controller.extract()}>{s.preview || s.conflict ? t("重新提取并核验原文件") : t("提取文字与原页码")}</button>
            <p className={styles.help}>{t("先核对，再确认保存。提取不会调用 AI。")}</p></div>
        </section>
        {s.preview && <section className={styles.card} aria-label={t("待确认的原PDF文字")}>
          <h2>{t("2. 核对提取文字，明确确认导入")}</h2>
          <p>{t("{value1} · {value2} · {value3} 页", { value1: displayFileName(s.preview.file.originalName), value2: t(documentTypes[s.preview.documentType]), value3: s.preview.pageCount })}</p>
          <details className={styles.trace}><summary>{t("原文件校验追溯")}</summary><p className={styles.help}>SHA-256：{s.preview.file.checksum}</p></details>
          <PageText value={s.preview} page={s.previewPage} disabled={blocked} onPage={controller.previewPage} label={t("预览原PDF页码")} />
          <p className={styles.help}>{t("预览尚未创建贸易记录。确认时由系统重新读取原文件、校验和与解析结果。")}</p>
          <button type="button" className={`${styles.button} ${styles.primary}`} disabled={writeBlocked || s.conflict || !!s.imported} onClick={() => void controller.confirm()}>
            {s.imported ? t("已导入原贸易记录") : s.binding ? t("使用同一请求重试确认导入") : t("确认导入原贸易文档")}</button>
        </section>}
        {record && <section className={styles.card} aria-label={t("原贸易文档入口")}>
          <h2>{t("继续原识别、复核与报告流程")}</h2><p>{t("PDF 导入源版本 {value1}", { value1: record.sourceRevision })}</p>
          <details className={styles.trace}><summary>{t("导入记录与后续处理状态")}</summary><p>{t("原记录 {value1}", { value1: record.recordId })}</p><p>{t("识别：待原记录流程确认 · 人工复核：待原记录流程确认 · 报告保存：待原记录流程确认")}</p></details>
          <p className={styles.help}>{t("{value1}导入成功不代表已识别、已人工复核或已保存报告。原流程保留版本历史与报告保存真值。", { value1: record.synthetic ? t("此记录标记为合成测试数据。") : "" })}</p>
          <button type="button" className={`${styles.button} ${styles.primary}`} disabled={blocked || (!s.source && s.conflict) || !props.onOpenRecord} onClick={controller.openOriginal}>{t("打开原记录：识别 / 复核 / 历史 / 报告")}</button>
          {!props.onOpenRecord && <p className={styles.help}>{t("原记录入口尚未接线。")}</p>}
        </section>}
        {s.source && <section className={styles.card} aria-label={t("已重新核验的贸易源版本")}>
          <h2>{t("原贸易不可变源版本 {value1}", { value1: s.source.sourceRevision })}</h2>
          <p>{displayFileName(s.source.file.originalName)} · {t(documentTypes[s.source.documentType])}</p><p className={styles.help}>{t("导入时间 {value1}", { value1: s.source.createdAt })}</p>
          <details className={styles.trace}><summary>{t("原文件校验追溯")}</summary><p className={styles.help}>SHA-256：{s.source.file.checksum}</p><p className={styles.help}>{t("解析器 {value1}", { value1: s.source.parserVersion })}</p></details>
          <PageText value={s.source} page={s.sourcePage} disabled={blocked} onPage={controller.sourcePage} label={t("已保存原PDF页码")} />
          {props.api && props.recognitionReader && <PdfRecognitionEvidence key={JSON.stringify([props.identityKey, props.enterprise?.id, s.source.id])} source={s.source} pdf={props.api} reader={props.recognitionReader} />}
          <div className={styles.modeSwitch}><button type="button" className={styles.button} disabled={blocked} onClick={() => void controller.open(s.source!.id)}>{t("重新核验来源")}</button>
            <button type="button" className={styles.button} disabled={busy} onClick={controller.closeSource}>{t("收起来源")}</button></div>
        </section>}
      </div>
      <aside className={styles.stage} aria-label={t("贸易PDF导入历史")} id="trade-pdf-history-panel" role="tabpanel" aria-labelledby="trade-pdf-history-tab" hidden={activeTab !== "history"}>
        <section className={styles.card}><h2>{t("已导入记录")}</h2>
          <button type="button" className={styles.button} disabled={blocked} onClick={() => void controller.load()}>{t("刷新导入记录")}</button>
          {s.list && (s.list.items.length ? <ul className={styles.documents}>{s.list.items.map(item => <li key={item.id}>
            <button type="button" disabled={blocked} onClick={() => void controller.open(item.id).then(() => { if (controller.getSnapshot().source?.id === item.id) onTab?.("import"); })}><strong>{displayFileName(item.file.originalName)}</strong>
              <small>{t("{value1} · 源版本 {value2} · {value3} 页", { value1: t(documentTypes[item.documentType]), value2: item.sourceRevision, value3: item.pageCount })}</small><small>{item.createdAt}</small><small>{t("核验原文与页码")}</small></button>
          </li>)}</ul> : <p className={styles.empty}>{t("当前企业暂无可见的贸易 PDF 导入记录。")}</p>)}
          {!s.list && !busy && <p className={styles.help}>{t("请刷新读取系统导入记录。")}</p>}
          {s.list && <nav className={styles.footer} aria-label={t("贸易PDF导入分页")}><button type="button" className={styles.button} disabled={blocked || s.page <= 1} onClick={() => void controller.load(s.page - 1)}>{t("上一页")}</button>
            <span>{t("第 {value1} 页 · 共 {value2} 条", { value1: s.page, value2: s.list.total })}</span><button type="button" className={styles.button} disabled={blocked || s.page * s.list.pageSize >= s.list.total} onClick={() => void controller.load(s.page + 1)}>{t("下一页")}</button></nav>}
        </section>
      </aside>
    </div>}
  </section>;
}
function Connected(props: TradePdfImportProps) {
  const [activeTab, setActiveTab] = useState<"import" | "history">("import");
  const [controller] = useState(() => createTradePdfController({ api: props.api!, enterpriseId: props.enterprise!.id,
    permissions: props.permissions, upload: props.upload, onOpenRecord: props.onOpenRecord }));
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
  useLayoutEffect(() => { controller.updatePorts(props.api!, props.onOpenRecord); }, [controller, props.api, props.onOpenRecord]);
  useLayoutEffect(() => { let active = true; void controller.start().then(() => { if (active && props.initialFile) {
    controller.selectFile(props.initialFile); controller.setType(props.initialDocumentType ?? "contract");
  } }); return () => { active = false; controller.dispose(); }; }, [controller, props.initialFile, props.initialDocumentType]);
  useEffect(() => {
    const clear = () => controller.clearPrivate(), visibility = () => { if (document.visibilityState !== "visible") clear(); };
    window.addEventListener("pagehide", clear); document.addEventListener("visibilitychange", visibility);
    return () => { window.removeEventListener("pagehide", clear); document.removeEventListener("visibilitychange", visibility); };
  }, [controller]);
  return <TradePdfImportView props={props} state={state} controller={controller} activeTab={activeTab} onTab={setActiveTab} />;
}
export function TradePdfImportPanel(props: TradePdfImportProps) {
  const t = useBusinessText(messages);
  if (!props.enterprise) return <p role="status">{t("请先选择已授权企业。")}</p>;
  if (!props.identityKey.trim() || !props.permissions.view) return <p role="alert">{t("当前登录身份或企业贸易文档查看权限不可用。")}</p>;
  if (!props.api) return <p role="status">{t("贸易 PDF 导入接口尚未接线，当前不可用。")}</p>;
  return <Connected key={JSON.stringify([props.identityKey, props.enterprise.id, props.permissions.view, props.permissions.operate])} {...props} />;
}
