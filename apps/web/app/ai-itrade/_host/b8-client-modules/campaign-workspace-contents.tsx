"use client";
import { useBusinessText } from "../../_components/business-locale/context";
import { campaignSourceMessages } from "./campaign-source-messages";

import { useEffect, useState, useSyncExternalStore } from "react";
import type { CampaignApi } from "../../_components/campaign-workbench/campaign-api";
import { CampaignWorkbench } from "../../_components/campaign-workbench/campaign-workbench";
import type { MarketingTasksApi } from "../../_components/marketing-workbench/marketing-tasks-api";
import type { MarketingGenerationApi } from "../../_components/marketing-workbench/marketing-generation-api";
import { marketingGenerationStatus } from "../../_components/marketing-workbench/marketing-generation-panel";
import { createCampaignSourcesController, type CampaignSourcesController, type CampaignSourcesState } from "./campaign-sources-state";
import styles from "./campaign-workspace.module.css";

export type CampaignWorkspaceContentsProps = {
  enterprise: { id: string; name: string; synthetic: boolean };
  permissions: { view: boolean; operate: boolean };
  identityKey: string; api: CampaignApi; tasksApi: MarketingTasksApi; generationApi: MarketingGenerationApi;
  initialCampaignId?: string;
  taskScope?: { id: string; revision: number };
  onSelectedCampaign?: (id: string | null) => void;
  displayStage?: "source" | "draft";
  onProceedToDraft?: () => void;
};

/** Native buttons, selects and disclosure keep selection usable with keyboard alone. */
export function CampaignSourcesView({ props, state: s, controller: c }: {
  props: CampaignWorkspaceContentsProps; state: CampaignSourcesState; controller: CampaignSourcesController;
}) {
  const t = useBusinessText(campaignSourceMessages);
  const busy = !!s.pending;
  const version = s.detail?.versions.find(value => value.revision === s.selectedRevision);
  if (!props.permissions.view) return <section aria-label={t("活动文案来源")}><p role="status">{t("请选择有权查看的企业。")}</p></section>;
  return <section className={styles.sources} aria-label={t("活动文案来源")} aria-busy={busy}>
    <h2>{props.taskScope ? t("选择当前任务的保存文案") : t("选择活动文案")}</h2>
    <p>{props.enterprise.name} · {props.enterprise.synthetic ? t("合成数据") : t("业务数据")}{t("。只读取当前会话有权查看的任务与已保存结果。")}</p>
    <p>{t("选一份满意的文案，确认保存版本后开始编辑活动。")}</p>
    {!props.permissions.operate && <p role="status">{t("当前为只读，可检查来源与历史，不能创建或保存活动。")}</p>}
    {s.error && <div role="alert"><p>{t(s.error)}</p><button type="button" disabled={busy} onClick={() => void c.retry()}>{t("重试来源读取")}</button></div>}
    {busy && <p role="status">{t("正在读取已保存的来源…")}</p>}
    <div className={styles.columns}>
      <section aria-label={t("已保存营销任务")}><h3>{t("1. 选择任务")}</h3>
        <button type="button" disabled={busy} onClick={() => void c.loadTasks()}>{t("刷新任务")}</button>
        {!s.tasksLoaded && !busy && <p>{t("任务尚未载入，请刷新或重试。")}</p>}
        {s.tasksLoaded && !s.tasks.items.length && <p>{t("本页没有已保存任务。")}</p>}
        <ul>{s.tasks.items.map(task => <li key={task.id}><button type="button" disabled={busy} aria-pressed={s.task?.id === task.id}
          onClick={() => void c.chooseTask(task.id)}>{task.draft.product}<small>{t("任务版本 {value0}", { value0: task.revision })}{task.synthetic ? t(" · 示例数据") : ""}</small></button></li>)}</ul>
        <nav aria-label={t("来源任务分页")} className={styles.pager}>
          <button type="button" disabled={busy || s.tasks.page <= 1} onClick={() => void c.loadTasks(s.tasks.page - 1)}>{t("上一页任务")}</button>
          <span>{t("第 {value0} 页 · 共 {value1} 条", { value0: s.tasks.page, value1: s.tasks.total })}</span>
          <button type="button" disabled={busy || s.tasks.page * s.tasks.pageSize >= s.tasks.total} onClick={() => void c.loadTasks(s.tasks.page + 1)}>{t("下一页任务")}</button>
        </nav>
      </section>
      <section aria-label={t("已保存的生成记录")}><h3>{t("2. 选择文案")}</h3>
        {s.task ? <><p>{s.task.draft.product}</p>
          <button type="button" disabled={busy} onClick={() => void c.loadGenerations()}>{t("刷新文案")}</button>
          {!s.generations.items.length && <p>{t("本页没有生成记录，请在营销任务中保存文案后重试。")}</p>}
          <ul>{s.generations.items.map(row => <li key={row.id}><button type="button" disabled={busy} aria-pressed={s.detail?.generation.id === row.id}
            onClick={() => void c.chooseGeneration(row.id)}>{row.language} · {row.outcomeUncertain ? t("结果待核查") : t(marketingGenerationStatus[row.status])}<small>{t("任务版本 {value0} · {value1}", { value0: row.sourceRevision, value1: row.createdAt.slice(0, 10) })}</small></button></li>)}</ul>
          <nav aria-label={t("来源生成记录分页")} className={styles.pager}>
            <button type="button" disabled={busy || s.generations.page <= 1} onClick={() => void c.loadGenerations(s.generations.page - 1)}>{t("上一页生成")}</button>
            <span>{t("第 {value0} 页 · 共 {value1} 条", { value0: s.generations.page, value1: s.generations.total })}</span>
            <button type="button" disabled={busy || s.generations.page * s.generations.pageSize >= s.generations.total} onClick={() => void c.loadGenerations(s.generations.page + 1)}>{t("下一页生成")}</button>
          </nav>
        </> : <p>{t("先选择一条已保存的任务。")}</p>}
      </section>
      <section aria-label={t("已保存结果版本")}><h3>{t("3. 选择保存版本")}</h3>
        {s.detail ? <><p>{s.detail.generation.language} · {t(marketingGenerationStatus[s.detail.generation.status])}{t(" · 任务版本 {value0}", { value0: s.detail.generation.sourceRevision })}</p>
          {s.detail.generation.status === "succeeded" && s.detail.versions.length ? <>
            {!s.detail.generation.sourceIsCurrent && <p>{t("这是历史任务输入的结果，仍归原输入版本。")}</p>}
            <label className={styles.field}>{t("已保存结果版本")}<select value={s.selectedRevision ?? ""} disabled={busy}
              onChange={event => c.selectRevision(Number(event.currentTarget.value))}>
              <option value="" disabled>{t("请选择保存版本")}</option>
              {s.detail.versions.map(value => <option key={value.revision} value={value.revision}>{t("结果 v{value0} · {value1} · {value2}", { value0: value.revision, value1: value.origin === "generated" ? t("生成保存") : t("人工保存"), value2: value.createdAt })}</option>)}
            </select></label>
            {version && <p className={styles.text} aria-label={t("所选文案预览")}>{version.text}</p>}
            <button type="button" disabled={busy || !version} onClick={() => c.useSelectedVersion()}>{t("将此保存版本加入草稿来源")}</button>
          </> : <p>{t("该记录没有可用的成功保存结果，不能作为活动来源。")}</p>}
        </> : <p>{t("先选择生成记录，再明确选择一个已保存版本。")}</p>}
        <p role="status">{t("已选择 {value0} 个保存版本供草稿引用。", { value0: s.sources.length })}</p>
      </section>
    </div>
    {props.onProceedToDraft && <div className={styles.next}><p role="status">{s.sources.length ? t("文案已加入来源，可以创建活动草稿；已有活动也可在下一步打开。") : t("先选择一个已保存的成功文案版本，并点击“将此保存版本加入草稿来源”。")}</p>
      <button type="button" disabled={busy || !s.sources.length} onClick={props.onProceedToDraft}>{t("下一步：编辑活动")}</button></div>}
  </section>;
}

