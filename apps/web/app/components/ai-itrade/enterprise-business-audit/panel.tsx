"use client";

import { PageHeading } from "@aij/ui";
import { Alert, Button, Descriptions, Empty, Form, Input, Modal, Pagination, Select, Space, Spin, Table, Tag } from "antd";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createEnterpriseBusinessAuditStore, permittedKinds } from "./state";
import type { AuditState, EnterpriseBusinessAuditStore } from "./state";
import { AUDIT_KIND_LABELS } from "./types";
import type { AuditRow, EnterpriseBusinessAuditProps } from "./types";
import styles from "./styles.module.css";

const time = (value: string) => new Date(value).toLocaleString("zh-CN", { hour12: false });
const identifier = (value: string | null) => <code className={styles.identifier}>{value ?? "未记录"}</code>;
function Notice({ message }: { message: string }) { return message ? <Alert role="alert" type="error" showIcon title={message} /> : null; }
const result = (value: AuditRow["status"]) => <Tag color={value === "success" ? "green" : "orange"}>{value === "success" ? "成功" : "失败"}</Tag>;

/** Only the business fragment; original AdminShell, session, menus and theme remain the host's. */
export function EnterpriseBusinessAudit(props: EnterpriseBusinessAuditProps) {
  const key = JSON.stringify([props.identityKey, props.canReadAudit, props.canViewBusinessAudit, permittedKinds(props), !!props.api]);
  return <AuditSession key={key} {...props} />;
}
function AuditSession(props: EnterpriseBusinessAuditProps) {
  const [store] = useState(() => createEnterpriseBusinessAuditStore(props.api, props, props.initialSelectors, props));
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  useEffect(() => { store.setApi(props.api); store.setPorts(props); }, [store, props]);
  useEffect(() => {
    store.activate(); const timer = setTimeout(() => void store.directory(), 0);
    return () => { clearTimeout(timer); store.dispose(); };
  }, [store]);
  return <EnterpriseBusinessAuditView props={props} state={state} store={store} />;
}
export function EnterpriseBusinessAuditView({ props, state: s, store }: {
  props: EnterpriseBusinessAuditProps; state: AuditState; store: EnterpriseBusinessAuditStore;
}) {
  const kinds = permittedKinds(props), root = useRef<HTMLDivElement>(null), trigger = useRef<HTMLElement | null>(null);
  const close = useRef<HTMLButtonElement>(null), queryButton = useRef<HTMLButtonElement>(null);
  const enterprise = s.directory?.enterprises.find(e => e.id === s.enterpriseId);
  const enabled = !!props.api && !!s.kind && kinds.includes(s.kind), ready = enabled && !!enterprise && !s.directoryLoading && !s.rejected;
  const sourceDenial = store.sourceDenial(s.detail?.source ?? null), scope = s.rows?.scope;
  const detailButton = (r: AuditRow) => <Button size="small" disabled={!ready || s.loading} aria-label={`审计安全详情 ${r.id}`}
    onClick={event => { trigger.current = event.currentTarget; void store.detail(r.id); }}>安全详情</Button>;
  const empty = !s.enterpriseId ? "请先选择当前功能授权的企业。" : s.error || s.directoryError || s.rejected
    ? "记录读取失败，请核对提示后重试。" : !s.rows && !s.loading ? "请应用当前筛选读取记录。" : "当前企业与筛选范围内没有审计记录。";
  const start = s.rows?.items.length ? (s.rows.page - 1) * s.rows.pageSize + 1 : 0;
  const end = s.rows?.items.length ? start + s.rows.items.length - 1 : 0;
  return <div className={styles.root} ref={root}>
    <PageHeading eyebrow="AI-iTrade · 业务审计" title="企业业务审计" description="按已授权企业和业务类型，查询原业务操作的安全审计记录。"
      actions={<Button disabled={!enabled} loading={s.directoryLoading} onClick={() => void store.directory()}>重新验证并读取</Button>} />
    {!props.api && <Alert type="warning" showIcon title="原 Admin 审计接口尚未接入，查询不可用。" />}
    {!kinds.length && <Empty description="当前账号缺少审计权限或对应业务台账查看权限。" />}
    {s.selectorNotice && <Alert type="warning" showIcon role="status" title={s.selectorNotice} />}
    <Notice message={s.directoryError} /><Notice message={s.error} />
    {enabled && <>
      <section className={`admin-table-panel ${styles.panel}`} aria-label="业务审计筛选">
        <Form layout="vertical" onFinish={() => void store.submit()}>
          <div className={styles.filters}>
            <Form.Item label="业务类型" htmlFor="business-audit-kind"><Select id="business-audit-kind" value={s.kind}
              options={kinds.map(k => ({ value: k, label: AUDIT_KIND_LABELS[k] }))} onChange={value => void store.chooseKind(value)} /></Form.Item>
            <Form.Item label="当前功能授权企业" htmlFor="business-audit-enterprise"><Select id="business-audit-enterprise" value={s.enterpriseId || undefined}
              placeholder="选择服务端授权企业" loading={s.directoryLoading} disabled={s.directoryLoading || !s.directory}
              options={s.directory?.enterprises.map(e => ({ value: e.id, label: e.name })) ?? []}
              notFoundContent={s.directoryLoading ? <Spin size="small" /> : "当前功能暂无授权企业"}
              onChange={id => void store.chooseEnterprise(id)} /></Form.Item>
            <Form.Item label="对象 ID（精确匹配原审计资源）" htmlFor="business-audit-resource"><Input id="business-audit-resource" maxLength={128}
              value={s.draft.resourceId} onChange={event => store.edit({ resourceId: event.target.value })} /></Form.Item>
            <Form.Item label="CID（精确匹配）" htmlFor="business-audit-cid"><Input id="business-audit-cid" maxLength={128}
              value={s.draft.correlationId} onChange={event => store.edit({ correlationId: event.target.value })} /></Form.Item>
            <Form.Item label="操作结果" htmlFor="business-audit-status"><Select id="business-audit-status" value={s.draft.status}
              options={[{ value: "", label: "全部结果" }, { value: "success", label: "成功" }, { value: "failed", label: "失败" }]}
              onChange={status => store.edit({ status })} /></Form.Item>
            <Form.Item label="开始时间（含时区，包含）" htmlFor="business-audit-from"><Input id="business-audit-from" maxLength={40}
              value={s.draft.from} placeholder="2026-11-24T00:00:00Z" onChange={event => store.edit({ from: event.target.value })} /></Form.Item>
            <Form.Item label="结束时间（含时区，不包含）" htmlFor="business-audit-to"><Input id="business-audit-to" maxLength={40}
              value={s.draft.to} placeholder="2026-12-01T00:00:00Z" onChange={event => store.edit({ to: event.target.value })} /></Form.Item>
          </div>
          <Space wrap><Button ref={queryButton} type="primary" htmlType="submit" loading={s.loading} disabled={!ready}>查询</Button>
            <Button disabled={!ready || s.loading} onClick={() => void store.reset()}>重置为最近 7 天</Button>
            <span className="admin-help">默认最近 7 天，最多 90 天；CID 和对象 ID 不授予访问权限。</span></Space>
        </Form>
        {enterprise && <p className={styles.wrap}>当前企业：{enterprise.name} · {identifier(enterprise.id)} {enterprise.synthetic && <Tag>合成企业</Tag>}</p>}
        {props.renderExport?.({ kind: s.kind, query: s.query, draft: s.draft, ready: ready && !s.loading && !s.error })}
      </section>
      <section className="admin-table-panel" aria-label="业务审计记录">
        <div className={styles.scope} aria-live="polite">{scope ? <>
          <span>已查询：{AUDIT_KIND_LABELS[scope.kind]} · {identifier(scope.enterpriseId)}</span>
          <span>时间范围：{scope.from} ≤ 时间 &lt; {scope.to}</span>
          <strong>共 {s.rows!.total} 条，当前显示 {start}–{end} 条</strong>
        </> : <span>尚未读取当前筛选的总数。</span>}</div>
        <div className={styles.desktop}><Table<AuditRow> rowKey="id" size="small" tableLayout="fixed" pagination={false}
          dataSource={s.rows?.items ?? []} loading={s.loading || s.directoryLoading} scroll={{ x: 1160 }} locale={{ emptyText: <Empty description={empty} /> }} columns={[
            { title: "时间 / 审计 ID", key: "time", width: 210, render: (_, r) => <>{time(r.createdAt)}<div>{identifier(r.id)}</div></> },
            { title: "模块 / 动作", key: "action", width: 230, render: (_, r) => <div className={styles.wrap}><Tag>{r.module}</Tag><div>{r.action}</div></div> },
            { title: "结果", key: "status", width: 80, render: (_, r) => result(r.status) },
            { title: "原资源 / 对象 ID", key: "resource", width: 220, render: (_, r) => <>{r.resourceType}<div>{identifier(r.resourceId)}</div></> },
            { title: "操作者 / 身份分类", key: "actor", width: 220, render: (_, r) => <>{identifier(r.actor.id)}<div>{r.actor.identityType === "unclassified" ? "身份未分类" : r.actor.identityType}</div></> },
            { title: "详情", key: "detail", width: 100, render: (_, r) => detailButton(r) },
          ]} /></div>
        <div className={styles.mobile}>{s.loading || s.directoryLoading ? <div role="status"><Spin size="small" /> 正在读取审计记录…</div>
          : !s.rows?.items.length ? <Empty description={empty} /> : <ul className={styles.mobileRows}>{s.rows.items.map(r => <li key={r.id}>
            <strong>{time(r.createdAt)}</strong>{identifier(r.id)}<span className={styles.wrap}>{r.module} / {r.action}</span>{result(r.status)}
            <span className={styles.wrap}>{r.resourceType} · {identifier(r.resourceId)}</span>
            <span className={styles.wrap}>操作者：{identifier(r.actor.id)}（{r.actor.identityType === "unclassified" ? "身份未分类" : r.actor.identityType}）</span>{detailButton(r)}
          </li>)}</ul>}</div>
        <Pagination className={styles.pagination} current={s.page} pageSize={s.pageSize} total={s.rows?.total ?? 0} pageSizeOptions={[10, 20, 50]}
          showSizeChanger disabled={!ready || !s.rows || s.loading} onChange={(page, size) => void store.page(size !== s.pageSize ? 1 : page, size)}
          showTotal={total => s.rows ? `当前筛选共 ${total} 条` : "尚未读取总数"} />
      </section>
      <p className="admin-help">列表与详情均由原审计服务安全投影。对象 ID 是审计事件的原资源；来源按钮指向同企业的原业务记录，并重新验证原台账权限。</p>
    </>}
    <Modal open={enabled && !!s.detailId && !s.rejected} title="业务审计安全详情" keyboard destroyOnHidden width={760}
      className={styles.dialog} focusable={{ focusTriggerAfterClose: true }} onCancel={() => store.closeDetail()}
      afterOpenChange={open => { if (open) close.current?.focus(); }}
      afterClose={() => { const target = trigger.current; if (target?.isConnected && !target.hasAttribute("disabled")) target.focus(); else queryButton.current?.focus(); }}
      footer={<Button ref={close} onClick={() => store.closeDetail()}>关闭</Button>}>
      {s.detailLoading && <div role="status"><Spin size="small" /> 正在读取安全详情…</div>}
      <Notice message={s.detailError} />
      {s.detail && <><AuditDetails row={s.detail} />
        <Space className={styles.source} orientation="vertical"><Button disabled={!!sourceDenial || s.sourceLoading} loading={s.sourceLoading}
          onClick={() => void store.openSource()}>打开原{AUDIT_KIND_LABELS[s.detail.source?.kind ?? s.kind!]}台账记录</Button>
          {sourceDenial && <span className="admin-help">{sourceDenial}</span>}
          <Notice message={s.sourceError} />
        </Space></>}
    </Modal>
  </div>;
}
export function AuditDetails({ row: r }: { row: AuditRow }) {
  return <Descriptions bordered size="small" column={1}>
    <Descriptions.Item label="审计 ID">{identifier(r.id)}</Descriptions.Item>
    <Descriptions.Item label="时间（UTC）">{r.createdAt}</Descriptions.Item>
    <Descriptions.Item label="模块 / 动作">{r.module} / {r.action}</Descriptions.Item>
    <Descriptions.Item label="结果">{result(r.status)}</Descriptions.Item>
    <Descriptions.Item label="原资源 / 对象 ID">{r.resourceType} · {identifier(r.resourceId)}</Descriptions.Item>
    <Descriptions.Item label="CID">{identifier(r.correlationId)}</Descriptions.Item>
    <Descriptions.Item label="操作者 ID">{identifier(r.actor.id)}</Descriptions.Item>
    <Descriptions.Item label="身份分类">{r.actor.identityType === "unclassified" ? "身份未分类（原记录没有可信分类）" : r.actor.identityType}</Descriptions.Item>
    <Descriptions.Item label="原业务记录 ID">{identifier(r.source?.recordId ?? null)}</Descriptions.Item>
    <Descriptions.Item label="来源企业 ID">{identifier(r.source?.enterpriseId ?? null)}</Descriptions.Item>
  </Descriptions>;
}
