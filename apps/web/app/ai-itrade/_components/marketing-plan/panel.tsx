"use client";

import { useBusinessText } from "../business-locale/context";
import { messages, uiStatus } from "./messages";

import { AiProgress } from "../ai-progress/ai-progress";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createMarketingPlanController, planAutoRefreshEligible, planBinding, planGenerationBlockReason, type MarketingPlanController, type PlanListField, type PlanState } from "./state";
import { sourceKey } from "./model";
import type { MarketingPlanPanelProps, PlanSummary } from "./types";
import base from "../marketing-workbench/marketing-workbench.module.css";
import styles from "./plan.module.css";
import { marketingTime } from "../marketing-workbench/marketing-display";
import { MarketingFlowHeading } from "../marketing-experience/flow-heading";
import { MarketingPlanTabActions, planTabPanel } from "../marketing-experience/plan-tabs";
import { planMatchesSavedTask, planTaskBlockReason } from "./eligibility";

export const planStatus = { queued: "等待执行", running: "正在生成", succeeded: "生成完成", failed: "生成失败" } as const;
export const planExecutionLabel = (plan: PlanSummary) => plan.outcomeUncertain ? "结果不确定"
  : !plan.runId && (plan.status === "queued" || plan.status === "running") ? "待恢复生成" : planStatus[plan.status];
