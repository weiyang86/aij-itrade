"use client";
import { useBusinessText } from "../business-locale/context";
import { formatOverviewTime } from "../business-overview/model";
import { ShellIcon } from "../shell/Icon";
import { messages } from "./messages";
import type { OperatingSummaryController, OperatingSummaryState } from "./summary-state";
import s from "./workspace.module.css";

export function OperatingSummaryPanels({ state, controller, openAllowed, selected }: {
  state: OperatingSummaryState; controller?: OperatingSummaryController; openAllowed: boolean; selected?: "todo" | "risk" | "advice";
}) {
  const t = useBusinessText(messages), value = state.value;
  const checks = value?.documents.items.flatMap(row => row.checks.map(check => ({ ...check, record: row.record }))) ?? [];
  const pendingDocs = value?.documents.items.filter(row => row.state === "needs-analysis") ?? [];
  const pendingLeads = value?.leads.items.filter(row => row.status === "new" || row.status === "contacted") ?? [];
  const count = (text: string, amount: number) => <p className={s.summaryCount}><strong>{amount}</strong><span>{t(text)}</span></p>;
  const open = (id: string, title: string) => <button type="button" className={s.recordLink} disabled={!openAllowed || !controller || state.pending || state.denied}
    onClick={() => controller?.open(id)} aria-label={t("打开原始记录：{value0}", { value0: title })}>{title}<span aria-hidden="true"> →</span></button>;
  const status = !value && <p role={state.error ? "alert" : "status"} className={state.error ? s.error : s.muted}>{t(state.error ?? (state.pending ? "正在读取风险与待办…" : "载入当前企业概览后读取风险与待办。"))}</p>;
  const scope = value && <div className={s.summaryScope}>
    <p>{t("汇总窗口：{value0}（含）至 {value1}（不含）", { value0: formatOverviewTime(value.from), value1: formatOverviewTime(value.to) })}</p>
    <p>{t("窗口截止：{value0} · 状态读取：{value1} · Asia/Shanghai", { value0: formatOverviewTime(value.asOf), value1: formatOverviewTime(value.readAt) })}</p>
    <p>{value.recordVisibility === "enterprise" ? t("当前授权企业记录") : t("本人及明确分派记录")}</p>
  </div>;
  return <>
    <section className={`${s.panel} ${s.risk}`} aria-label={t("贸易风险提醒")} hidden={!!selected && selected !== "risk"}>{!selected && <div className={s.panelHeading}><h2><ShellIcon name="bell" />{t("贸易风险提醒")}</h2><span className={s.badge}>{t("保存记录")}</span></div>}
      {status}{value && <>
        {count("已保存分析待核对项", checks.length)}
        {checks.length > 0 ? <ul className={s.summaryRows}>{checks.slice(0, 3).map(check => <li key={`${check.record.id}:${check.id}`}><strong>{check.title}</strong>{open(check.record.id, check.record.title)}</li>)}</ul>
          : <p className={s.muted}>{t("已载入的可用分析中暂无此类核对项；未分析文档仍需核对。")}</p>}
        <details className={s.summaryDefinition}><summary>{t("汇总口径与未载入范围")}</summary>
          <p>{t("仅含当前版本最新保存分析的资料缺口与物流核对项，仍须人工判断。")}</p>
          <p>{t("已载入窗口内最近 {value0} / {value1} 份文档；其中 {value2} 份有可用当前版本分析。", { value0: value.documents.loaded, value1: value.documents.total, value2: value.documents.items.filter(row => row.state === "analyzed").length })}</p>
          <p>{t("每份文档最多读取最近 20 次分析；未载入历史的文档 {value0} 份。仅展示前 3 项原始记录入口。", { value0: value.documents.items.filter(row => row.state === "history-not-loaded").length })}</p>
          {scope}
        </details>
      </>}
      {state.error && !state.denied && <button type="button" className={s.recordLink} disabled={state.pending} onClick={() => void controller?.refresh()}>{t("重试风险与待办")}</button>}
    </section>
    <section className={`${s.panel} ${s.todo}`} aria-label={t("业务待办")} hidden={!!selected && selected !== "todo"}>{!selected && <div className={s.panelHeading}><h2><ShellIcon name="home" />{t("业务待办")}</h2><span className={s.badge}>{t("保存记录")}</span></div>}
      {status}{value && <>
        <div className={s.summaryCounts}>{count("待分析文档", pendingDocs.length)}{count("待继续跟进线索", pendingLeads.length)}</div>
        <ul className={s.summaryRows}>{[...pendingDocs.map(row => row.record), ...pendingLeads].slice(0, 3).map(row => <li key={row.id}>{open(row.id, row.title)}</li>)}</ul>
        <details className={s.summaryDefinition}><summary>{t("汇总口径与未载入范围")}</summary>
          <p>{t("仅汇总已载入范围并展示前 3 条入口，非全量或今日新增待办。")}</p>
          <p>{t("已载入窗口内最近 {value0} / {value1} 份文档。", { value0: value.documents.loaded, value1: value.documents.total })}</p>
          <p>{t("已载入窗口内最近 {value0} / {value1} 条线索；待跟进 {value2}，已联系 {value3}。", { value0: value.leads.loaded, value1: value.leads.total, value2: value.leads.items.filter(row => row.status === "new").length, value3: value.leads.items.filter(row => row.status === "contacted").length })}</p>
          <p>{t("待分析指已载入文档没有可用当前版本分析；排除正在处理及历史未载入。")}</p>
          <p>{t("分析处理中 {value0} 份；历史未载入 {value1} 份，不能判断是否待分析。", { value0: value.documents.items.filter(row => row.state === "in-progress").length, value1: value.documents.items.filter(row => row.state === "history-not-loaded").length })}</p>
          <p>{t("线索按保存状态 new / contacted 计入，qualified / closed 不计入。")}</p>
          {scope}
        </details>
      </>}
    </section>
  </>;
}
