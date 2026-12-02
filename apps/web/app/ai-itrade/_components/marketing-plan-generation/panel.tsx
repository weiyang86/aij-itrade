"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { MarketingGenerationView } from "../marketing-workbench/marketing-generation-panel";
import type { MarketingGenerationController, MarketingGenerationState } from "../marketing-workbench/marketing-generation-state";
import type { SavedMarketingTask } from "../marketing-workbench/marketing-tasks-api";
import base from "../marketing-workbench/marketing-workbench.module.css";
import { createPlanGenerationComposition } from "./composition";
import { validateSavedPlanSelection } from "./model";
import type { MarketingPlanGenerationPanelProps, PlanGenerationDetail } from "./types";
import styles from "./panel.module.css";

type ReadyProps = MarketingPlanGenerationPanelProps & { task: SavedMarketingTask };
export function MarketingPlanGenerationView({ props, state, controller }: {
  props: ReadyProps; state: MarketingGenerationState; controller: MarketingGenerationController;
}) {
  let selection = null;
  try { selection = validateSavedPlanSelection(props.selection, props.task); } catch { /* Saved selection is optional for authorized history. */ }
  const binding = (state.detail as PlanGenerationDetail | null)?.planBinding;
  const blocked = props.sourceDirty || props.sourceBusy || props.planDirty || props.planBusy;
  return <div className={styles.panel}>
    <section className={base.card} aria-label="保存方案与文案来源绑定">
      <h2 className={base.cardTitle}>从保存方案生成文案</h2>
      <p className={base.navigationHint}>选择服务器方案版本后，使用已保存任务和该方案生成文案。审阅后保存为新的结果版本。</p>
      <dl className={styles.binding}>
        <div><dt>任务</dt><dd>{props.task.draft.product}</dd></div>
        <div><dt>任务版本</dt><dd>{props.task.revision}</dd></div>
        <div><dt>待生成方案</dt><dd>{selection ? `保存版本 ${selection.version.revision} · ${selection.version.origin === "generated" ? "AI 生成" : "人工审阅"}` : "请在方案步骤选择可用的服务器保存版本"}</dd></div>
      </dl>
      {selection && <ul className={styles.sources} aria-label="待生成方案的精确来源">{selection.plan.sources.map(s => <li key={s.sourceId}>
        <strong>{s.title}</strong><span>{s.kind === "private" ? "私有知识" : "共享知识"} · 来源版本 {s.sourceRevision}</span></li>)}</ul>}
      {selection && <details className={styles.provenance}><summary>待生成方案的任务与来源编号</summary>
        <p className={base.navigationHint}>任务 {props.task.id} · 方案 {selection.plan.planId} · 保存版本 {selection.version.revision}</p>
        <ul className={styles.sources}>{selection.plan.sources.map(s => <li key={s.sourceId}><strong>{s.title} · 来源版本 {s.sourceRevision}</strong>
          <span>资料 {s.documentId}{s.publicationId && ` · 发布 ${s.publicationId}`}</span></li>)}</ul>
      </details>}
      {props.planDirty && <p className={base.notice} role="status">方案有未保存的审阅输入，请先保存并选择服务器版本，再生成文案。</p>}
      {props.planBusy && <p className={base.notice} role="status">正在处理方案，请稍候。</p>}
      {binding && <details className={styles.provenance}><summary>当前文案的不可变来源绑定 · 方案版本 {binding.planRevision}</summary>
        <dl className={styles.binding}>
          {[["生成记录", binding.generationId], ["源任务", `${binding.recordId} · 版本 ${binding.sourceRevision}`],
            ["源方案", `${binding.planId} · 保存版本 ${binding.planRevision}`], ["绑定时间", binding.boundAt],
            ["方案版本摘要", binding.planVersionDigest], ["请求摘要", binding.requestDigest]].map(([label, value]) =>
            <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
        </dl>
        <ul className={styles.sources} aria-label="当前文案的精确来源">{binding.sources.map(s => <li key={s.sourceId}><strong>{s.title}</strong>
          <span>{s.kind === "private" ? "私有知识" : "共享知识"} · {s.documentId} · 来源版本 {s.sourceRevision}</span>
          {s.publicationId && <span>发布 {s.publicationId}</span>}</li>)}</ul>
        <p className={base.navigationHint}>下方原文案历史、版本选择和导出均归属于此生成记录。载入历史不会创建新版本。</p>
      </details>}
    </section>
    <MarketingGenerationView task={props.task} enterprise={props.enterprise} sourceDirty={!!(props.sourceDirty || props.planDirty)}
      sourceBusy={!!(props.sourceBusy || props.planBusy)} readOnly={props.readOnly} exportAvailable={!!props.api.deliverExport}
      executeAllowed={props.executeAllowed !== false && !!selection && !blocked} readRunAllowed={props.readRunAllowed}
      state={state} controller={controller} />
  </div>;
}

function GenerationSession(props: ReadyProps) {
  const [composition] = useState(() => createPlanGenerationComposition({ api: props.api, task: props.task,
    context: props, canOperate: props.enterprise.canEdit && !props.readOnly,
    canExport: props.enterprise.canExport, executeAllowed: props.executeAllowed, readRunAllowed: props.readRunAllowed }));
  useEffect(() => { composition.bindContext(props); }, [composition, props]);
  const controller = composition.controller;
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
  useEffect(() => { void controller.start(); return () => controller.dispose(); }, [controller]);
  useEffect(() => { controller.setModelPermissions(props.executeAllowed !== false, props.readRunAllowed !== false); }, [controller, props.executeAllowed, props.readRunAllowed]);
  const onInteractionChange = props.onInteractionChange;
  useEffect(() => { onInteractionChange?.({ dirty: state.dirty, pending: !!state.pending }); }, [onInteractionChange, state.dirty, state.pending]);
  useEffect(() => () => { onInteractionChange?.({ dirty: false, pending: false }); }, [onInteractionChange]);
  return <MarketingPlanGenerationView props={props} state={state} controller={controller} />;
}

/** Root owns selection/navigation and original session fence; enterprise/identity/task changes dispose old work. */
export function MarketingPlanGenerationPanel(props: MarketingPlanGenerationPanelProps) {
  if (!props.sessionKey || !props.task || props.task.enterpriseId !== props.enterprise.id) return <section className={base.card} aria-label="保存方案文案生成">
    <h2 className={base.cardTitle}>从保存方案生成文案</h2><p>请先保存并选择一条服务器营销任务。</p></section>;
  const key = JSON.stringify([props.sessionKey, props.enterprise.id, props.task.id, props.task.revision,
    props.enterprise.canEdit, props.enterprise.canExport, !!props.readOnly, props.selection?.plan.planId, props.selection?.version.revision]);
  return <GenerationSession key={key} {...props} task={props.task} />;
}
