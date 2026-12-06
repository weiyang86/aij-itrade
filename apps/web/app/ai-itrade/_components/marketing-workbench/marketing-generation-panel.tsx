"use client";

import { useBusinessText } from "../business-locale/context";
import { messages, uiStatus } from "./messages";

import { AiProgress } from "../ai-progress/ai-progress";

import { useEffect, useState, useSyncExternalStore } from "react";
import type { MarketingGenerationApi, MarketingResultExport } from "./marketing-generation-api";
import { createMarketingGenerationController, type MarketingGenerationController, type MarketingGenerationState } from "./marketing-generation-state";
import type { SavedMarketingTask } from "./marketing-tasks-api";
import type { MarketingTasksEnterprise } from "./marketing-tasks-panel";
import styles from "./marketing-workbench.module.css";
import { MarketingResultCompare } from "../marketing-result-compare";
import { useMarketingGenerationRefresh } from "./marketing-generation-refresh";
import { marketingTime } from "./marketing-display";
import { MarketingOutputPreview } from "../marketing-output/preview";
import type { MarketingOutputIntegration, MarketingOutputRepresentation } from "../marketing-output/render";

export type MarketingGenerationIntegration = { api: MarketingGenerationApi; onExport?: (value: MarketingResultExport) => void | Promise<void>;
  onOutputExport?: (value: MarketingResultExport, representation: MarketingOutputRepresentation) => void | Promise<void>;
  output?: MarketingOutputIntegration;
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
  automaticPaused?: boolean;
  /** Exact composition precondition; executeAllowed continues to gate the action. */
  generationBlockReason?: string;
  generationAction?: Readonly<{ label: string; onClick: () => void }>;
  outputExportAvailable?: boolean; output?: MarketingOutputIntegration;
};
export const marketingGenerationStatus = { queued: "等待执行", running: "正在生成", succeeded: "生成完成", failed: "生成失败" } as const;

