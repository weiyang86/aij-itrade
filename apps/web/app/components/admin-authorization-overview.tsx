"use client";
import { PageHeading } from "@aij/ui";
import { Alert, Button, Descriptions, Empty, Modal, Space, Spin, Table, Tag } from "antd";
import Link from "next/link";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { requestMessage } from "./admin-api";
import { ListTools } from "./admin-list";
import { useAdmin } from "./admin-shell";
import { authorizationQuery, recentAuthorizationChanges, type AuthorizationAccount, type AuthorizationOverview } from "./admin-authorization-overview.helpers";
import styles from "./admin-authorization-overview.module.css";

type RecentChange = Awaited<ReturnType<typeof recentAuthorizationChanges>>[number];
const stateLabels = { disabled: "账号已停用", super_admin: "超级管理员", role_assigned: "已有有效角色", unassigned: "待分配角色" };

export function AdminAuthorizationOverview() {
  const { request, can, session } = useAdmin();
  const allowed = can("admin.user.manage") && can("admin.role.manage"), canReadAudit = allowed && can("admin.log.read");
  const [page, setPage] = useState(1), [pageSize, setPageSize] = useState(20), [q, setQ] = useState(""), [status, setStatus] = useState<string>();
  const [revision, setRevision] = useState(0), [snapshot, setSnapshot] = useState<{ key: string; data: AuthorizationOverview } | null>(null);
  const [loading, setLoading] = useState(true), [error, setError] = useState(""), [selectedId, setSelectedId] = useState<string | null>(null);
  const [recent, setRecent] = useState<RecentChange[]>([]), [auditLoading, setAuditLoading] = useState(false), [auditError, setAuditError] = useState("");
  const viewKey = [session.user.id, authorizationQuery(page, pageSize, q, status), revision, allowed, canReadAudit].join("|");
  const [loadedKey, setLoadedKey] = useState("");
  const data = snapshot?.key === viewKey ? snapshot.data : null, busy = loading || loadedKey !== viewKey;
  const sequence = useRef({ value: 0 });
  const load = useEffectEvent(async (signal: AbortSignal, version: number) => {
    const current = () => sequence.current.value === version;
    setSnapshot(null); setLoadedKey(viewKey); setSelectedId(null); setError(""); setRecent([]); setAuditError("");
    setLoading(allowed); setAuditLoading(canReadAudit);
    if (!allowed) return;
    try {
      const result = await request<AuthorizationOverview>(authorizationQuery(page, pageSize, q, status), "GET", undefined, signal);
      if (!current()) return;
      if (!result.items.length && result.total > 0 && page > 1) { setPage(Math.ceil(result.total / pageSize)); return; }
      setSnapshot({ key: viewKey, data: result });
    } catch (failure) { if (current()) setError(requestMessage(failure)); }
    finally { if (current()) setLoading(false); }
  });
  const loadAudit = useEffectEvent(async (signal: AbortSignal, version: number) => {
    if (!canReadAudit) return;
    const current = () => sequence.current.value === version;
    try { const rows = await recentAuthorizationChanges(request, canReadAudit, signal); if (current()) setRecent(rows); }
    catch (failure) { if (current()) { setRecent([]); setAuditError(requestMessage(failure)); } }
    finally { if (current()) setAuditLoading(false); }
  });
  useEffect(() => {
    const control = sequence.current, version = ++control.value, abort = new AbortController();
    const signal = AbortSignal.any([abort.signal, AbortSignal.timeout(10000)]);
    const timer = setTimeout(() => { void load(signal, version); void loadAudit(signal, version); }, 0);
    return () => { control.value++; abort.abort(); clearTimeout(timer); };
  }, [page, pageSize, q, status, revision, allowed, canReadAudit, session.user.id]);

  if (!allowed) return <div className="admin-denied"><Tag color="orange">访问受限</Tag><h1>你没有访问授权概览的权限</h1><p>此页面需要同时具备管理员管理和角色管理权限。</p><Link href="/admin">返回工作台</Link></div>;
  const selected = data?.items.find(row => row.id === selectedId), pending = data?.items.filter(row => row.authorizationState === "unassigned").slice(0, 4) ?? [];
  const summary = data?.summary;
  const columns = [
    { title: "账号", key: "account", render: (_: unknown, row: AuthorizationAccount) => <><strong>{row.realName}</strong><div className={styles.code}>{row.username}</div>{row.isSuperAdmin && <Tag color="green">超级管理员</Tag>}</> },
    { title: "分配的角色", key: "roles", render: (_: unknown, row: AuthorizationAccount) => row.assignedRoles.length ? <Space wrap>{row.assignedRoles.map(role => <Tag key={role.id} color={row.effectiveRoleCodes.includes(role.roleCode) ? "green" : undefined}>{role.roleName} · {role.roleCode}{role.status !== "active" ? "（角色停用）" : row.status !== "active" ? "（账号停用）" : ""}</Tag>)}</Space> : "未分配角色" },
    { title: "授权状态", key: "state", render: (_: unknown, row: AuthorizationAccount) => <Tag color={row.authorizationState === "unassigned" ? "orange" : row.status === "active" ? "green" : undefined}>{stateLabels[row.authorizationState]}</Tag> },
    { title: "有效权限", key: "permissions", render: (_: unknown, row: AuthorizationAccount) => <Button type="link" onClick={() => setSelectedId(row.id)} aria-label={"查看 " + row.username + " 的有效权限"}>{row.effectivePermissions.length} 项 · 查看明细</Button> }
  ];
  return <>
    <PageHeading className={styles.heading} eyebrow="权限管理" title="授权概览" description="查看后台管理员的角色分配与当前有效权限，追踪授权变更。" actions={<Space wrap><Link href="/auth/admin-users">管理员管理</Link><Link href="/auth/roles">角色管理</Link><Button onClick={() => setRevision(value => value + 1)} loading={busy}>刷新概览</Button></Space>} />
    {error && loadedKey === viewKey && <div role="alert" className="admin-feedback"><Alert type="error" showIcon title={error} action={<Button onClick={() => setRevision(value => value + 1)}>重试</Button>} /></div>}
    {busy && <div role="status" className={styles.loading}><Spin /><span>正在读取管理员与有效权限…</span></div>}
    {summary && !busy && <>
      <div role="status" className={styles.caption}>已读取当前授权快照 · {new Date(data!.generatedAt).toLocaleString("zh-CN")}。统计覆盖全部未删除的后台管理员，搜索与状态筛选仅影响下方账号列表。</div>
      <div className={styles.metrics} aria-label="管理员授权统计">
        <section className={styles.metric}><span>启用且有有效角色的账号</span><strong>{summary.accountsWithActiveRoles}<small> 人</small></strong><p>仅计入至少分配一个启用角色的启用账号</p></section>
        <section className={styles.metric}><span>启用中的角色</span><strong>{summary.activeRoles}<small> 个</small></strong><p>已排除停用与删除角色</p></section>
        <section className={styles.metric}><span>已挂入菜单的授权页面</span><strong className={styles.unavailable}>未交付</strong><p>{summary.registeredAuthorizationPages.reason}</p></section>
        <section className={styles.metric}><span>跨组织策略统计</span><strong className={styles.unavailable}>尚未统计</strong><p>{summary.enabledDataScopePolicies.reason}</p></section>
      </div>
      <p className={styles.caption}>后台管理员共 {summary.totalAccounts} 人，启用 {summary.activeAccounts} 人，停用 {summary.disabledAccounts} 人；启用的超级管理员 {summary.activeSuperAdministrators} 人。角色数量不等于权限数量，超级管理员权限不依赖角色分配。</p>
      <div className={styles.board}>
        <section className={styles.card} aria-labelledby="authorization-pending-heading"><div className={styles.cardHead}><div><h2 id="authorization-pending-heading">待分配账号 <Tag color="orange">{summary.unassignedActiveAccounts} 人</Tag></h2><p>启用、非超级管理员且尚无启用角色；不包含客户组织成员。</p></div><Link href="/auth/admin-users">分配角色</Link></div>
          {pending.length ? <ul className={styles.items}>{pending.map(row => <li key={row.id}><span className={styles.avatar} aria-hidden="true">{row.realName.slice(-1)}</span><div><strong>{row.realName}</strong><span className={styles.code}>{row.username}</span></div><Button onClick={() => setSelectedId(row.id)}>查看明细</Button></li>)}</ul> : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={summary.unassignedActiveAccounts === 0 ? "当前没有待分配的后台管理员。" : "当前筛选页没有待分配账号，可搜索账号或前往管理员管理。"} />}
          {pending.length > 0 && <p className={styles.footnote}>这里只展示当前筛选页中的前 4 人；上方人数为全局统计。角色分配继续使用管理员管理入口。</p>}
        </section>
        <section className={styles.card} aria-labelledby="authorization-recent-heading"><div className={styles.cardHead}><div><h2 id="authorization-recent-heading">最近授权变更</h2><p>账号、角色权限和菜单的最近成功变更</p></div>{canReadAudit && <Link href="/auth/audit-logs">查看日志</Link>}</div>
          {!canReadAudit ? <p className={styles.notice}>需要审计日志读取权限才能查看授权变更。</p> : auditLoading ? <div role="status" className={styles.loading}><Spin size="small" /><span>正在读取授权变更…</span></div> : auditError ? <div role="alert" className={styles.notice}><Alert type="error" showIcon title={auditError} /></div> : recent.length ? <ul className={styles.timeline}>{recent.map(row => <li key={row.id}><strong><Link href={"/auth/audit-logs?auditId="+encodeURIComponent(row.id)}>{row.action}</Link></strong><span>{new Date(row.createdAt).toLocaleString("zh-CN")} · {row.attribution}</span><span className={styles.code}>操作者 {row.userId} · 对象 {row.resourceId}</span></li>)}</ul> : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="当前审计范围内尚无成功的账号、角色权限或菜单变更。" />}
          {canReadAudit && <p className={styles.footnote}>沿用审计日志的项目及历史全局范围；仅展示安全摘要，变更前后的完整权限差异仍需原日志核对。</p>}
        </section>
      </div>
    </>}
    <section className="admin-table-panel" aria-label="后台管理员授权列表">
      <ListTools onSearch={value => { setPage(1); setQ(value); setSelectedId(null); }} status={status} onStatus={value => { setPage(1); setStatus(value); setSelectedId(null); }} reload={() => setRevision(value => value + 1)} placeholder="按账号或姓名搜索" />
      <div className={styles.tableNote}>{data && !busy ? `当前筛选共 ${data.total} 个后台管理员` : "后台管理员授权列表"} · 点击权限数量查看当前 RBAC 明细</div>
      <Table<AuthorizationAccount> rowKey="id" columns={columns} dataSource={busy ? [] : data?.items ?? []} loading={busy} scroll={{ x: 760 }} locale={{ emptyText: error && loadedKey === viewKey ? "概览加载失败，请重试。" : "当前筛选没有后台管理员，请调整搜索或状态。" }} pagination={{ current: page, pageSize, total: data?.total ?? 0, showSizeChanger: true, pageSizeOptions: [10, 20, 50, 100], showTotal: total => `共 ${total} 人`, onChange: (next, size) => { setPage(size === pageSize ? next : 1); setPageSize(size); setSelectedId(null); } }} />
    </section>
    <Modal open={!!selected && !busy} title={selected ? selected.realName + " · 当前 RBAC 权限明细" : "当前 RBAC 权限明细"} onCancel={() => setSelectedId(null)} footer={<Button onClick={() => setSelectedId(null)}>关闭</Button>} width={760} destroyOnHidden>
      {selected && <><Alert showIcon type="info" title="这里展示当前快照下的有效功能权限码。企业业务仍由各接口重新验证显式企业授权与记录范围；本页不授予企业访问。" />
        <Descriptions column={1} className={styles.details} items={[
          { key: "username", label: "账号", children: selected.username },
          { key: "status", label: "授权状态", children: stateLabels[selected.authorizationState] },
          { key: "roles", label: "当前有效角色", children: selected.effectiveRoleCodes.join("、") || "无" },
          { key: "source", label: "权限口径", children: selected.status !== "active" ? "账号已停用，无可用权限。" : selected.isSuperAdmin ? "超级管理员拥有当前全部启用权限。" : "启用角色的权限合并，并沿用字典管理隐含字典查询的现有规则。" }
        ]} />
        <Table rowKey="code" size="small" dataSource={selected.effectivePermissions.map(code => ({ code }))} columns={[{ title: `实际有效权限（${selected.effectivePermissions.length} 项）`, dataIndex: "code", render: code => <code className={styles.permissionCode}>{code}</code> }]} locale={{ emptyText: "此账号当前没有有效权限。" }} pagination={{ pageSize: 10, showSizeChanger: false }} />
        <p className={styles.footnote}>调整多个角色请使用<Link href="/auth/admin-users">管理员管理</Link>，调整角色权限请使用<Link href="/auth/roles">角色管理</Link>；保存后刷新此概览复验。</p>
      </>}
    </Modal>
  </>;
}
