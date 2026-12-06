"use client";
import { useBusinessText } from "../business-locale/context";
import { messages } from "./messages";
import { fixedQuestionTitle } from "../business-questions/title-text";
import { metricDefinition } from "../business-overview/metric-text";
import { localizeMessage } from "../business-overview/ui-text";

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
  const t = useBusinessText(messages);
  const dialog = useRef<HTMLDialogElement>(null), trigger = useRef<HTMLButtonElement>(null);
  return <>
    <button ref={trigger} type="button" className={styles.button} disabled={s.denied} aria-haspopup="dialog"
      onClick={() => dialog.current?.showModal()}><ShellIcon name="chat" />{t("问数历史")}</button>
    <dialog ref={dialog} className={styles.historyDialog} aria-label={t("本人的问数历史")} onClose={() => trigger.current?.focus()}>
      <header className={styles.dialogHeading}><h2>{t("本人的问数历史")}</h2>
        <button type="button" className={styles.button} onClick={() => dialog.current?.close()}>{t("关闭")}</button></header>
      <HistoryContents state={s} controller={c} onOpened={() => dialog.current?.close()} />
    </dialog>
  </>;
}

export function HistoryContents({ state: s, controller: c, onOpened }: Pick<ViewProps, "state" | "controller"> & { onOpened?: () => void }) {
  const t = useBusinessText(messages);
  const blocked = !!s.pending || s.denied;
  return <div className={styles.historyBody}>
    <p className={styles.muted}>{t("每次列表、详情和导出均由服务端重新核验来源权限。")}</p>
    <button type="button" className={styles.button} disabled={blocked} onClick={() => void c.page()}>{t("刷新历史")}</button>
    {s.pending === "history" && <p role="status">{t("正在加载第 {value0} 页历史…", { value0: s.requestedPage })}</p>}
    {localizeMessage(t, s.error) && <p role="alert" className={styles.error}>{localizeMessage(t, s.error)}</p>}
    {s.history && <>
      <p className={styles.muted}>{t("共 {value0} 条 · 每页 {value1} 条", { value0: s.history.total, value1: s.history.pageSize })}</p>
      {s.history.items.length === 0 ? <p className={styles.empty}>{t("暂无已保存问数。可选择预设问题，明确点击运行问数。")}</p>
        : <ul className={styles.historyList}>{s.history.items.map(item => <li key={item.id}>
          <button type="button" disabled={blocked} aria-pressed={s.detail?.question.id === item.id}
            onClick={() => { void c.open(item.id); onOpened?.(); }}>
            <strong>{fixedQuestionTitle(t, item)}</strong><span>{item.questionId.toUpperCase()} · {t(statusLabels[item.status])} · {formatOverviewTime(item.createdAt)}</span>
            <small>{t("记录：{value0}", { value0: item.id })}</small>
          </button>
        </li>)}</ul>}
      <nav className={styles.pagination} aria-label={t("问数历史分页")}>
        <button type="button" className={styles.button} disabled={blocked || s.history.page <= 1} onClick={() => void c.page(s.history!.page - 1)}>{t("上一页")}</button>
        <span aria-live="polite">{t("第 {value0} 页 / {value1} 页", { value0: s.history.page, value1: Math.max(1, Math.ceil(s.history.total / s.history.pageSize)) })}</span>
        <button type="button" className={styles.button} disabled={blocked || s.history.page * s.history.pageSize >= s.history.total} onClick={() => void c.page(s.history!.page + 1)}>{t("下一页")}</button>
      </nav>
    </>}
  </div>;
}

