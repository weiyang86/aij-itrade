"use client";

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
  const [tab, setTab] = useState(props.initialBatch ? "batches" : "schema"), [batchVisited, setBatchVisited] = useState(!!props.initialBatch);
  const [mode, setMode] = useState<GraphMode>("impact"), [topic, setTopic] = useState<Topic>("all");
  const [selected, setSelected] = useState("ods_industry_document"), [focus, setFocus] = useState("");
  const inspector = useRef<HTMLElement>(null), queue = useRef<HTMLElement>(null), returnToNode = useRef(false);
  const tabPrefix = useId(), rule = ruleById.get(state.selectedCase)!;
  const current = state.view?.rules.find(item => item.id === state.selectedCase), quality = state.view?.assessment;
  const canWrite = props.permissions.operate && props.permissions.manage && !!controller && !state.denied;
  const busy = !!state.pending || state.loading;
  const table = tableById.get(selected)!;
  const sourceScope = "本地治理演练 · 本人合成样例";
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

  if (!props.enterprise || !props.sessionKey) return <section className={cx(s.root, s.lakePage)}><h1>数据湖仓</h1><p>请选择已授权企业并完成登录。</p></section>;
  if (!props.permissions.view || state.denied) return <section className={cx(s.root, s.lakePage)}><h1>数据湖仓</h1><p role="alert">{state.error || "当前无湖仓治理查看权限，请核对授权。"}</p></section>;
  return <div className={cx(s.root, s.lakePage)}>
    <header className={s.lakeHeading}><div><div className={s.lakeContext}><span className={s.lakeWorkspaceDot} /><span>{props.enterprise.name}</span><i /><span>{sourceScope}</span></div>
      <h1>数据湖仓</h1><p>发现异常，追溯源字段，复核下游业务用数。</p></div>
      <div className={s.lakeHeadingActions}>{props.onOpenRag && <button className={button} type="button" onClick={props.onOpenRag}><ShellIcon name="knowledge" />知识检索</button>}
        {canWrite ? <button className={cx(button, s.lakePrimary)} type="button" disabled={busy || !state.view || !!state.retry} onClick={() => void controller?.scan()}><ShellIcon name="trade" />{state.pending === "check" ? "正在运行质量检查…" : "运行质量检查"}</button> : <span className={s.lakeReadOnly}>只读模式 · 处置需要运营与管理授权</span>}
        <button className={button} type="button" disabled={!controller || busy} onClick={() => void controller?.read()}>{state.loading ? "正在读取…" : "刷新评估"}</button>
      </div>
    </header>
    <div className={s.scope}>{state.view?.scopeStatement || (state.loading ? "正在读取本人治理演练评估；不会自动运行质量检查。" : "治理服务未读取。逻辑目录为架构元数据，业务数据未接入。")}</div>
    {state.error && <div className={s.error} role="alert"><span>{state.error}</span>{state.retry && <button className={button} type="button" disabled={busy || !canWrite} onClick={() => void controller?.retry()}>使用原请求编号重试</button>}</div>}
    <div className={s.lakeKpis}>
      <button className={cx(s.lakeKpi, s.lakeKpiQuality)} type="button" onClick={() => jump("rules")} style={{ "--lake-score": `${quality?.score ?? 0}%` } as CSSProperties}>
        <span className={s.lakeKpiLabel}><ShellIcon name="trade" />校验通过率</span><strong className={s.lakeKpiValue}>{quality ? quality.score.toFixed(1) : "—"}<small>%</small></strong>
        <span className={s.lakeKpiNote}>{quality ? `${quality.passed} / ${quality.tested} 条参检记录通过` : "等待服务端评估"}</span><span className={s.lakeScoreRing} aria-hidden="true" />
      </button>
      <button className={cx(s.lakeKpi, s.lakeKpiAlerts)} type="button" onClick={() => { if (state.view) selectCase(state.view.rules.find(item => item.failed > 0)?.id ?? "source"); queue.current?.focus({ preventScroll: true }); }}>
        <span className={s.lakeKpiLabel}><ShellIcon name="bell" />待处置问题</span><strong className={s.lakeKpiValue}>{quality?.openRules ?? "—"}</strong><span className={s.lakeKpiNote}>{quality ? `${quality.high} 项高优先级 · 本人演练` : "等待服务端评估"}</span>
      </button>
      <button className={cx(s.lakeKpi, s.lakeKpiImpact)} type="button" onClick={() => { setMode("impact"); queue.current?.focus({ preventScroll: true }); }}>
        <span className={s.lakeKpiLabel}><ShellIcon name="analysis" />受影响业务</span><strong className={s.lakeKpiValue}>{quality?.impact ?? "—"}</strong><span className={s.lakeKpiNote}>合成案例涉及的逻辑下游</span>
      </button>
      <button className={s.lakeKpi} type="button" onClick={() => { setMode("atlas"); setTopic("all"); setFocus(""); }}>
        <span className={s.lakeKpiLabel}><ShellIcon name="database" />逻辑图谱</span><strong className={s.lakeKpiValue}>{tables.length}<small>节点</small></strong><span className={s.lakeKpiNote}>{relations.length} 条关系 · 架构元数据/未接入</span>
      </button>
    </div>
    <div className={s.lakeCockpitGrid}>
      <LakehouseGraph caseId={state.selectedCase} selected={selected} mode={mode} topic={topic} focus={focus} hasRisk={!!current?.failed}
        onMode={view => { setMode(view); if (view === "impact") setSelected(rule.path[0]); }}
        onTopic={value => { setTopic(value); setFocus(""); if (value !== "all") setSelected({ compliance: "dws_trade_compliance", market: "dws_market_signals", operations: "dws_trade_operations" }[value]); }} onSelect={selectNode} />
      <aside className={s.lakeQueue} ref={queue} tabIndex={-1} aria-label="治理工作队列">
        <div className={s.lakeQueueHeading}><div><h2>治理工作队列</h2><p>{quality ? `${quality.openRules} 项待处置 · ${3 - quality.openRules} 项通过` : "等待服务端评估"}</p></div><span className={s.lakeQueueIcon}><ShellIcon name="trade" /></span></div>
        <div className={s.lakeQueueItems} role="group" aria-label="治理问题">{rules.map(definition => {
          const item = state.view?.rules.find(row => row.id === definition.id), severity = item ? item.failed > 0 ? definition.severity : "resolved" : "";
          return <button className={s.lakeCase} key={definition.id} type="button" aria-pressed={state.selectedCase === definition.id} disabled={!controller} onClick={() => selectCase(definition.id)}>
            <span className={cx(s.lakeCaseDot, s[severity])} /><span className={s.lakeCaseCopy}><strong>{definition.name}</strong><small>{definition.consumer} · {definition.code}</small></span><span className={cx(s.lakeCaseState, s[severity])}>{item ? item.failed ? definition.severity === "critical" ? "高" : "中" : "通过" : "未读取"}</span>
          </button>;
        })}</div>
        <div className={cx(s.lakeCaseDetail, !!current?.failed && s.lakeCaseOpen)}><div className={s.lakeCaseDetailHeading}><span>{current?.failed ? "业务影响" : "复核结果"}</span><code>{current?.failedRowIds[0] || "—"}</code></div>
          <p>{current ? current.failed ? rule.consequence : `${current.passed} / ${current.tested} 条参检记录通过 · ${current.isolated} 条隔离` : "当前仅展示逻辑影响路径，尚无服务端治理评估。"}</p>
          <div className={s.lakeCaseOutput}><span>{rule.downstream}</span><strong>{current?.passed ?? "—"}</strong></div><div className={s.lakeCaseOwner}><span>责任角色</span><strong>{rule.owner}</strong></div>
          <div className={s.lakeCaseActions}><button className={cx(button, s.lakePrimary)} type="button" disabled={!current || busy || !!state.retry} onClick={() => controller?.openEvidence(state.selectedCase)}>{current?.failed && canWrite ? "查看证据并处置" : "查看治理证据"}</button>
            {props.onOpenBusiness && <button className={button} type="button" onClick={() => openBusiness(rule.route)}>打开业务 →</button>}</div>
        </div>
      </aside>
    </div>
    <div className={s.runStatus} role="status" aria-live="polite">{state.pending === "check" ? "质量检查请求处理中；以服务端结果为准。" : state.pending === "repair" ? "正在提交规范修复并复核…" : state.operation
      ? `${state.operation.operation === "check" ? "检查" : "处置复核"}已由服务端保存 · ${state.operation.id} · 版本 ${state.operation.revisionBefore} → ${state.operation.revisionAfter}${state.replay ? " · 同请求回放，未再次写入" : ""}`
      : "尚未在本次会话运行检查。刷新仅读取已保存状态。"}</div>
    <section className={s.lakeInspector} ref={inspector} tabIndex={-1} aria-label="湖仓检查器">
      <div className={s.lakeInspectorTabs} role="tablist" aria-label="湖仓详情">{[["schema", "字段与关系"], ["rules", "质量规则"], ["batches", "治理批次"], ["logs", "处置记录"]].map(([id, label], index, all) => <button key={id}
        type="button" id={`${tabPrefix}-${id}`} role="tab" aria-selected={tab === id} aria-controls={`${tabPrefix}-${id}-panel`} tabIndex={tab === id ? 0 : -1}
        onClick={() => selectTab(id)} onKeyDown={event => { const next = event.key === "ArrowRight" ? (index + 1) % 4 : event.key === "ArrowLeft" ? (index + 3) % 4 : event.key === "Home" ? 0 : event.key === "End" ? 3 : -1;
          if (next >= 0) { event.preventDefault(); selectTab(all[next][0]); document.getElementById(`${tabPrefix}-${all[next][0]}`)?.focus(); } }}>{label}</button>)}</div>
      {tab === "schema" && <div role="tabpanel" id={`${tabPrefix}-schema-panel`} aria-labelledby={`${tabPrefix}-schema`}>
        <div className={s.lakeInspectorHead}><div><h2><ShellIcon name="database" />{table.name}</h2><p><code>{table.id}</code><span>{table.code} · {table.layer}</span><span>逻辑视图/未接入</span></p></div>
          {table.route && props.onOpenBusiness && <button className={button} type="button" onClick={() => openBusiness(table.route)}>打开关联模块 →</button>}</div>
        <div className={s.lakeTableRules}>{rules.filter(item => (item.path as readonly string[]).includes(table.id)).map(item => <button className={button} key={item.id} type="button" disabled={!state.view || busy || !!state.retry} onClick={() => controller?.openEvidence(item.id)}>{item.code} · {state.view?.rules.find(row => row.id === item.id)?.failed ? "存在异常" : state.view ? "通过复核" : "未读取"}</button>)}</div>
        <div className={s.lakeDetailGrid}><div><h3>字段结构 · 逻辑定义</h3><div className={s.tableScroll}><table className={s.detailTable}><thead><tr><th scope="col">字段名</th><th scope="col">类型</th><th scope="col">含义</th></tr></thead><tbody>{table.fields.map(([field, type, description]) => <tr key={field} className={mode === "impact" && rule.fields[table.level] === field ? s.lakeHighlightField : undefined}><td><code>{field}</code></td><td>{type}</td><td>{description}{mode === "impact" && rule.fields[table.level] === field && <span> · 影响字段</span>}</td></tr>)}</tbody></table></div></div>
          <div><h3>表间关系 · 逻辑映射</h3><div className={s.lakeRelationColumns}>{(["from", "to"] as const).map(direction => {
            const items = relations.filter(edge => direction === "from" ? edge.to === table.id : edge.from === table.id);
            return <div className={s.lakeRelatives} key={direction}><h4>{direction === "from" ? "上游表" : "下游表"}<span>{items.length}</span></h4>{items.length ? items.map(edge => <button className={s.lakeRelation} key={edge.id} type="button" onClick={() => selectNode(edge[direction], true)}>
              <span><strong>{tableById.get(edge[direction])!.name}</strong><small>{edge.transform}</small></span><span>→</span><code>{edge.fromKey} → {edge.toKey}</code>{"mappedKeys" in edge && edge.mappedKeys && <code>{edge.mappedKeys[0]} → {edge.mappedKeys[1]}</code>}
            </button>) : <p className={s.empty}>本层无关联表。</p>}</div>;
          })}</div></div></div>
      </div>}
      {tab === "rules" && <div role="tabpanel" id={`${tabPrefix}-rules-panel`} aria-labelledby={`${tabPrefix}-rules`}><div className={s.lakeInspectorHead}><div><h2>质量规则 · 固定 V1</h2><p>通过率 = 通过行数 ÷ 参检行数。隔离行保留原始证据，退出参检口径。</p></div></div>
        <div className={s.lakeRuleGrid}>{rules.map(definition => { const item = state.view?.rules.find(row => row.id === definition.id); return <article key={definition.id} className={s.lakeRuleCard}>
          <span><code>{definition.code} · V1</code><strong>{definition.dimension}</strong></span><p>{definition.remediation}</p><div><span>{item ? `${item.passed} / ${item.tested} · ${item.isolated} 条隔离` : "等待服务端评估"}</span>
            <button className={button} type="button" disabled={!item || busy || !!state.retry} onClick={() => controller?.openEvidence(definition.id)}>查看治理证据</button></div></article>; })}</div>
      </div>}
      <div role="tabpanel" id={`${tabPrefix}-batches-panel`} aria-labelledby={`${tabPrefix}-batches`} hidden={tab !== "batches"}>{batchVisited && <><div className={s.lakeInspectorHead}><div><h2>行业资料治理批次</h2><p>以下沿用已授权来源与批次记录；与本人合成演练独立。</p></div></div>{props.batchView}</>}</div>
      {tab === "logs" && <div role="tabpanel" id={`${tabPrefix}-logs-panel`} aria-labelledby={`${tabPrefix}-logs`}><div className={s.lakeInspectorHead}><div><h2>处置记录</h2><p>服务端保存的运行编号、版本、经办人和字段差异；导出由原审计入口记录。</p></div>
        <button className={button} type="button" disabled={!props.permissions.export || !props.permissions.manage || !props.onExport || !state.view || busy} onClick={() => void controller?.export()}>{state.pending === "export" ? "正在导出…" : "导出治理记录 CSV"}</button></div>
        {(!props.permissions.export || !props.permissions.manage) && <p className={s.meta}>当前账号没有治理导出授权。</p>}
        {!props.onExport && <p className={s.meta}>治理导出尚未接入宿主下载入口。</p>}
        {state.view?.history.items.length ? <div className={s.records}>{state.view.history.items.map(run => <article className={s.record} key={run.id}><div><strong>{run.operation === "check" ? "质量检查" : `${run.ruleId && ruleById.get(run.ruleId)?.code} 处置并复核`}</strong><code>{run.id}</code></div>
          <p>{run.before.passed}/{run.before.tested} → {run.after.passed}/{run.after.tested} · 版本 {run.revisionBefore} → {run.revisionAfter} · 固定规则 V{run.ruleVersion}</p><p>经办成员 {run.actorMemberId} · <time dateTime={run.createdAt}>{run.createdAt}</time> · 本地治理演练</p>
          {run.rowsChanged.map((diff, index) => <p key={`${diff.rowId}-${index}`}><code>{diff.rowId} · {diff.field}</code>：{String(diff.before) || "空值"} → {String(diff.after)}</p>)}</article>)}</div> : <p className={s.empty}>{state.view ? "尚无已保存处置记录，请按需运行质量检查。" : "处置记录尚未读取。"}</p>}
        {state.view && <nav className={s.pagination} aria-label="治理记录分页"><button className={button} type="button" disabled={busy || state.view.history.page <= 1} onClick={() => void controller?.read(state.view!.history.page - 1)}>上一页</button><span>第 {state.view.history.page} 页 · 共 {state.view.history.total} 条 · CSV 上限 500 条</span><button className={button} type="button" disabled={busy || state.view.history.page * state.view.history.pageSize >= state.view.history.total} onClick={() => void controller?.read(state.view!.history.page + 1)}>下一页</button></nav>}
      </div>}
    </section>
    {state.evidence && state.evidenceView && controller && <EvidenceDialog state={state} controller={controller} canWrite={canWrite} />}
  </div>;
}

