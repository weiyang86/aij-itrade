"use client";

import { accessLabels, directoryState, roleLabels, workspaceState } from "./model";
import type { WorkspaceNotice } from "./model";
import type { EnterpriseWorkspaceProps } from "./types";
import styles from "./enterprise-workspace.module.css";

function Notice({ notice, onRetry }: { notice: WorkspaceNotice; onRetry?: () => void }) {
  const loading = notice.kind === "loading";
  return <div className={styles.notice} role={notice.kind === "error" || notice.kind === "mismatch" ? "alert" : "status"} aria-busy={loading}>
    <strong>{notice.title}</strong>
    <p>{notice.detail}</p>
    {notice.correlationId && <p className={styles.source}>关联编号：{notice.correlationId}</p>}
    {!loading && <button type="button" className={styles.button} onClick={onRetry} disabled={!onRetry}
      title={onRetry ? "重新加载企业范围" : "宿主尚未提供重新加载入口"}>重新加载</button>}
  </div>;
}

/** Mount in ITradeShell.scopeControl. Selection is a request, never a local authorization change. */
export function EnterpriseSelector(props: EnterpriseWorkspaceProps) {
  const state = directoryState(props);
  if (state.kind !== "ready") return <div className={styles.selector}><Notice notice={state} onRetry={props.onRetry} /></div>;
  const selected = state.enterprises.some(item => item.id === props.selectedEnterpriseId) ? props.selectedEnterpriseId! : "";
  const disabled = !props.onSelect;
  return <div className={styles.selector}>
    <label className={styles.selectLabel}>授权企业
      <select value={selected} disabled={disabled} title={disabled ? "宿主尚未提供企业切换入口" : "选择后等待企业范围确认"}
        onChange={event => {
          const id = event.currentTarget.value;
          if (!disabled && id !== props.selectedEnterpriseId && state.enterprises.some(item => item.id === id)) props.onSelect?.(id);
        }}>
        <option value="" disabled>请选择企业</option>
        {state.enterprises.map(enterprise => <option key={enterprise.id} value={enterprise.id}>
          {enterprise.name}{enterprise.synthetic ? "（合成测试企业）" : ""}
        </option>)}
      </select>
    </label>
    <small className={styles.hint}>{disabled ? "企业切换尚未接入" : "仅列出当前账号获准查看的企业"}</small>
  </div>;
}

/** Mount in ITradeShell.children. No sidebars, navigation, I/O or business metrics. */
export function EnterpriseWorkspace(props: EnterpriseWorkspaceProps) {
  const state = workspaceState(props);
  if (state.kind !== "ready") return <div className={styles.workspace}><Notice notice={state} onRetry={props.onRetry} /></div>;
  const { enterprise, host, records } = state.context;
  return <div className={styles.workspace}>
    <section className={styles.card} aria-label="当前企业与授权范围">
      <div className={styles.cardHead}>
        <div className={styles.titleGroup}><p className={styles.eyebrow}>当前企业 · {enterprise.code}</p><h2>{enterprise.name}</h2></div>
        {enterprise.synthetic && <span className={styles.synthetic}>合成测试企业</span>}
      </div>
      <dl className={styles.facts}>
        <div><dt>当前项目</dt><dd>{host.project.name}</dd></div>
        <div><dt>当前身份</dt><dd>{host.identity.displayName}</dd></div>
        <div><dt>企业内角色</dt><dd>{roleLabels[enterprise.role]}</dd></div>
        <div><dt>查看范围</dt><dd>{enterprise.role === "user" ? "本人及明确分派的记录" : "当前企业已授权的记录"}</dd></div>
      </dl>
      <div className={styles.rights} aria-label="当前企业权限">
        <span className={styles.readOnly}>可查看 · 工作台只读</span>
        <span>{enterprise.rights.operate ? "已获操作授权 · 功能未接入" : "无操作权限"}</span>
        <span>{enterprise.rights.export ? "已获导出授权 · 功能未接入" : "无导出权限"}</span>
      </div>
      <div className={styles.actions}>
        <button type="button" className={styles.button} disabled title="业务操作尚未接入">业务操作</button>
        <button type="button" className={styles.button} disabled title="导出记录尚未接入">导出记录</button>
      </div>
      <p className={styles.hint}>业务操作与导出尚未接入；本页仅展示已授权的企业范围和记录。</p>
    </section>
    <section className={styles.card} aria-label="当前企业记录">
      <div className={styles.cardHead}><div className={styles.titleGroup}><h2>授权记录</h2><p className={styles.hint}>仅显示当前企业范围内可查看的记录，保留来源与归属提示。</p></div></div>
      {records.length ? <ul className={styles.records}>
        {records.map(record => <li key={record.id} className={styles.record}>
          <div className={styles.recordHeading}><strong>{record.title}</strong>{record.synthetic && <span className={styles.synthetic}>合成测试记录</span>}</div>
          <div className={styles.recordMeta}><span>{record.kind}</span><span>{accessLabels[record.access]}</span></div>
          <p className={styles.source}>来源：{record.sourceRef || "来源未提供"}</p>
        </li>)}
      </ul> : <p className={styles.empty}>当前企业暂无可查看记录。仅本人或明确分派的记录会出现在普通用户的工作台。</p>}
    </section>
  </div>;
}