/** Pure view uses native controls; text content is always rendered escaped. */
export function MarketingGenerationView({ task, enterprise, sourceDirty, sourceBusy, readOnly, exportAvailable, state, controller,
  executeAllowed = true, readRunAllowed = true, automaticPaused = false, outputExportAvailable = false, output, generationBlockReason, generationAction }: ViewProps) {
  const t = useBusinessText(messages);
  const busy = !!state.pending, blocked = busy || !!state.pendingSelection;
  const row = state.detail?.generation;
  const canOperate = enterprise.canEdit && !readOnly;
  const active = row?.status === "queued" || row?.status === "running";
  const canCheck = canOperate && readRunAllowed && row?.requestedByCurrentMember && row.sourceIsCurrent && !sourceDirty && !sourceBusy;
  const canEdit = canOperate && row?.requestedByCurrentMember && row.sourceIsCurrent && row.status === "succeeded"
    && state.selectedRevision === row.resultRevision && !state.conflict && !sourceDirty && !sourceBusy;
  const selected = state.detail?.versions.find(v => v.revision === state.selectedRevision);
  const items = state.page.items.filter(v => v.enterpriseId === enterprise.id && v.recordId === task.id);
  const entryReason = row?.outcomeUncertain ? "本次结果尚未确认，可能已产生费用。请联系管理员核查原请求，不要重复生成。"
    : state.pendingSelection ? "请先保留当前输入，或确认载入所选的已保存结果。"
      : generationBlockReason || (!canOperate ? "当前为只读模式，可查看已授权文案；请由有操作权限的成员生成。"
        : !executeAllowed ? "当前账号没有 AI 生成权限，请联系企业管理员开通。"
          : sourceBusy || busy ? "正在读取或保存，请等待当前操作完成后再生成。"
            : sourceDirty ? "任务有未保存输入，请先保存任务，再使用新保存版本生成文案。"
              : state.conflict ? "任务或结果版本已变化，请先留存输入并重新载入核对。"
                : state.dirty ? "文案有未保存修改，请在编辑区保存或放弃修改后再生成。"
                  : active && !state.uncertainRequest ? "本次文案正在等待执行或生成，请等待结果；不要重复提交。" : "");
  return <section className={styles.card} aria-label={t("AI 营销文案与结果版本")} aria-busy={busy}>
    {(busy || active && canCheck && !row?.outcomeUncertain && !automaticPaused && !state.error) && <AiProgress phase={row?.status === "running" ? "generating" : row?.status === "queued" ? "queued" : state.pending === "save" ? "saving" : state.pending === "generate" ? "preparing" : "retrieving"} />}
    {row && !row.sourceIsCurrent && !(row.status === "succeeded" && selected) && <p className={styles.notice} role="status">{t("当前查看的是历史源版本 {value1} 的保存成果，请重新载入当前任务后核对；历史原文仍可授权导出。", { value1: row.sourceRevision })}</p>}
    {!readRunAllowed && active && <p className={styles.notice}>{t("当前账号无法查看生成进度，请联系企业管理员确认授权。原记录已保留。")}</p>}
    {busy && <p className={styles.notice} role="status">{state.pending === "save" ? t("正在保存审阅结果…") : state.pending === "export"
      ? t("正在校验导出权限并读取选定结果版本…") : t("正在读取或更新已保存的生成记录…")}</p>}
    {state.error && <p className={styles.taskError} role="alert">{t(state.error)}</p>}
    {state.notice && <p className={styles.notice} role="status">{uiStatus(t, state.notice)}</p>}
    {state.pendingSelection && <div className={styles.notice} role="alert"><p>{t("审阅内容尚未保存。请先留存；继续载入会替换当前审阅输入。")}</p>
      <div className={styles.actions}><button type="button" className={styles.secondary} onClick={() => controller.cancelSelection()}>{t("保留当前输入")}</button>
        <button type="button" className={styles.secondary} onClick={() => void controller.confirmSelection()}>{t("继续载入已保存的结果")}</button></div></div>}
    {(state.dirty || state.conflict) && <p className={styles.notice} role="status">{state.conflict ? t("任务或结果版本已变化，请重新载入核对。") : t("文案有未保存修改；成果画面仍使用已保存版本，请展开编辑区保存或放弃修改。")}</p>}
    {row?.outcomeUncertain && <p className={styles.taskError} role="alert">{t("本次结果待核查，可能已产生费用。原记录已保留，请联系管理员；系统不会自动重新生成。")}</p>}
    {row?.status === "succeeded" && selected && <MarketingOutputPreview task={task} generation={row} version={selected}
      blocked={blocked || !!sourceBusy || sourceDirty || state.conflict || !!row.outcomeUncertain} dirty={state.dirty} downloadAvailable={enterprise.canExport && outputExportAvailable}
      output={output ? { ...output, canPublish: output.canPublish && canOperate } : undefined} onDownload={representation => void controller.exportSelected(representation)} />}
    <details className={styles.disclosure} open={!selected || !!row && (!row.sourceIsCurrent || row.sourceRevision !== task.revision)}><summary>{t("生成设置与历史刷新")}</summary>
    <div className={styles.taskToolbar}><div><h2 className={styles.cardTitle}>{t("AI 营销文案")}</h2>
      <p className={styles.navigationHint}>{t("基于已保存的任务版本 {value1} · {value2}", { value1: task.revision, value2: task.draft.product })}</p></div>
      <button type="button" className={styles.secondary} disabled={blocked} onClick={() => void controller.refreshList()}>{t("刷新生成历史")}</button>
    </div>
    {entryReason && <div className={styles.generationGuidance} role="status"><p>{t(entryReason)}</p>
      {generationAction && <button type="button" className={styles.secondary} onClick={generationAction.onClick}>{t(generationAction.label)}</button>}</div>}
    <div className={styles.form}>
      <label className={styles.field}>{t("生成语言")}<select value={state.language} disabled={blocked || !canOperate || state.uncertainRequest || active || row?.outcomeUncertain}
        onChange={event => controller.language(event.currentTarget.value)}>{task.draft.languages.map(value => <option key={value} value={value}>{t(value)}</option>)}</select></label>
      <div className={styles.actions}><button type="button" className={row?.status === "succeeded" || active || row?.outcomeUncertain ? styles.secondary : styles.primary}
        disabled={blocked || !canOperate || !executeAllowed || !!generationBlockReason || sourceDirty || sourceBusy || state.dirty || state.conflict || !!row?.outcomeUncertain || (active && !state.uncertainRequest)}
        title={t(entryReason ?? "") || t("明确生成文案，可能产生费用")}
        onClick={() => void controller.generate()}>{state.pending === "generate" ? t("正在提交…") : state.uncertainRequest ? t("用原请求重试") : row?.outcomeUncertain ? t("等待核查本次结果") : row?.status === "failed" ? t("重新生成文案") : row ? t("新生成一份文案") : t("生成营销文案")}</button></div>
    </div>
    <p className={styles.navigationHint}>{row?.outcomeUncertain ? t("本次结果待核查，历史记录已保留。请联系管理员后继续。") : row?.status === "succeeded" ? t("成果使用已保存文案。下载海报或页面，也可以展开编辑，保存后再发布。") : row?.status === "failed" ? t("检查任务与资料后，可重新生成。新生成可能产生费用。") : t("确认生成可能产生费用。等待期间会自动查看本次结果，历史记录随时可找回。")}</p>
    </details>
    <details className={styles.disclosure} open={!selected}><summary>{selected ? t("编辑文案与版本记录") : t("生成记录与文案")}</summary>
    <div className={styles.resultLayout}>
      <details className={styles.disclosure}>
        <summary>{t("生成历史 · 共 {value1} 条{value2}", { value1: state.page.total, value2: row?.resultRevision ? t(" · 当前结果版本 {part1}", { part1: row.resultRevision }) : "" })}</summary>
      <aside className={styles.main} aria-label={t("生成请求历史")}>
        <h3 className={styles.cardTitle}>{t("生成历史")}</h3>
        {state.listStatus === "loading" && <p role="status">{t("正在读取已保存的生成历史…")}</p>}
        {state.listStatus === "error" && <button type="button" className={styles.secondary} disabled={blocked} onClick={() => void controller.refreshList()}>{t("重试读取历史")}</button>}
        {!items.length && state.listStatus === "ready" && <p className={styles.muted}>{t("暂无生成记录。保存任务后，可选择一种已保存语言生成文案。")}</p>}
        <ol className={styles.versions}>{items.map(value => <li key={value.id}><button type="button" disabled={blocked}
          aria-pressed={row?.id === value.id} onClick={() => void controller.choose(value.id)}>
          <strong>{t(value.language)} · {value.outcomeUncertain ? t("结果不确定") : t(marketingGenerationStatus[value.status])}</strong><span>{t("任务版本 {value1}{value2}", { value1: value.sourceRevision, value2: value.resultRevision ? t(" · 文案版本 {part1}", { part1: value.resultRevision }) : t(" · 尚无可用文案") })}</span>
          <small>{marketingTime(value.createdAt)}{!value.sourceIsCurrent && t(" · 历史源版本")}</small></button></li>)}</ol>
        <div className={styles.actions}><button type="button" className={styles.secondary} disabled={blocked || state.page.page <= 1}
          onClick={() => void controller.refreshList(state.page.page - 1)}>{t("上一页")}</button><span>{t("第 {value1} 页 · 共 {value2} 条", { value1: state.page.page, value2: state.page.total })}</span>
          <button type="button" className={styles.secondary} disabled={blocked || state.page.page * state.page.pageSize >= state.page.total}
            onClick={() => void controller.refreshList(state.page.page + 1)}>{t("下一页")}</button></div>
      </aside></details>
      <div className={styles.main}>
        {row ? <>
          <div className={styles.taskToolbar}><h3 className={styles.cardTitle}>{row.outcomeUncertain ? t("结果不确定") : t(marketingGenerationStatus[row.status])} · {t(row.language)}</h3>
            <button type="button" className={styles.secondary} disabled={blocked} onClick={() => void controller.reloadDetail()}>{t("重新载入此记录")}</button></div>
          <p className={styles.navigationHint}>{t("任务版本 {value1}{value2}", { value1: row.sourceRevision, value2: row.resultRevision ? t(" · 文案版本 {part1}", { part1: row.resultRevision }) : t(" · 尚无可用文案") })}</p>
          {!row.sourceIsCurrent && <p className={styles.notice}>{t("此结果属于历史源版本 {value1}。仍可查看和授权导出；请重新载入当前任务核对，再明确生成新的成果。", { value1: row.sourceRevision })}</p>}
          {active && !row.outcomeUncertain && <div className={styles.notice} role="status"><p>{automaticPaused ? t("等待较久，自动查看已暂停。可稍后查看本次结果，或联系管理员检查服务。") : state.error ? t("本次进度暂时无法读取，自动查看已暂停。请稍后重试，已有记录会保留。") : !canCheck ? t("本次记录已保留。请由发起人确认当前任务与查看权限后更新进度；你可以稍后重新载入记录。") : !row.runId ? t("本次提交尚未确认，请查看本次结果以恢复原请求。") : t("正在等待本次文案，结果会自动更新。可以离开页面，稍后从历史记录继续。")}</p>
            <button type="button" className={styles.secondary} disabled={blocked || sourceBusy || !canOperate || !readRunAllowed || !row.requestedByCurrentMember || !row.sourceIsCurrent || state.conflict}
              onClick={() => void controller.refresh()}>{t("刷新生成状态")}</button></div>}
          {row.outcomeUncertain ? <p className={styles.taskError} role="alert">{t("本次生成结果尚未确认，可能已产生费用。请联系管理员核查；历史记录已保留，系统不会自动重新生成。")}</p>
            : row.status === "failed" && <p className={styles.taskError} role="alert">{t("本次生成未完成，历史记录已保留。确认任务与资料无误后，可点击“重新生成文案”；新生成可能产生费用。")}</p>}
          {state.detail!.versions.length > 0 && <>
            <label className={styles.field}>{t("查看结果版本")}<select value={state.selectedRevision ?? ""} disabled={blocked || state.dirty}
              onChange={event => controller.selectRevision(Number(event.currentTarget.value))}>{state.detail!.versions.map(v =>
                <option key={v.revision} value={v.revision}>{t("结果版本 {value1} · {value2} · {value3}", { value1: v.revision, value2: v.origin === "generated" ? t("AI 生成") : t("审阅编辑"), value3: marketingTime(v.createdAt) })}</option>)}</select></label>
            <label className={styles.field}>{t("审阅文案")}<textarea className={styles.generationEditor} rows={8} maxLength={20000}
              value={state.editor} readOnly={!canEdit} disabled={busy || sourceBusy} aria-describedby={`result-help-${task.id}`}
              onChange={event => controller.edit(event.currentTarget.value)} /></label>
            <p id={`result-help-${task.id}`} className={styles.navigationHint}>{canEdit ? t("编辑后保存为新结果版本；已有版本保持不变。") : t("当前版本只读；仅请求者可编辑当前源的最新结果。")}
              {state.dirty && t(" 当前审阅输入尚未保存；切换任务、刷新或重登前请先保存或留存。")}</p>
            <div className={styles.actions}><button type="button" className={styles.primary} disabled={blocked || sourceBusy || !canEdit || !state.dirty || !state.editor.trim()}
              onClick={() => void controller.save()}>{state.pending === "save" ? t("正在保存…") : t("保存审阅为新版本")}</button>
              <button type="button" className={styles.secondary} disabled={blocked || !enterprise.canExport || !exportAvailable || !selected}
                onClick={() => void controller.exportSelected()}>{t("导出文案")}</button></div>
            <p className={styles.navigationHint}>{t("导出仅包含选定的已保存结果版本，未保存输入不包含在内。{value1}", { value1: !enterprise.canExport ? t(" 当前账号无导出权限。") : "" })}</p>
            {selected && <details className={styles.snapshot}><summary>{t("选定版本来源")}</summary><dl className={styles.summary}>
              {[["结果版本", String(selected.revision)], ["保存方式", selected.origin === "generated" ? t("AI 生成") : t("人工编辑")], ["保存时间", marketingTime(selected.createdAt)]].map(([label, value]) =>
                <div key={label}><dt>{t(label)}</dt><dd>{value}</dd></div>)}</dl></details>}
          </>}
        </> : <p className={styles.empty}>{t("选择生成历史查看状态、文案与不可变结果版本。")}</p>}
      </div>
    </div>
    </details>
  </section>;
}

