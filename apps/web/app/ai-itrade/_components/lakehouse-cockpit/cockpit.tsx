"use client";
import { useBusinessText } from "../business-locale/context";
import { messages } from "./messages";
import { localizeMessage } from "../business-overview/ui-text";

import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { CSSProperties } from "react";
import { ShellIcon } from "../shell/Icon";
import { businessRoutes, relations, ruleById, rules, tableById, tables } from "./catalog";
import type { GraphMode, RuleId, Topic } from "./catalog";
import { LakehouseGraph } from "./graph";
import { createGovernanceController, initialUiState } from "./state";
import type { GovernanceController, GovernanceUiState } from "./state";
import type { LakehouseCockpitProps, RuleAssessment } from "./types";
import s from "./cockpit.module.css";

const cx = (...classes: (string | false | undefined)[]) => classes.filter(Boolean).join(" ");
const button = cx(s.lakeButton);
const initial = initialUiState();

/** Host identity/enterprise changes destroy drafts, responses, dialog, slot and animation state. */
export function LakehouseCockpit(props: LakehouseCockpitProps) {
  const key = JSON.stringify([props.sessionKey, props.enterprise?.id, props.permissions.view, props.permissions.operate, props.permissions.export, props.permissions.manage]);
  return <ScopedCockpit key={key} {...props} />;
}
function ScopedCockpit(props: LakehouseCockpitProps) {
  const enterpriseId = props.enterprise?.id ?? "";
  const { view, operate, export: mayExport, manage } = props.permissions;
  const controller = useMemo(() => props.api && enterpriseId && props.sessionKey && view
    ? createGovernanceController({ api: props.api, enterpriseId, permissions: { view, operate, export: mayExport, manage }, onExport: props.onExport }) : null,
  [props.api, enterpriseId, props.sessionKey, view, operate, mayExport, manage, props.onExport]);
  const state = useSyncExternalStore(controller?.subscribe ?? (() => () => {}), controller?.getSnapshot ?? (() => initial), () => initial);
  useEffect(() => { void controller?.start(); return () => controller?.dispose(); }, [controller]);
  return <LakehouseCockpitView props={props} state={state} controller={controller} />;
}