function SavedAnswer({ detail: d, props, blocked }: { detail: QuestionDetail; props: AnalysisQuestionWorkspaceProps; blocked: boolean }) {
  const t = useBusinessText(messages);
  const q = d.question;
  return <>
    <header className={styles.savedHeading}><span className={styles.eyebrow}>{t("已保存的问数快照 · {value0}", { value0: q.questionId.toUpperCase() })}</span>
      <h3>{fixedQuestionTitle(t, q)}</h3><p className={styles.recordId}>{t("记录：{value0}", { value0: q.id })}</p>
      <p className={styles.status} role="status" data-status={q.status}>{t(statusLabels[q.status])}</p>
    </header>
    {(q.status === "queued" || q.status === "running") && <p className={styles.empty}>{t("尚无已完成答案，可手动同步原 Run。结果未知时请保留当前请求。")}</p>}
    {q.status === "failed" && <p className={styles.error} role="alert">{t("本次问数未生成有效答案。错误码：{value0}。原 Run 与 Trace 保留；同步原 Run 不会自动重新收费。", { value0: q.errorCode ?? t("未提供") })}</p>}
    {q.status === "empty" && <p className={styles.empty}>{t("本次统计范围暂无记录，已保存空快照，未调用模型。")}</p>}
    {d.answer && <section className={styles.answer} aria-label={t("待人工核实的模型叙述")}>
      <h4>{t("待人工核实的模型叙述")}</h4><p className={styles.summary}>{d.answer.summary}</p>
      <div className={styles.answerLists}>
        <section><h4>{t("主要依据")}</h4><ul>{d.answer.observations.map(item => <li key={item.metricId}>
          <strong>{t(metricLabels[item.metricId])} · {item.value.toLocaleString("zh-CN")}</strong><span>{item.text}</span>
        </li>)}</ul></section>
        <section><h4>{t("建议后续人工核实")}</h4>{d.answer.nextChecks.length ? <ol>{d.answer.nextChecks.map((item, index) => <li key={`${item.metricId}:${index}`}>
          <strong>{t(metricLabels[item.metricId])}</strong><span>{item.text}</span>
        </li>)}</ol> : <p className={styles.muted}>{t("此答案未提供后续人工检查项。")}</p>}</section>
      </div>
    </section>}
    <section className={styles.snapshot} aria-label={t("保存时的事实数量")}><h4>{t("保存时的事实数量")}</h4>
      <dl className={styles.facts}>{d.snapshot.metrics.map(metric => <div key={metric.id}>
        <dt>{t(metricLabels[metric.id])}</dt><dd>{metric.value?.toLocaleString("zh-CN") ?? t("未提供")}</dd>
      </div>)}</dl>
      <div className={styles.range}>
        <p>{t("统计范围：{value0}（含）至 {value1}（不含）", { value0: formatOverviewTime(d.snapshot.from), value1: formatOverviewTime(d.snapshot.to) })}</p>
        <p>{t("显示时区：{value0} · 截止时间：{value1}", { value0: d.snapshot.timeZone, value1: formatOverviewTime(d.snapshot.asOf) })}</p>
        <p>{t("记录范围：{value0}", { value0: d.snapshot.recordVisibility === "own-or-assigned" ? t("本人及明确分派的记录") : t("当前授权企业记录") })}</p>
        {d.snapshot.synthetic && <p className={styles.synthetic}>{t("合成测试数据，不代表真实业务统计。")}</p>}
      </div>
      <details className={styles.details}><summary>{t("统计口径")}</summary>{d.snapshot.metrics.map(metric => <div key={metric.id}>
        <h5>{t(metricLabels[metric.id])}</h5><p>{metricDefinition(t, metric)}</p><p>{t("时间字段：{value0} · 去重字段：{value1}", { value0: metric.timeField, value1: metric.dedupKey })}</p>
      </div>)}</details>
    </section>
    <section className={styles.sources} aria-label={t("统计来源")}><h4>{t("统计来源")}</h4>
      <p className={styles.muted}>{t("本次去重父记录共 {value0} 条，展示 {value1} 条引用（最多十条）。事实总数来自完整快照，不以引用条数替代。", { value0: d.snapshot.sourceRecordIds.length, value1: d.snapshot.sources.length })}</p>
      {!props.onOpenSource && <p className={styles.muted}>{t("来源打开入口尚未接入，可查看已保存的来源标识。")}</p>}
      {d.snapshot.sources.length === 0 && <p className={styles.muted}>{t("此快照没有展示来源引用。")}</p>}
      <ul>{d.snapshot.sources.map(row => <li key={`${row.metricId}:${row.id}`}>
        <button type="button" className={styles.sourceButton} disabled={blocked || !props.onOpenSource} onClick={() => props.onOpenSource?.(row)}>{row.title}</button>
        <small>{t(metricLabels[row.metricId])} · {formatOverviewTime(row.createdAt)}</small>
        <small>{t("引用 ID：{value0} · 父记录 ID：{value1}", { value0: row.id, value1: row.recordId })}</small>
      </li>)}</ul>
      <details className={styles.details}><summary>{t("全部去重父记录 ID（{value0}）", { value0: d.snapshot.sourceRecordIds.length })}</summary>
        <ul className={styles.recordIds}>{d.snapshot.sourceRecordIds.map(id => <li key={id}>{id}</li>)}</ul>
      </details>
    </section>
    <details className={styles.details}><summary>{t("运行与记录信息")}</summary>
      <dl className={styles.runInfo}><div><dt>{t("问题")}</dt><dd>{q.questionId.toUpperCase()} · {fixedQuestionTitle(t, q)}</dd></div>
        <div><dt>{t("记录")}</dt><dd>{q.id}</dd></div><div><dt>Run</dt><dd>{q.runId ?? t("未关联")}</dd></div>
        <div><dt>Trace</dt><dd>{q.traceId ?? t("未提供")}</dd></div><div><dt>{t("创建时间")}</dt><dd>{formatOverviewTime(q.createdAt)}</dd></div>
        <div><dt>{t("更新时间")}</dt><dd>{formatOverviewTime(q.updatedAt)}</dd></div></dl>
    </details>
  </>;
}