function EvidenceDialog({ state, controller, canWrite }: { state: GovernanceUiState; controller: GovernanceController; canWrite: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null), title = useId();
  const item = state.evidenceView!.rules.find(rule => rule.id === state.evidence)!;
  const rule = item.rule, stale = state.evidenceRevision !== state.view?.revision || state.conflict;
  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const node = dialog.current; node?.showModal();
    return () => { node?.close(); if (previous?.isConnected) previous.focus({ preventScroll: true }); };
  }, []);
  return <dialog ref={dialog} className={s.dialog} aria-labelledby={title} onCancel={event => { event.preventDefault(); controller.closeEvidence(); }}>
    <header className={s.dialogHeader}><h2 id={title}>{rule.name}</h2><button className={button} type="button" disabled={!!state.pending} onClick={() => controller.closeEvidence()} aria-label="关闭治理证据">关闭 ×</button></header>
    <div className={s.lakeEvidenceState}><span>{rule.code} · V1</span><span>{item.failed ? "待处置" : "通过复核"}</span><span>本地治理演练 · 本人合成样例</span><span>证据版本 {state.evidenceRevision}</span></div>
    <p>{rule.consequence}</p><dl className={s.evidenceInfo}><dt>责任角色</dt><dd>{rule.owner}</dd><dt>涉及业务</dt><dd>{rule.consumer}</dd><dt>参检结果</dt><dd>{item.passed} / {item.tested} 条通过 · {item.isolated} 条隔离</dd><dt>处置依据</dt><dd>{rule.remediation}</dd></dl>
    <h3>字段级影响路径 · 逻辑视图/未接入</h3><div className={s.lakeEvidencePath}>{rule.path.map((id, index) => <span key={id}><strong>{tableById.get(id)?.name || id}</strong><code>{rule.fields[index]}</code></span>)}</div>
    <h3>行级证据与规范修复预览</h3><EvidenceRows item={item} />
    <p className={s.meta}>规范修复仅更新本人持久化合成样例，保留原始行；不会修改行业资料、线索、渠道事件或逻辑物理表。</p>
    {state.error && <p className={s.error} role="alert">{state.error}</p>}
    {stale && <div className={s.conflict}><p>原证据与确认输入已保留。请先重读，再载入当前证据并重新确认。</p><button className={button} type="button" disabled={!!state.pending || state.loading} onClick={() => void controller.read()}>重读并保留输入</button>
      <button className={button} type="button" disabled={!!state.pending || state.loading || state.view?.revision === state.evidenceRevision || !!state.retry} onClick={() => controller.useCurrentEvidence()}>载入当前版本证据</button></div>}
    {item.failed > 0 && canWrite ? <div className={s.confirmArea}><label><input type="checkbox" checked={state.confirmed} disabled={!!state.pending || !!state.retry} onChange={event => controller.confirm(event.currentTarget.checked)} />我已核对当前证据，确认按上述规范修复本人合成演练数据。</label>
      <button className={cx(button, s.lakePrimary)} type="button" disabled={!state.confirmed || !!state.pending || state.loading || stale || !!state.retry} onClick={() => void controller.repair()}>{state.pending === "repair" ? "正在处置并复核…" : rule.fixLabel}</button></div> : <p className={s.meta}>{item.failed ? "只读模式，处置需要运营与管理授权。" : "该规则当前已通过服务端复核。"}</p>}
    {state.retry && <button className={button} type="button" disabled={!!state.pending || !canWrite} onClick={() => void controller.retry()}>使用原请求编号重试</button>}
  </dialog>;
}
function EvidenceRows({ item }: { item: RuleAssessment }) {
  return <div className={s.tableScroll}><table className={s.detailTable}><thead><tr>{["记录编号", "数据摘要", "当前字段值", "检查结果", "建议值或动作", "原始证据"].map(label => <th scope="col" key={label}>{label}</th>)}</tr></thead><tbody>{item.rows.map(row => {
    const proposed = item.proposedRepairs.find(repair => repair.rowId === row.id), failed = item.failedRowIds.includes(row.id);
    return <tr key={row.id}><td><code>{row.id}</code></td><td>{row.name}<small className={s.synthetic}>合成样例</small></td><td>{row[item.rule.field] || "空值"}</td><td>{row.quarantined ? "已隔离" : failed ? "未通过" : "通过"}</td><td>{proposed?.after || "—"}</td><td><code>{row.raw[item.rule.field] || "空值"}</code></td></tr>;
  })}</tbody></table></div>;
}
