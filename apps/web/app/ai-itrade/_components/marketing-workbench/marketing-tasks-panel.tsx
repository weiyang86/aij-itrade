"use client";

import { useBusinessText } from "../business-locale/context";
import { messages, uiStatus } from "./messages";

import { useCallback, useEffect, useId, useState, useSyncExternalStore, type ReactNode } from "react";
import { Drawer } from "antd";
import { MarketingWorkbench } from "./marketing-workbench";
import type { MarketingEnterprise } from "./types";
import type { MarketingTaskSnapshot, MarketingTasksApi, SavedMarketingTask } from "./marketing-tasks-api";
import { createMarketingTasksController, type MarketingTasksController, type MarketingTasksState } from "./marketing-tasks-state";
import { MarketingGenerationPanel, type MarketingGenerationIntegration } from "./marketing-generation-panel";
import { MarketingPlanPanel, type MarketingPlanApi, type PlanRights } from "../marketing-plan";
import { MarketingPlanGenerationPanel, type MarketingPlanGenerationApi, type SavedPlanSelection } from "../marketing-plan-generation";
import { sameMarketingInput } from "./model";
import styles from "./marketing-workbench.module.css";
import { MarketingConversation } from "../marketing-experience/conversation";
import { MarketingChannelWorkspace, type MarketingChannelIntegration } from "../marketing-experience/channel-workspace";
import { briefReady } from "../marketing-experience/brief";
import type { MarketingOutputIntegration } from "../marketing-output/render";
import { marketingTime } from "./marketing-display";
import { MarketingPlanTabs, selectPlanTab, type MarketingPlanNavigation, type MarketingPlanTab } from "../marketing-experience/plan-tabs";
import { marketingJourney } from "../marketing-experience/journey";
import { MarketingJourneyPanel } from "../marketing-experience/journey-panel";
import { savedPlanSelectionBlockReason, validateSavedPlanSelection } from "../marketing-plan-generation/model";
import { planContentChangedForSavedTask } from "../marketing-plan/eligibility";

export type MarketingTasksEnterprise = MarketingEnterprise & { canExport: boolean };
export type MarketingTasksPanelProps = {
  api: MarketingTasksApi;
  /** Must change with the authenticated member/session; prevents cross-account draft reuse. */
  sessionKey: string;
  enterprise: MarketingTasksEnterprise | null;
  status?: "ready" | "loading" | "error";
  errorMessage?: string;
  onRetry?: () => void;
  readOnly?: boolean;
  initialTaskId?: string | null;
  defaultBusinessLanguage?: string;
  onExport?: (snapshot: MarketingTaskSnapshot) => void | Promise<void>;
  generation?: MarketingGenerationIntegration;
  plan?: { api: MarketingPlanApi | null; rights: PlanRights };
  planGeneration?: { api: MarketingPlanGenerationApi };
  output?: MarketingOutputIntegration;
  channels?: MarketingChannelIntegration;
  /** Render the existing authenticated campaign owner for this exact saved task. */
  renderPublicationStage?: (task: SavedMarketingTask) => ReactNode;
};

type ViewProps = {
  enterprise: MarketingTasksEnterprise; readOnly?: boolean; exportAvailable: boolean;
  state: MarketingTasksState; controller: MarketingTasksController;
  generation?: MarketingGenerationIntegration; sessionKey?: string;
  plan?: MarketingTasksPanelProps["plan"];
  planGeneration?: MarketingTasksPanelProps["planGeneration"];
  output?: MarketingOutputIntegration;
  channels?: MarketingChannelIntegration;
  renderPublicationStage?: MarketingTasksPanelProps["renderPublicationStage"];
  legacyInteraction?: Readonly<{ dirty: boolean; pending: boolean }>;
  onLegacyInteraction?: (state: Readonly<{ dirty: boolean; pending: boolean }>) => void;
  mountedStages?: { plan: boolean; content: boolean; legacy: boolean };
  onOpenLegacy?: () => void;
  planNavigation?: MarketingPlanNavigation;
  tools?: { active: "history" | "copy" | null; open: (tool: "history" | "copy") => void; close: () => void };
  planFlow?: { selection: SavedPlanSelection | null; planDirty: boolean; planBusy: boolean; copyDirty: boolean; copyBusy: boolean;
    resultReady?: boolean; onResultChange?: (ready: boolean | undefined) => void;
    onPlanSelection: NonNullable<import("../marketing-plan/types").MarketingPlanPanelProps["onSelectionChange"]>;
    onCopyInteraction: (state: Readonly<{ dirty: boolean; pending: boolean }>) => void };
};