export function LakehouseCockpitView({ props, state, controller }: { props: LakehouseCockpitProps; state: GovernanceUiState; controller: GovernanceController | null }) {
  const t = useBusinessText(messages);
  const [tab, setTab] = useState(props.initialBatch ? "batches" : "schema"), [batchVisited, setBatchVisited] = useState(!!props.initialBatch);
  const [mode, setMode] = useState<GraphMode>("impact"), [topic, setTopic] = useState<Topic>("all");
  const [selected, setSelected] = useState("ods_industry_document"), [focus, setFocus] = useState("");
  const inspector = useRef<HTMLElement>(null), queue = useRef<HTMLElement>(null), returnToNode = useRef(false);
  const tabPrefix = useId(), rule = ruleById.get(state.selectedCase)!;
  const current = state.view?.rules.find(item => item.id === state.selectedCase), quality = state.view?.assessment;
  const canWrite = props.permissions.operate && props.permissions.manage && !!controller && !state.denied;
  const busy = !!state.pending || state.loading;
  const table = tableById.get(selected)!;
  const sourceScope = t("本地治理演练 · 本人合成样例");
  useEffect(() => {
    if (returnToNode.current) { document.getElementById(`lake-node-${selected}`)?.focus({ preventScroll: true }); returnToNode.current = false; }
  }, [selected, mode]);
  const selectCase = (id: RuleId) => {
    controller?.selectCase(id); setMode("impact"); setSelected(ruleById.get(id)!.path[0]); setFocus(""); setTab("schema");
  };
  const selectNode = (id: string, focusNode = false) => {
    if (!tableById.has(id)) return;
    if (mode === "impact" && !(rule.path as readonly string[]).includes(id)) setMode("atlas");
    if (topic !== "all") setTopic("all");
    setSelected(id); setFocus(id); setTab("schema"); returnToNode.current = focusNode;
  };
  const openBusiness = (route: string) => { if (businessRoutes.has(route)) props.onOpenBusiness?.(route); };
  const selectTab = (id: string) => { setTab(id); if (id === "batches") setBatchVisited(true); };
  const jump = (id: string) => { selectTab(id); inspector.current?.scrollIntoView({ block: "nearest", behavior: "instant" }); inspector.current?.focus({ preventScroll: true }); };

  if (!props.enterprise || !props.sessionKey) return <section className={cx(s.root, s.lakePage)}><h1>{t("数据湖仓")}</h1><p>{t("请选择已授权企业并完成登录。")}</p></section>;
  if (!props.permissions.view || state.denied) return <section className={cx(s.root, s.lakePage)}><h1>{t("数据湖仓")}</h1><p role="alert">{localizeMessage(t, state.error) || t("当前无湖仓治理查看权限，请核对授权。")}</p></section>;
  return <div className={cx(s.root, s.lakePage)}>
    <header className={s.lakeHeading}><div><div className={s.lakeContext}><span className={s.lakeWorkspaceDot} /><span>{props.enterprise.name}</span><i /><span>{sourceScope}</span></div>
      <h1>{t("数据湖仓")}</h1><p>{t("发现异常，追溯源字段，复核下游业务用数。")}</p></div>
      <div className={s.lakeHeadingActions}>{props.onOpenRag && <button className={button} type="button" onClick={props.onOpenRag}><ShellIcon name="knowledge" />{t("知识检索")}</button>}
        {canWrite ? <button className={cx(button, s.lakePrimary)} type="button" disabled={busy || !state.view || !!state.retry} onClick={() => void controller?.scan()}><ShellIcon name="trade" />{state.pending === "check" ? t("正在运行质量检查…") : t("运行质量检查")}</button> : <span className={s.lakeReadOnly}>{t("只读模式 · 处置需要运营与管理授权")}</span>}
        <button className={button} type="button" disabled={!controller || busy} onClick={() => void controller?.read()}>{state.loading ? t("正在读取…") : t("刷新评估")}</button>
      </div>
    </header>
    <div className={s.scope}>{(state.view?.scopeStatement ? t(state.view.scopeStatement) : "") || (state.loading ? t("正在读取本人治理演练评估；不会自动运行质量检查。") : t("治理服务未读取。逻辑目录为架构元数据，业务数据未接入。"))}</div>
    {localizeMessage(t, state.error) && <div className={s.error} role="alert"><span>{localizeMessage(t, state.error)}</span>{state.retry && <button className={button} type="button" disabled={busy || !canWrite} onClick={() => void controller?.retry()}>{t("使用原请求编号重试")}</button>}</div>}
    <div className={s.lakeKpis}>
      <button className={cx(s.lakeKpi, s.lakeKpiQuality)} type="button" onClick={() => jump("rules")} style={{ "--lake-score": `${quality?.score ?? 0}%` } as CSSProperties}>
        <span className={s.lakeKpiLabel}><ShellIcon name="trade" />{t("校验通过率")}</span><strong className={s.lakeKpiValue}>{quality ? quality.score.toFixed(1) : "—"}<small>%</small></strong>
        <span className={s.lakeKpiNote}>{quality ? t("{value0} / {value1} 条参检记录通过", { value0: quality.passed, value1: quality.tested }) : t("等待服务端评估")}</span><span className={s.lakeScoreRing} aria-hidden="true" />
      </button>
      <button className={cx(s.lakeKpi, s.lakeKpiAlerts)} type="button" onClick={() => { if (state.view) selectCase(state.view.rules.find(item => item.failed > 0)?.id ?? "source"); queue.current?.focus({ preventScroll: true }); }}>
        <span className={s.lakeKpiLabel}><ShellIcon name="bell" />{t("待处置问题")}</span><strong className={s.lakeKpiValue}>{quality?.openRules ?? "—"}</strong><span className={s.lakeKpiNote}>{quality ? t("{value0} 项高优先级 · 本人演练", { value0: quality.high }) : t("等待服务端评估")}</span>
      </button>
      <button className={cx(s.lakeKpi, s.lakeKpiImpact)} type="button" onClick={() => { setMode("impact"); queue.current?.focus({ preventScroll: true }); }}>
        <span className={s.lakeKpiLabel}><ShellIcon name="analysis" />{t("受影响业务")}</span><strong className={s.lakeKpiValue}>{quality?.impact ?? "—"}</strong><span className={s.lakeKpiNote}>{t("合成案例涉及的逻辑下游")}</span>
      </button>
      <button className={s.lakeKpi} type="button" onClick={() => { setMode("atlas"); setTopic("all"); setFocus(""); }}>
        <span className={s.lakeKpiLabel}><ShellIcon name="database" />{t("逻辑图谱")}</span><strong className={s.lakeKpiValue}>{tables.length}<small>{t("节点")}</small></strong><span className={s.lakeKpiNote}>{t("{value0} 条关系 · 架构元数据/未接入", { value0: relations.length })}</span>
      </button>
    </div>
    <div className={s.lakeCockpitGrid}>
      <LakehouseGraph caseId={state.selectedCase} selected={selected} mode={mode} topic={topic} focus={focus} hasRisk={!!current?.failed}
        onMode={view => { setMode(view); if (view === "impact") setSelected(rule.path[0]); }}
        onTopic={value => { setTopic(value); setFocus(""); if (value !== "all") setSelected({ compliance: "dws_trade_compliance", market: "dws_market_signals", operations: "dws_trade_operations" }[value]); }} onSelect={selectNode} />
      <aside className={s.lakeQueue} ref={queue} tabIndex={-1} aria-label={t("治理工作队列")}>
        <div className={s.lakeQueueHeading}><div><h2>{t("治理工作队列")}</h2><p>{quality ? t("{value0} 项待处置 · {value1} 项通过", { value0: quality.openRules, value1: 3 - quality.openRules }) : t("等待服务端评估")}</p></div><span className={s.lakeQueueIcon}><ShellIcon name="trade" /></span></div>
        <div className={s.lakeQueueItems} role="group" aria-label={t("治理问题")}>{rules.map(definition => {
          const item = state.view?.rules.find(row => row.id === definition.id), severity = item ? item.failed > 0 ? definition.severity : "resolved" : "";
          return <button className={s.lakeCase} key={definition.id} type="button" aria-pressed={state.selectedCase === definition.id} disabled={!controller} onClick={() => selectCase(definition.id)}>
            <span className={cx(s.lakeCaseDot, s[severity])} /><span className={s.lakeCaseCopy}><strong>{t(definition.name)}</strong><small>{t(definition.consumer)} · {definition.code}</small></span><span className={cx(s.lakeCaseState, s[severity])}>{item ? item.failed ? definition.severity === "critical" ? t("高") : t("中") : t("通过") : t("未读取")}</span>
          </button>;
        })}</div>
        <div className={cx(s.lakeCaseDetail, !!current?.failed && s.lakeCaseOpen)}><div className={s.lakeCaseDetailHeading}><span>{current?.failed ? t("业务影响") : t("复核结果")}</span><code>{current?.failedRowIds[0] || "—"}</code></div>
          <p>{current ? current.failed ? t(rule.consequence) : t("{value0} / {value1} 条参检记录通过 · {value2} 条隔离", { value0: current.passed, value1: current.tested, value2: current.isolated }) : t("当前仅展示逻辑影响路径，尚无服务端治理评估。")}</p>
          <div className={s.lakeCaseOutput}><span>{t(rule.downstream)}</span><strong>{current?.passed ?? "—"}</strong></div><div className={s.lakeCaseOwner}><span>{t("责任角色")}</span><strong>{t(rule.owner)}</strong></div>
          <div className={s.lakeCaseActions}><button className={cx(button, s.lakePrimary)} type="button" disabled={!current || busy || !!state.retry} onClick={() => controller?.openEvidence(state.selectedCase)}>{current?.failed && canWrite ? t("查看证据并处置") : t("查看治理证据")}</button>
            {props.onOpenBusiness && <button className={button} type="button" onClick={() => openBusiness(rule.route)}>{t("打开业务 →")}</button>}</div>
        </div>
      </aside>
    </div>
    <div className={s.runStatus} role="status" aria-live="polite">{state.pending === "check" ? t("质量检查请求处理中；以服务端结果为准。") : state.pending === "repair" ? t("正在提交规范修复并复核…") : state.operation
      ? t("{value0}已由服务端保存 · {value1} · 版本 {value2} → {value3}{value4}", { value0: state.operation.operation === "check" ? t("检查") : t("处置复核"), value1: state.operation.id, value2: state.operation.revisionBefore, value3: state.operation.revisionAfter, value4: state.replay ? t(" · 同请求回放，未再次写入") : "" })
      : t("尚未在本次会话运行检查。刷新仅读取已保存状态。")}</div>
    <section className={s.lakeInspector} ref={inspector} tabIndex={-1} aria-label={t("湖仓检查器")}>
      <div className={s.lakeInspectorTabs} role="tablist" aria-label={t("湖仓详情")}>{[["schema", t("字段与关系")], ["rules", t("质量规则")], ["batches", t("治理批次")], ["logs", t("处置记录")]].map(([id, label], index, all) => <button key={id}
        type="button" id={`${tabPrefix}-${id}`} role="tab" aria-selected={tab === id} aria-controls={`${tabPrefix}-${id}-panel`} tabIndex={tab === id ? 0 : -1}
        onClick={() => selectTab(id)} onKeyDown={event => { const next = event.key === "ArrowRight" ? (index + 1) % 4 : event.key === "ArrowLeft" ? (index + 3) % 4 : event.key === "Home" ? 0 : event.key === "End" ? 3 : -1;
          if (next >= 0) { event.preventDefault(); selectTab(all[next][0]); document.getElementById(`${tabPrefix}-${all[next][0]}`)?.focus(); } }}>{label}</button>)}</div>
      {tab === "schema" && <div role="tabpanel" id={`${tabPrefix}-schema-panel`} aria-labelledby={`${tabPrefix}-schema`}>
        <div className={s.lakeInspectorHead}><div><h2><ShellIcon name="database" />{t(table.name)}</h2><p><code>{table.id}</code><span>{table.code} · {t(table.layer)}</span><span>{t("逻辑视图/未接入")}</span></p></div>
          {table.route && props.onOpenBusiness && <button className={button} type="button" onClick={() => openBusiness(table.route)}>{t("打开关联模块 →")}</button>}</div>
        <div className={s.lakeTableRules}>{rules.filter(item => (item.path as readonly string[]).includes(table.id)).map(item => <button className={button} key={item.id} type="button" disabled={!state.view || busy || !!state.retry} onClick={() => controller?.openEvidence(item.id)}>{item.code} · {state.view?.rules.find(row => row.id === item.id)?.failed ? t("存在异常") : state.view ? t("通过复核") : t("未读取")}</button>)}</div>
        <div className={s.lakeDetailGrid}><div><h3>{t("字段结构 · 逻辑定义")}</h3><div className={s.tableScroll}><table className={s.detailTable}><thead><tr><th scope="col">{t("字段名")}</th><th scope="col">{t("类型")}</th><th scope="col">{t("含义")}</th></tr></thead><tbody>{table.fields.map(([field, type, description]) => <tr key={field} className={mode === "impact" && rule.fields[table.level] === field ? s.lakeHighlightField : undefined}><td><code>{field}</code></td><td>{type}</td><td>{t(description)}{mode === "impact" && rule.fields[table.level] === field && <span>{t(" · 影响字段")}</span>}</td></tr>)}</tbody></table></div></div>
          <div><h3>{t("表间关系 · 逻辑映射")}</h3><div className={s.lakeRelationColumns}>{(["from", "to"] as const).map(direction => {
            const items = relations.filter(edge => direction === "from" ? edge.to === table.id : edge.from === table.id);
            return <div className={s.lakeRelatives} key={direction}><h4>{direction === "from" ? t("上游表") : t("下游表")}<span>{items.length}</span></h4>{items.length ? items.map(edge => <button className={s.lakeRelation} key={edge.id} type="button" onClick={() => selectNode(edge[direction], true)}>
              <span><strong>{t(tableById.get(edge[direction])!.name)}</strong><small>{t(edge.transform)}</small></span><span>→</span><code>{edge.fromKey} → {edge.toKey}</code>{"mappedKeys" in edge && edge.mappedKeys && <code>{edge.mappedKeys[0]} → {edge.mappedKeys[1]}</code>}
            </button>) : <p className={s.empty}>{t("本层无关联表。")}</p>}</div>;
          })}</div></div></div>
      </div>}
      {tab === "rules" && <div role="tabpanel" id={`${tabPrefix}-rules-panel`} aria-labelledby={`${tabPrefix}-rules`}><div className={s.lakeInspectorHead}><div><h2>{t("质量规则 · 固定 V1")}</h2><p>{t("通过率 = 通过行数 ÷ 参检行数。隔离行保留原始证据，退出参检口径。")}</p></div></div>
        <div className={s.lakeRuleGrid}>{rules.map(definition => { const item = state.view?.rules.find(row => row.id === definition.id); return <article key={definition.id} className={s.lakeRuleCard}>
          <span><code>{definition.code} · V1</code><strong>{t(definition.dimension)}</strong></span><p>{t(definition.remediation)}</p><div><span>{item ? t("{value0} / {value1} · {value2} 条隔离", { value0: item.passed, value1: item.tested, value2: item.isolated }) : t("等待服务端评估")}</span>
            <button className={button} type="button" disabled={!item || busy || !!state.retry} onClick={() => controller?.openEvidence(definition.id)}>{t("查看治理证据")}</button></div></article>; })}</div>
      </div>}
      <div role="tabpanel" id={`${tabPrefix}-batches-panel`} aria-labelledby={`${tabPrefix}-batches`} hidden={tab !== "batches"}>{batchVisited && <><div className={s.lakeInspectorHead}><div><h2>{t("行业资料治理批次")}</h2><p>{t("以下沿用已授权来源与批次记录；与本人合成演练独立。")}</p></div></div>{props.batchView}</>}</div>
      {tab === "logs" && <div role="tabpanel" id={`${tabPrefix}-logs-panel`} aria-labelledby={`${tabPrefix}-logs`}><div className={s.lakeInspectorHead}><div><h2>{t("处置记录")}</h2><p>{t("服务端保存的运行编号、版本、经办人和字段差异；导出由原审计入口记录。")}</p></div>
        <button className={button} type="button" disabled={!props.permissions.export || !props.permissions.manage || !props.onExport || !state.view || busy} onClick={() => void controller?.export()}>{state.pending === "export" ? t("正在导出…") : t("导出治理记录 CSV")}</button></div>
        {(!props.permissions.export || !props.permissions.manage) && <p className={s.meta}>{t("当前账号没有治理导出授权。")}</p>}
        {!props.onExport && <p className={s.meta}>{t("治理导出尚未接入宿主下载入口。")}</p>}
        {state.view?.history.items.length ? <div className={s.records}>{state.view.history.items.map(run => <article className={s.record} key={run.id}><div><strong>{run.operation === "check" ? t("质量检查") : t("{value0} 处置并复核", { value0: (run.ruleId && ruleById.get(run.ruleId)?.code) ?? "" })}</strong><code>{run.id}</code></div>
          <p>{t("{value0}/{value1} → {value2}/{value3} · 版本 {value4} → {value5} · 固定规则 V{value6}", { value0: run.before.passed, value1: run.before.tested, value2: run.after.passed, value3: run.after.tested, value4: run.revisionBefore, value5: run.revisionAfter, value6: run.ruleVersion })}</p><p>{t("经办成员 {value0} · ", { value0: run.actorMemberId })}<time dateTime={run.createdAt}>{run.createdAt}</time>{t(" · 本地治理演练")}</p>
          {run.rowsChanged.map((diff, index) => <p key={`${diff.rowId}-${index}`}><code>{diff.rowId} · {diff.field}</code>：{String(diff.before) || t("空值")} → {String(diff.after)}</p>)}</article>)}</div> : <p className={s.empty}>{state.view ? t("尚无已保存处置记录，请按需运行质量检查。") : t("处置记录尚未读取。")}</p>}
        {state.view && <nav className={s.pagination} aria-label={t("治理记录分页")}><button className={button} type="button" disabled={busy || state.view.history.page <= 1} onClick={() => void controller?.read(state.view!.history.page - 1)}>{t("上一页")}</button><span>{t("第 {value0} 页 · 共 {value1} 条 · CSV 上限 500 条", { value0: state.view.history.page, value1: state.view.history.total })}</span><button className={button} type="button" disabled={busy || state.view.history.page * state.view.history.pageSize >= state.view.history.total} onClick={() => void controller?.read(state.view!.history.page + 1)}>{t("下一页")}</button></nav>}
      </div>}
    </section>
    {state.evidence && state.evidenceView && controller && <EvidenceDialog state={state} controller={controller} canWrite={canWrite} />}
  </div>;
}

