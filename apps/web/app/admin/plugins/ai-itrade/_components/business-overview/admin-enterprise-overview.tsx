"use client";

import { PageHeading } from "@aij/ui";
import { Alert, Button, Empty, Select, Spin, Tag } from "antd";
import { useEffect, useMemo, useSyncExternalStore } from "react";
import { createAdminEnterpriseOverviewStore, kinds, type AdminEnterpriseOverviewStore, type OverviewState } from "./state";
import type { AdminEnterpriseOverviewProps } from "./types";
import styles from "./business-overview.module.css";

const labels = { marketing: "营销任务", trade: "贸易文档" };

/** Original Admin request/session identity and effective function permissions are supplied by the host. */
export function AdminEnterpriseOverview(props: AdminEnterpriseOverviewProps) {
  const allowedKinds = kinds.filter(kind => props.allowedKinds.includes(kind));
  return <OverviewSession key={JSON.stringify([props.identityKey, allowedKinds])} {...props} allowedKinds={allowedKinds} />;
}
function OverviewSession({ request, allowedKinds, onOpenLedger, onDenied }: AdminEnterpriseOverviewProps) {
  const permissionKey = allowedKinds.join(",");
  // A changed request gets a blank store during render; late results cannot enter the new session.
  const store = useMemo(() => createAdminEnterpriseOverviewStore(request, kinds.filter(kind => permissionKey.split(",").includes(kind))), [request, permissionKey]);
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  useEffect(() => { store.setOnDenied(onDenied); }, [store, onDenied]);
  useEffect(() => {
    const timer = setTimeout(() => void store.start(), 0);
    return () => { clearTimeout(timer); store.dispose(); };
  }, [store]);
  return <AdminEnterpriseOverviewView state={state} store={store} onOpenLedger={onOpenLedger} />;
}
export function AdminEnterpriseOverviewView({ state, store, onOpenLedger }: {
  state: OverviewState; store: AdminEnterpriseOverviewStore; onOpenLedger: AdminEnterpriseOverviewProps["onOpenLedger"];
}) {
  // This union is a selector only. Each card uses its own directory and its own list request.
  const enterprises = [...new Map(kinds.flatMap(kind => state.directories[kind].enterprises).map(row => [row.id, row])).values()];
  const enterprise = enterprises.find(row => row.id === state.enterpriseId);
  return <div className={styles.root}>
    <PageHeading className={styles.heading} eyebrow="AI-iTrade · 授权企业" title="企业业务记录概览" description="按当前 Admin 授权查看企业的有效记录，并进入原只读台账。"
      actions={<Button onClick={() => void store.refresh()} loading={state.loading}>重新验证访问</Button>} />
    <Alert type="info" showIcon title="当前有效记录总量" description="数量来自所选企业各功能台账的服务器总数，不限定时间窗。历史版本与报告元数据在原记录详情中查看。" />
    <div className={styles.filters}>
      <label>授权企业<Select aria-label="概览授权企业" value={state.enterpriseId || undefined} placeholder="选择授权企业" loading={state.loading}
        disabled={state.loading || !enterprises.length} options={enterprises.map(row => ({ value: row.id, label: row.name + (row.synthetic ? " · 入驻企业" : "") }))}
        onChange={value => void store.selectEnterprise(value)} /></label>
      {enterprise?.synthetic && <Tag>入驻企业</Tag>}
    </div>
    {state.loading && <div role="status"><Spin size="small" /> 正在分别验证功能授权</div>}
    {!state.loading && !enterprises.length && <Empty description="暂无可读取的授权企业，请查看各功能状态" />}
    <div className={styles.metrics}>
      {kinds.map(kind => {
        const count = state.counts[kind], directory = state.directories[kind];
        const reason = directory.status === "loading" ? "正在验证该功能的授权企业。" : count.reason ?? directory.reason;
        return <section className={`admin-table-panel ${styles.metric}`} key={kind} aria-label={`${labels[kind]}当前有效记录总量`} aria-busy={count.status === "loading"}>
          <h2>{labels[kind]}</h2><p className={styles.caption}>当前有效记录总量</p>
          <div className={styles.value} aria-live="polite">{count.status === "loading" ? <Spin size="small" /> : count.value === null ? "—" : count.value.toLocaleString("zh-CN")}</div>
          <p className={styles.reason}>{reason ?? (count.value === 0 ? "该企业当前没有有效记录。" : "来自该功能原台账，包含当前企业全部有效记录。")}</p>
          <Button disabled={!store.target(kind)} onClick={() => { const target = store.target(kind); if (target) onOpenLedger(target); }}>打开{labels[kind]}台账</Button>
        </section>;
      })}
    </div>
    <Alert type="info" title="其他统计未接入" description="账号、审核、渠道、预设问数和完整经营指标尚未接入此概览。" />
  </div>;
}