/** Pure view, kept separate so tests can execute the exact rendered event handlers. */
export function MarketingTasksView({ enterprise, readOnly, exportAvailable, state, controller, generation, sessionKey, plan, planGeneration, planFlow,
  output, channels, legacyInteraction, onLegacyInteraction, mountedStages, onOpenLegacy, tools, planNavigation }: ViewProps) {
  const t = useBusinessText(messages);
  const busy = !!state.pending;
  const sourceBlocked = busy || !!state.pendingSelection;
  const legacyBlocked = !!legacyInteraction?.dirty || !!legacyInteraction?.pending;
  const flowBlocked = sourceBlocked || !!planFlow?.copyDirty || !!planFlow?.copyBusy || !!planFlow?.planDirty || !!planFlow?.planBusy;
  const blocked = flowBlocked || legacyBlocked;
  const canOperate = enterprise.canEdit && !readOnly;
  const task = state.task?.enterpriseId === enterprise.id ? state.task : null;
  const sourceInputDirty = !task || !sameMarketingInput(state.draft, task.draft);
  const items = state.page.items.filter(item => item.enterpriseId === enterprise.id);
  const versions = state.versions.filter(version => version.draft.enterpriseId === enterprise.id);
  const selected = versions.find(version => version.revision === state.selectedRevision);
  const pendingReason = busy ? "正在读取或保存，请等待当前操作完成。" : state.pendingSelection ? "请先确认保留或放弃未保存输入。"
    : legacyInteraction?.pending ? "文案正在处理，请等待完成。" : legacyInteraction?.dirty ? "历史文案有未保存修改，请打开“文案历史”保存或放弃修改。"
      : planFlow?.planBusy ? "方案正在处理，请等待完成。" : planFlow?.planDirty ? "方案有未保存修改，请先保存或放弃修改。"
        : planFlow?.copyBusy ? "方案文案正在处理，请等待完成。" : planFlow?.copyDirty ? "文案有未保存修改，请先保存或放弃修改。" : "";
  const selectionReason = task ? savedPlanSelectionBlockReason(planFlow?.selection ?? null, task) : "请先保存任务。";
  const planAccessReason = !plan?.api ? "方案服务尚未接入，请联系管理员完成装配。"
    : !plan.rights.canView ? "当前账号没有方案查看权限，请联系企业管理员确认授权。" : "";
  const actionReasons = {
    plan: pendingReason || (!task ? "请先保存任务，再选择资料生成方案。" : planAccessReason),
    content: pendingReason || (!task ? "请先保存任务。" : sourceInputDirty ? "任务输入已修改，请先保存任务，再选择与新任务版本一致的方案。"
      : !planGeneration ? "成果服务尚未接入，请联系管理员完成装配；已保存方案可继续查看。"
        : planAccessReason || selectionReason || (!canOperate ? "当前为只读模式，可查看已有成果；生成或保存请由有操作权限的成员完成。"
          : generation?.executeAllowed === false ? "当前账号没有 AI 生成权限，可查看已有成果；生成请联系企业管理员确认授权。" : "")),
    save: pendingReason || (!canOperate ? "当前账号没有任务修改权限。" : ""),
  };
  let currentPlan = false;
  try { if (task && plan?.api && plan.rights.canView) currentPlan = !!validateSavedPlanSelection(planFlow?.selection ?? null, task); } catch { /* Historical plans remain viewable. */ }
  const openStep = (step: 1 | 2 | 3 | 4) => {
    controller.changeStep(step);
    requestAnimationFrame(() => document.querySelector<HTMLElement>("[data-marketing-stage-heading]")?.focus());
  };
  const onOpenPlan = plan?.api && plan.rights.canView && task && !blocked ? () => openStep(2) : undefined;
  const onOpenContent = plan?.api && plan.rights.canView && planGeneration && currentPlan && !sourceInputDirty && !blocked ? () => openStep(3) : undefined;
  const journey = marketingJourney({ step: state.step, tab: planNavigation?.active,
    taskSaved: !!task, sourceDirty: sourceInputDirty, briefReady: briefReady(state.draft), planReady: currentPlan,
    resultReady: planFlow?.resultReady, planDirty: !!planFlow?.planDirty, copyDirty: !!planFlow?.copyDirty,
    pending: sourceBlocked || !!legacyInteraction?.pending || !!planFlow?.planBusy || !!planFlow?.copyBusy, pendingReason,
    readOnly: !canOperate, canOpenPlan: !!onOpenPlan, canOpenContent: !!onOpenContent, canNavigate: !blocked,
    contentReason: actionReasons.content, planReason: actionReasons.plan, selectionReason: actionReasons.content || undefined,
    planContentChanged: planContentChangedForSavedTask(planFlow?.selection?.plan, task) });
  const continueJourney = () => {
    if (journey.disabled) return;
    if (journey.action === "open-content") { onOpenContent?.(); return; }
    if (journey.action === "open-plan") { onOpenPlan?.(); return; }
    if (journey.action === "channels") { if (!blocked) openStep(4); return; }
    if (journey.action === "content" && state.step !== 3) { if (!blocked) openStep(3); return; }
    if (["answers", "brief", "sources", "review"].includes(journey.action)) {
      if (state.step !== 2 && !blocked) openStep(2);
      if (planNavigation) selectPlanTab(planNavigation, journey.action as MarketingPlanTab);
    }
    requestAnimationFrame(() => {
      const target = document.querySelector<HTMLElement>(`[data-marketing-location="${journey.action === "review" && planFlow?.planDirty ? "save-plan" : journey.action}"]`)
        ?? (journey.action === "answers" ? document.querySelector<HTMLElement>("[role=tabpanel]:not([hidden])") : null);
      target?.scrollIntoView({ block: "start" });
      const saveButton = target?.querySelector<HTMLButtonElement>("button");
      const control = journey.action === "review" && planFlow?.planDirty ? saveButton && !saveButton.disabled ? saveButton : target
        : target?.querySelector<HTMLElement>("button:not(:disabled), input:not(:disabled), textarea:not(:disabled)") ?? target;
      control?.focus({ preventScroll: true });
    });
  };
  return <section className={styles.workbench} aria-label={t("营销任务保存与恢复")} aria-busy={busy}>
    <section className={styles.card} aria-label={t("已保存营销任务")}>
      <details className={styles.taskDisclosure} open={!task || !!state.pendingSelection}><summary>{t("切换任务与历史{value1}", { value1: task ? ` · ${task.draft.product}` : t(" · 新任务") })}</summary>
      <div className={styles.taskPicker}>
      <label className={styles.field}>{t("已保存营销任务")}<select value={task?.id ?? ""} disabled={blocked || (!items.length && !task)}
          onChange={event => void controller.chooseTask(event.currentTarget.value)}>
          <option value="" disabled>{t("新任务 · 填写信息后保存")}</option>
          {task && !items.some(item => item.id === task.id) && <option value={task.id}>{t("{value1} · 版本 {value2}", { value1: task.draft.product, value2: task.revision })}</option>}
          {items.map(item => <option key={item.id} value={item.id}>{t("{value1} · 版本 {value2}", { value1: item.draft.product, value2: item.revision })}</option>)}
        </select>
      </label>
      <div className={styles.pickerActions}>
        {task?.synthetic && <span className={styles.versionTag}>{t("示例数据")}</span>}
        <div className={styles.actions}>
          <button type="button" className={styles.secondary} disabled={blocked} onClick={() => void controller.refreshList()}>{t("刷新任务列表")}</button>
          <button type="button" className={styles.secondary} disabled={blocked || !canOperate} onClick={() => void controller.chooseTask(null)}>{t("新建任务")}</button>
          <button type="button" className={styles.secondary} onClick={() => tools?.open("history")}>{t("任务历史与导出")}</button>
          {generation && <button type="button" className={styles.secondary} onClick={() => { onOpenLegacy?.(); tools?.open("copy"); }}>{t("文案历史{value1}", { value1: legacyInteraction?.dirty ? t(" · 未保存") : "" })}</button>}
        </div>
      </div>
      <div className={styles.actions} aria-label={t("任务分页")}>
        <button type="button" className={styles.secondary} disabled={blocked || state.page.page <= 1} onClick={() => void controller.refreshList(state.page.page - 1)}>{t("上一页")}</button>
        <button type="button" className={styles.secondary} disabled={blocked || state.page.page * state.page.pageSize >= state.page.total} onClick={() => void controller.refreshList(state.page.page + 1)}>{t("下一页")}</button>
      </div>
      <p className={styles.navigationHint} role="status">{state.listStatus === "loading" ? t("正在读取已保存的任务列表…")
        : state.listStatus === "error" ? t("任务列表读取失败，可重试；当前编辑区已保留。")
          : state.page.total ? t("共 {value1} 个可见任务，第 {value2} 页。", { value1: state.page.total, value2: state.page.page })
            : t("暂无已保存任务，填写下方信息后保存第一个任务。")}</p>
      </div></details>
      {state.dirty && <p className={styles.notice} role="status">{t("当前有未保存输入，刷新、离开或重登后只能恢复已保存的版本。")}</p>}
      {state.pendingSelection && <div className={styles.notice} role="group" aria-label={t("确认替换未保存输入")}>
        <p role="alert">{t("当前有未保存内容，载入其他任务或开始新任务会替换编辑区。")}</p>
        <div className={styles.actions}><button type="button" className={styles.secondary} onClick={() => controller.cancelSelection()}>{t("保留当前输入")}</button>
          <button type="button" className={styles.secondary} onClick={() => void controller.confirmSelection()}>{t("放弃未保存输入并继续")}</button></div>
      </div>}
    </section>
    <div className={styles.taskMessages}>
      {busy && <p className={styles.notice} role="status">{state.pending === "save" ? t("正在保存，请稍候…")
        : state.pending === "export" ? t("正在校验导出权限并读取已保存快照…") : t("正在读取已保存的记录，请稍候…")}</p>}
      {state.error && <p className={styles.taskError} role="alert">{t(state.error)}</p>}
      {state.notice && <p className={styles.notice} role="status">{uiStatus(t, state.notice)}</p>}
    </div>
    <MarketingWorkbench enterprises={[enterprise]} status="ready" draft={state.draft} step={state.step}
      copyGenerationAvailable={!!generation}
      planReviewActive={planNavigation ? planNavigation.active === "review" : undefined}
      stepStatuses={journey.statuses} journey={<MarketingJourneyPanel journey={journey} onContinue={continueJourney} />}
      actionReasons={actionReasons}
      planStage={mountedStages?.plan !== false ? <>
        {planNavigation && <MarketingPlanTabs navigation={planNavigation} />}
        <MarketingConversation key={JSON.stringify([sessionKey, enterprise.id, task?.id, task?.revision])} navigation={planNavigation}
        draft={state.draft} disabled={!canOperate || blocked}
        saved={!!task && !sourceInputDirty} saving={state.pending === "save"} onChange={draft => controller.changeDraft(draft)}
        onSave={() => void controller.save()} onEditBasics={() => controller.changeStep(1)} />
      <fieldset disabled={legacyBlocked || !!planFlow?.copyDirty || !!planFlow?.copyBusy} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
        <MarketingPlanPanel api={plan?.api ?? null} rights={plan?.rights ?? { canView: false, canOperate: false, canExport: false, canExecute: false, canReadRun: false }} sessionKey={sessionKey ?? ""}
          enterprise={enterprise} task={task} sourceDirty={sourceInputDirty || !!state.draft.brief && !briefReady(state.draft)} sourceBusy={sourceBlocked || legacyBlocked} readOnly={readOnly}
          navigation={planNavigation} onSelectionChange={planFlow?.onPlanSelection} onContinueToContent={onOpenContent} /></fieldset></> : undefined}
      contentStage={planGeneration && planFlow && mountedStages?.content !== false ? <MarketingPlanGenerationPanel api={planGeneration.api} enterprise={enterprise}
        sessionKey={sessionKey ?? ""} task={task} selection={planFlow.selection} sourceDirty={sourceInputDirty} sourceBusy={sourceBlocked || legacyBlocked}
        planDirty={planFlow.planDirty} planBusy={planFlow.planBusy} readOnly={readOnly}
        output={output}
        onReturnToPlan={!sourceBlocked && !legacyBlocked && !planFlow.copyDirty && !planFlow.copyBusy ? () => {
          if (planNavigation) selectPlanTab(planNavigation, sourceInputDirty ? "brief" : "review"); controller.changeStep(2);
        } : undefined}
        executeAllowed={generation?.executeAllowed} readRunAllowed={generation?.readRunAllowed} onInteractionChange={planFlow.onCopyInteraction} onResultChange={planFlow.onResultChange} /> : undefined}
      onOpenPlan={onOpenPlan}
      onOpenContent={onOpenContent}
      publicationStage={<MarketingChannelWorkspace draft={state.draft} task={task} sessionKey={sessionKey ?? ""} canExport={enterprise.canExport}
        blocked={blocked || sourceInputDirty} integration={channels ?? (planGeneration ? { api: planGeneration.api,
          onExport: planGeneration.api.deliverOutputExport ? (snapshot, request) => planGeneration.api.deliverOutputExport!(snapshot as import("../marketing-plan-generation").PlanGenerationExport, request) : undefined }
          : generation ? { api: generation.api, onExport: generation.onOutputExport } : undefined)}
        onGoToResults={!blocked ? () => controller.changeStep(3) : undefined} />}
      readOnly={!!readOnly || blocked} task={task ? { id: task.id, enterpriseId: task.enterpriseId, versions: [] } : null}
      selectedVersionId={null} onDraftChange={draft => controller.changeDraft(draft)}
      onStepChange={blocked ? undefined : step => controller.changeStep(step)}
      persistence={{ saving: state.pending === "save", revision: task?.revision, onSave: () => void controller.save() }} />
    <Drawer title={t("任务历史与导出")} open={tools?.active === "history"} onClose={tools?.close} size={760} destroyOnHidden={false}>
    <div className={styles.workbench}><section aria-label={t("保存版本与快照导出")}>
      <div className={styles.taskToolbar}>
        <button type="button" className={styles.secondary} disabled={blocked || !task}
          onClick={() => task && void controller.chooseTask(task.id)}>{t("载入已保存版本")}</button>
      </div>
      <div className={styles.taskToolbar}><h2 className={styles.cardTitle}>{t("保存版本与快照导出")}</h2>
        <div className={styles.actions}>
          <button type="button" className={styles.secondary} disabled={blocked || !task} onClick={() => void controller.refreshVersions()}>{t("重试版本记录")}</button>
          <button type="button" className={styles.secondary} disabled={blocked || !task || !enterprise.canExport || !exportAvailable}
            title={exportAvailable ? t("导出当前已保存版本，不含未保存输入") : t("宿主尚未接入快照下载动作")}
            onClick={() => void controller.exportSnapshot()}>{t("导出已保存 JSON 快照")}</button>
        </div>
      </div>
      <p className={styles.navigationHint}>{t("这里记录已保存的输入与步骤；仅查看步骤不会新增记录。文案和方案的版本记录在各自编辑区。导出需独立导出权限，不包含未保存输入。")}</p>
      {task && <p className={styles.navigationHint}>{t("最后保存于 {value1} · 版本 {value2}", { value1: marketingTime(task.updatedAt), value2: task.revision })}</p>}
      {versions.length ? <>
        <ol className={styles.versions}>{versions.map(version => <li key={version.revision}>
          <button type="button" disabled={blocked} aria-pressed={state.selectedRevision === version.revision}
            onClick={() => controller.selectVersion(version.revision)}><strong>{t("保存版本 {value1} · 步骤 {value2}", { value1: version.revision, value2: version.step })}</strong>
            <span>{version.draft.product}</span><small>{marketingTime(version.createdAt)}</small></button>
        </li>)}</ol>
        {selected && <details className={styles.snapshot}><summary>{t("保存版本 {value1} 的输入快照", { value1: selected.revision })}</summary>
          <dl className={styles.summary}>{[["企业", enterprise.name], ["产品", selected.draft.product], ["目标市场", selected.draft.markets.join("、")],
            ["目标国家", selected.draft.countries.join("、")], ["内容语言", selected.draft.languages.join("、")], ["营销目标", selected.draft.goal]].map(([label, value]) =>
            <div key={label}><dt>{t(label)}</dt><dd>{value}</dd></div>)}</dl>
          <button type="button" className={styles.secondary} disabled={blocked || !canOperate}
            onClick={() => controller.restoreVersion()}>{t("将此版本恢复到编辑区")}</button>
          <p className={styles.navigationHint}>{t("此操作只替换编辑区；保存后才创建新版本。")}</p>
        </details>}
      </> : <p className={styles.muted}>{t("暂无可显示的保存版本。")}</p>}
    </section></div></Drawer>
    {generation && <Drawer title={t("文案历史 · 编辑、比较与导出")} open={tools?.active === "copy"} onClose={tools?.close} size={960}
      forceRender={mountedStages?.legacy !== false} destroyOnHidden={false}>
      <div className={styles.workbench}>
      <p className={styles.navigationHint}>{t("在这里找回此前保存的文案、继续编辑、比较版本或导出；也可直接基于已保存任务生成文案。主流程第三步用于方案驱动的文案。关闭窗口不会丢弃未保存修改。")}</p>
      {mountedStages?.legacy !== false && <MarketingGenerationPanel {...generation} sessionKey={sessionKey ?? ""} enterprise={enterprise}
        task={task} sourceDirty={state.dirty} sourceBusy={flowBlocked} readOnly={readOnly} onInteractionChange={onLegacyInteraction} />}
      </div>
    </Drawer>}
  </section>;
}

