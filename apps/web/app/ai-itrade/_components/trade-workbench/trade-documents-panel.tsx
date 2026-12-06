"use client";

import { useBusinessText } from "../business-locale/context";
import { messages, uiStatus } from "./messages";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type RefObject } from "react";
import { TradeDocumentsSession, type DocumentsState } from "./documents-model";
import type { SavedTradeVersion, TradeDocumentsPanelProps } from "./documents-types";
import type { TradePanelActivity } from "./types";
import type { AnalysisSelection } from "./trade-analysis/types";
import { TradeWorkbench } from "./trade-workbench";
import { TradeReportsPanel } from "./trade-reports-panel";
import { TradeRecognitionPanel } from "./recognition-panel";
import { TradeDocumentIntroduction } from "./document-introduction";
import { SavedSourceAnalysisPanel } from "./trade-analysis/saved-source-panel";
import { TradeVersionCompare } from "../trade-version-compare";
import { FileUploadProgress } from "../ai-progress/file-upload-progress";
import { Popconfirm } from "antd";
import { activeSource } from "./model";
import { displayFileName } from "../file-display-name";
import type { TradeFileDescriptor } from "./documents-types";
import styles from "./trade-workbench.module.css";

type Activity = { recognition: TradePanelActivity; analysis: TradePanelActivity };
const idle = { dirty: false, busy: false };
type ViewProps = TradeDocumentsPanelProps & {
  session: TradeDocumentsSession; state: DocumentsState; activity: Activity;
  saveButton?: RefObject<HTMLButtonElement | null>;
  onLoadDraft: (version: SavedTradeVersion) => boolean;
  onRecognitionActivity?: (activity: TradePanelActivity) => void;
  onAnalysisActivity?: (activity: TradePanelActivity) => void;
  analysisSelection?: AnalysisSelection;
  onAnalysisSelection?: (selection: AnalysisSelection) => void;
  mountedPanels?: { recognition: boolean; analysis: boolean; reports: boolean };
  workspaceTab?: "work" | "library";
  onWorkspaceTab?: (tab: "work" | "library") => void;
  onExtractPdf?: (file: TradeFileDescriptor) => void;
};