export function AnalysisQuestionWorkspaceView({ props, state: s, controller: c }: ViewProps) {
  const t = useBusinessText(messages);
  const busy = !!s.pending, blocked = busy || s.denied;
  const canExecute = props.permissions.operate && props.executeAllowed && props.readRunAllowed;
  const d = s.detail, selected = questions[s.selected];
  const exportReason = !props.onExport ? t("宿主导出尚未接入") : !props.permissions.export ? t("缺少导出权限") : null;
  return <section className={styles.workspace} aria-label={t("AI 经营问数")} aria-busy={busy}>
    <header className={styles.sectionHeading}><h2><ShellIcon name="chat" />{t("AI 经营问数")}</h2><QuestionHistory state={s} controller={c} /></header>
    <div className={styles.layout}>
      <section className={styles.bank} aria-label={t("选择预设问题")}><h3>{t("5 个预设经营问题")}</h3>
        <ul>{(Object.keys(questions) as QuestionId[]).map(id => <li key={id}>
          <button type="button" className={styles.questionButton} aria-pressed={s.selected === id} disabled={blocked || !!s.binding} onClick={() => c.select(id)}>
            <ShellIcon name={questionIcons[id]} /><span>{t(questions[id].title)}</span><span className={styles.arrow}><ShellIcon name="chevron-down" /></span>
          </button>
        </li>)}</ul>
        <p className={styles.bankHint}>{t("仅统计当前企业及当前账号可见的已保存业务记录。")}</p>
      </section>
      <article className={styles.answerPanel} aria-label={t("问数答案")}>
        <header className={styles.answerHeading}><ShellIcon name="analysis" /><h3>{t(selected.title)}</h3></header>
        <div className={styles.answerBody}>
          <div className={styles.controls}>
            <button type="button" className={`${styles.button} ${styles.primary}`} disabled={blocked || !canExecute} onClick={() => void c.submit()}><ShellIcon name="chat" />{s.binding ? t("重试原请求（沿用请求键）") : t("运行问数")}</button>
            {s.binding && <button type="button" className={styles.button} disabled={blocked || !canExecute} onClick={() => c.newQuestion()}>{t("另建一次问数")}</button>}
            <span className={styles.muted}>{t("当前选题 {value0}", { value0: s.selected.toUpperCase() })}</span>
          </div>
          {!canExecute && <p className={styles.readonly} role="status">{t("当前为只读模式。可查看已授权历史；发起和同步原 Run 需要业务操作、AI 执行及 Run 读取权限。")}</p>}
          {exportReason && <p className={styles.muted}>{t("导出只读：{value0}。", { value0: exportReason })}</p>}
          {s.binding && <p className={styles.binding}>{t("已绑定 {value0}。请求失败、结果未知或重复操作均沿用原请求键；另建可能产生一次新的模型调用。", { value0: s.binding.questionId.toUpperCase() })}</p>}
          {localizeMessage(t, s.error) && <p className={styles.error} role="alert">{localizeMessage(t, s.error)}</p>}
          {localizeMessage(t, s.notice) && <p className={styles.muted} role="status">{localizeMessage(t, s.notice)}</p>}
          {s.pending === "create" && <p role="status">{t("正在提交原请求并读取状态…")}</p>}
          {s.pending === "detail" && <p role="status">{t("正在重新核验并加载详情…")}</p>}
          {s.pending === "refresh" && <p role="status">{t("正在同步同一个 Run，不会另建模型请求…")}</p>}
          {s.pending === "export" && <p role="status">{t("正在重新核验来源及导出权限…")}</p>}
          {!d && s.pending !== "detail" && <div className={styles.empty}>
            <h4>{s.binding ? t("原请求尚无已确认的答案") : t("尚未展示问数答案")}</h4>
            <p>{s.binding ? t("请保留原请求键，重试原请求或从问数历史核对已保存记录。") : t("选择预设问题后点击运行问数，或打开问数历史查看已保存的快照。")}</p>
          </div>}
          {d && <>
            {d.question.questionId !== s.selected && <p className={styles.distinction}>{t("当前选题为 {value0}「{value1}」；正在查看的已保存记录属于 {value2}「{value3}」，该快照不属于当前选题。", { value0: s.selected.toUpperCase(), value1: t(selected.title), value2: d.question.questionId.toUpperCase(), value3: fixedQuestionTitle(t, d.question) })}</p>}
            <div className={styles.savedControls}>
              <button type="button" className={styles.button} disabled={blocked || !canExecute} onClick={() => void c.refresh()}>{t("同步原 Run")}</button>
              <button type="button" className={styles.button} disabled={blocked || !!exportReason} title={exportReason ?? t("重新核验来源后导出业务 JSON")} onClick={() => void c.exportVersion()}>{t("导出 JSON")}</button>
            </div>
            <SavedAnswer detail={d} props={props} blocked={blocked} />
          </>}
          <footer className={styles.footer}>
            <button type="button" className={styles.button} disabled={blocked || !props.onOpenRag} title={!props.onOpenRag ? t("当前未提供已授权资料入口") : undefined} onClick={props.onOpenRag}><ShellIcon name="knowledge" />{t("查经营资料")}</button>
            <button type="button" className={styles.button} disabled={blocked || !props.onOpenLakehouse} title={!props.onOpenLakehouse ? t("当前未提供已授权湖仓入口") : undefined} onClick={props.onOpenLakehouse}><ShellIcon name="database" />{t("查看指标血缘")}</button>
          </footer>
          <p className={styles.footnote}>{t("数量不代表收入、增长或效率；模型叙述仅供人工核实，不构成法律结论。")}</p>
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
  const t = useBusinessText(messages);
  if (!props.enterprise || !props.sessionKey || !props.permissions.view) return <section className={styles.workspace} aria-label={t("AI 经营问数")}><h2>{t("AI 经营问数")}</h2><p role="status">{t("请选择已授权企业并核验登录及查看权限。")}</p></section>;
  const key = JSON.stringify([props.sessionKey, props.enterprise.id, props.enterprise.synthetic, props.permissions.view, props.permissions.operate, props.permissions.export, props.executeAllowed, props.readRunAllowed, !!props.onExport]);
  return <QuestionSession key={key} {...props} enterprise={props.enterprise} />;
}
