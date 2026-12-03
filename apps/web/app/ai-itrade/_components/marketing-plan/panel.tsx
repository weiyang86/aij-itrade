"use client";

import { AiProgress } from "../ai-progress/ai-progress";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createMarketingPlanController, planAutoRefreshEligible, planBinding, planGenerationBlockReason, type MarketingPlanController, type PlanListField, type PlanState } from "./state";
import { sourceKey } from "./model";
import type { MarketingPlanPanelProps } from "./types";
import base from "../marketing-workbench/marketing-workbench.module.css";
import styles from "./plan.module.css";

export const planStatus = { queued: "等待执行", running: "正在生成", succeeded: "生成完成", failed: "生成失败" } as const;
const sections: readonly Readonly<{ field: PlanListField; title: string; help: string }>[] = [
  { field: "toVerify", title: "待核实缺口", help: "资料尚未确认的信息，需人工补充核实。" },
  { field: "audienceHypotheses", title: "受众假设", help: "待验证的受众判断，不作为已知事实。" },
  { field: "contentThemes", title: "内容主题建议", help: "基于现有资料提出的创作方向。" },
  { field: "nextSteps", title: "下一步建议", help: "人工确认后再安排执行，不自动发布或触发活动。" },
];
function Pagination({ page, total, size, busy, onPage, label }: { page: number; total: number; size: number; busy: boolean; onPage: (page: number) => void; label: string }) {
  return <nav className={base.actions} aria-label={label}>
    <button className={base.secondary} type="button" disabled={busy || page <= 1} onClick={() => onPage(page - 1)}>上一页</button>
    <span className={base.muted}>第 {page} 页 · 共 {total} 条</span>
    <button className={base.secondary} type="button" disabled={busy || page * size >= total} onClick={() => onPage(page + 1)}>下一页</button>
  </nav>;
}
export function MarketingPlanView({ props, state, controller, automaticExhausted = false }: { props: MarketingPlanPanelProps; state: PlanState; controller: MarketingPlanController; automaticExhausted?: boolean }) {
  if (state.binding !== planBinding(props) || !props.api || !props.enterprise || !props.task || !props.sessionKey || !props.rights?.canView) return <PlanUnavailable />;
  const { task, enterprise, rights } = props;
  const busy = !!state.pending, blocked = busy || state.denied || !!state.pendingSelection;
  const operate = enterprise.canEdit && rights.canOperate && !props.readOnly && !state.denied;
  const plan = state.detail?.plan;
  const selected = state.detail?.versions.find(v => v.revision === state.selectedRevision);
  const editable = operate && !!plan?.capabilities.canEdit && plan.sourceIsCurrent && plan.requestedByCurrentMember && plan.status === "succeeded"
    && plan.sourceRevision === task.revision && state.selectedRevision === plan.resultRevision && !state.conflict && !props.sourceDirty && !props.sourceBusy;
  const active = plan?.status === "queued" || plan?.status === "running" || plan?.outcomeUncertain;
  const sourceDisabled = blocked || !operate || state.uncertainRequest;
  const generationReason = planGenerationBlockReason(props, state);
  return <section className={`${base.workbench} ${styles.panel}`} aria-label="营销洞察方案工作台" aria-busy={busy}>
    <header className={base.taskToolbar}><div><h2 className={base.cardTitle}>营销洞察方案</h2>
      <p className={base.navigationHint}>{enterprise.name} · 已保存任务版本 {task.revision} · {task.draft.product}</p></div>
      <button className={base.secondary} type="button" disabled={blocked} onClick={() => void controller.history()}>刷新方案历史</button>
    </header>
    {(busy || plan?.status === "queued" || plan?.status === "running") && <AiProgress phase={plan?.status === "running" ? "generating" : plan?.status === "queued" ? "queued" : state.pending === "save" ? "saving" : state.pending === "submit" ? "preparing" : "retrieving"} />}
    {active && <div className={base.notice} role="status"><p>{plan?.outcomeUncertain ? "本次运行结果尚未确认，可能已计费。请核对原请求，不要重复生成。" : automaticExhausted || state.statusChecksPaused ? "等待时间较长或等待已取消，自动核对已暂停。可点击查看本次结果，不要重复生成。" : plan?.runId ? "正在核对本次生成结果，不会创建新的付费请求；离开页面或取消等待会停止自动核对。" : "请求已保存，运行绑定尚未确认。请点击下方“刷新原请求状态”恢复同一请求。"}</p>
      <button type="button" className={base.secondary} disabled={blocked || !plan?.capabilities.canRefresh} onClick={() => void controller.refresh()}>查看本次生成结果</button></div>}
    <section className={styles.startGuide} aria-label="生成方案操作指引">
      <h3>先选资料，再生成有依据的营销方案</h3>
      <p>需要选择 1–3 份你有权读取的产品或市场资料。“已授权”指你本人保存的资料，或企业已批准共享且你可读取的资料，不需要再为每次生成单独申请审核。</p>
      <ol><li>保存任务信息</li><li>勾选下方资料（已选 {state.selectedSources.length}/3）</li><li>点击生成，查看并审阅方案</li></ol>
      {selected && plan?.status === "succeeded" && plan.sourceIsCurrent && plan.sourceRevision === task.revision && <p role="status"><strong>当前任务已有可用方案。</strong>审阅后可点击页面下方“进入方案文案步骤”继续。需要另一份方案时，再选择资料生成。</p>}
      {generationReason ? <p id="plan-generation-reason" role="status"><strong>新方案暂不能生成：</strong>{generationReason}</p> : <p id="plan-generation-reason" role="status">已具备生成条件。点击“生成新方案”才会发起付费 AI 请求。</p>}
      <a href={`/ai-itrade/enterprise-knowledge?enterpriseId=${encodeURIComponent(enterprise.id)}`} target="_blank" rel="noopener noreferrer">打开知识资料库，添加或查看资料 ↗</a>
    </section>
    {props.sourceDirty && <p className={base.notice} role="status">任务有未保存输入或步骤，请先保存，再生成或保存方案。</p>}
    {props.sourceBusy && <p className={base.notice} role="status">正在处理源任务，请稍候再操作方案。</p>}
    {!operate && <p className={base.notice}>当前为只读模式，可查看已授权版本。导出仍需独立权限。</p>}
    {!rights.canExecute && <p className={base.notice}>当前没有模型执行权限，不能提交新方案。</p>}
    {state.error && <p className={base.taskError} role="alert">{state.error}</p>}
    {state.notice && <p className={base.notice} role="status">{state.notice}</p>}
    {busy && <div className={base.notice} role="status"><p>{state.pending === "submit" ? "正在提交方案请求，可能产生模型费用…" : state.pending === "save" ? "正在保存新的不可变方案版本…"
      : state.pending === "export" ? "正在校验全部来源权限并读取选定保存版本…" : "正在读取已保存的方案与授权资料…"}</p>
      <button className={base.secondary} type="button" onClick={() => controller.cancel()}>取消等待并保留输入</button></div>}
    {state.uncertainRequest && <p className={base.taskError} role="alert">上次提交结果尚未确认，费用可能已发生。来源选择已保留并锁定；重试会使用完全相同的原请求标识，也可先刷新历史查询。</p>}
    {state.pendingSelection && <div className={base.notice} role="group" aria-label="确认替换方案审阅输入"><p role="alert">审阅内容尚未保存。继续载入成功后会替换编辑区，请先留存输入。</p>
      <div className={base.actions}><button className={base.secondary} type="button" onClick={() => controller.cancelSelection()}>保留当前输入</button>
        <button className={base.secondary} type="button" onClick={() => void controller.confirmSelection()}>放弃输入并载入保存版本</button></div></div>}
    <details className={`${base.card} ${base.disclosure}`} open={!plan || state.uncertainRequest || !selected}>
      <summary>选择资料，生成新方案{state.selectedSources.length ? ` · 已选 ${state.selectedSources.length} 份` : ""}</summary>
    <section aria-label="选择方案来源">
      <div className={base.taskToolbar}><h3 className={base.cardTitle}>选择已授权资料 · {state.selectedSources.length}/3</h3>
        <button className={base.secondary} type="button" disabled={blocked} onClick={() => void controller.sources()}>刷新资料列表</button></div>
      <p className={base.navigationHint}>勾选资料名称前的方框。每份资料使用准确的已保存版本；最多选 3 份，总文字不超过约 10000 字符。</p>
      {state.sourceStatus === "loading" && <p role="status">正在读取可用资料…</p>}
      {state.sourceStatus === "error" && <p className={base.taskError}>资料列表读取失败，已选版本保持不变。请重试刷新资料列表。</p>}
      {state.sourceStatus === "ready" && !state.candidates.items.length && <p className={base.muted}>暂无可用的已保存资料。请先在知识库保存资料或取得共享发布版本权限，再刷新。</p>}
      <fieldset className={styles.sources} disabled={sourceDisabled}><legend className={styles.visuallyHidden}>授权资料版本</legend>
        {state.candidates.items.map(source => {
          const checked = state.selectedSources.some(s => sourceKey(s) === sourceKey(source));
          const sameDocument = state.selectedSources.some(s => s.documentId === source.documentId);
          return <label className={styles.source} key={sourceKey(source)}><input type="checkbox" checked={checked}
            disabled={sourceDisabled || !checked && (state.selectedSources.length >= 3 || sameDocument)} onChange={e => controller.selectSource(source, e.currentTarget.checked)} />
            <span><strong>{source.title}</strong><small>{source.kind === "private" ? "私有保存版本" : "已批准共享版本"} · 资料版本 {source.sourceRevision}</small>
            </span></label>;
        })}
      </fieldset>
      {!!state.candidates.items.length && <details className={base.snapshot}><summary>资料编号与发布记录</summary><ul className={styles.sourceDetails}>
        {state.candidates.items.map(source => <li key={sourceKey(source)}><strong>{source.title} · 资料版本 {source.sourceRevision}</strong>
          <span>原始资料 {source.documentId}{source.publicationId && ` · 发布 ${source.publicationId}`}</span></li>)}
      </ul></details>}
      {!!state.selectedSources.length && <ul className={styles.selected} aria-label="已选来源版本">{state.selectedSources.map(source => <li key={sourceKey(source)}>
        <span>{source.title} · 资料版本 {source.sourceRevision}</span><button className={base.secondary} type="button" disabled={sourceDisabled}
          aria-label={`移除来源：${source.title}，版本 ${source.sourceRevision}`} onClick={() => controller.selectSource(source, false)}>移除</button></li>)}</ul>}
      <Pagination page={state.candidates.page} total={state.candidates.total} size={state.candidates.pageSize} busy={blocked} label="来源分页" onPage={p => void controller.sources(p)} />
      <div className={styles.submit}><button className={base.primary} type="button"
        disabled={!!generationReason} aria-describedby="plan-generation-reason" title={generationReason ?? "根据所选资料生成营销方案"}
        onClick={() => void controller.generate()}>{state.uncertainRequest ? "用原请求重试方案" : "生成新方案（可能产生费用）"}</button>
        <span className={base.navigationHint}>{generationReason ?? "打开页面和勾选资料不收费；点击生成才会发起 AI 请求。"}</span></div>
      {plan && plan.sourceRevision !== task.revision && active && !plan.outcomeUncertain && <p className={base.notice}>正在查看旧任务版本的请求，记录保持不变。为当前任务生成时，请重新选择资料；不会沿用旧版本的方案或批准结果。</p>}
    </section></details>
    <div className={base.resultLayout}>
      <details className={`${base.card} ${base.disclosure}`}>
        <summary>方案历史 · 共 {state.history.total} 条{plan ? ` · 当前方案版本 ${plan.resultRevision}` : ""}</summary>
      <aside className={base.main} aria-label="方案请求历史"><h3 className={base.cardTitle}>方案请求历史</h3>
        {state.historyStatus === "loading" && <p role="status">正在读取方案历史…</p>}
        {state.historyStatus === "error" && <p className={base.taskError}>历史读取失败，请重试刷新方案历史。</p>}
        {state.historyStatus === "ready" && !state.history.items.length && <p className={base.muted}>暂无已保存方案。选择授权资料后可手动生成第一份方案。</p>}
        <ol className={base.versions}>{state.history.items.map(p => <li key={p.planId}><button type="button" disabled={blocked}
          aria-pressed={plan?.planId === p.planId} onClick={() => void controller.choose(p.planId)}>
          <strong>{p.outcomeUncertain ? "结果不确定" : planStatus[p.status]} · 方案版本 {p.resultRevision}</strong>
          <span>源任务版本 {p.sourceRevision}{!p.sourceIsCurrent && " · 历史任务版本"}</span><small>{p.createdAt}</small></button></li>)}</ol>
        <Pagination page={state.history.page} total={state.history.total} size={state.history.pageSize} busy={blocked} label="方案历史分页" onPage={p => void controller.history(p)} />
      </aside></details>
      <article className={`${base.main} ${base.card}`} aria-label="方案内容与版本">
        {!plan ? <p className={base.empty}>选择一条方案历史查看事实、建议和不可变版本。</p> : <>
          <div className={base.taskToolbar}><h3 className={base.cardTitle}>{plan.outcomeUncertain ? "结果不确定" : planStatus[plan.status]}</h3>
            <button className={base.secondary} type="button" disabled={blocked} onClick={() => void controller.reload()}>重新载入此方案</button></div>
          <p className={base.navigationHint}>源任务版本 {plan.sourceRevision} · 方案版本 {state.selectedRevision ?? plan.resultRevision}</p>
          {(!plan.sourceIsCurrent || plan.sourceRevision !== task.revision) && <p className={base.notice}>此方案与当前载入任务版本不同或任务已更新，仅可查看与授权导出。请重新载入任务后再审阅；当前未保存输入不属于此方案。</p>}
          {plan.outcomeUncertain && <p className={base.taskError} role="alert">原模型执行结果不确定，费用可能已经发生。刷新只同步原请求，不创建新的方案请求。</p>}
          {plan.status === "failed" && <p className={base.taskError} role="alert">{plan.failure === "MODEL_REFUSED" ? "模型拒绝本次生成" : plan.failure === "MODEL_OUTPUT_INVALID" ? "模型输出未通过来源与结构校验" : "模型执行失败"}，未保存成功结果版本。原 Run 和 Trace 由模型服务保留。</p>}
          {active && <div className={base.actions}><button className={base.secondary} type="button"
            disabled={blocked || !operate || props.sourceBusy || !rights.canExecute || !rights.canReadRun || !plan.capabilities.canRefresh || state.dirty || state.conflict}
            onClick={() => void controller.refresh()}>刷新原请求状态</button>
            {!rights.canReadRun && <span className={base.muted}>当前没有模型运行读取权限。</span>}</div>}
          <details className={base.snapshot}><summary>查看固定来源与执行记录</summary><dl className={base.summary}>
            {[["方案编号", plan.planId], ["Run", plan.runId ?? "尚未确认"], ["Trace", plan.traceId ?? "尚未确认"], ["Prompt", plan.promptVersion]].map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
            <ul className={styles.sourceDetails}>{plan.sources.map(s => <li key={sourceKey(s)}><strong>{s.title} · 资料版本 {s.sourceRevision}</strong>
              <span>{s.kind === "shared" ? "已批准共享" : "私有"} · {s.documentId}{s.publicationId && ` · 发布 ${s.publicationId}`}</span>
              <span>内容 SHA256：{s.contentSha256}</span></li>)}</ul></details>
          {selected && state.editor && <>
            <label className={base.field}>查看已保存方案版本<select value={state.selectedRevision ?? ""} disabled={blocked || state.dirty}
              onChange={e => controller.selectRevision(Number(e.currentTarget.value))}>{state.detail!.versions.map(v => <option key={v.revision} value={v.revision}>
                方案版本 {v.revision} · {v.origin === "generated" ? "AI 生成" : "人工审阅"} · {v.createdAt}</option>)}</select></label>
            <p className={base.navigationHint}>{editable ? "可编辑最新版本的事实表述与建议；保存会追加新版本。原文引用及来源范围保持不变。" : "当前选定保存版本为只读。仅请求者可审阅当前任务的最新方案。"}</p>
            <div className={styles.summaryGrid} aria-label="方案重点">
              {[{ title: "内容主题", values: state.editor.contentThemes }, { title: "下一步建议", values: state.editor.nextSteps }].map(group => <section key={group.title}>
                <h4>{group.title}</h4>{group.values.length ? <ul>{group.values.map((text, i) => <li key={i}>{text}</li>)}</ul> : <p>本版本暂无此项。</p>}
              </section>)}
            </div>
            <details className={styles.editorDisclosure}><summary>查看依据与编辑完整方案 · {state.editor.observations.length} 条引用事实{state.dirty ? " · 有未保存修改" : ""}</summary>
            <section className={styles.section} aria-label="有引用的资料事实"><h4>资料事实 · 有原文引用</h4>
              {!state.editor.observations.length && <p className={base.muted}>本版本没有资料事实。</p>}
              {state.editor.observations.map((o, i) => {
                const source = plan.sources.find(s => s.sourceId === o.sourceId && s.sourceRevision === o.sourceRevision)!;
                const pages = source.pages.filter(p => p.start < o.end && p.end > o.start).map(p => p.page);
                return <div className={styles.fact} key={`${o.sourceId}-${o.start}-${i}`}><label className={base.field}>事实 {i + 1} 的表述<textarea
                  className={base.generationEditor} rows={3} maxLength={300} value={o.text} readOnly={!editable} disabled={busy || !!props.sourceBusy}
                  onChange={e => controller.editObservation(i, e.currentTarget.value)} /></label>
                  <blockquote className={styles.quote}>{o.quote}</blockquote><p className={styles.citation}>{source.title} · 资料版本 {o.sourceRevision}
                    {pages.length > 0 && ` · 第 ${pages.join("、")} 页`} · UTF-16 [{o.start}, {o.end})</p>
                  <p className={base.navigationHint}>引用按已保存原文核验；表述含义仍需人工确认。来源编号可展开固定来源查看。</p></div>;
              })}</section>
            {sections.map(({ field, title, help }) => <section className={styles.section} aria-label={title} key={field}><h4>{title}</h4><p className={base.navigationHint}>{help}</p>
              {state.editor![field].length === 0 && <p className={base.muted}>本版本暂无此项。</p>}
              {state.editor![field].map((text, i) => <div className={styles.editRow} key={i}><label className={base.field}>{title} {i + 1}<textarea
                className={base.generationEditor} rows={3} maxLength={300} value={text} readOnly={!editable} disabled={busy || !!props.sourceBusy}
                onChange={e => controller.editItem(field, i, e.currentTarget.value)} /></label>
                {editable && <button className={base.secondary} type="button" disabled={blocked} aria-label={`移除${title} ${i + 1}`} onClick={() => controller.removeItem(field, i)}>移除</button>}</div>)}
              {editable && <button className={base.secondary} type="button" disabled={blocked || state.editor![field].length >= 3}
                onClick={() => controller.addItem(field)}>添加{title}（最多 3 项）</button>}</section>)}
            </details>
            {state.dirty && <p className={base.notice} role="status">当前审阅输入尚未保存。切换方案需确认替换；离开、切换企业或会话会清空本地输入，请先保存或留存。</p>}
            {state.conflict && <p className={base.taskError}>版本发生冲突，当前输入已保留且暂停保存。请先留存，再重新载入已保存的记录。</p>}
            <div className={base.actions}><button className={base.primary} type="button" disabled={blocked || !editable || !state.dirty || !controller.validEditor()}
              onClick={() => void controller.save()}>保存审阅为新方案版本</button>
              <button className={base.secondary} type="button" disabled={blocked || !rights.canExport || !enterprise.canExport || !plan.capabilities.canExport || !props.api.deliverExport}
                onClick={() => void controller.exportSelected()}>导出选定保存版本 JSON</button></div>
            <p className={base.navigationHint}>导出已保存方案版本 {selected.revision}，不包含未保存输入。载入旧版本不会保存新版本；人工审阅不代表发布批准。</p>
            <details className={base.snapshot}><summary>版本保存信息</summary><p className={base.muted}>保存成员 {selected.actorMemberId} · {selected.createdAt}</p></details>
          </>}
        </>}
      </article>
    </div>
  </section>;
}
function PlanUnavailable() {
  return <section className={`${base.workbench} ${base.card}`} aria-label="营销洞察方案工作台"><h2 className={base.cardTitle}>营销洞察方案</h2>
    <p className={base.muted}>请先保存或选择已授权的营销任务，并完成企业、会话及方案服务接入。</p>
    <button className={base.primary} type="button" disabled>生成营销洞察方案</button></section>;
}
function PlanSession(props: MarketingPlanPanelProps) {
  const [controller] = useState(() => createMarketingPlanController(props));
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
  const reads = useRef({ id: "", attempts: 0 });
  const [exhausted, setExhausted] = useState("");
  useEffect(() => {
    const row = state.detail?.plan;
    if (!row || !planAutoRefreshEligible(props, state) || document.visibilityState !== "visible") return;
    if (reads.current.id !== row.planId) reads.current = { id: row.planId, attempts: 0 };
    if (reads.current.attempts >= 12) return;
    const timer = setTimeout(() => { if (document.visibilityState !== "visible") return; reads.current.attempts++; void controller.refresh(); if (reads.current.attempts >= 12) setExhausted(row.planId); }, Math.min(10000, 3000 + reads.current.attempts * 1000));
    return () => clearTimeout(timer);
  }, [controller, props, state]);
  useEffect(() => { void controller.start(); return () => controller.dispose(); }, [controller]);
  useEffect(() => { if (controller.bind(props)) void controller.start(); }, [controller, props]);
  const notifySelection = props.onSelectionChange;
  useEffect(() => {
    const version = state.detail?.versions.find(v => v.revision === state.selectedRevision);
    notifySelection?.(state.detail && version ? { plan: state.detail.plan, version } : null, { dirty: state.dirty, pending: !!state.pending });
  }, [notifySelection, state.detail, state.selectedRevision, state.dirty, state.pending]);
  return <MarketingPlanView props={props} state={state} controller={controller} automaticExhausted={!!state.detail && state.detail.plan.planId === exhausted} />;
}
/** Mount only inside the original Client MarketingTasksPanel plan step with actual saved task and host identity. */
export function MarketingPlanPanel(props: MarketingPlanPanelProps) {
  if (!props.api || !props.sessionKey || !props.enterprise || !props.task || props.task.enterpriseId !== props.enterprise.id || !props.rights?.canView) return <PlanUnavailable />;
  return <PlanSession key={planBinding(props)} {...props} />;
}
