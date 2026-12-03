"use client";

import { AiProgress } from "../ai-progress/ai-progress";

import { useEffect, useState, useSyncExternalStore } from "react";
import type { MarketingGenerationApi, MarketingResultExport } from "./marketing-generation-api";
import { createMarketingGenerationController, type MarketingGenerationController, type MarketingGenerationState } from "./marketing-generation-state";
import type { SavedMarketingTask } from "./marketing-tasks-api";
import type { MarketingTasksEnterprise } from "./marketing-tasks-panel";
import styles from "./marketing-workbench.module.css";
import { MarketingResultCompare } from "../marketing-result-compare";

export type MarketingGenerationIntegration = { api: MarketingGenerationApi; onExport?: (value: MarketingResultExport) => void | Promise<void>;
  executeAllowed?: boolean; readRunAllowed?: boolean };
export type MarketingGenerationPanelProps = MarketingGenerationIntegration & {
  sessionKey: string; enterprise: MarketingTasksEnterprise; task: SavedMarketingTask | null;
  sourceDirty: boolean; sourceBusy?: boolean; readOnly?: boolean;
  onInteractionChange?: (state: Readonly<{ dirty: boolean; pending: boolean }>) => void;
};
type ViewProps = {
  task: SavedMarketingTask; enterprise: MarketingTasksEnterprise; sourceDirty: boolean; sourceBusy?: boolean; readOnly?: boolean;
  exportAvailable: boolean; state: MarketingGenerationState; controller: MarketingGenerationController;
  executeAllowed?: boolean; readRunAllowed?: boolean;
};
export const marketingGenerationStatus = { queued: "等待执行", running: "正在生成", succeeded: "生成完成", failed: "生成失败" } as const;