/** Kept stable while picking sources, including across transient read failures and operate permission changes. */
export function CampaignWorkspaceView({ props, state, controller }: {
  props: CampaignWorkspaceContentsProps; state: CampaignSourcesState; controller: CampaignSourcesController;
}) {
  return <>
    <div hidden={props.displayStage === "draft"}><CampaignSourcesView props={props} state={state} controller={controller} /></div>
    <div hidden={props.displayStage === "source"}>
    <CampaignWorkbench api={props.api} identityKey={props.identityKey} enterprise={props.enterprise} permissions={props.permissions}
      sources={props.permissions.view ? state.sources : []} sourceStatus={state.pending ? "loading" : state.error ? "error" : "ready"}
      initialCampaignId={props.initialCampaignId} onSelectedCampaign={props.onSelectedCampaign} /></div>
  </>;
}
function CampaignWorkspaceSession(props: CampaignWorkspaceContentsProps) {
  const [controller] = useState(() => createCampaignSourcesController({ enterprise: props.enterprise, canView: props.permissions.view,
    tasksApi: props.tasksApi, generationApi: props.generationApi, taskScope: props.taskScope }));
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
  useEffect(() => { void controller.start(); return () => controller.dispose(); }, [controller]);
  useEffect(() => { controller.setView(props.permissions.view); }, [controller, props.permissions.view]);
  useEffect(() => { controller.setPorts(props.tasksApi, props.generationApi); }, [controller, props.tasksApi, props.generationApi]);
  return <CampaignWorkspaceView props={props} state={state} controller={controller} />;
}

/** The root supplies the real enterprise, identity/session key and original SideEffectFence ports. */
export function CampaignWorkspaceContents(props: CampaignWorkspaceContentsProps) {
  return <CampaignWorkspaceSession key={JSON.stringify([props.identityKey, props.enterprise.id, props.enterprise.synthetic, props.taskScope])} {...props} />;
}
