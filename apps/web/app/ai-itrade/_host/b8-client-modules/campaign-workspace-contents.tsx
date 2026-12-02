"use client";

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
  const busy = !!s.pending;
  const version = s.detail?.versions.find(value => value.revision === s.selectedRevision);
  if (!props.permissions.view) return <section aria-label="活动文案来源"><p role="status">请选择有权查看的企业。</p></section>;
  return <section className={styles.sources} aria-label="活动文案来源" aria-busy={busy}>
    <h2>{props.taskScope ? "选择当前任务的保存文案" : "选择活动文案"}</h2>
    <p>{props.enterprise.name} · {props.enterprise.synthetic ? "合成数据" : "业务数据"}。只读取当前会话有权查看的任务与已保存结果。</p>
    <p>先选营销任务，再选生成记录和已保存文案版本，加入来源后进入“编辑活动”。活动将使用这份准确文案，不会重新调用模型。</p>
    {!props.permissions.operate && <p role="status">当前为只读，可检查来源与历史，不能创建或保存活动。</p>}
    {s.error && <div role="alert"><p>{s.error}</p><button type="button" disabled={busy} onClick={() => void c.retry()}>重试来源读取</button></div>}
    {busy && <p role="status">正在读取服务器来源…</p>}
    <div className={styles.columns}>
      <section aria-label="已保存营销任务"><h3>1. 选择任务</h3>
        <button type="button" disabled={busy} onClick={() => void c.loadTasks()}>刷新任务</button>
        {!s.tasksLoaded && !busy && <p>任务尚未载入，请刷新或重试。</p>}
        {s.tasksLoaded && !s.tasks.items.length && <p>本页没有已保存任务。</p>}
        <ul>{s.tasks.items.map(task => <li key={task.id}><button type="button" disabled={busy} aria-pressed={s.task?.id === task.id}
          onClick={() => void c.chooseTask(task.id)}>{task.draft.product} · 任务 v{task.revision} · {task.synthetic ? "合成数据" : "业务数据"}<small>{task.id}</small></button></li>)}</ul>
        <nav aria-label="来源任务分页" className={styles.pager}>
          <button type="button" disabled={busy || s.tasks.page <= 1} onClick={() => void c.loadTasks(s.tasks.page - 1)}>上一页任务</button>
          <span>第 {s.tasks.page} 页 · 共 {s.tasks.total} 条</span>
          <button type="button" disabled={busy || s.tasks.page * s.tasks.pageSize >= s.tasks.total} onClick={() => void c.loadTasks(s.tasks.page + 1)}>下一页任务</button>
        </nav>
      </section>
      <section aria-label="服务器生成记录"><h3>2. 选择生成记录</h3>
        {s.task ? <><p>当前任务：{s.task.draft.product} · {s.task.id}</p>
          <button type="button" disabled={busy} onClick={() => void c.loadGenerations()}>刷新生成记录</button>
          {!s.generations.items.length && <p>本页没有生成记录，请在营销任务中保存文案后重试。</p>}
          <ul>{s.generations.items.map(row => <li key={row.id}><button type="button" disabled={busy} aria-pressed={s.detail?.generation.id === row.id}
            onClick={() => void c.chooseGeneration(row.id)}>{row.language} · {marketingGenerationStatus[row.status]} · 输入 v{row.sourceRevision}<small>{row.id}</small></button></li>)}</ul>
          <nav aria-label="来源生成记录分页" className={styles.pager}>
            <button type="button" disabled={busy || s.generations.page <= 1} onClick={() => void c.loadGenerations(s.generations.page - 1)}>上一页生成</button>
            <span>第 {s.generations.page} 页 · 共 {s.generations.total} 条</span>
            <button type="button" disabled={busy || s.generations.page * s.generations.pageSize >= s.generations.total} onClick={() => void c.loadGenerations(s.generations.page + 1)}>下一页生成</button>
          </nav>
        </> : <p>先选择一条服务器任务。</p>}
      </section>
      <section aria-label="已保存结果版本"><h3>3. 选择保存版本</h3>
        {s.detail ? <><p>{s.detail.generation.id} · {marketingGenerationStatus[s.detail.generation.status]} · 原输入 v{s.detail.generation.sourceRevision}</p>
          {s.detail.generation.status === "succeeded" && s.detail.versions.length ? <>
            {!s.detail.generation.sourceIsCurrent && <p>这是历史任务输入的结果，仍归原输入版本。</p>}
            <label className={styles.field}>服务器已保存结果版本<select value={s.selectedRevision ?? ""} disabled={busy}
              onChange={event => c.selectRevision(Number(event.currentTarget.value))}>
              <option value="" disabled>请选择保存版本</option>
              {s.detail.versions.map(value => <option key={value.revision} value={value.revision}>结果 v{value.revision} · {value.origin === "generated" ? "生成保存" : "人工保存"} · {value.createdAt}</option>)}
            </select></label>
            {version && <details><summary>查看所选保存版本文案</summary><p className={styles.text}>{version.text}</p></details>}
            <button type="button" disabled={busy || !version} onClick={() => c.useSelectedVersion()}>将此保存版本加入草稿来源</button>
          </> : <p>该记录没有可用的成功保存结果，不能作为活动来源。</p>}
        </> : <p>先选择生成记录，再明确选择一个服务器保存版本。</p>}
        <p role="status">已选择 {s.sources.length} 个保存版本供草稿引用。</p>
      </section>
    </div>
    {props.onProceedToDraft && <div className={styles.next}><p role="status">{s.sources.length ? "文案已加入来源，可以创建活动草稿；已有活动也可在下一步打开。" : "先选择一个已保存的成功文案版本，并点击“将此保存版本加入草稿来源”。"}</p>
      <button type="button" disabled={busy || !s.sources.length} onClick={props.onProceedToDraft}>下一步：编辑活动</button></div>}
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