/** Pure view uses native controls; text content is always rendered escaped. */
export function MarketingGenerationView({ task, enterprise, sourceDirty, sourceBusy, readOnly, exportAvailable, state, controller,
  executeAllowed = true, readRunAllowed = true }: ViewProps) {
  const busy = !!state.pending, blocked = busy || !!state.pendingSelection;
  const row = state.detail?.generation;
  const canOperate = enterprise.canEdit && !readOnly;
  const active = row?.status === "queued" || row?.status === "running";
  const canEdit = canOperate && row?.requestedByCurrentMember && row.sourceIsCurrent && row.status === "succeeded"
    && state.selectedRevision === row.resultRevision && !state.conflict;
  const selected = state.detail?.versions.find(v => v.revision === state.selectedRevision);
  const items = state.page.items.filter(v => v.enterpriseId === enterprise.id && v.recordId === task.id);
  return <section className={styles.card} aria-label="AI 营销文案与结果版本" aria-busy={busy}>
    {(busy || row?.status === "queued" || row?.status === "running") && <AiProgress phase={row?.status === "running" ? "generating" : row?.status === "queued" ? "queued" : state.pending === "save" ? "saving" : state.pending === "generate" ? "preparing" : "retrieving"} />}
    <div className={styles.taskToolbar}><div><h2 className={styles.cardTitle}>AI 营销文案</h2>
      <p className={styles.navigationHint}>基于已保存的任务版本 {task.revision} · {task.draft.product}</p></div>
      <button type="button" className={styles.secondary} disabled={blocked} onClick={() => void controller.refreshList()}>刷新生成历史</button>
    </div>
    <div className={styles.form}>
      <label className={styles.field}>生成语言<select value={state.language} disabled={blocked || !canOperate || state.uncertainRequest || active}
        onChange={event => controller.language(event.currentTarget.value)}>{task.draft.languages.map(value => <option key={value}>{value}</option>)}</select></label>
      <div className={styles.actions}><button type="button" className={styles.primary}
        disabled={blocked || !canOperate || !executeAllowed || sourceDirty || sourceBusy || state.dirty || state.conflict || (active && !state.uncertainRequest)}
        onClick={() => void controller.generate()}>{state.pending === "generate" ? "正在提交…" : state.uncertainRequest ? "用原请求重试" : row?.outcomeUncertain ? "确认新调用（可能重复计费）" : row?.status === "failed" ? "重新生成文案" : row ? "新生成一份文案" : "生成营销文案"}</button></div>
    </div>
    <p className={styles.navigationHint}>每次新生成会创建独立请求；执行状态不明时沿用原请求重试。刷新页面或重新登录后，可从历史记录恢复。</p>
    {sourceDirty && <p className={styles.notice} role="status">任务有未保存输入，请先保存任务，再使用新保存版本生成文案。</p>}
    {sourceBusy && <p className={styles.notice} role="status">正在处理源任务，请稍候再生成或保存文案。</p>}
    {!canOperate && <p className={styles.notice}>当前为只读模式，可查看已授权记录；导出仍需独立导出权限。</p>}
    {!executeAllowed && <p className={styles.notice}>当前条件不允许发起新生成，请核对模型执行权限与保存方案选择；已保存文案仍按业务权限查看和审阅。</p>}
    {!readRunAllowed && active && <p className={styles.notice}>当前没有底座模型运行读取权限，不能刷新执行状态；原请求记录保持不变。</p>}
    {busy && <p className={styles.notice} role="status">{state.pending === "save" ? "正在保存审阅结果…" : state.pending === "export"
      ? "正在校验导出权限并读取选定结果版本…" : "正在读取或更新已保存的生成记录…"}</p>}
    {state.error && <p className={styles.taskError} role="alert">{state.error}</p>}
    {state.notice && <p className={styles.notice} role="status">{state.notice}</p>}
    {state.pendingSelection && <div className={styles.notice} role="alert"><p>审阅内容尚未保存。请先留存；继续载入会替换当前审阅输入。</p>
      <div className={styles.actions}><button type="button" className={styles.secondary} onClick={() => controller.cancelSelection()}>保留当前输入</button>
        <button type="button" className={styles.secondary} onClick={() => void controller.confirmSelection()}>继续载入已保存的结果</button></div></div>}
    <div className={styles.resultLayout}>
      <details className={styles.disclosure}>
        <summary>生成历史 · 共 {state.page.total} 条{row ? ` · 当前结果版本 ${row.resultRevision}` : ""}</summary>
      <aside className={styles.main} aria-label="生成请求历史">
        <h3 className={styles.cardTitle}>生成历史</h3>
        {state.listStatus === "loading" && <p role="status">正在读取已保存的生成历史…</p>}
        {state.listStatus === "error" && <button type="button" className={styles.secondary} disabled={blocked} onClick={() => void controller.refreshList()}>重试读取历史</button>}
        {!items.length && state.listStatus === "ready" && <p className={styles.muted}>暂无生成记录。保存任务后，可选择一种已保存语言生成文案。</p>}
        <ol className={styles.versions}>{items.map(value => <li key={value.id}><button type="button" disabled={blocked}
          aria-pressed={row?.id === value.id} onClick={() => void controller.choose(value.id)}>
          <strong>{value.language} · {value.outcomeUncertain ? "结果不确定" : marketingGenerationStatus[value.status]}</strong><span>源任务版本 {value.sourceRevision} · 结果版本 {value.resultRevision}</span>
          <small>{value.createdAt}{!value.sourceIsCurrent && " · 历史源版本"}</small></button></li>)}</ol>
        <div className={styles.actions}><button type="button" className={styles.secondary} disabled={blocked || state.page.page <= 1}
          onClick={() => void controller.refreshList(state.page.page - 1)}>上一页</button><span>第 {state.page.page} 页 · 共 {state.page.total} 条</span>
          <button type="button" className={styles.secondary} disabled={blocked || state.page.page * state.page.pageSize >= state.page.total}
            onClick={() => void controller.refreshList(state.page.page + 1)}>下一页</button></div>
      </aside></details>
      <div className={styles.main}>
        {row ? <>
          <div className={styles.taskToolbar}><h3 className={styles.cardTitle}>{row.outcomeUncertain ? "结果不确定" : marketingGenerationStatus[row.status]} · {row.language}</h3>
            <button type="button" className={styles.secondary} disabled={blocked} onClick={() => void controller.reloadDetail()}>重新载入此记录</button></div>
          <p className={styles.navigationHint}>源任务版本 {row.sourceRevision} · 结果版本 {row.resultRevision}</p>
          <details className={styles.snapshot}><summary>生成请求与模型记录</summary><dl className={styles.summary}>
            <div><dt>生成请求</dt><dd>{row.id}</dd></div><div><dt>Prompt 版本</dt><dd>{row.promptVersion}</dd></div>
          </dl></details>
          {!row.sourceIsCurrent && <p className={styles.notice}>此结果属于历史源版本 {row.sourceRevision}。仍可查看和授权导出；请载入并保存当前任务后重新生成。</p>}
          {active && <div className={styles.notice} role="status"><p>请求已持久化。刷新状态将读取本次请求关联的执行记录。</p>
            <button type="button" className={styles.secondary} disabled={blocked || sourceBusy || !canOperate || !readRunAllowed || !row.requestedByCurrentMember || !row.sourceIsCurrent || state.conflict}
              onClick={() => void controller.refresh()}>刷新生成状态</button></div>}
          {row.outcomeUncertain ? <p className={styles.taskError} role="alert">原模型结果不确定，费用可能已经发生，未创建结果版本。原请求和调用记录已保留；请核查后再确认新调用，可能再次计费。</p>
            : row.status === "failed" && <p className={styles.taskError} role="alert">模型执行失败，未创建结果版本。重新生成将发起一次新调用并可能产生费用，原调用记录仍由模型服务保留。</p>}
          {state.detail!.versions.length > 0 && <>
            <label className={styles.field}>查看结果版本<select value={state.selectedRevision ?? ""} disabled={blocked || state.dirty}
              onChange={event => controller.selectRevision(Number(event.currentTarget.value))}>{state.detail!.versions.map(v =>
                <option key={v.revision} value={v.revision}>结果版本 {v.revision} · {v.origin === "generated" ? "AI 生成" : "审阅编辑"} · {v.createdAt}</option>)}</select></label>
            <label className={styles.field}>审阅文案<textarea className={styles.generationEditor} rows={14} maxLength={20000}
              value={state.editor} readOnly={!canEdit} disabled={busy || sourceBusy} aria-describedby={`result-help-${task.id}`}
              onChange={event => controller.edit(event.currentTarget.value)} /></label>
            <p id={`result-help-${task.id}`} className={styles.navigationHint}>{canEdit ? "编辑后保存为新结果版本；已有版本保持不变。" : "当前版本只读；仅请求者可编辑当前源的最新结果。"}
              {state.dirty && " 当前审阅输入尚未保存；切换任务、刷新或重登前请先保存或留存。"}</p>
            <div className={styles.actions}><button type="button" className={styles.primary} disabled={blocked || sourceBusy || !canEdit || !state.dirty || !state.editor.trim()}
              onClick={() => void controller.save()}>{state.pending === "save" ? "正在保存…" : "保存审阅为新版本"}</button>
              <button type="button" className={styles.secondary} disabled={blocked || !enterprise.canExport || !exportAvailable || !selected}
                onClick={() => void controller.exportSelected()}>导出选定结果版本 JSON</button></div>
            <p className={styles.navigationHint}>导出仅包含选定的已保存结果版本，未保存输入不包含在内。{!enterprise.canExport && " 当前账号无导出权限。"}</p>
            {selected && <details className={styles.snapshot}><summary>选定版本来源</summary><dl className={styles.summary}>
              {[["结果版本", String(selected.revision)], ["模型执行", selected.runId], ["Prompt 版本", selected.promptVersion], ["保存成员", selected.actorMemberId], ["保存时间", selected.createdAt]].map(([label, value]) =>
                <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl></details>}
          </>}
        </> : <p className={styles.empty}>选择生成历史查看状态、文案与不可变结果版本。</p>}
      </div>
    </div>
  </section>;
}

function GenerationSession(props: MarketingGenerationPanelProps & { task: SavedMarketingTask }) {
  const [controller] = useState(() => createMarketingGenerationController({ api: props.api, task: props.task,
    canOperate: props.enterprise.canEdit && !props.readOnly, canExport: props.enterprise.canExport, onExport: props.onExport,
    executeAllowed: props.executeAllowed, readRunAllowed: props.readRunAllowed }));
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
  useEffect(() => { void controller.start(); return () => controller.dispose(); }, [controller]);
  useEffect(() => { controller.setModelPermissions(props.executeAllowed !== false, props.readRunAllowed !== false); }, [controller, props.executeAllowed, props.readRunAllowed]);
  const onInteractionChange = props.onInteractionChange;
  useEffect(() => { onInteractionChange?.({ dirty: state.dirty, pending: !!state.pending }); }, [onInteractionChange, state.dirty, state.pending]);
  useEffect(() => () => { onInteractionChange?.({ dirty: false, pending: false }); }, [onInteractionChange]);
  return <>
    <MarketingGenerationView {...props} task={props.task} exportAvailable={!!props.onExport} controller={controller} state={state} />
    <MarketingResultCompare api={props.api} sessionKey={props.sessionKey}
      enterprise={{ ...props.enterprise, canEdit: props.enterprise.canEdit && !props.readOnly }} taskId={props.task.id}
      generationId={state.detail?.generation.id ?? null} currentSourceRevision={props.task.revision}
      sourceDirty={props.sourceDirty || state.dirty} sourceBusy={props.sourceBusy || !!state.pending} onExport={props.onExport} />
  </>;
}

/** Identity/enterprise/source revision changes unmount the prior async interaction owner. */
export function MarketingGenerationPanel(props: MarketingGenerationPanelProps) {
  if (!props.sessionKey || !props.task || props.task.enterpriseId !== props.enterprise.id) return <section className={styles.card} aria-label="AI 营销文案与结果版本">
    <h2 className={styles.cardTitle}>AI 营销文案</h2><p className={styles.muted}>请先保存或选择一条已保存的营销任务。</p></section>;
  const key = JSON.stringify([props.sessionKey, props.enterprise.id, props.task.id, props.task.revision, props.enterprise.canEdit, props.enterprise.canExport, !!props.readOnly]);
  return <GenerationSession key={key} {...props} task={props.task} />;
}