/** Pure assembly of the original panels. The sessions remain the only service-state owners. */
export function TradeDocumentsView({ enterprise, api, upload, onDownload, permissions, reports, recognition, analysis, sessionKey,
  onOpenPdfImport, session, state, activity, saveButton, onLoadDraft, onRecognitionActivity, onAnalysisActivity, mountedPanels,
  workspaceTab = "work", onWorkspaceTab, onExtractPdf, analysisSelection, onAnalysisSelection }: ViewProps) {
  const t = useBusinessText(messages);
  if (!permissions.view) return <div className={styles.notice} role="alert">{t("当前账号没有此企业贸易文档的查看权限。")}</div>;
  const busy = !!state.busy;
  const nestedDirty = activity.recognition.dirty || activity.analysis.dirty;
  const nestedBusy = activity.recognition.busy || activity.analysis.busy;
  const locked = busy || nestedDirty || nestedBusy;
  const canSave = permissions.operate && !busy && !nestedBusy && state.dirty && !state.conflict;
  const canImport = !!onOpenPdfImport && permissions.operate && !locked && !state.dirty && !state.active && !state.pendingFile;
  const file = state.active?.file ?? state.pendingFile, source = activeSource(state.value);
  const uploaded = !!file, savedSourceText = !!state.active?.draft.text.trim();
  const uploadStage = !uploaded ? undefined : state.busy === "extract" ? "上传已确认 · 正在提取并保存 PDF 原文…"
    : state.busy === "save" ? "上传已确认 · 正在保存资料关联…"
    : state.pendingFile ? "上传已确认 · 待关联当前企业"
    : savedSourceText ? "上传已确认 · 已关联，已有来源文本" : "上传已确认 · 已关联，尚未提取原文";
  const uploadDetail = !uploaded ? undefined : state.error ? t("上传已确认。{error}{pending}", { error: t(state.error), pending: state.pendingFile ? t(" 文件仍待关联，无需重复上传。") : "" })
    : state.busy === "extract" ? "正在使用当前文件提取并保存原文；请等待返回，不会重复上传或自动调用 AI。"
    : state.busy === "save" ? "文件上传已完成，正在等待当前企业的关联保存响应；这一步不提取文字。"
    : state.pendingFile ? "文件已上传但未关联。请明确保存到当前企业；文字 PDF 也可明确选择提取并保存原文。"
    : savedSourceText ? "当前企业的文件关联和来源文本已保存。识别与 AI 分析仍需明确发起。"
    : "当前企业的文件关联已保存。文件尚无来源文本，文字 PDF 需另行提取原文。";
  const pdfNeedsText = file?.mimeType === "application/pdf" && !source?.draft.text.trim();
  const continueLabel = (state.value.step === 1 || state.value.step === 2) && pdfNeedsText ? "提取并保存 PDF 原文，继续识别" : state.dirty
    ? state.value.step === 1 ? "保存并进入 AI 识别" : "保存本步修改" : ({ 1: "下一步：AI 识别", 2: "下一步：经营分析", 3: "下一步：风险核对", 4: "下一步：保存与导出", 5: "已到报告步骤" } as const)[state.value.step];
  const continueDisabled = busy || nestedBusy || nestedDirty || state.conflict || !source || !state.active && !state.pendingFile && !source.draft.text.trim() || state.value.step === 5 && !state.dirty
    || (state.dirty && !permissions.operate) || (pdfNeedsText && (!permissions.operate || !onExtractPdf));
  const continueFlow = async () => {
    if (continueDisabled) return;
    if ((state.value.step === 1 || state.value.step === 2) && pdfNeedsText && file) { onExtractPdf?.(file); return; }
    const originalStep = state.value.step;
    if (state.dirty) { await session.save(); const saved = session.snapshot(); if (saved.dirty || saved.error || !saved.active) return; }
    const current = session.snapshot();
    if (originalStep === 1) session.browse({ ...current.value, step: 2, resultTab: current.active?.draft.text.trim() ? "fields" : "original" });
    else if (!state.dirty && originalStep < 5) session.browse({ ...current.value, step: (originalStep + 1) as 2 | 3 | 4 | 5 });
  };
  const nextAction = state.conflict ? "版本冲突：本页输入仍保留，请先处理下方冲突提示。"
    : state.dirty ? "先保存本页原文与人工字段，等待保存完成后再继续。"
    : !permissions.operate ? "当前为只读，可浏览已保存版本、识别、分析和报告。"
    : ({ 1: "选择已有资料，或导入并保存一份新的贸易资料。", 2: "核对原文与人工字段；AI 识别需在本步骤明确发起。",
      3: "查看交易背景与商业价值，完成后继续核对风险。", 4: "核对同一次分析中的风险提示，完成后保存报告。",
      5: "核对当前分析，保存报告后预览并下载 Word。" } as const)[state.value.step];
  const versions = <details className={`${styles.card} ${styles.trace}`}>
    <summary>{t("历史版本与差异对比")}</summary>
    <p className={styles.help}>{t("历史版本只载入人工草稿；明确保存后才新增版本。")}</p>
    <button type="button" className={styles.button} disabled={busy || !state.active} onClick={() => void session.versions()}>{t("读取历史版本")}</button>
    {state.versions.length > 0 && <ul className={styles.documents}>{state.versions.map(version => <li key={version.revision}>
      <p>{t("版本 {value1} · {value2}", { value1: version.revision, value2: version.createdAt })}</p>
      <p className={styles.excerpt}>{t("{value1} · {value2} 个人工字段", { value1: version.draft.text.slice(0, 160) || t("无文本 / 文件未解析"), value2: version.draft.fields.length })}</p>
      <details className={styles.trace}><summary>{t("版本追溯")}</summary><p>{t("操作成员 {value1}", { value1: version.actorMemberId })}</p></details>
      <button type="button" className={styles.button} disabled={locked || !permissions.operate || state.dirty || state.conflict}
        onClick={() => onLoadDraft(version)}>{t("将版本 {value1} 载入草稿", { value1: version.revision })}</button>
    </li>)}</ul>}
    <TradeVersionCompare enterpriseId={enterprise.id} sessionKey={sessionKey} current={state.active} versions={state.versions}
      permissions={permissions} busy={locked} dirty={state.dirty} conflict={state.conflict} onLoadDraft={onLoadDraft} />
  </details>;
  return <div className={styles.workbench} aria-busy={busy}>
    {workspaceTab === "library" && state.notice && <p className={styles.notice} role="status">{uiStatus(t, state.notice)}</p>}
    {workspaceTab === "library" && state.error && <p className={styles.notice} role="alert">{t(state.error)}</p>}
    <div className={styles.workspaceTabs} role="tablist" aria-label={t("贸易文档视图")}>
      {([{ id: "work", label: "处理工作区" }, { id: "library", label: t("文档库 · {value1} 份", { value1: state.page.total }) }] as const).map(tab => <button key={tab.id} type="button" role="tab"
        id={`trade-tab-${tab.id}`} aria-selected={workspaceTab === tab.id} aria-controls={`trade-panel-${tab.id}`} tabIndex={workspaceTab === tab.id ? 0 : -1}
        onClick={() => onWorkspaceTab?.(tab.id)} onKeyDown={e => {
          if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) { e.preventDefault(); const next = e.key === "Home" ? "work" : e.key === "End" ? "library" : tab.id === "work" ? "library" : "work";
            onWorkspaceTab?.(next); e.currentTarget.parentElement?.querySelector<HTMLButtonElement>(`#trade-tab-${next}`)?.focus(); }
        }}>{t(tab.label)}</button>)}
    </div>
    <section id="trade-panel-library" role="tabpanel" aria-labelledby="trade-tab-library" hidden={workspaceTab !== "library"} className={`${styles.card} ${styles.recordPicker}`}>
      <h2><span className={styles.recordTitle} title={enterprise.name}>{t("{value1} · 已保存贸易文档", { value1: enterprise.name })}</span> <span className={styles.badge}>{t("{value1} 份", { value1: state.page.total })}</span></h2>
      <div className={styles.modeSwitch}>
        <button type="button" className={styles.button} disabled={busy} onClick={() => void session.load()}>{t("刷新文档列表")}</button>
        <button type="button" className={styles.button} disabled={locked || !permissions.operate} onClick={() => { session.newDocument(); if (!session.snapshot().active && !session.snapshot().dirty) onWorkspaceTab?.("work"); }}>{t("新建文档")}</button>
        <button type="button" className={styles.button} disabled={busy || nestedBusy || !state.dirty} onClick={session.discard}>{t("放弃本页未保存草稿")}</button>
      </div>
      {state.page.items.length ? <ul className={`${styles.documents} ${styles.recordList}`}>{state.page.items.map(document => <li key={document.id}>
        <button type="button" disabled={locked} aria-pressed={state.active?.id === document.id} onClick={() => void session.open(document.id).then(() => { if (session.snapshot().active?.id === document.id) onWorkspaceTab?.("work"); })}>
          <strong>{document.file ? displayFileName(document.file.originalName) : (document.draft.text.slice(0, 80) || t("人工贸易文档"))}</strong>
          <small>{t("{value1} · 版本 {value2} · {value3} · {value4}", { value1: document.sourceMode === "file" ? t("原文件") : t("粘贴文本"), value2: document.revision, value3: document.updatedAt, value4: document.synthetic ? t("合成资料") : t("企业资料") })}</small>
        </button>
        <Popconfirm title={t("删除这份贸易文档？")} description={t("删除后不能继续选择或处理；历史版本和原文件按系统记录保留。可重新上传新文件。")}
          okText="确认删除" cancelText="保留文档" disabled={locked || state.dirty || !permissions.operate || !api.delete}
          onConfirm={() => { if (!locked && !state.dirty && permissions.operate) return session.delete(document); }}>
          <button type="button" className={styles.button} disabled={locked || state.dirty || !permissions.operate || !api.delete}
            aria-label={t("删除文档 {value1}", { value1: document.file ? displayFileName(document.file.originalName) : document.draft.text.slice(0, 40) || t("人工贸易文档") })}>{t("删除文档")}</button>
        </Popconfirm></li>)}</ul> : <p className={styles.empty}>{state.busy === "list" ? t("正在读取文档列表…") : state.error ? t("列表尚未读取成功，请重试。") : t("当前列表为空。可粘贴文本或上传真实文件后保存。")}</p>}
      <div className={styles.footer}><button type="button" className={styles.button} disabled={busy || state.page.page <= 1}
        onClick={() => void session.load(state.page.page - 1)}>{t("上一页")}</button>
        <span>{t("第 {value1} 页 · 共 {value2} 份", { value1: state.page.page, value2: state.page.total })}</span>
        <button type="button" className={styles.button} disabled={busy || state.page.page * state.page.pageSize >= state.page.total}
          onClick={() => void session.load(state.page.page + 1)}>{t("下一页")}</button></div>
    </section>
    <div id="trade-panel-work" role="tabpanel" aria-labelledby="trade-tab-work" hidden={workspaceTab !== "work"}>
    <p className={styles.help}>{t("在下方按步骤处理文档。已有资料请打开“文档库”；切换页签会保留当前未保存输入，不会发起识别或保存。")}</p>
    <div className={styles.documentStatus} aria-live="polite">
      {state.pendingFile && <p className={styles.notice}>{t("文件已上传但未关联。请保存到当前企业，重试无需再次上传。")}</p>}
      {state.error && <p className={styles.notice} role="alert">{t(state.error)}</p>}
      {state.notice && <p className={styles.notice} role="status">{uiStatus(t, state.pendingFile ? state.notice.replace(`（${state.pendingFile.id}）`, "") : state.notice)}</p>}
      {(nestedDirty || nestedBusy) && <p className={styles.notice} role="status">{t("识别或分析区{value1}，切换记录暂不可用。可切换步骤返回原区继续保存或明确放弃。", { value1: nestedBusy ? t("仍有请求进行中") : t("有未保存人工输入") })}</p>}
      {busy && <p role="status">{({ list: "正在读取列表…", read: "正在读取已保存版本…", save: "正在保存，请等待保存完成…",
        delete: "正在删除文档…", upload: "正在上传原文件…", extract: "正在提取并保存原文，请稍候…", versions: "正在读取版本…", download: "正在授权取回原文件…" } as const)[state.busy!]}</p>}
      {state.conflict && state.active && <button type="button" className={styles.button} disabled={locked}
        onClick={() => void session.open(state.active!.id, true)}>{t("放弃本页草稿并读取最新版本")}</button>}
    </div>
    <TradeWorkbench value={state.value} onChange={permissions.operate ? session.change : session.browse} onBrowse={session.browse}
      readOnly={busy || nestedBusy || !permissions.operate} recognitionAvailable={!!recognition}
      sourceLocked={!!state.active || !!state.pendingFile}
      onFilesSelected={upload && permissions.operate ? files => { void session.upload(files); } : undefined}
      persistence={{ state: state.busy === "save" ? "saving" : state.dirty ? "dirty" : state.active ? "saved" : "new",
        revision: state.active?.revision, onSave: canSave ? () => { void session.save(); } : undefined }}
      workflow={{ nextAction, onNext: continueFlow, nextLabel: continueLabel, nextDisabled: continueDisabled,
        uploadProgress: <FileUploadProgress progress={state.uploadProgress} phase={uploaded ? "uploaded" : state.uploadAttempt?.phase ?? "ready"}
          fileName={file ? displayFileName(file.originalName) : state.uploadAttempt ? displayFileName(state.uploadAttempt.fileName) : undefined}
          fileSize={file?.size ?? state.uploadAttempt?.fileSize} stage={uploadStage ? t(uploadStage) : undefined} detail={uploadDetail ? t(uploadDetail) : undefined} />,
        nextReason: pdfNeedsText ? "使用已上传文件提取原文，不会重复上传或自动调用模型" : state.dirty ? "先保存输入，成功后进入下一步；不会自动调用AI" : "进入下一步核对，AI处理需明确发起",
        primaryAction: state.value.step === 5 && !state.dirty ? undefined : <div className={styles.modeSwitch}><button type="button" ref={saveButton} className={`${styles.button} ${styles.primary}`} disabled={continueDisabled}
          onClick={() => void continueFlow()}>{t(continueLabel)}</button>{state.dirty && <button type="button" className={styles.button} disabled={!canSave}
          onClick={() => void session.save()}>{t("仅保存本页")}</button>}</div>,
        importTools: <div className={styles.importEntry}><div><h3>{t("PDF 原文提取")}</h3><p className={styles.help}>{t("可提取文本的 PDF 使用独立导入流程，确认后才创建记录。下方文件关联与人工文本不会自动执行提取或 OCR。")}</p></div>
          <button type="button" className={styles.button} disabled={!canImport}
            title={!onOpenPdfImport ? t("PDF 导入宿主尚未装配") : !canImport ? t("请先保存或放弃草稿，并新建一份未固定来源的资料") : t("打开 PDF 导入，不会自动上传或解析")}
            onClick={() => { if (canImport) onOpenPdfImport?.(); }}>{t("打开 PDF 导入")}</button></div>,
        review: pdfNeedsText ? <section className={styles.card}><h2>{t("识别文档")}</h2>
          <TradeDocumentIntroduction document={state.active} file={file} sourceDirty={state.dirty} />
          <p className={styles.help}>{t("先从已上传的文字 PDF 提取并保存原文，再由你明确启动 AI 识别。")}</p>
          <button type="button" className={`${styles.button} ${styles.primary}`} disabled={locked || !permissions.operate || !onExtractPdf || !!state.active && state.dirty}
            onClick={() => { if (file) onExtractPdf?.(file); }}>{t("提取并保存 PDF 原文，继续识别")}</button></section>
          : recognition && state.active && mountedPanels?.recognition !== false ? <TradeRecognitionPanel {...recognition} key={`${sessionKey}:${enterprise.id}:${state.active.id}`} document={state.active}
          sourceDirty={state.dirty} documentBusy={busy} permissions={permissions} sessionKey={sessionKey} onActivityChange={onRecognitionActivity}
          onReviewed={document => { const current = session.snapshot(); if (!current.dirty && !current.busy && current.active?.id === document.id) void session.open(document.id); }} />
          : <p className={styles.empty}>{state.active ? t("AI 文本识别入口尚未装配；仍可人工复核。") : t("先保存资料，再读取识别历史或明确发起识别。")}</p>,
        versions,
        analysis: analysis && state.active && mountedPanels?.analysis !== false ? <SavedSourceAnalysisPanel {...analysis} key={`analysis:${sessionKey}:${enterprise.id}:${state.active.id}`} enterprise={enterprise} document={state.active}
          versions={state.versions} permissions={permissions} sessionKey={sessionKey} view={state.value.step === 4 ? "risk" : "business"}
          onActivityChange={onAnalysisActivity} onSelectionChange={onAnalysisSelection} />
          : <section className={styles.card}><h2>{t("经营分析与物流核对")}</h2><p className={styles.empty}>{state.active ? t("分析入口尚未装配。没有分析结果不代表没有风险。") : t("请先保存资料，再对已保存源版本发起分析。")}</p></section>,
        reports: reports && state.active && mountedPanels?.reports !== false ? <TradeReportsPanel {...reports} document={state.active} documentsApi={api} permissions={permissions} sessionKey={sessionKey}
          analyses={analysis?.api} sourceDirty={state.dirty || nestedDirty || nestedBusy || activity.analysis.uncertain}
          selection={analysisSelection?.enterpriseId === enterprise.id && analysisSelection.recordId === state.active.id ? analysisSelection : undefined} />
          : <section className={styles.card}><h2>{t("报告与处理记录")}</h2><p className={styles.empty}>{state.active ? t("报告入口尚未装配。") : t("先保存资料，再选择已保存来源版本创建报告。")}</p></section>,
        sourceStatus: <><dl className={`${styles.facts} ${styles.sourceMetadata}`}><div><dt>{t("企业")}</dt><dd>{enterprise.name}</dd></div>
          <div><dt>{t("来源")}</dt><dd>{state.active?.sourceMode === "file" || state.pendingFile ? t("原文件关联") : t("人工粘贴文本")}</dd></div>
          <div><dt>{t("当前读取版本")}</dt><dd>{state.active ? t("版本 {value1}", { value1: state.active.revision }) : t("尚未保存")}</dd></div>
          {state.active && <div><dt>{t("最近保存")}</dt><dd>{state.active.updatedAt}</dd></div>}</dl>
          {!permissions.operate && <p className={styles.help}>{t("当前为只读，不能保存或发起处理。")}</p>}
          <details className={styles.trace}><summary>{t("文档技术追溯")}</summary><p>{t("记录 {value1}", { value1: state.active?.id ?? t("尚未创建") })}</p>
            <p>{t("文件引用 {value1}", { value1: state.active?.file?.id ?? state.pendingFile?.id ?? t("无") })}</p></details></>,
        sourceActions: <div className={styles.sourceActions}><button type="button" className={styles.button}
          onClick={() => session.browse({ ...state.value, step: 2 })} disabled={busy}>{t("历史版本与差异对比")}</button>
          <button type="button" className={styles.button} disabled={busy || !state.active?.file || !permissions.export || !onDownload}
            onClick={() => void session.download()}>{t("授权取回原文件")}</button>
          {state.pendingFile && !state.active && <><button type="button" className={styles.button} disabled={locked || !permissions.operate}
            onClick={session.removeUploaded}>{t("移除本次文件，重新选择")}</button><p className={styles.help}>{t("移除本页文件输入和未保存更改，原上传文件仍保留。")}</p></>}
        </div>,
      }} />
    </div>
  </div>;
}

