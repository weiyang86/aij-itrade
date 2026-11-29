"use client";

import type { ReactNode } from "react";
import { activateOverviewAction, buildAdminOverviewModel, businessCountLabels, overviewSections, overviewStats } from "./model";
import type { ITradeAdminOverviewProps, OverviewAction, OverviewActionGroup } from "./model";
import styles from "./admin-overview.module.css";

function Panel({ title, description, tools, children }: { title: string; description: string; tools?: ReactNode; children: ReactNode }) {
  return <section className={styles.panel} aria-label={title}>
    <div className={styles.panelHead}><div><h2>{title}</h2><p>{description}</p></div>{tools}</div>{children}
  </section>;
}

function StatIcon({ kind }: { kind: string }) {
  return <svg className={styles.icon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {kind === "accounts" ? <><circle cx="12" cy="7" r="3" /><path d="M5 21v-3a7 7 0 0 1 14 0v3M8 21v-4m8 4v-4" /></>
      : kind === "clock" ? <><circle cx="12" cy="12" r="9" /><path d="M12 6v6l4 2" /></>
        : kind === "chat" ? <path d="M21 11a8 8 0 0 1-8 8H8l-5 3V7a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4v4ZM7 8h10M7 12h7" />
          : <><path d="M5 21V3h10l4 4v14ZM14 3v5h5M8 12h8M8 16h8" /></>}
  </svg>;
}

function ActionButtons({ actions, group, props }: { actions: readonly OverviewAction[]; group: OverviewActionGroup; props: ITradeAdminOverviewProps }) {
  return <div className={styles.actions}>{actions.filter(action => action.group === group).map(action =>
    <div className={styles.actionItem} key={action.id}>
      <button type="button" className={`${styles.button} ${group === "environment" ? styles.primary : ""}`}
        disabled={Boolean(action.disabledReason)} title={action.disabledReason ?? undefined}
        aria-label={action.disabledReason ? `${action.label}：${action.disabledReason}` : undefined}
        onClick={() => activateOverviewAction(props, action.id)}>{action.label}</button>
    </div>)}</div>;
}

const formatCount = (value: number | null) => value === null ? "未接入" : value.toLocaleString("zh-CN");

/** Interior project overview only. The host retains AIJ AdminShell and authorization. */
export function ITradeAdminOverview(props: ITradeAdminOverviewProps) {
  const model = buildAdminOverviewModel(props);
  if (model.status !== "ready") {
    const denied = model.status === "error" && ["ACCESS_DENIED", "FORBIDDEN", "403"].includes(model.error.code);
    const message = model.status === "error" ? (denied ? "无权访问项目概览（403）" : model.error.code === "SESSION_REQUIRED" ? "请先登录（401）" : model.error.code === "HOST_UNAVAILABLE" ? "项目概览暂不可用（503）" : "项目概览加载失败")
      : model.status === "loading" ? "正在加载项目概览…"
        : model.status === "unavailable" ? "项目插件未启用或宿主配置不完整。" : "项目上下文未接入。";
    return <div className={styles.overview} aria-busy={model.status === "loading"}>
      <section className={styles.panel} role={model.status === "error" ? "alert" : "status"} aria-label="项目概览状态">
        <h2 className={styles.stateTitle}>{message}</h2>
        {model.status === "error" && <p className={styles.muted}>{model.error.message}</p>}
        {(model.status === "error" ? model.error.correlationId : props.correlationId) && <p className={styles.correlation}>关联 ID：{model.status === "error" ? model.error.correlationId : props.correlationId}</p>}
      </section>
    </div>;
  }
  const tools = (group: OverviewActionGroup) => <ActionButtons actions={model.actions} group={group} props={props} />;
  const testLabel = model.synthetic ? "（测试）" : "";
  const full = props.layout === "full";
  // Full is only a layout choice. Restricted cards use fixed labels and nulls,
  // never the protected values supplied to display or a change in visibility.
  const stats = model.restricted ? overviewStats.map(([id, label, icon]) => ({ id, label, icon, value: null })) : model.stats;
  const businessCounts = model.restricted ? businessCountLabels.map(([id, label]) => ({ id, label, value: null })) : model.businessCounts;
  return <div className={styles.overview}>
    <header className={styles.pageHead}><div><h1>{model.data.project.name}</h1><p>国际数字贸易项目 · AIJ 业务插件</p></div><span className={styles.badge}>项目概览</span></header>
    {model.synthetic && <p className={styles.preview} role="note"><strong>测试数据预览，不代表真实授权或统计</strong> · 所有数值、企业和操作均为合成测试数据。</p>}
    <div className={styles.identity}><strong>{model.identityDisplay}</strong><span>{model.data.currentScope.name} · {props.enterpriseBusiness ? "企业业务按显式授权单独核验" : model.authorizationPending ? "业务数据授权待接入" : model.restricted ? "受限访问范围" : "项目范围"}</span></div>
    <nav className={styles.tabs} aria-label="AI-iTrade 插件栏目">
      {overviewSections.map(([id, label]) => id === "overview" ? <span className={styles.activeTab} aria-current="page" key={id}>{label}</span>
        : <button type="button" className={styles.tab} key={id} disabled title="本卡仅提供项目概览，此栏目尚未装配">{label}</button>)}
    </nav>
    <p className={styles.tabNote}>当前仅装配项目概览，其余 12 个栏目尚未装配。灰色入口的未授权或未接入原因可查看按钮提示。</p>
    <div className={styles.panels}>
      {(!model.restricted || full) && <>
        <Panel title="主环境概览" description={`${model.data.project.name} · ${model.environmentLabel}`} tools={tools("environment")}>
          {model.restricted && <p className={styles.scopeNote} role="note">{props.enterpriseBusiness ? "项目全局统计尚未接入；下方企业业务按当前账号各项功能的显式授权分别读取。" : model.authorizationPending ? "当前仅确认管理入口权限；业务数据授权、统计与操作记录尚未接入，不据此推断当前管理员的企业范围。" : "当前为受限访问范围；统计与操作记录未接入，完整布局不代表项目数据授权。"}</p>}
          <div className={styles.stats}>{stats.map(stat => <div className={styles.stat} key={stat.id}>
            <StatIcon kind={stat.icon} /><div><span>{stat.label}{testLabel}</span><strong className={stat.value === null ? styles.unconnected : undefined}>{formatCount(stat.value)}{stat.id === "enabledChannels" && stat.value !== null ? " / 3" : ""}</strong></div>
          </div>)}</div>
          <p className={styles.hint}><strong>账号验收口径</strong> · 附件一 B-04 约定 30 个以内技术账号。政府批复的 100 名注册用户按双方确认的口径和实际证据统计。</p>
        </Panel>
        <div className={styles.overviewGrid}>
          <Panel title={`业务记录${testLabel}`} description="按客户端实际操作产生的数据汇总；缺失数据保持未接入。" tools={tools("business")}>
            {props.enterpriseBusiness ?? <dl className={styles.summary}>{businessCounts.map(item => <div key={item.id}><dt>{item.label}{testLabel}</dt><dd>{formatCount(item.value)}</dd></div>)}</dl>}
          </Panel>
          <Panel title={`最近操作${testLabel}`} description="查看本项目配置变更和业务留痕。" tools={tools("operations")}>
            {model.recentOperations === null ? <p className={styles.empty}>操作记录未接入。</p> : !model.recentOperations.length ? <p className={styles.empty}>暂无处理记录。</p>
              : <ul className={styles.records}>{model.recentOperations.map(operation => <li key={operation.id} className={styles.record}>
                <div><strong>{operation.event}{testLabel}</strong><small>{operation.id} · {operation.actor} · {operation.occurredAtLabel}</small></div>
                <span className={`${styles.badge} ${operation.tone === "failure" ? styles.failure : operation.tone === "pending" ? styles.pending : styles.success}`}>{operation.status}</span>
              </li>)}</ul>}
          </Panel>
        </div>
        <Panel title="数据资源与成果" description="管理行业库、检索配置、企业覆盖和测量证据。">{tools("resources")}</Panel>
        <Panel title="AIJ 底座能力" description="在 AI-iTrade 插件中维护项目规则，通用能力由 AIJ 后台承载。">{tools("foundation")}</Panel>
      </>}
      {(model.restricted || full) && <Panel title="当前账号访问范围" description="在 AIJ 主环境按已生效的授权查看对应企业及业务。">
        <div className={styles.tableScroll} role="region" aria-label="授权企业权限表，可横向滚动" tabIndex={0}>
          <table className={styles.table}><caption>授权企业{testLabel}</caption><thead><tr><th scope="col">授权企业</th><th scope="col">查看</th><th scope="col">治理与业务操作</th><th scope="col">导出</th></tr></thead>
            <tbody>{model.authorizedEnterpriseRows === null ? <tr><td colSpan={4}>授权企业数据未接入</td></tr>
              : model.authorizedEnterpriseRows.length === 0 ? <tr><td colSpan={4}>当前范围暂无授权企业。</td></tr>
                : model.authorizedEnterpriseRows.map(row => <tr key={row.id}><td><strong>{row.name}</strong>{model.synthetic && <span className={styles.testBadge}>测试企业</span>}</td><td>{row.view ? "可用" : "—"}</td><td>{row.operate ? "可用" : "—"}</td><td>{row.export ? "可用" : "—"}</td></tr>)}</tbody>
          </table>
        </div>
        <div className={styles.insetActions}>{!full && tools("resources")}{tools("scope")}</div>
      </Panel>}
      <footer className={styles.context}><span>插件：{model.data.plugin.code} · 已配置 · 已启用</span><span>当前范围：{model.data.currentScope.name}</span>
        <span>关联 ID：{props.correlationId || "未提供"}</span>
        {model.data.availableInterfaces.length > 0 && <span>宿主接口（只读）：{model.data.availableInterfaces.map(item => `${item.label} · ${item.path}`).join("；")}</span>}
      </footer>
    </div>
  </div>;
}
