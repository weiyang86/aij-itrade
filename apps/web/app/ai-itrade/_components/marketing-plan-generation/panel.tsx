"use client";

import { useBusinessText } from "../business-locale/context";
import { messages } from "./messages";

import { useEffect, useState, useSyncExternalStore } from "react";
import { MarketingGenerationView } from "../marketing-workbench/marketing-generation-panel";
import type { MarketingGenerationController, MarketingGenerationState } from "../marketing-workbench/marketing-generation-state";
import type { SavedMarketingTask } from "../marketing-workbench/marketing-tasks-api";
import base from "../marketing-workbench/marketing-workbench.module.css";
import { createPlanGenerationComposition } from "./composition";
import { savedPlanSelectionBlockReason, validateSavedPlanSelection } from "./model";
import type { MarketingPlanGenerationPanelProps, PlanGenerationDetail } from "./types";
import styles from "./panel.module.css";
import { useMarketingGenerationRefresh } from "../marketing-workbench/marketing-generation-refresh";
import { MarketingFlowHeading } from "../marketing-experience/flow-heading";
import { currentSavedMarketingResult } from "./result-progress";

type ReadyProps = MarketingPlanGenerationPanelProps & { task: SavedMarketingTask };
export function MarketingPlanGenerationView({ props, state, controller, automaticPaused = false }: {
  props: ReadyProps; state: MarketingGenerationState; controller: MarketingGenerationController; automaticPaused?: boolean;
}) {
  const t = useBusinessText(messages);
  let selection = null;
  try { selection = validateSavedPlanSelection(props.selection, props.task); } catch { /* Saved selection is optional for authorized history. */ }
  const binding = (state.detail as PlanGenerationDetail | null)?.planBinding;
  const blocked = props.sourceDirty || props.sourceBusy || props.planDirty || props.planBusy;
  const hasSavedOutput = state.detail?.generation.status === "succeeded" && state.detail.versions.some(version => version.revision === state.selectedRevision);
  const generationBlockReason = props.readOnly || !props.enterprise.canEdit ? "当前为只读模式，可查看已授权成果；请由有操作权限的成员生成。"
    : props.executeAllowed === false ? "当前账号没有 AI 生成权限，请联系企业管理员开通。"
      : props.sourceBusy || props.planBusy ? "任务或方案正在处理，请等待当前操作完成后再生成。"
        : props.sourceDirty ? "任务或简报有未保存输入，请回第 2 步确认简报并保存，再选择当前任务版本的方案。"
          : props.planDirty ? "方案有未保存的审阅输入，请回第 2 步保存方案，再选择最新保存版本。"
            : savedPlanSelectionBlockReason(props.selection, props.task) ?? undefined;
  const canReturn = !props.readOnly && props.enterprise.canEdit && props.executeAllowed !== false && !props.sourceBusy && !props.planBusy
    && (props.sourceDirty || props.planDirty || !selection) && !state.pending && !state.pendingSelection && !state.dirty && !state.conflict && !state.detail?.generation.outcomeUncertain;
  return <div className={styles.panel} data-marketing-location="content">
    {!hasSavedOutput && <MarketingFlowHeading number="3.1" title={t("生成并核对营销成果")} description={t("确认下方语言后生成文案，完成后在这里预览海报或落地页。")} />}
    <MarketingGenerationView task={props.task} enterprise={props.enterprise} sourceDirty={!!(props.sourceDirty || props.planDirty)}
      sourceBusy={!!(props.sourceBusy || props.planBusy)} readOnly={props.readOnly} exportAvailable={!!props.api.deliverExport}
      executeAllowed={props.executeAllowed !== false && !!selection && !blocked} readRunAllowed={props.readRunAllowed}
      generationBlockReason={generationBlockReason}
      generationAction={canReturn && props.onReturnToPlan ? { label: props.sourceDirty ? "回第 2 步保存简报" : props.planDirty ? "回第 2 步保存方案" : "回第 2 步选择已保存方案", onClick: props.onReturnToPlan } : undefined}
      state={state} controller={controller} automaticPaused={automaticPaused} output={props.output}
      outputExportAvailable={!!props.api.deliverOutputExport} />
    <details className={`${base.card} ${base.disclosure}`} open={!selection}>
      <summary>{t("文案依据 · {value1}", { value1: selection ? t("方案版本 {part1} · {part2}", { part1: selection.version.revision, part2: props.task.draft.product }) : t("请先选择已保存方案") })}</summary>
    <section aria-label={t("文案依据")}>
      <h2 className={base.cardTitle}>{t("本次文案依据")}</h2>
      <p className={base.navigationHint}>{t("确认方案和资料后生成文案，成果将用于海报或落地页预览。")}</p>
      <dl className={styles.binding}>
        <div><dt>{t("任务")}</dt><dd>{props.task.draft.product}</dd></div>
        <div><dt>{t("任务版本")}</dt><dd>{props.task.revision}</dd></div>
        <div><dt>{t("待生成方案")}</dt><dd>{selection ? t("保存版本 {value1} · {value2}", { value1: selection.version.revision, value2: selection.version.origin === "generated" ? t("AI 生成") : t("人工审阅") }) : t("请在方案步骤选择可用的已保存版本")}</dd></div>
      </dl>
      {selection && <ul className={styles.sources} aria-label={t("待生成方案的精确来源")}>{selection.plan.sources.map(s => <li key={s.sourceId}>
        <strong>{s.title}</strong><span>{t("{value1} · 来源版本 {value2}", { value1: s.kind === "private" ? t("私有知识") : t("共享知识"), value2: s.sourceRevision })}</span></li>)}</ul>}
      {binding && <details className={styles.provenance}><summary>{t("当前文案来源 · 方案版本 {value1} · 任务版本 {value2}", { value1: binding.planRevision, value2: binding.sourceRevision })}</summary>
        <ul className={styles.sources} aria-label={t("当前文案的精确来源")}>{binding.sources.map(s => <li key={s.sourceId}><strong>{s.title}</strong>
          <span>{t("{value1} · 来源版本 {value2}", { value1: s.kind === "private" ? t("私有知识") : t("共享知识"), value2: s.sourceRevision })}</span></li>)}</ul>
      </details>}
    </section></details>
  </div>;
}

