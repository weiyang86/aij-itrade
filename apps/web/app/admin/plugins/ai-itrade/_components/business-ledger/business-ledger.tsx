"use client";

import { PageHeading } from "@aij/ui";
import { Alert, Button, Descriptions, Empty, Select, Space, Spin, Table, Tag } from "antd";
import { useEffect, useState, useSyncExternalStore } from "react";
import { createBusinessLedgerStore, type BusinessLedgerStore, type LedgerState } from "./state";
import type { AuditItem, BusinessLedgerProps, HistoryItem, LedgerKind, LedgerRecord } from "./types";
import styles from "./business-ledger.module.css";

const labels = { marketing: "营销任务", trade: "贸易文档" };
const historyLabels = { "source-version": "已保存源版本", generation: "生成请求", "result-version": "已保存文案版本", report: "已保存报告元数据" };
const date = (value: string) => new Date(value).toLocaleString("zh-CN", { hour12: false });
const text = (value: unknown): string => value == null ? "—" : Array.isArray(value) ? value.map(text).join("、")
  : typeof value === "object" ? "—" : String(value);

/** Client host passes useAdmin.request and a key derived from its actual session identity. */
export function BusinessLedger(props: BusinessLedgerProps) {
  const kinds = [...new Set(props.allowedKinds.filter(kind => kind === "marketing" || kind === "trade"))];
  return <LedgerSession key={JSON.stringify([props.identityKey, kinds, props.initialEnterpriseId, props.initialRecordId])} {...props} allowedKinds={kinds} />;
}
function LedgerSession({ request, allowedKinds, initialEnterpriseId, initialRecordId, onBusinessAudit }: BusinessLedgerProps) {
  // useAdmin refreshes its request closure periodically; retain selection within the same identity.
  const [store] = useState(() => createBusinessLedgerStore(request, allowedKinds, initialEnterpriseId, initialRecordId));
  useEffect(() => { store.setRequest(request); }, [request, store]);
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  useEffect(() => {
    const timer = setTimeout(() => void store.start(), 0);
    return () => { clearTimeout(timer); store.dispose(); };
  }, [store]);
  return <BusinessLedgerView state={state} store={store} allowedKinds={allowedKinds} onBusinessAudit={onBusinessAudit} />;
}
export function BusinessLedgerView({ state, store, allowedKinds, onBusinessAudit }: { state: LedgerState; store: BusinessLedgerStore; allowedKinds: LedgerKind[]; onBusinessAudit?: BusinessLedgerProps["onBusinessAudit"] }) {
  const selectedHistory = state.detail?.history.items.find(row => row.id === state.historyId);
  return <div className={styles.root}>
    <PageHeading eyebrow="AI-iTrade · 业务记录" title="营销与贸易记录" description="查看明确授权企业的已保存记录、版本与关联处理记录。" actions={
      <Button onClick={() => void store.directory()} loading={state.directoryLoading} disabled={!allowedKinds.length}>重新验证访问</Button>} />
    <Alert type="info" showIcon title="只读台账" description="仅展示当前授权企业的记录。版本内容来自原保存记录；本页不提供编辑或导出。" />
    {state.error && <Alert type="error" showIcon role="alert" title={state.error} />}
    {!allowedKinds.length ? <Empty description="当前账号没有业务台账权限" /> : <>
      <div className={styles.filters}>
        <label>记录类别<Select aria-label="记录类别" value={state.kind ?? undefined} options={allowedKinds.map(value => ({ value, label: labels[value] }))}
          onChange={value => void store.setKind(value)} /></label>
        <label>授权企业<Select aria-label="授权企业" value={state.enterpriseId || undefined} placeholder="选择授权企业"
          loading={state.directoryLoading} disabled={state.directoryLoading || !state.enterprises.length}
          options={state.enterprises.map(enterprise => ({ value: enterprise.id, label: enterprise.name + (enterprise.synthetic ? " · 入驻企业" : "") }))}
          onChange={value => void store.setEnterprise(value)} /></label>
        <Button onClick={() => void store.list(state.list?.page ?? 1)} disabled={!state.enterpriseId || state.directoryLoading} loading={state.listLoading}>刷新列表</Button>
      </div>
      {state.directoryLoading && <div role="status"><Spin size="small" /> 正在验证授权企业</div>}
      {!state.directoryLoading && !state.enterprises.length && <Empty description={state.error ? "授权企业未能读取" : "暂无明确授权的企业"} />}
      {!!state.enterpriseId && <section className="admin-table-panel" aria-label="业务记录列表">
        <Table<LedgerRecord> rowKey="id" loading={state.listLoading} dataSource={state.list?.items ?? []} scroll={{ x: 1000 }}
          locale={{ emptyText: <Empty description={state.error ? "列表未能读取" : "暂无已保存业务记录"} /> }}
          pagination={{ current: state.list?.page ?? 1, pageSize: 20, total: state.list?.total ?? 0, showSizeChanger: false,
            onChange: page => void store.list(page), showTotal: total => `共 ${total} 条记录` }} columns={[
            { title: "标题 / 编号", key: "title", width: 280, render: (_, row) => <><Button type="link" className={styles.recordButton} onClick={() => void store.detail(row.id)}>{row.title}</Button><div className={styles.identifier}>{row.id}</div></> },
            { title: "企业", dataIndex: "enterpriseName", key: "enterprise" },
            { title: "所属成员 ID", dataIndex: "ownerMemberId", key: "owner" },
            { title: "保存版本", key: "revision", render: (_, row) => `v${row.revision}` },
            { title: "数据标识", key: "synthetic", render: (_, row) => row.synthetic ? <Tag>入驻企业</Tag> : "业务数据" },
            { title: "更新时间", key: "updatedAt", render: (_, row) => date(row.updatedAt) },
          ]} />
      </section>}
      {!!state.recordId && <section className="admin-table-panel" aria-label="记录详情">
        <div className={styles.sectionHeading}><h2>记录详情</h2><Button onClick={store.closeDetail}>关闭详情</Button></div>
        {state.detailLoading && <div role="status"><Spin size="small" /> 正在读取保存版本</div>}
        {!state.detailLoading && !state.detail && <Empty description="详情未能读取" />}
        {state.detail && <>
          <Descriptions bordered size="small" column={1} items={[
            { key: "title", label: "标题", children: state.detail.record.title }, { key: "id", label: "记录编号", children: state.detail.record.id },
            { key: "enterprise", label: "企业", children: state.detail.record.enterpriseName },
            { key: "owner", label: "所属成员 ID", children: state.detail.record.ownerMemberId },
            { key: "revision", label: "当前保存版本", children: `v${state.detail.record.revision}` },
            { key: "synthetic", label: "数据标识", children: state.detail.record.synthetic ? "入驻企业" : "业务数据" },
            { key: "created", label: "创建时间", children: date(state.detail.record.createdAt) },
          ]} />
          <h3>保存版本与生成历史</h3>
          <Table<HistoryItem> rowKey="id" size="small" dataSource={state.detail.history.items} scroll={{ x: 750 }}
            locale={{ emptyText: <Empty description="当前页暂无历史记录" /> }}
            pagination={{ current: state.detail.history.page, pageSize: 20, total: state.detail.history.total, showSizeChanger: false,
              onChange: page => void store.detail(state.recordId, page) }} columns={[
              { title: "类型", key: "type", render: (_, row) => <Button type="link" onClick={() => store.selectHistory(row.id)}>{historyLabels[row.type]}</Button> },
              { title: "版本", key: "revision", render: (_, row) => row.revision ? `v${row.revision}` : "—" },
              { title: "源版本", key: "sourceRevision", render: (_, row) => `v${row.sourceRevision}` },
              { title: "成员 ID", dataIndex: "actorMemberId", key: "actor" },
              { title: "保存时间", key: "time", render: (_, row) => date(row.createdAt) },
            ]} />
          {selectedHistory && <HistoryBody row={selectedHistory} kind={state.kind!} />}
          <div className={styles.sectionHeading}><h3>关联处理记录</h3><Button loading={state.auditLoading} onClick={() => void store.audit()}>读取关联审计</Button></div>
          <Table<AuditItem> rowKey="id" size="small" loading={state.auditLoading} dataSource={state.audit?.items ?? []} scroll={{ x: 900 }}
            locale={{ emptyText: <Empty description={state.audit ? "暂无关联审计记录" : "尚未读取关联审计"} /> }}
            pagination={state.audit ? { current: state.audit.page, pageSize: 20, total: state.audit.total, showSizeChanger: false, onChange: page => void store.audit(page) } : false}
            columns={[
              { title: "关联 ID", dataIndex: "correlationId", key: "cid" }, { title: "动作", dataIndex: "action", key: "action" },
              { title: "状态", dataIndex: "status", key: "status" }, { title: "操作身份 ID", dataIndex: "actorId", key: "actor" },
              { title: "时间", key: "time", render: (_, row) => date(row.createdAt) },
              { title: "业务审计", key: "business-audit", render: (_, row) => row.correlationId && onBusinessAudit && /^(marketing-task|trade-document)\./.test(row.action)
                ? <Button size="small" onClick={() => onBusinessAudit(state.detail!.record, row.correlationId!)}>按对象/CID查询</Button> : null },
            ]} />
        </>}
      </section>}
    </>}
  </div>;
}
function HistoryBody({ row, kind }: { row: HistoryItem; kind: LedgerKind }) {
  const b = row.body;
  const reference = (value: unknown): Record<string, unknown> => value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
  const recognition = reference(b.recognition), analysis = reference(b.analysis);
  const fields = row.type === "source-version" ? kind === "marketing"
    ? [["产品", b.product], ["目标市场", b.markets], ["国家", b.countries], ["语言", b.languages], ["目标", b.goal]]
    : [["文档类型", b.documentType]] : row.type === "report"
      ? [["报告 ID", b.reportId], ["格式", b.format], ["格式版本", b.formatVersion],
        ...(b.recognition ? [["识别来源 ID", recognition.id], ["识别源版本", recognition.sourceRevision], ["识别人工复核版本", recognition.reviewedRevision],
          ["识别 Run ID", recognition.runId], ["识别 Trace ID", recognition.traceId], ["识别提示词版本", recognition.promptVersion]] : []),
        ...(b.analysis ? [["分析来源 ID", analysis.id], ["分析源版本", analysis.sourceRevision], ["分析人工版本", analysis.revision],
          ["分析 Run ID", analysis.runId], ["分析 Trace ID", analysis.traceId], ["分析提示词版本", analysis.promptVersion], ["人工确认成员 ID", analysis.confirmedBy]] : [])]
      : [["语言", b.language], ["状态", b.outcomeUncertain === true ? "结果不确定" : b.status], ["Run ID", b.runId], ["提示词版本", b.promptVersion], ["来源", b.origin]];
  return <article className={styles.savedContent} aria-label="选中保存版本">
    <Space wrap><h3>{historyLabels[row.type]}{row.revision ? ` v${row.revision}` : ""}</h3><Tag>源版本 v{row.sourceRevision}</Tag></Space>
    <Descriptions bordered size="small" column={1} items={fields.map(([label, value]) => ({ key: String(label), label: String(label), children: text(value) }))} />
    {row.type !== "report" && typeof b.text === "string" && <pre className={styles.savedText}>{b.text}</pre>}
    {kind === "trade" && row.type === "source-version" && Array.isArray(b.fields) && <Descriptions bordered size="small" column={1}
      items={b.fields.map((field: { id: string; label: string; value: string }) => ({ key: field.id, label: field.label, children: field.value }))} />}
  </article>;
}
