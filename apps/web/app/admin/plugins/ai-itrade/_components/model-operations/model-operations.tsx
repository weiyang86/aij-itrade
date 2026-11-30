"use client";

import { PageHeading } from "@aij/ui";
import { Alert, Button, Descriptions, Empty, Form, Input, Select, Space, Spin, Table, Tabs, Tag } from "antd";
import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
import { AdminAiUsage, yuan } from "../../../../../components/admin-ai-usage";
import { AdminAiTraces } from "../../../../../components/admin-ai-traces";
import { AdminAuditLogs } from "../../../../../components/admin-audit-logs";
import { createModelOperationsStore, safeSourceHref, type ModelOperationsStore } from "./state";
import type { ModelOperationsProps, ModelOperationsState, RunFilters, RunMetadata, RunSummary, RunTrace, TraceShape } from "./types";
import styles from "./model-operations.module.css";

const statusLabels: Record<string, string> = { queued: "排队中", running: "运行中", succeeded: "成功", failed: "失败", unknown: "结果不确定" };
const budgetLabels = { reserved: "保留预留", settled: "内部估算已结算", released: "已释放", unknown: "未知" };
const date = (value: string | null) => value && Number.isFinite(Date.parse(value)) ? new Date(value).toLocaleString("zh-CN", { hour12: false }) : "—";
const shape = (value: TraceShape) => value ? [value.kind, value.length, value.fieldCount && `${value.fieldCount} 项`].filter(Boolean).join(" · ") : "—";
const cost = (value: string | null) => value === null ? "未记录" : `${yuan(value).toFixed(6)} 元`;