function MarketingTasksSession(props: MarketingTasksPanelProps & { enterprise: MarketingTasksEnterprise }) {
  const planTabsId = useId();
  const [activeTool, setActiveTool] = useState<"history" | "copy" | null>(null);
  const [controller] = useState(() => createMarketingTasksController({ api: props.api, enterpriseId: props.enterprise.id,
    canOperate: props.enterprise.canEdit && !props.readOnly, canExport: props.enterprise.canExport,
    initialTaskId: props.initialTaskId, onExport: props.onExport, defaultBusinessLanguage: props.defaultBusinessLanguage }));
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
  const taskKey = JSON.stringify([props.sessionKey, props.enterprise.id, state.task?.id, state.task?.revision]);
  const navigationKey = JSON.stringify([props.sessionKey, props.enterprise.id, state.task?.id]);
  const [planTab, setPlanTab] = useState<{ key: string; active: MarketingPlanTab }>({ key: navigationKey, active: "answers" });
  const planNavigation: MarketingPlanNavigation = { id: planTabsId, active: planTab.key === navigationKey ? planTab.active : "answers",
    onChange: active => setPlanTab({ key: navigationKey, active }) };
  const [visited, setVisited] = useState<{ key: string; steps: number[]; legacy: boolean }>({ key: "", steps: [], legacy: false });
  if (visited.key !== taskKey || !visited.steps.includes(state.step)) {
    setVisited(visited.key === taskKey ? { ...visited, steps: [...visited.steps, state.step] }
      : { key: taskKey, steps: [state.step], legacy: false });
  }
  const hasVisited = (step: number) => state.step === step || visited.key === taskKey && visited.steps.includes(step);
  const [choice, setChoice] = useState<{ key: string; selection: SavedPlanSelection | null; dirty: boolean; pending: boolean } | null>(null);
  const [copy, setCopy] = useState<{ key: string; dirty: boolean; pending: boolean } | null>(null);
  const [legacy, setLegacy] = useState<{ key: string; dirty: boolean; pending: boolean } | null>(null);
  const onPlanSelection = useCallback((selection: SavedPlanSelection | null, interaction: Readonly<{ dirty: boolean; pending: boolean }>) => {
    setChoice({ key: taskKey, selection, ...interaction });
  }, [taskKey]);
  const onCopyInteraction = useCallback((interaction: Readonly<{ dirty: boolean; pending: boolean }>) => setCopy({ key: taskKey, ...interaction }), [taskKey]);
  const onLegacyInteraction = useCallback((interaction: Readonly<{ dirty: boolean; pending: boolean }>) => setLegacy({ key: taskKey, ...interaction }), [taskKey]);
  const currentChoice = choice?.key === taskKey ? choice : null, currentCopy = copy?.key === taskKey ? copy : null;
  const resultKey = JSON.stringify([taskKey, currentChoice?.selection?.plan.planId, currentChoice?.selection?.version.revision]);
  const [result, setResult] = useState<{ key: string; ready: boolean | undefined } | null>(null);
  const onResultChange = useCallback((ready: boolean | undefined) => setResult({ key: resultKey, ready }), [resultKey]);
  const currentLegacy = legacy?.key === taskKey ? legacy : null;
  useEffect(() => { void controller.start(); return () => controller.dispose(); }, [controller]);
  useEffect(() => { controller.setDefaultBusinessLanguage(props.defaultBusinessLanguage); }, [controller, props.defaultBusinessLanguage]);
  return <MarketingTasksView enterprise={props.enterprise} readOnly={props.readOnly} exportAvailable={!!props.onExport} state={state} controller={controller}
    planNavigation={planNavigation}
    tools={{ active: activeTool, open: setActiveTool, close: () => setActiveTool(null) }}
    mountedStages={{ plan: hasVisited(2), content: hasVisited(3), legacy: visited.key === taskKey && visited.legacy }}
    onOpenLegacy={() => setVisited(previous => previous.key === taskKey ? { ...previous, legacy: true } : { key: taskKey, steps: [state.step], legacy: true })}
    generation={props.generation} plan={props.plan} planGeneration={props.planGeneration} sessionKey={props.sessionKey}
    output={props.output} channels={props.channels} legacyInteraction={currentLegacy ?? undefined} onLegacyInteraction={onLegacyInteraction}
    planFlow={{ selection: currentChoice?.selection ?? null, planDirty: !!currentChoice?.dirty, planBusy: !!currentChoice?.pending,
      resultReady: result?.key === resultKey ? result.ready : undefined, onResultChange,
      copyDirty: !!currentCopy?.dirty, copyBusy: !!currentCopy?.pending, onPlanSelection, onCopyInteraction }} />;
}

/** Mount from a Client host with its existing SDK and trusted enterprise context. */
export function MarketingTasksPanel(props: MarketingTasksPanelProps) {
  const t = useBusinessText(messages);
  if ((props.status && props.status !== "ready") || !props.enterprise || !props.sessionKey) return <MarketingWorkbench
    enterprises={[]} status={props.status ?? "ready"} errorMessage={t(props.errorMessage ?? "")} onRetry={props.onRetry}
    draft={{ enterpriseId: "", product: "", markets: [], countries: [], languages: [], goal: "" }} step={1} selectedVersionId={null} />;
  const key = JSON.stringify([props.sessionKey, props.enterprise.id, props.enterprise.canEdit, props.enterprise.canExport, !!props.readOnly]);
  return <MarketingTasksSession key={key} {...props} enterprise={props.enterprise} />;
}