const sections: readonly Readonly<{ field: PlanListField; title: string; help: string }>[] = [
  { field: "toVerify", title: "待核实缺口", help: "资料尚未确认的信息，需人工补充核实。" },
  { field: "audienceHypotheses", title: "受众假设", help: "待验证的受众判断，不作为已知事实。" },
  { field: "contentThemes", title: "内容主题建议", help: "基于现有资料提出的创作方向。" },
  { field: "nextSteps", title: "下一步建议", help: "人工确认后再安排执行，不自动发布或触发活动。" },
];
function Pagination({ page, total, size, busy, onPage, label }: { page: number; total: number; size: number; busy: boolean; onPage: (page: number) => void; label: string }) {
  const t = useBusinessText(messages);
  return <nav className={base.actions} aria-label={t(label)}>
    <button className={base.secondary} type="button" disabled={busy || page <= 1} onClick={() => onPage(page - 1)}>{t("上一页")}</button>
    <span className={base.muted}>{t("第 {value1} 页 · 共 {value2} 条", { value1: page, value2: total })}</span>
    <button className={base.secondary} type="button" disabled={busy || page * size >= total} onClick={() => onPage(page + 1)}>{t("下一页")}</button>
  </nav>;
}
export function MarketingPlanView({ props, state, controller, automaticExhausted = false }: { props: MarketingPlanPanelProps; state: PlanState; controller: MarketingPlanController; automaticExhausted?: boolean }) {
  const t = useBusinessText(messages);
  if (state.binding !== planBinding(props) || !props.api || !props.enterprise || !props.task || !props.sessionKey || !props.rights?.canView)
    return <PlanUnavailable navigation={props.navigation} reason={planUnavailableReason(props)} />;
  const { task, enterprise, rights } = props;
  const busy = !!state.pending, blocked = busy || state.denied || !!state.pendingSelection;
  const operate = enterprise.canEdit && rights.canOperate && !props.readOnly && !state.denied;
  const plan = state.detail?.plan;
  const selected = state.detail?.versions.find(v => v.revision === state.selectedRevision);
  const editable = operate && !!plan?.capabilities.canEdit && planMatchesSavedTask(plan, task) && plan.requestedByCurrentMember && plan.status === "succeeded"
    && state.selectedRevision === plan.resultRevision && !state.conflict && !props.sourceDirty && !props.sourceBusy;
  const active = plan?.status === "queued" || plan?.status === "running" || plan?.outcomeUncertain;
  const unbound = active && !plan?.runId;
  const taskReason = plan ? planTaskBlockReason(plan, task) : null;
  const sourceDisabled = blocked || !operate || state.uncertainRequest;
  const generationReason = planGenerationBlockReason(props, state);
  const generationHint = generationReason?.replace("请在下方勾选", "请在上方勾选").replace("请先点击下方“保存任务”", "请先在 2.2 确认简报并保存");
  const currentSaved = !!selected && plan?.status === "succeeded" && !plan.outcomeUncertain && planMatchesSavedTask(plan, task);
  const ready = currentSaved && !state.dirty && !props.sourceDirty && !props.sourceBusy && !blocked && !state.conflict;
  return <section className={`${base.workbench} ${styles.panel}`} aria-label={t("营销洞察方案工作台")} aria-busy={busy}
    hidden={!!props.navigation && !["sources", "review"].includes(props.navigation.active)}>
    {(busy || active && !taskReason && !unbound && !plan?.outcomeUncertain && !automaticExhausted && !state.statusChecksPaused && !state.error) && <AiProgress phase={state.pending === "save" ? "saving" : unbound || state.pending === "submit" ? "preparing" : plan?.status === "running" ? "generating" : plan?.status === "queued" ? "queued" : "retrieving"} />}
    {active && <div className={base.notice} role="status" aria-label={t("本次方案处理状态")}>
      {unbound && !taskReason && <strong>{t("本次生成需要恢复")}</strong>}
      <p>{(taskReason ? t(taskReason) : null) ?? (unbound ? t("方案请求与所选资料已保存，但尚未确认进入 AI 处理。点击下方按钮恢复这次请求；恢复可能开始生成并产生费用。")
        : plan?.outcomeUncertain ? t("本次运行结果尚未确认，可能已计费。请核对原请求，不要重复生成。") : automaticExhausted || state.statusChecksPaused ? t("等待时间较长或等待已取消，自动核对已暂停。可点击查看本次结果，不要重复生成。") : t("正在核对本次生成结果，不会创建新的付费请求；离开页面或取消等待会停止自动核对。"))}</p>
      <button type="button" className={unbound ? base.primary : base.secondary} disabled={blocked || !operate || props.sourceDirty || props.sourceBusy || !rights.canExecute || !rights.canReadRun
        || !plan?.capabilities.canRefresh || !plan.requestedByCurrentMember || !!taskReason || state.dirty || state.conflict} title={taskReason ? t(taskReason) : undefined}
        onClick={() => void controller.refresh()}>{unbound ? t("恢复此方案请求（可能产生费用）") : t("查看本次生成结果")}</button></div>}
    {props.sourceDirty && <p className={base.notice} role="status">{t("任务有未保存输入，请先保存，再生成或保存方案。")}</p>}
    {props.sourceBusy && <p className={base.notice} role="status">{t("正在处理源任务，请稍候再操作方案。")}</p>}
    {!operate && <p className={base.notice}>{t("当前为只读模式，可查看已授权版本。导出仍需独立权限。")}</p>}
    {!rights.canExecute && <p className={base.notice}>{t("当前没有模型执行权限，不能提交新方案。")}</p>}
    {state.error && <p className={base.taskError} role="alert">{t(state.error)}</p>}
    {state.notice && <p className={base.notice} role="status">{uiStatus(t, state.notice)}</p>}
    {busy && <div className={base.notice} role="status"><p>{state.pending === "submit" ? t("正在提交方案请求，可能产生模型费用…") : state.pending === "save" ? t("正在保存方案新版本…")
      : state.pending === "export" ? t("正在校验全部来源权限并读取选定保存版本…") : t("正在读取已保存的方案与授权资料…")}</p>
      <button className={base.secondary} type="button" onClick={() => controller.cancel()}>{t("取消等待并保留输入")}</button></div>}
    {state.uncertainRequest && <p className={base.taskError} role="alert">{t("上次提交结果尚未确认，费用可能已发生。来源选择已保留并锁定；重试会使用完全相同的原请求标识，也可先刷新历史查询。")}</p>}
    {state.pendingSelection && <div className={base.notice} role="group" aria-label={t("确认替换方案审阅输入")}><p role="alert">{t("审阅内容尚未保存。继续载入成功后会替换编辑区，请先留存输入。")}</p>
      <div className={base.actions}><button className={base.secondary} type="button" onClick={() => controller.cancelSelection()}>{t("保留当前输入")}</button>
        <button className={base.secondary} type="button" onClick={() => void controller.confirmSelection()}>{t("放弃输入并载入保存版本")}</button></div></div>}
    <div {...planTabPanel(props.navigation, "sources")}>
    <MarketingFlowHeading number="2.3" title={t("选择来源资料，生成方案")} description={t("选择 1–3 份已保存的产品或市场资料，再明确生成营销方案。")}
      status={state.pending === "submit" ? t("正在提交方案…") : active ? t("本次方案结果待确认") : t("已选 {value1} / 3 份资料", { value1: state.selectedSources.length })} />
    <details className={`${base.card} ${base.disclosure}`} open={!!props.navigation || !plan || state.uncertainRequest || !selected}>
      <summary>{t("选择资料，生成新方案{value1}", { value1: state.selectedSources.length ? t(" · 已选 {part1} 份", { part1: state.selectedSources.length }) : "" })}</summary>
    <section aria-label={t("选择方案来源")} data-marketing-location="sources">
      <div className={base.taskToolbar}><h3 className={base.cardTitle}>{t("选择已授权资料 · {value1}/3", { value1: state.selectedSources.length })}</h3>
        <button className={base.secondary} type="button" disabled={blocked} onClick={() => void controller.sources()}>{t("刷新资料列表")}</button></div>
      <p className={base.navigationHint}>{t("勾选资料名称前的方框。每份资料使用准确的已保存版本；最多选 3 份，总文字不超过约 10000 字符。")}</p>
      <p className={base.navigationHint}><a href={`/ai-itrade/enterprise-knowledge?enterpriseId=${encodeURIComponent(enterprise.id)}`} target="_blank" rel="noopener noreferrer">{t("打开知识资料库，添加或查看资料 ↗")}</a></p>
      {state.sourceStatus === "loading" && <p role="status">{t("正在读取可用资料…")}</p>}
      {state.sourceStatus === "error" && <p className={base.taskError}>{t("资料列表读取失败，已选版本保持不变。请重试刷新资料列表。")}</p>}
      {state.sourceStatus === "ready" && !state.candidates.items.length && <p className={base.muted}>{t("暂无可用的已保存资料。请先在知识库保存资料或取得共享发布版本权限，再刷新。")}</p>}
      <fieldset className={styles.sources} disabled={sourceDisabled}><legend className={styles.visuallyHidden}>{t("授权资料版本")}</legend>
        {state.candidates.items.map(source => {
          const checked = state.selectedSources.some(s => sourceKey(s) === sourceKey(source));
          const sameDocument = state.selectedSources.some(s => s.documentId === source.documentId);
          return <label className={styles.source} key={sourceKey(source)}><input type="checkbox" checked={checked}
            disabled={sourceDisabled || !checked && (state.selectedSources.length >= 3 || sameDocument)} onChange={e => controller.selectSource(source, e.currentTarget.checked)} />
            <span><strong>{source.title}</strong><small>{t("{value1} · 资料版本 {value2}", { value1: source.kind === "private" ? t("私有保存版本") : t("已批准共享版本"), value2: source.sourceRevision })}</small>
            </span></label>;
        })}
      </fieldset>
      {!!state.selectedSources.length && <ul className={styles.selected} aria-label={t("已选来源版本")}>{state.selectedSources.map(source => <li key={sourceKey(source)}>
        <span>{t("{value1} · 资料版本 {value2}", { value1: source.title, value2: source.sourceRevision })}</span><button className={base.secondary} type="button" disabled={sourceDisabled}
          aria-label={t("移除来源：{value1}，版本 {value2}", { value1: source.title, value2: source.sourceRevision })} onClick={() => controller.selectSource(source, false)}>{t("移除")}</button></li>)}</ul>}
      <Pagination page={state.candidates.page} total={state.candidates.total} size={state.candidates.pageSize} busy={blocked} label={t("来源分页")} onPage={p => void controller.sources(p)} />
      <p id="plan-generation-reason" role="status" className={base.navigationHint}>{(generationHint ? t(generationHint) : null) ?? t("资料已选好，可以生成。生成可能产生费用。")}</p>
      <div className={styles.submit}><button className={base.primary} type="button"
        disabled={!!generationReason} aria-describedby="plan-generation-reason" title={(generationReason ? t(generationReason) : null) ?? t("根据所选资料生成营销方案")}
        onClick={() => void controller.generate()}>{state.uncertainRequest ? t("用原请求重试方案") : t("生成新方案（可能产生费用）")}</button>
        <span className={base.navigationHint}>{t("点击生成才会发起 AI 请求，可能产生费用。")}</span></div>
      {plan && !planMatchesSavedTask(plan, task) && active && !plan.outcomeUncertain && <p className={base.notice}>{t(planTaskBlockReason(plan, task) ?? "")}</p>}
    </section></details>
    <MarketingPlanTabActions navigation={props.navigation} tab="sources" nextLabel={selected ? t("下一项：查看已生成方案") : t("查看下一项：确认方案与历史")} />
    </div>
    <div className={base.resultLayout} {...planTabPanel(props.navigation, "review")}>
      <article className={`${base.main} ${base.card}`} aria-label={t("方案内容与版本")} data-marketing-location="review">
        <MarketingFlowHeading number="2.4" title={t("确认方案，前往成果预览")} description={t("核对内容主题和建议。已保存方案可直接继续；调整后请保存。")}
          status={state.pending === "save" ? t("正在保存方案…") : state.dirty ? t("方案有未保存修改") : ready ? t("当前任务可用 · 已保存方案版本 {value1}", { value1: selected.revision }) : selected ? t("请核对方案与当前任务版本") : t("等待可用方案")} />
        {ready && <div className={base.actions}>
          <p className={base.navigationHint} role="status">{t("任务内容未变，可沿用现有方案。下一步生成或查看文案、海报或落地页。")}</p>
          <button className={base.primary} type="button" disabled={!props.onContinueToContent} onClick={props.onContinueToContent}>{t("确认方案，进入成果预览 →")}</button>
        </div>}
        {!plan ? <p className={base.empty}>{t("生成后，方案重点和建议会显示在这里；已有方案可从历史记录找回。")}</p> : <>
          <div className={base.taskToolbar}><h3 className={base.cardTitle}>{t(planExecutionLabel(plan))}</h3>
            <button className={base.secondary} type="button" disabled={blocked} onClick={() => void controller.reload()}>{t("重新载入此方案")}</button></div>
          <p className={base.navigationHint}>{t("已保存方案版本 {value1}", { value1: state.selectedRevision ?? plan.resultRevision })}</p>
          {!planMatchesSavedTask(plan, task) && <p className={base.notice} role="status">{t(planTaskBlockReason(plan, task) ?? "")}</p>}
          {plan.outcomeUncertain && <p className={base.taskError} role="alert">{t("原模型执行结果不确定，费用可能已经发生。刷新只同步原请求，不创建新的方案请求。")}</p>}
          {plan.status === "failed" && !plan.outcomeUncertain && <p className={base.taskError} role="alert">{t("{value1}。历史记录已保留，新生成可能产生费用。", { value1: plan.failure === "MODEL_REFUSED" ? t("本次生成未完成，请调整资料后重试") : plan.failure === "MODEL_OUTPUT_INVALID" ? t("生成内容未通过资料校验，请检查资料后重试") : t("本次生成未完成，请确认资料和服务后重试") })}</p>}
          <details className={base.snapshot}><summary>{t("方案资料来源 · {value1} 份", { value1: plan.sources.length })}</summary>
            <p className={base.navigationHint}>{t("原方案来源任务版本 {value1} · 当前已保存任务版本 {value2}", { value1: plan.sourceRevision, value2: task.revision })}</p>
            <ul className={styles.sourceDetails}>{plan.sources.map(s => <li key={sourceKey(s)}><strong>{t("{value1} · 资料版本 {value2}", { value1: s.title, value2: s.sourceRevision })}</strong>
              <span>{s.kind === "shared" ? t("已批准共享") : t("私有资料")}</span></li>)}</ul></details>
          {selected && state.editor && <>
            <label className={base.field}>{t("查看已保存方案版本")}<select value={state.selectedRevision ?? ""} disabled={blocked || state.dirty}
              onChange={e => controller.selectRevision(Number(e.currentTarget.value))}>{state.detail!.versions.map(v => <option key={v.revision} value={v.revision}>{t("方案版本 {value1} · {value2} · {value3}", { value1: v.revision, value2: v.origin === "generated" ? t("AI 生成") : t("人工审阅"), value3: marketingTime(v.createdAt) })}</option>)}</select></label>
            <p className={base.navigationHint}>{editable ? t("可编辑最新版本的事实表述与建议；保存会追加新版本。原文引用及来源范围保持不变。") : t("当前选定保存版本为只读。仅请求者可审阅当前任务的最新方案。")}</p>
            <div className={styles.summaryGrid} aria-label={t("方案重点")}>
              {[{ title: "内容主题", values: state.editor.contentThemes }, { title: t("下一步建议"), values: state.editor.nextSteps }].map(group => <section key={group.title}>
                <h4>{t(group.title)}</h4>{group.values.length ? <ul>{group.values.map((text, i) => <li key={i}>{text}</li>)}</ul> : <p>{t("本版本暂无此项。")}</p>}
              </section>)}
            </div>
            <details className={styles.editorDisclosure}><summary>{t("查看依据与编辑完整方案 · {value1} 条引用事实{value2}", { value1: state.editor.observations.length, value2: state.dirty ? t(" · 有未保存修改") : "" })}</summary>
            <section className={styles.section} aria-label={t("有引用的资料事实")}><h4>{t("资料事实 · 有原文引用")}</h4>
              {!state.editor.observations.length && <p className={base.muted}>{t("本版本没有资料事实。")}</p>}
              {state.editor.observations.map((o, i) => {
                const source = plan.sources.find(s => s.sourceId === o.sourceId && s.sourceRevision === o.sourceRevision)!;
                const pages = source.pages.filter(p => p.start < o.end && p.end > o.start).map(p => p.page);
                return <div className={styles.fact} key={`${o.sourceId}-${o.start}-${i}`}><label className={base.field}>{t("事实 {value1} 的表述", { value1: i + 1 })}<textarea
                  className={base.generationEditor} rows={3} maxLength={300} value={o.text} readOnly={!editable} disabled={busy || !!props.sourceBusy}
                  onChange={e => controller.editObservation(i, e.currentTarget.value)} /></label>
                  <blockquote className={styles.quote}>{o.quote}</blockquote><p className={styles.citation}>{t("{value1} · 资料版本 {value2}", { value1: source.title, value2: o.sourceRevision })}{pages.length > 0 && t(" · 第 {value1} 页", { value1: pages.join("、") })}</p>
                  <p className={base.navigationHint}>{t("引用来自已保存资料，请核对表述含义。")}</p></div>;
              })}</section>
            {sections.map(({ field, title, help }) => <section className={styles.section} aria-label={t(title)} key={field}><h4>{t(title)}</h4><p className={base.navigationHint}>{t(help)}</p>
              {state.editor![field].length === 0 && <p className={base.muted}>{t("本版本暂无此项。")}</p>}
              {state.editor![field].map((text, i) => <div className={styles.editRow} key={i}><label className={base.field}>{t(title)} {i + 1}<textarea
                className={base.generationEditor} rows={3} maxLength={300} value={text} readOnly={!editable} disabled={busy || !!props.sourceBusy}
                onChange={e => controller.editItem(field, i, e.currentTarget.value)} /></label>
                {editable && <button className={base.secondary} type="button" disabled={blocked} aria-label={t("移除{value1} {value2}", { value1: t(title), value2: i + 1 })} onClick={() => controller.removeItem(field, i)}>{t("移除")}</button>}</div>)}
              {editable && <button className={base.secondary} type="button" disabled={blocked || state.editor![field].length >= 3}
                onClick={() => controller.addItem(field)}>{t("添加{value1}（最多 3 项）", { value1: t(title) })}</button>}</section>)}
            </details>
            {state.dirty && <p className={base.notice} role="status">{t("当前审阅输入尚未保存。切换方案需确认替换；离开、切换企业或会话会清空本地输入，请先保存或留存。")}</p>}
            {state.conflict && <p className={base.taskError}>{t("版本发生冲突，当前输入已保留且暂停保存。请先留存，再重新载入已保存的记录。")}</p>}
            <div className={base.actions} data-marketing-location="save-plan" tabIndex={-1}><button className={base.primary} type="button" disabled={blocked || !editable || !state.dirty || !controller.validEditor()}
              onClick={() => void controller.save()}>{state.pending === "save" ? t("正在保存方案…") : t("保存审阅为新方案版本")}</button>
              <button className={base.secondary} type="button" disabled={blocked || !rights.canExport || !enterprise.canExport || !plan.capabilities.canExport || !props.api.deliverExport}
                onClick={() => void controller.exportSelected()}>{t("导出方案")}</button></div>
            <p className={base.navigationHint}>{t("导出已保存方案版本 {value1}，不包含未保存输入。载入旧版本不会保存新版本；人工审阅不代表发布批准。", { value1: selected.revision })}</p>
            <details className={base.snapshot}><summary>{t("版本保存信息")}</summary><p className={base.muted}>{selected.origin === "generated" ? t("AI 生成") : t("人工编辑")} · {marketingTime(selected.createdAt)}</p></details>
          </>}
        </>}
      </article>
      <details className={`${base.card} ${base.disclosure}`}>
        <summary>{t("方案历史 · 共 {value1} 条{value2}", { value1: state.history.total, value2: plan ? t(" · 当前方案版本 {part1}", { part1: plan.resultRevision }) : "" })}</summary>
      <aside className={base.main} aria-label={t("方案请求历史")}><div className={base.taskToolbar}><h3 className={base.cardTitle}>{t("方案请求历史")}</h3>
        <button className={base.secondary} type="button" disabled={blocked} onClick={() => void controller.history()}>{t("刷新方案历史")}</button></div>
        {state.historyStatus === "loading" && <p role="status">{t("正在读取方案历史…")}</p>}
        {state.historyStatus === "error" && <p className={base.taskError}>{t("历史读取失败，请重试刷新方案历史。")}</p>}
        {state.historyStatus === "ready" && !state.history.items.length && <p className={base.muted}>{t("暂无已保存方案。选择授权资料后可手动生成第一份方案。")}</p>}
        <ol className={base.versions}>{state.history.items.map(p => <li key={p.planId}><button type="button" disabled={blocked}
          aria-pressed={plan?.planId === p.planId} onClick={() => void controller.choose(p.planId)}>
          <strong>{t("{value1} · 方案版本 {value2}", { value1: t(planExecutionLabel(p)), value2: p.resultRevision })}</strong>
          <span>{t("源任务版本 {value1} · {value2}", { value1: p.sourceRevision, value2: planMatchesSavedTask(p, task) ? t("已保存任务适用") : t("历史记录") })}</span><small>{marketingTime(p.createdAt)}</small></button></li>)}</ol>
        <Pagination page={state.history.page} total={state.history.total} size={state.history.pageSize} busy={blocked} label={t("方案历史分页")} onPage={p => void controller.history(p)} />
      </aside></details>
      <MarketingPlanTabActions navigation={props.navigation} tab="review" />
    </div>
  </section>;
}
function planUnavailableReason(props: MarketingPlanPanelProps): string {
  if (!props.sessionKey) return "请重新登录，核验当前会话后再查看方案。";
  if (!props.enterprise) return "请先选择有权访问的企业。";
  if (!props.task) return "请先保存或选择一条营销任务，再载入已有方案。";
  if (props.task.enterpriseId !== props.enterprise.id || !props.rights?.canView) return "当前账号没有此任务的方案查看权限，请重新选择已授权任务或联系企业管理员。";
  if (!props.api) return "方案服务尚未接入，请联系管理员完成装配。";
  return "正在核验当前任务和会话，请稍候再读取方案。";
}
function PlanUnavailable({ navigation, reason }: Pick<MarketingPlanPanelProps, "navigation"> & { reason: string }) {
  const t = useBusinessText(messages);
  return <section className={`${base.workbench} ${base.card} ${styles.panel}`} aria-label={t("营销洞察方案工作台")}
    hidden={!!navigation && !["sources", "review"].includes(navigation.active)}>
    <div {...planTabPanel(navigation, "sources")}>
    <MarketingFlowHeading number="2.3" title={t("选择来源资料，生成方案")} />
    <p className={base.muted} role="status">{t(reason)}</p>
    <button className={base.primary} type="button" disabled>{t("生成营销洞察方案")}</button>
    <MarketingPlanTabActions navigation={navigation} tab="sources" /></div>
    {navigation && <div {...planTabPanel(navigation, "review")}><p role="status">{t(reason)}</p>
      <MarketingPlanTabActions navigation={navigation} tab="review" /></div>}</section>;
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
  if (!props.api || !props.sessionKey || !props.enterprise || !props.task || props.task.enterpriseId !== props.enterprise.id || !props.rights?.canView)
    return <PlanUnavailable navigation={props.navigation} reason={planUnavailableReason(props)} />;
  return <PlanSession key={planBinding(props)} {...props} />;
}