function GenerationSession(props: ReadyProps) {
  const [composition] = useState(() => createPlanGenerationComposition({ api: props.api, task: props.task,
    context: props, canOperate: props.enterprise.canEdit && !props.readOnly,
    canExport: props.enterprise.canExport, executeAllowed: props.executeAllowed, readRunAllowed: props.readRunAllowed }));
  useEffect(() => { composition.bindContext(props); }, [composition, props]);
  const controller = composition.controller;
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
  const pausedId = useMarketingGenerationRefresh(controller, { canOperate: props.enterprise.canEdit && !props.readOnly,
    readRunAllowed: props.readRunAllowed !== false, sourceDirty: props.sourceDirty || props.planDirty,
    sourceBusy: !!(props.sourceBusy || props.planBusy), taskRevision: props.task.revision });
  useEffect(() => { void controller.start(); return () => controller.dispose(); }, [controller]);
  useEffect(() => { controller.setModelPermissions(props.executeAllowed !== false, props.readRunAllowed !== false); }, [controller, props.executeAllowed, props.readRunAllowed]);
  const onInteractionChange = props.onInteractionChange;
  const onResultChange = props.onResultChange;
  const resultReady = currentSavedMarketingResult(props, state);
  useEffect(() => { onResultChange?.(resultReady); }, [onResultChange, resultReady]);
  useEffect(() => () => { onResultChange?.(undefined); }, [onResultChange]);
  useEffect(() => { onInteractionChange?.({ dirty: state.dirty, pending: !!state.pending }); }, [onInteractionChange, state.dirty, state.pending]);
  useEffect(() => () => { onInteractionChange?.({ dirty: false, pending: false }); }, [onInteractionChange]);
  return <MarketingPlanGenerationView props={props} state={state} controller={controller} automaticPaused={pausedId === state.detail?.generation.id} />;
}

/** Root owns selection/navigation and original session fence; enterprise/identity/task changes dispose old work. */
export function MarketingPlanGenerationPanel(props: MarketingPlanGenerationPanelProps) {
  const t = useBusinessText(messages);
  if (!props.sessionKey || !props.task || props.task.enterpriseId !== props.enterprise.id) return <section className={base.card} aria-label={t("保存方案文案生成")}>
    <h2 className={base.cardTitle}>{t("从保存方案生成文案")}</h2><p>{t("请先保存并选择一条已保存的营销任务。")}</p></section>;
  const key = JSON.stringify([props.sessionKey, props.enterprise.id, props.task.id, props.task.revision,
    props.enterprise.canEdit, props.enterprise.canExport, !!props.readOnly, props.selection?.plan.planId, props.selection?.version.revision]);
  return <GenerationSession key={key} {...props} task={props.task} />;
}
