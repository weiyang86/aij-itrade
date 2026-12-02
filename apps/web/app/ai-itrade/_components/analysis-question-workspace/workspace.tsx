"use client";

import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { formatOverviewTime } from "../business-overview/model";
import type { OverviewRecord } from "../business-overview/types";
import { statusLabels } from "../business-questions/model";
import { createBusinessQuestionsController, type BusinessQuestionsController, type BusinessQuestionsState } from "../business-questions/state";
import { metricLabels, questions, type BusinessQuestionsProps, type QuestionDetail, type QuestionId } from "../business-questions/types";
import { ShellIcon, type ShellIconName } from "../shell/Icon";
import styles from "./workspace.module.css";

export type AnalysisQuestionWorkspaceProps = BusinessQuestionsProps & {
  onOpenSource?: (row: OverviewRecord) => void;
  onOpenRag?: () => void;
  onOpenLakehouse?: () => void;
};
type ViewProps = {
  props: AnalysisQuestionWorkspaceProps;
  state: BusinessQuestionsState;
  controller: BusinessQuestionsController;
};
const questionIcons: Record<QuestionId, ShellIconName> = {
  q1: "analysis", q2: "marketing", q3: "trade", q4: "knowledge", q5: "database",
};

/** Opening/closing this native dialog never mounts, starts or resets the question owner. */
function QuestionHistory({ state: s, controller: c }: Pick<ViewProps, "state" | "controller">) {
  const dialog = useRef<HTMLDialogElement>(null), trigger = useRef<HTMLButtonElement>(null);
  return <>
    <button ref={trigger} type="button" className={styles.button} disabled={s.denied} aria-haspopup="dialog"
      onClick={() => dialog.current?.showModal()}><ShellIcon name="chat" />问数历史</button>
    <dialog ref={dialog} className={styles.historyDialog} aria-label="本人的问数历史" onClose={() => trigger.current?.focus()}>
      <header className={styles.dialogHeading}><h2>本人的问数历史</h2>
        <button type="button" className={styles.button} onClick={() => dialog.current?.close()}>关闭</button></header>
      <HistoryContents state={s} controller={c} onOpened={() => dialog.current?.close()} />
    </dialog>
  </>;
}

export function HistoryContents({ state: s, controller: c, onOpened }: Pick<ViewProps, "state" | "controller"> & { onOpened?: () => void }) {
  const blocked = !!s.pending || s.denied;
  return <div className={styles.historyBody}>
    <p className={styles.muted}>每次列表、详情和导出均由服务端重新核验来源权限。</p>
    <button type="button" className={styles.button} disabled={blocked} onClick={() => void c.page()}>刷新历史</button>
    {s.pending === "history" && <p role="status">正在加载第 {s.requestedPage} 页历史…</p>}
    {s.error && <p role="alert" className={styles.error}>{s.error}</p>}
    {s.history && <>
      <p className={styles.muted}>共 {s.history.total} 条 · 每页 {s.history.pageSize} 条</p>
      {s.history.items.length === 0 ? <p className={styles.empty}>暂无已保存问数。可选择预设问题，明确点击运行问数。</p>
        : <ul className={styles.historyList}>{s.history.items.map(item => <li key={item.id}>
          <button type="button" disabled={blocked} aria-pressed={s.detail?.question.id === item.id}
            onClick={() => { void c.open(item.id); onOpened?.(); }}>
            <strong>{item.title}</strong><span>{item.questionId.toUpperCase()} · {statusLabels[item.status]} · {formatOverviewTime(item.createdAt)}</span>
            <small>记录：{item.id}</small>
          </button>
        </li>)}</ul>}
      <nav className={styles.pagination} aria-label="问数历史分页">
        <button type="button" className={styles.button} disabled={blocked || s.history.page <= 1} onClick={() => void c.page(s.history!.page - 1)}>上一页</button>
        <span aria-live="polite">第 {s.history.page} 页 / {Math.max(1, Math.ceil(s.history.total / s.history.pageSize))} 页</span>
        <button type="button" className={styles.button} disabled={blocked || s.history.page * s.history.pageSize >= s.history.total} onClick={() => void c.page(s.history!.page + 1)}>下一页</button>
      </nav>
    </>}
  </div>;
}