function GenerationSession(props: MarketingGenerationPanelProps & { task: SavedMarketingTask }) {
  const t = useBusinessText(messages);
  const [controller] = useState(() => createMarketingGenerationController({ api: props.api, task: props.task,
    canOperate: props.enterprise.canEdit && !props.readOnly, canExport: props.enterprise.canExport, onExport: props.onExport,
    onOutputExport: props.onOutputExport,
    executeAllowed: props.executeAllowed, readRunAllowed: props.readRunAllowed }));
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
  const pausedId = useMarketingGenerationRefresh(controller, { canOperate: props.enterprise.canEdit && !props.readOnly,
    readRunAllowed: props.readRunAllowed !== false, sourceDirty: props.sourceDirty, sourceBusy: !!props.sourceBusy, taskRevision: props.task.revision });
  useEffect(() => { void controller.start(); return () => controller.dispose(); }, [controller]);
  useEffect(() => { controller.setModelPermissions(props.executeAllowed !== false, props.readRunAllowed !== false); }, [controller, props.executeAllowed, props.readRunAllowed]);
  const onInteractionChange = props.onInteractionChange;
  useEffect(() => { onInteractionChange?.({ dirty: state.dirty, pending: !!state.pending }); }, [onInteractionChange, state.dirty, state.pending]);
  useEffect(() => () => { onInteractionChange?.({ dirty: false, pending: false }); }, [onInteractionChange]);
  return <>
    <MarketingGenerationView {...props} task={props.task} exportAvailable={!!props.onExport} outputExportAvailable={!!props.onOutputExport} controller={controller} state={state} automaticPaused={pausedId === state.detail?.generation.id} />
    <details className={styles.disclosure}><summary>{t("比较与恢复历史文案")}</summary><MarketingResultCompare api={props.api} sessionKey={props.sessionKey}
      enterprise={{ ...props.enterprise, canEdit: props.enterprise.canEdit && !props.readOnly }} taskId={props.task.id}
      generationId={state.detail?.generation.id ?? null} currentSourceRevision={props.task.revision}
      sourceDirty={props.sourceDirty || state.dirty} sourceBusy={props.sourceBusy || !!state.pending} onExport={props.onExport} /></details>
  </>;
}

/** Identity/enterprise/source revision changes unmount the prior async interaction owner. */
export function MarketingGenerationPanel(props: MarketingGenerationPanelProps) {
  const t = useBusinessText(messages);
  if (!props.sessionKey || !props.task || props.task.enterpriseId !== props.enterprise.id) return <section className={styles.card} aria-label={t("AI 营销文案与结果版本")}>
    <h2 className={styles.cardTitle}>{t("AI 营销文案")}</h2><p className={styles.muted}>{t("请先保存或选择一条已保存的营销任务。")}</p></section>;
  const key = JSON.stringify([props.sessionKey, props.enterprise.id, props.task.id, props.task.revision, props.enterprise.canEdit, props.enterprise.canExport, !!props.readOnly]);
  return <GenerationSession key={key} {...props} task={props.task} />;
}