function EvidenceDialog({ state, controller, canWrite }: { state: GovernanceUiState; controller: GovernanceController; canWrite: boolean }) {
  const t = useBusinessText(messages);
  const dialog = useRef<HTMLDialogElement>(null), title = useId();
  const item = state.evidenceView!.rules.find(rule => rule.id === state.evidence)!;
  const rule = item.rule, stale = state.evidenceRevision !== state.view?.revision || state.conflict;
  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const node = dialog.current; node?.showModal();
    return () => { node?.close(); if (previous?.isConnected) previous.focus({ preventScroll: true }); };
  }, []);
  return <dialog ref={dialog} className={s.dialog} aria-labelledby={title} onCancel={event => { event.preventDefault(); controller.closeEvidence(); }}>
    <header className={s.dialogHeader}><h2 id={title}>{t(rule.name)}</h2><button className={button} type="button" disabled={!!state.pending} onClick={() => controller.closeEvidence()} aria-label={t("关闭治理证据")}>{t("关闭 ×")}</button></header>
    <div className={s.lakeEvidenceState}><span>{rule.code} · V1</span><span>{item.failed ? t("待处置") : t("通过复核")}</span><span>{t("本地治理演练 · 本人合成样例")}</span><span>{t("证据版本 {value0}", { value0: state.evidenceRevision ?? "" })}</span></div>
    <p>{t(rule.consequence)}</p><dl className={s.evidenceInfo}><dt>{t("责任角色")}</dt><dd>{t(rule.owner)}</dd><dt>{t("涉及业务")}</dt><dd>{t(rule.consumer)}</dd><dt>{t("参检结果")}</dt><dd>{t("{value0} / {value1} 条通过 · {value2} 条隔离", { value0: item.passed, value1: item.tested, value2: item.isolated })}</dd><dt>{t("处置依据")}</dt><dd>{t(rule.remediation)}</dd></dl>
    <h3>{t("字段级影响路径 · 逻辑视图/未接入")}</h3><div className={s.lakeEvidencePath}>{rule.path.map((id, index) => <span key={id}><strong>{t(tableById.get(id)?.name || id)}</strong><code>{rule.fields[index]}</code></span>)}</div>
    <h3>{t("行级证据与规范修复预览")}</h3><EvidenceRows item={item} />
    <p className={s.meta}>{t("规范修复仅更新本人持久化合成样例，保留原始行；不会修改行业资料、线索、渠道事件或逻辑物理表。")}</p>
    {localizeMessage(t, state.error) && <p className={s.error} role="alert">{localizeMessage(t, state.error)}</p>}
    {stale && <div className={s.conflict}><p>{t("原证据与确认输入已保留。请先重读，再载入当前证据并重新确认。")}</p><button className={button} type="button" disabled={!!state.pending || state.loading} onClick={() => void controller.read()}>{t("重读并保留输入")}</button>
      <button className={button} type="button" disabled={!!state.pending || state.loading || state.view?.revision === state.evidenceRevision || !!state.retry} onClick={() => controller.useCurrentEvidence()}>{t("载入当前版本证据")}</button></div>}
    {item.failed > 0 && canWrite ? <div className={s.confirmArea}><label><input type="checkbox" checked={state.confirmed} disabled={!!state.pending || !!state.retry} onChange={event => controller.confirm(event.currentTarget.checked)} />{t("我已核对当前证据，确认按上述规范修复本人合成演练数据。")}</label>
      <button className={cx(button, s.lakePrimary)} type="button" disabled={!state.confirmed || !!state.pending || state.loading || stale || !!state.retry} onClick={() => void controller.repair()}>{state.pending === "repair" ? t("正在处置并复核…") : t(rule.fixLabel)}</button></div> : <p className={s.meta}>{item.failed ? t("只读模式，处置需要运营与管理授权。") : t("该规则当前已通过服务端复核。")}</p>}
    {state.retry && <button className={button} type="button" disabled={!!state.pending || !canWrite} onClick={() => void controller.retry()}>{t("使用原请求编号重试")}</button>}
  </dialog>;
}
function EvidenceRows({ item }: { item: RuleAssessment }) {
  const t = useBusinessText(messages);
  return <div className={s.tableScroll}><table className={s.detailTable}><thead><tr>{[t("记录编号"), t("数据摘要"), t("当前字段值"), t("检查结果"), t("建议值或动作"), t("原始证据")].map((label, columnIndex) => <th scope="col" key={columnIndex}>{label}</th>)}</tr></thead><tbody>{item.rows.map(row => {
    const proposed = item.proposedRepairs.find(repair => repair.rowId === row.id), failed = item.failedRowIds.includes(row.id);
    return <tr key={row.id}><td><code>{row.id}</code></td><td>{row.name}<small className={s.synthetic}>{t("合成样例")}</small></td><td>{row[item.rule.field] || t("空值")}</td><td>{row.quarantined ? t("已隔离") : failed ? t("未通过") : t("通过")}</td><td>{proposed?.after || "—"}</td><td><code>{row.raw[item.rule.field] || t("空值")}</code></td></tr>;
  })}</tbody></table></div>;
}