function SavedAnswer({ detail: d, props, blocked }: { detail: QuestionDetail; props: AnalysisQuestionWorkspaceProps; blocked: boolean }) {
  const q = d.question;
  return <>
    <header className={styles.savedHeading}><span className={styles.eyebrow}>已保存的问数快照 · {q.questionId.toUpperCase()}</span>
      <h3>{q.title}</h3><p className={styles.recordId}>记录：{q.id}</p>
      <p className={styles.status} role="status" data-status={q.status}>{statusLabels[q.status]}</p>
    </header>
    {(q.status === "queued" || q.status === "running") && <p className={styles.empty}>尚无已完成答案，可手动同步原 Run。结果未知时请保留当前请求。</p>}
    {q.status === "failed" && <p className={styles.error} role="alert">本次问数未生成有效答案。错误码：{q.errorCode ?? "未提供"}。原 Run 与 Trace 保留；同步原 Run 不会自动重新收费。</p>}
    {q.status === "empty" && <p className={styles.empty}>本次统计范围暂无记录，已保存空快照，未调用模型。</p>}
    {d.answer && <section className={styles.answer} aria-label="待人工核实的模型叙述">
      <h4>待人工核实的模型叙述</h4><p className={styles.summary}>{d.answer.summary}</p>
      <div className={styles.answerLists}>
        <section><h4>主要依据</h4><ul>{d.answer.observations.map(item => <li key={item.metricId}>
          <strong>{metricLabels[item.metricId]} · {item.value.toLocaleString("zh-CN")}</strong><span>{item.text}</span>
        </li>)}</ul></section>
        <section><h4>建议后续人工核实</h4>{d.answer.nextChecks.length ? <ol>{d.answer.nextChecks.map((item, index) => <li key={`${item.metricId}:${index}`}>
          <strong>{metricLabels[item.metricId]}</strong><span>{item.text}</span>
        </li>)}</ol> : <p className={styles.muted}>此答案未提供后续人工检查项。</p>}</section>
      </div>
    </section>}
    <section className={styles.snapshot} aria-label="保存时的事实数量"><h4>保存时的事实数量</h4>
      <dl className={styles.facts}>{d.snapshot.metrics.map(metric => <div key={metric.id}>
        <dt>{metricLabels[metric.id]}</dt><dd>{metric.value?.toLocaleString("zh-CN") ?? "未提供"}</dd>
      </div>)}</dl>
      <div className={styles.range}>
        <p>统计范围：{formatOverviewTime(d.snapshot.from)}（含）至 {formatOverviewTime(d.snapshot.to)}（不含）</p>
        <p>显示时区：{d.snapshot.timeZone} · 截止时间：{formatOverviewTime(d.snapshot.asOf)}</p>
        <p>记录范围：{d.snapshot.recordVisibility === "own-or-assigned" ? "本人及明确分派的记录" : "当前授权企业记录"}</p>
        {d.snapshot.synthetic && <p className={styles.synthetic}>合成测试数据，不代表真实业务统计。</p>}
      </div>
      <details className={styles.details}><summary>统计口径</summary>{d.snapshot.metrics.map(metric => <div key={metric.id}>
        <h5>{metricLabels[metric.id]}</h5><p>{metric.definition}</p><p>时间字段：{metric.timeField} · 去重字段：{metric.dedupKey}</p>
      </div>)}</details>
    </section>
    <section className={styles.sources} aria-label="统计来源"><h4>统计来源</h4>
      <p className={styles.muted}>本次去重父记录共 {d.snapshot.sourceRecordIds.length} 条，展示 {d.snapshot.sources.length} 条引用（最多十条）。事实总数来自完整快照，不以引用条数替代。</p>
      {!props.onOpenSource && <p className={styles.muted}>来源打开入口尚未接入，可查看已保存的来源标识。</p>}
      {d.snapshot.sources.length === 0 && <p className={styles.muted}>此快照没有展示来源引用。</p>}
      <ul>{d.snapshot.sources.map(row => <li key={`${row.metricId}:${row.id}`}>
        <button type="button" className={styles.sourceButton} disabled={blocked || !props.onOpenSource} onClick={() => props.onOpenSource?.(row)}>{row.title}</button>
        <small>{metricLabels[row.metricId]} · {formatOverviewTime(row.createdAt)}</small>
        <small>引用 ID：{row.id} · 父记录 ID：{row.recordId}</small>
      </li>)}</ul>
      <details className={styles.details}><summary>全部去重父记录 ID（{d.snapshot.sourceRecordIds.length}）</summary>
        <ul className={styles.recordIds}>{d.snapshot.sourceRecordIds.map(id => <li key={id}>{id}</li>)}</ul>
      </details>
    </section>
    <details className={styles.details}><summary>运行与记录信息</summary>
      <dl className={styles.runInfo}><div><dt>问题</dt><dd>{q.questionId.toUpperCase()} · {q.title}</dd></div>
        <div><dt>记录</dt><dd>{q.id}</dd></div><div><dt>Run</dt><dd>{q.runId ?? "未关联"}</dd></div>
        <div><dt>Trace</dt><dd>{q.traceId ?? "未提供"}</dd></div><div><dt>创建时间</dt><dd>{formatOverviewTime(q.createdAt)}</dd></div>
        <div><dt>更新时间</dt><dd>{formatOverviewTime(q.updatedAt)}</dd></div></dl>
    </details>
  </>;
}

