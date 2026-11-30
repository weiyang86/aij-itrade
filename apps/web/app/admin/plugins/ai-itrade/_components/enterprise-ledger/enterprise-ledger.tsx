"use client";

import { PageHeading } from "@aij/ui";
import { Alert, Button, Descriptions, Empty, Space, Spin, Table, Tag } from "antd";
import { useEffect, useState, useSyncExternalStore } from "react";
import { createEnterpriseLedgerStore, type EnterpriseLedgerState, type EnterpriseLedgerStore } from "./state";
import type { EnterpriseItem, EnterpriseLedgerProps, LedgerLinks, MemberItem } from "./types";
import { safeHref } from "./validate";
import styles from "./enterprise-ledger.module.css";

const date = (value: string | null) => value === null ? "—" : new Date(value).toLocaleString("zh-CN", { hour12: false });
const status = (value: string) => ({ active: "正常", disabled: "停用", pending_verification: "待验证" })[value] ?? "未知状态";
const noLinks: LedgerLinks = { accountHref: null, marketingHref: null, tradeHref: null, auditHref: null };

/** Retains the existing AdminShell/theme/Table/empty/error conventions; host owns all navigation. */
export function EnterpriseLedger(props: EnterpriseLedgerProps) {
  return <LedgerSession key={JSON.stringify([props.identityKey, props.allowed])} {...props} />;
}
function LedgerSession({ request, allowed, links }: EnterpriseLedgerProps) {
  const [store] = useState(() => createEnterpriseLedgerStore(request, allowed));
  useEffect(() => { store.setRequest(request); }, [request, store]);
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  useEffect(() => { const timer = setTimeout(() => void store.start(), 0); return () => { clearTimeout(timer); store.dispose(); }; }, [store]);
  return <EnterpriseLedgerView state={state} store={store} allowed={allowed} links={links} />;
}
export function EnterpriseLedgerView({ state, store, allowed, links }: { state: EnterpriseLedgerState; store: EnterpriseLedgerStore;
  allowed: boolean; links?: EnterpriseLedgerProps["links"] }) {
  const enterprise = state.enterprise;
  const destinations = enterprise ? links?.({ enterpriseId: enterprise.id, memberId: null }) ?? noLinks : noLinks;
  return <div className={styles.root}>
    <PageHeading eyebrow="AI-iTrade · 企业服务" title="授权企业与关联账号" description="按当前管理员的明确企业授权，查看企业映射与当前有效成员关联。" actions={
      <Button disabled={!allowed} loading={state.directoryLoading} onClick={() => void store.directory(state.directory?.page ?? 1)}>重新验证访问</Button>} />
    <Alert type="info" showIcon title="授权范围内的只读台账" description="数量仅代表当前授权范围；停用账号与成员关联分别展示。企业合成标识来自原企业记录，账号数据来源未核验。" />
    {state.error && <Alert type="error" role="alert" showIcon title={state.error} />}
    {!allowed ? <Empty description="当前账号没有企业服务台账权限" /> : <>
      <section className="admin-table-panel" aria-label="授权企业目录">
        <div className={styles.heading}><h2>授权企业目录</h2><span>共 {state.directory?.total ?? "—"} 家明确授权企业</span></div>
        <Table<EnterpriseItem> rowKey="id" loading={state.directoryLoading} dataSource={state.directory?.items ?? []} scroll={{ x: 1000 }}
          locale={{ emptyText: <Empty description={state.error ? "企业目录未能读取" : state.directoryLoading ? "正在验证授权企业" : "暂无明确授权的企业"} /> }}
          pagination={{ current: state.directory?.page ?? 1, pageSize: 20, total: state.directory?.total ?? 0, showSizeChanger: false,
            onChange: page => void store.directory(page), showTotal: total => `当前授权范围共 ${total} 家企业` }} columns={[
            { title: "企业 / 编号", key: "enterprise", width: 280, render: (_, row) => <><strong>{row.name}</strong><div className={styles.identifier}>{row.id}</div></> },
            { title: "原 Workspace", key: "workspace", width: 260, render: (_, row) => <>{row.workspaceName}<div className={styles.identifier}>{row.workspaceId}</div></> },
            { title: "当前有效关联", dataIndex: "currentMemberCount", key: "count" },
            { title: "企业数据标识", key: "synthetic", render: (_, row) => row.synthetic ? <Tag>合成企业</Tag> : "原企业记录" },
            { title: "详情", key: "detail", render: (_, row) => <Button aria-label={`查看${row.name}关联账号`} onClick={() => void store.choose(row.id)}>查看关联账号</Button> },
          ]} />
      </section>
      {!!state.enterpriseId && <section className="admin-table-panel" aria-label="企业与关联账号详情">
        <div className={styles.heading}><h2>企业详情</h2><Space wrap><Button onClick={() => void store.choose(state.enterpriseId, state.members?.page ?? 1)} loading={state.selectionLoading}>刷新详情</Button><Button onClick={store.close}>关闭详情</Button></Space></div>
        {state.selectionLoading && <div role="status"><Spin size="small" /> 正在重新验证企业与成员关联</div>}
        {enterprise && state.members && <>
          <Descriptions bordered column={1} size="small" items={[
            { key: "name", label: "企业", children: enterprise.name }, { key: "id", label: "企业编号", children: enterprise.id },
            { key: "code", label: "企业代码", children: enterprise.code }, { key: "project", label: "项目编号", children: enterprise.projectId },
            { key: "workspace", label: "原 Workspace", children: <>{enterprise.workspaceName}<div className={styles.identifier}>{enterprise.workspaceId}</div></> },
            { key: "status", label: "企业状态", children: "启用" }, { key: "count", label: "当前有效关联", children: `${state.members.total} 个成员（成员列表快照）` },
            { key: "synthetic", label: "企业数据标识", children: enterprise.synthetic ? "合成企业" : "原企业记录" },
            { key: "created", label: "创建时间", children: date(enterprise.createdAt) }, { key: "updated", label: "更新时间", children: date(enterprise.updatedAt) },
          ]} />
          <Space wrap className={styles.destinations}>
            <HostLink href={destinations.accountHref}>原账号台账</HostLink><HostLink href={destinations.marketingHref}>营销台账</HostLink>
            <HostLink href={destinations.tradeHref}>贸易台账</HostLink><HostLink href={destinations.auditHref}>原审计台账</HostLink>
            <Button disabled>导出未开放</Button>
          </Space>
          <h3>当前有效关联账号</h3>
          <p className="admin-help">仅计入启用且未移除的成员关联。账号停用不代表成员已移除；账号编号沿用原成员 ID，账号合成来源未核验。</p>
          <Table<MemberItem> rowKey="memberId" dataSource={state.members.items} scroll={{ x: 1100 }}
            locale={{ emptyText: <Empty description="当前企业暂无有效成员关联" /> }}
            pagination={{ current: state.members.page, pageSize: 20, total: state.members.total, showSizeChanger: false,
              onChange: page => void store.choose(enterprise.id, page), showTotal: total => `当前企业共 ${total} 个有效成员关联` }} columns={[
              { title: "显示名 / 账号编号", key: "member", width: 300, render: (_, row) => <>{row.displayName}<div className={styles.identifier}>{row.accountCode}</div></> },
              { title: "账号状态", key: "accountStatus", render: (_, row) => <Tag color={row.accountStatus === "active" ? "green" : "default"}>{status(row.accountStatus)}</Tag> },
              { title: "成员关联状态", key: "membershipStatus", render: () => "有效关联" },
              { title: "加入时间", key: "joinedAt", render: (_, row) => date(row.joinedAt) },
              { title: "账号创建", key: "accountCreatedAt", render: (_, row) => date(row.accountCreatedAt) },
              { title: "最近登录", key: "lastLoginAt", render: (_, row) => date(row.lastLoginAt) },
              { title: "原账号详情", key: "account", render: (_, row) => <HostLink href={links?.({ enterpriseId: enterprise.id, memberId: row.memberId })?.accountHref}>查看原账号</HostLink> },
            ]} />
        </>}
      </section>}
    </>}
  </div>;
}
function HostLink({ href, children }: { href?: string | null; children: React.ReactNode }) {
  const safe = safeHref(href);
  return safe ? <Button type="link" href={safe}>{children}</Button> : null;
}