/** Must be rendered by the original AdminShell client host; original tabs use useAdmin. */
export function ModelOperations(props: ModelOperationsProps) {
  return <ModelOperationsSession key={JSON.stringify([props.sessionKey, props.canRead, props.canExport, props.canReadAudit, !!props.api])} {...props} />;
}
function ModelOperationsSession(props: ModelOperationsProps) {
  const [store] = useState(() => createModelOperationsStore(props.api, props.canRead, props.canExport));
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  useEffect(() => { store.setApi(props.api); }, [props.api, store]);
  useEffect(() => {
    store.activate();
    const timer = setTimeout(() => void store.start(), 0);
    return () => { clearTimeout(timer); store.dispose(); };
  }, [store]);
  const enabled = props.canRead && !!props.api;
  return <div className={styles.root}>
    <PageHeading eyebrow="AI-iTrade · 模型运行" title="模型运行与关联审计" description="读取当前项目已持久化的运行元数据，检查 Trace、内部计提与供应商报告金额。" />
    <Space wrap><Link href="/auth/ai/usage">原用量与预算入口</Link><Link href="/auth/ai/traces">原 Trace 查询入口</Link></Space>
    {!props.api && <Alert type="warning" showIcon title="真实运行接口尚未接入，查询和导出已禁用。" />}
    {!props.canRead && <Alert type="warning" showIcon title="当前账号没有 admin.runtime.read 运行查看权限。" />}
    <Tabs destroyOnHidden items={[
      { key: "runs", label: "Run 记录检查器", children: <ModelOperationsView state={state} store={store} enabled={enabled} canExport={props.canExport} revalidate={props.revalidate} /> },
      { key: "usage", label: "原用量与预算", disabled: !enabled, children: <div className={styles.scroll} tabIndex={0} role="region" aria-label="原用量与预算"><AdminAiUsage /></div> },
      { key: "traces", label: "原 Trace 查询", disabled: !enabled, children: <div className={styles.scroll} tabIndex={0} role="region" aria-label="原 Trace 查询"><AdminAiTraces /></div> },
      ...(props.canReadAudit && enabled ? [{ key: "audit", label: "原审计查询", children: <div className={styles.scroll} tabIndex={0} role="region" aria-label="原审计查询"><AdminAuditLogs /></div> }] : []),
    ]} />
  </div>;
}
function downloadMetadata(value: RunMetadata, filename: string) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(value, null, 2)], { type: "application/json;charset=utf-8" }));
  const anchor = document.createElement("a");
  try { anchor.href = url; anchor.download = filename; document.body.append(anchor); anchor.click(); }
  finally { anchor.remove(); URL.revokeObjectURL(url); }
}
export function ModelOperationsView({ state, store, enabled, canExport, revalidate }: {
  state: ModelOperationsState; store: ModelOperationsStore; enabled: boolean; canExport: boolean; revalidate?: () => Promise<void>;
}) {
  const [form] = Form.useForm<RunFilters>();
  const detail = state.detail, href = detail?.sourceStatus === "available" ? safeSourceHref(detail.source?.href) : null;
  const [verifying, setVerifying] = useState(false);
  async function verify() {
    store.invalidate(); setVerifying(true);
    try { await revalidate?.(); await store.list(); }
    catch (error) { store.accessFailed(error); }
    finally { setVerifying(false); }
  }
  return <div className={styles.root}>
    <Alert type="info" showIcon title="只读运行元数据" description="内部计提和供应商账单分别显示；未报告金额保持空值。这里不提供业务正文、提示词、答案、关联 ID 或配置编辑。" />
    {state.error && <Alert type="error" showIcon role="alert" title={state.error} />}
    <section className="admin-table-panel" aria-label="Run 筛选">
      <Form form={form} layout="vertical" onFinish={values => void store.apply(values)} style={{ padding: 20 }}>
        <div className={styles.filters}>
          <Form.Item name="status" label="运行状态"><Select allowClear disabled={!enabled || verifying} options={Object.entries(statusLabels).map(([value, label]) => ({ value, label }))} /></Form.Item>
          <Form.Item name="modelCode" label="模型代码"><Input maxLength={64} disabled={!enabled || verifying} /></Form.Item>
          <Form.Item name="startAt" label="开始时间（含时区）"><Input maxLength={40} placeholder="2026-11-01T00:00:00Z" disabled={!enabled || verifying} /></Form.Item>
          <Form.Item name="endAt" label="结束时间（含时区）"><Input maxLength={40} placeholder="2026-11-30T23:59:59Z" disabled={!enabled || verifying} /></Form.Item>
        </div>
        <Space wrap>
          <Button type="primary" htmlType="submit" loading={state.listLoading} disabled={!enabled || verifying}>筛选 Run</Button>
          <Button disabled={!enabled || verifying} onClick={() => { form.resetFields(); void store.apply({}); }}>清除筛选</Button>
          <Button disabled={!enabled || verifying} onClick={() => void store.list(state.list?.page ?? 1)}>刷新</Button>
          <Button disabled={!enabled || !revalidate} loading={verifying} onClick={() => void verify()}>重新验证访问</Button>
        </Space>
      </Form>
    </section>
    <section className={`admin-table-panel ${styles.scroll}`} tabIndex={0} role="region" aria-label="Run 检查列表">
      <Table<RunSummary> rowKey="runId" dataSource={state.list?.items ?? []} loading={state.listLoading} scroll={{ x: 1050 }}
        locale={{ emptyText: <Empty description={!enabled ? "运行接口未接入或没有查看权限" : state.error ? "运行列表未能读取" : "暂无匹配的持久化运行"} /> }}
        pagination={{ current: state.list?.page ?? 1, pageSize: state.list?.pageSize ?? 25, total: state.list?.total ?? 0,
          showSizeChanger: true, pageSizeOptions: [10, 25, 50, 100], disabled: !enabled || verifying,
          onChange: (page, size) => void store.list(page, size), showTotal: total => `共 ${total} 次运行` }} columns={[
          { title: "Run / Agent", key: "run", width: 280, render: (_, row) => <><Button type="link" disabled={!enabled || verifying} onClick={() => void store.read(row.runId)}>{row.runId}</Button><div>{row.agentCode ?? "未记录"} · v{row.agentRevision ?? "—"}</div></> },
          { title: "状态 / 预算", key: "status", render: (_, row) => <><Tag color={row.status === "unknown" ? "orange" : "default"}>{statusLabels[row.status] ?? statusLabels.unknown}</Tag><div>{budgetLabels[row.budgetStatus]}</div></> },
          { title: "模型", dataIndex: "modelCode", render: value => value ?? "未记录" },
          { title: "内部计提 / 预留", dataIndex: "estimatedCostNanos", render: cost },
          { title: "失败代码", dataIndex: "failureCode", render: value => value ?? "—" },
          { title: "创建时间", dataIndex: "createdAt", render: date },
        ]} />
    </section>
    {!!state.runId && <section className={`admin-table-panel ${styles.details}`} aria-label="Run 详情" style={{ padding: 20 }}>
      <div className={styles.heading}><h2>Run 详情</h2><Space wrap>
        <Button disabled={!enabled || state.detailLoading || verifying} onClick={() => void store.read(state.runId)}>刷新详情</Button>
        <Button onClick={store.closeDetail}>关闭详情</Button>
        <Button disabled={!enabled || !canExport || !detail || verifying} loading={state.exportLoading} onClick={() => void store.exportMetadata(downloadMetadata)}>下载脱敏 JSON</Button>
      </Space></div>
      {!canExport && <p className="admin-help">当前账号未获运行元数据导出权限。</p>}
      {state.detailLoading && <div role="status"><Spin size="small" /> 正在读取原运行记录</div>}
      {!state.detailLoading && !detail && <Empty description="运行详情未能读取" />}
      {detail && <>
        <Descriptions bordered size="small" column={1} items={[
          { key: "id", label: "Run ID", children: <code className={styles.identifier}>{detail.runId}</code> },
          { key: "agent", label: "Agent / 版本", children: `${detail.agentCode ?? "未记录"} / ${detail.agentRevision ?? "—"}` },
          { key: "catalog", label: "Catalog / Prompt 引用", children: `${detail.catalogVersion ?? "未记录"} / ${detail.promptVersion ?? "未提供安全引用"}` },
          { key: "status", label: "运行 / 预算状态", children: `${statusLabels[detail.status] ?? statusLabels.unknown} / ${budgetLabels[detail.budgetStatus]}` },
          { key: "failure", label: "失败代码", children: detail.failureCode ?? "—" },
          { key: "model", label: "模型", children: detail.modelCode ?? "未记录" },
          { key: "created", label: "创建 / 完成", children: `${date(detail.createdAt)} / ${date(detail.completedAt)}` },
          { key: "duration", label: "执行耗时", children: detail.durationMs === null ? "未记录" : `${detail.durationMs} ms` },
          { key: "cost", label: "内部计提 / 预留", children: cost(detail.estimatedCostNanos) },
          { key: "audit", label: "原审计安全 ID", children: detail.auditIds.length ? detail.auditIds.map(id => <div className={styles.identifier} key={id}>{id}</div>) : "未提供可访问的关联审计" },
          { key: "source", label: "业务来源", children: href ? <Link href={href}>查看已授权的{detail.source?.kind === "marketing" ? "营销" : "贸易"}记录台账</Link>
            : detail.sourceStatus === "unauthorized" ? "无业务来源访问授权" : "未建立可信业务映射" },
        ]} />
        <h3>关联 Trace · 原隐私合同</h3>
        <div className={styles.scroll} tabIndex={0} role="region" aria-label="关联 Trace 元数据">
          <Table<RunTrace> rowKey="id" dataSource={detail.traces} pagination={false} scroll={{ x: 1200 }} locale={{ emptyText: "尚无关联的已持久化 Trace" }} columns={[
            { title: "Trace / 尝试", key: "trace", render: (_, row) => <><code className={styles.identifier}>{row.id}</code><div>第 {row.attempt} 次</div></> },
            { title: "状态", dataIndex: "status", render: value => statusLabels[value] ?? statusLabels.unknown },
            { title: "供应商 / 模型", key: "model", render: (_, row) => `${row.providerCode ?? "未记录"} / ${row.modelCode ?? "未记录"}` },
            { title: "Token（输入 / 输出 / 缓存）", key: "tokens", render: (_, row) => `${row.promptTokens ?? "—"} / ${row.completionTokens ?? "—"} / ${row.cachedTokens ?? "—"}` },
            { title: "供应商报告金额 / 来源", key: "providerCost", render: (_, row) => <>{row.costAmountNanos === null ? "未报告" : `${row.costAmountNanos} 纳单位 ${row.costCurrency ?? "币种未报告"}`}<div>{row.costSource === "provider_reported" ? "Provider 报告" : "未报告"}</div></> },
            { title: "脱敏形状（输入 / 输出）", key: "shape", render: (_, row) => `${shape(row.inputShape)} / ${shape(row.outputShape)}` },
            { title: "失败分类", dataIndex: "failureCategory", render: value => value ?? "—" },
          ]} />
        </div>
      </>}
    </section>}
  </div>;
}