export function AnalysisQuestionWorkspaceView({ props, state: s, controller: c }: ViewProps) {
  const busy = !!s.pending, blocked = busy || s.denied;
  const canExecute = props.permissions.operate && props.executeAllowed && props.readRunAllowed;
  const d = s.detail, selected = questions[s.selected];
  const exportReason = !props.onExport ? "宿主导出尚未接入" : !props.permissions.export ? "缺少导出权限" : null;
  return <section className={styles.workspace} aria-label="AI 经营问数" aria-busy={busy}>
    <header className={styles.sectionHeading}><h2><ShellIcon name="chat" />AI 经营问数</h2><QuestionHistory state={s} controller={c} /></header>
    <div className={styles.layout}>
      <section className={styles.bank} aria-label="选择预设问题"><h3>5 个预设经营问题</h3>
        <ul>{(Object.keys(questions) as QuestionId[]).map(id => <li key={id}>
          <button type="button" className={styles.questionButton} aria-pressed={s.selected === id} disabled={blocked || !!s.binding} onClick={() => c.select(id)}>
            <ShellIcon name={questionIcons[id]} /><span>{questions[id].title}</span><span className={styles.arrow}><ShellIcon name="chevron-down" /></span>
          </button>
        </li>)}</ul>
        <p className={styles.bankHint}>仅统计当前企业及当前账号可见的已保存业务记录。</p>
      </section>
      <article className={styles.answerPanel} aria-label="问数答案">
        <header className={styles.answerHeading}><ShellIcon name="analysis" /><h3>{selected.title}</h3></header>
        <div className={styles.answerBody}>
          <div className={styles.controls}>
            <button type="button" className={`${styles.button} ${styles.primary}`} disabled={blocked || !canExecute} onClick={() => void c.submit()}><ShellIcon name="chat" />{s.binding ? "重试原请求（沿用请求键）" : "运行问数"}</button>
            {s.binding && <button type="button" className={styles.button} disabled={blocked || !canExecute} onClick={() => c.newQuestion()}>另建一次问数</button>}
            <span className={styles.muted}>当前选题 {s.selected.toUpperCase()}</span>
          </div>
          {!canExecute && <p className={styles.readonly} role="status">当前为只读模式。可查看已授权历史；发起和同步原 Run 需要业务操作、AI 执行及 Run 读取权限。</p>}
          {exportReason && <p className={styles.muted}>导出只读：{exportReason}。</p>}
          {s.binding && <p className={styles.binding}>已绑定 {s.binding.questionId.toUpperCase()}。请求失败、结果未知或重复操作均沿用原请求键；另建可能产生一次新的模型调用。</p>}
          {s.error && <p className={styles.error} role="alert">{s.error}</p>}
          {s.notice && <p className={styles.muted} role="status">{s.notice}</p>}
          {s.pending === "create" && <p role="status">正在提交原请求并读取状态…</p>}
          {s.pending === "detail" && <p role="status">正在重新核验并加载详情…</p>}
          {s.pending === "refresh" && <p role="status">正在同步同一个 Run，不会另建模型请求…</p>}
          {s.pending === "export" && <p role="status">正在重新核验来源及导出权限…</p>}
          {!d && s.pending !== "detail" && <div className={styles.empty}>
            <h4>{s.binding ? "原请求尚无已确认的答案" : "尚未展示问数答案"}</h4>
            <p>{s.binding ? "请保留原请求键，重试原请求或从问数历史核对已保存记录。" : "选择预设问题后点击运行问数，或打开问数历史查看已保存的快照。"}</p>
          </div>}
          {d && <>
            {d.question.questionId !== s.selected && <p className={styles.distinction}>当前选题为 {s.selected.toUpperCase()}「{selected.title}」；正在查看的已保存记录属于 {d.question.questionId.toUpperCase()}「{d.question.title}」，该快照不属于当前选题。</p>}
            <div className={styles.savedControls}>
              <button type="button" className={styles.button} disabled={blocked || !canExecute} onClick={() => void c.refresh()}>同步原 Run</button>
              <button type="button" className={styles.button} disabled={blocked || !!exportReason} title={exportReason ?? "重新核验来源后导出业务 JSON"} onClick={() => void c.exportVersion()}>导出 JSON</button>
            </div>
            <SavedAnswer detail={d} props={props} blocked={blocked} />
          </>}
          <footer className={styles.footer}>
            <button type="button" className={styles.button} disabled={blocked || !props.onOpenRag} title={!props.onOpenRag ? "当前未提供已授权资料入口" : undefined} onClick={props.onOpenRag}><ShellIcon name="knowledge" />查经营资料</button>
            <button type="button" className={styles.button} disabled={blocked || !props.onOpenLakehouse} title={!props.onOpenLakehouse ? "当前未提供已授权湖仓入口" : undefined} onClick={props.onOpenLakehouse}><ShellIcon name="database" />查看指标血缘</button>
          </footer>
          <p className={styles.footnote}>数量不代表收入、增长或效率；模型叙述仅供人工核实，不构成法律结论。</p>
        </div>
      </article>
    </div>
  </section>;
}