function ScopedDocumentsPanel(props: TradeDocumentsPanelProps) {
  const { enterprise, api, upload, onDownload, permissions, initialRecordId } = props;
  const session = useMemo(() => new TradeDocumentsSession(api, enterprise.id, upload, onDownload), [api, enterprise.id, upload, onDownload]);
  const state = useSyncExternalStore(session.subscribe, session.snapshot, session.snapshot);
  const sourceKey = JSON.stringify([state.active?.id, state.active?.revision]);
  const [visited, setVisited] = useState<{ key: string; steps: number[] }>({ key: "", steps: [] });
  if (visited.key !== sourceKey || !visited.steps.includes(state.value.step)) {
    setVisited(visited.key === sourceKey ? { key: sourceKey, steps: [...visited.steps, state.value.step] }
      : { key: sourceKey, steps: [state.value.step] });
  }
  const hasVisited = (step: number) => state.value.step === step || visited.key === sourceKey && visited.steps.includes(step);
  const [activity, setActivity] = useState<Activity>({ recognition: idle, analysis: idle });
  const activityRef = useRef(activity);
  const operate = useRef(permissions.operate);
  const saveButton = useRef<HTMLButtonElement>(null);
  const [workspaceTab, setWorkspaceTab] = useState<"work" | "library">("work");
  const [analysisSelection, setAnalysisSelection] = useState<AnalysisSelection>();
  const onAnalysisSelection = useCallback((next: AnalysisSelection) => setAnalysisSelection(current => current?.enterpriseId === next.enterpriseId
    && current.recordId === next.recordId && current.sourceRevision === next.sourceRevision && current.analysisId === next.analysisId ? current : next), []);
  const updateActivity = useCallback((owner: keyof Activity, next: TradePanelActivity) => {
    activityRef.current = { ...activityRef.current, [owner]: next };
    setActivity(current => current[owner].dirty === next.dirty && current[owner].busy === next.busy && current[owner].uncertain === next.uncertain
      ? current : { ...current, [owner]: next });
  }, []);
  const onRecognitionActivity = useCallback((next: TradePanelActivity) => updateActivity("recognition", next), [updateActivity]);
  const onAnalysisActivity = useCallback((next: TradePanelActivity) => updateActivity("analysis", next), [updateActivity]);
  useLayoutEffect(() => { operate.current = permissions.operate; return () => { operate.current = false; }; }, [permissions.operate]);
  const restoreBoundary = session.restoreBoundary();
  const loadManualDraft = (version: SavedTradeVersion) => {
    if (Object.values(activityRef.current).some(item => item.dirty || item.busy)) return false;
    const accepted = session.restoreSelected(version, restoreBoundary, operate.current);
    if (accepted) queueMicrotask(() => { if (operate.current && !saveButton.current?.disabled) saveButton.current?.focus(); });
    return accepted;
  };
  useEffect(() => {
    let active = true;
    if (permissions.view) void session.load().then(() => {
      if (active && initialRecordId && !Object.values(activityRef.current).some(item => item.dirty || item.busy)) void session.open(initialRecordId);
    });
    return () => { active = false; session.invalidate(); };
  }, [session, permissions.view, initialRecordId]);
  return <><TradeDocumentsView {...props} session={session} state={state} activity={activity} saveButton={saveButton} onLoadDraft={loadManualDraft}
    onExtractPdf={props.pdfImport ? () => { if (operate.current && !Object.values(activityRef.current).some(item => item.dirty || item.busy)) void session.extractPdf(props.pdfImport!); } : undefined}
    workspaceTab={workspaceTab} onWorkspaceTab={setWorkspaceTab}
    mountedPanels={{ recognition: hasVisited(2), analysis: hasVisited(3) || hasVisited(4), reports: hasVisited(5) }}
    onRecognitionActivity={onRecognitionActivity} onAnalysisActivity={onAnalysisActivity}
    analysisSelection={analysisSelection} onAnalysisSelection={onAnalysisSelection}
    onOpenPdfImport={props.onOpenPdfImport ? () => {
      const current = session.snapshot();
      if (operate.current && !current.busy && !current.dirty && !current.active && !current.pendingFile
        && !Object.values(activityRef.current).some(item => item.dirty || item.busy)) props.onOpenPdfImport?.();
    } : undefined} /></>;
}

/** Identity/enterprise changes intentionally clear private drafts and cancel late responses. */
export function TradeDocumentsPanel(props: TradeDocumentsPanelProps) {
  const t = useBusinessText(messages);
  if (!props.permissions.view) return <div className={styles.notice} role="alert">{t("当前账号没有此企业贸易文档的查看权限。")}</div>;
  return <ScopedDocumentsPanel key={`${props.sessionKey}:${props.enterprise.id}`} {...props} />;
}