function QuestionSession(props: AnalysisQuestionWorkspaceProps & { enterprise: NonNullable<BusinessQuestionsProps["enterprise"]> }) {
  const [controller] = useState(() => createBusinessQuestionsController({ ...props, enterpriseId: props.enterprise.id, synthetic: props.enterprise.synthetic }));
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
  useLayoutEffect(() => { void controller.start(); return () => controller.dispose(); }, [controller]);
  useEffect(() => { controller.setApi(props.api); }, [controller, props.api]);
  useEffect(() => { controller.setOnExport(props.onExport); }, [controller, props.onExport]);
  return <AnalysisQuestionWorkspaceView props={props} state={state} controller={controller} />;
}

/** Exactly the original panel's private identity and all-permission boundary. */
export function AnalysisQuestionWorkspace(props: AnalysisQuestionWorkspaceProps) {
  if (!props.enterprise || !props.sessionKey || !props.permissions.view) return <section className={styles.workspace} aria-label="AI 经营问数"><h2>AI 经营问数</h2><p role="status">请选择已授权企业并核验登录及查看权限。</p></section>;
  const key = JSON.stringify([props.sessionKey, props.enterprise.id, props.enterprise.synthetic, props.permissions.view, props.permissions.operate, props.permissions.export, props.executeAllowed, props.readRunAllowed, !!props.onExport]);
  return <QuestionSession key={key} {...props} enterprise={props.enterprise} />;
}
