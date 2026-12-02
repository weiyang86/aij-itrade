"use client";

import { PageHeading } from "@aij/ui";
import { Alert, Button, Descriptions, Empty, Modal, Select, Space, Table, Tabs, Tag } from "antd";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { RequestFailure, requestMessage } from "./admin-api";
import { useAdmin } from "./admin-shell";
import { PLUGIN_ACTION_LABEL, pluginCapabilityLabels, pluginStatusLabel, registrationOptions, runtimeLabel,
  type PluginAction, type PluginCheck, type PluginDeclaration, type PluginList } from "./admin-plugins.helpers";
import styles from "./admin-plugins.module.css";

const empty: PluginList = { available: [], installations: [] };
type Dialog = { code: string; action?: PluginAction; register?: boolean };
const typeLabel = (type?: string) => type === "system" ? "系统插件" : type === "business" ? "业务插件" : "目录外记录";
function Status({ value }: { value: string }) {
  return <Tag color={value === "enabled" ? "green" : value === "failed" ? "red" : "default"}>{pluginStatusLabel(value)}</Tag>;
}

function Declarations({ plugin }: { plugin: PluginDeclaration }) {
  const permissions = plugin.permissions, capabilities = plugin.capabilities;
  const declarationRows = [
    ...plugin.menus.map(menu => ({ key: `menu:${menu.path}`, kind: "菜单", name: menu.title, path: menu.path, permission: menu.permissionCode ?? "未声明" })),
    ...plugin.frontendRoutes.map(route => ({ key: `route:${route.path}`, kind: "页面", name: "前端路由", path: route.path, permission: route.permissionCode ?? "未声明" }))
  ];
  return <div className={styles.declarations}>
    <Descriptions size="small" column={{ xs: 1, sm: 2 }} items={[
      { key: "code", label: "插件编码", children: <code>{plugin.code}</code> },
      { key: "version", label: "可信版本", children: plugin.version },
      { key: "type", label: "类型", children: typeLabel(plugin.type) },
      { key: "owner", label: "实现归属", children: plugin.owner },
      { key: "core", label: "平台版本兼容范围", children: plugin.coreVersionRange },
      { key: "host", label: "宿主启动选择", children: plugin.runtime.hostSelected ? "已选用" : "未选用" }
    ]} />
    {plugin.description && <p>{plugin.description}</p>}
    <section><h3>依赖声明</h3>{Object.keys(plugin.dependencies).length + Object.keys(plugin.optionalDependencies).length ? <ul className={styles.compactList}>
      {Object.entries(plugin.dependencies).map(([code, range]) => <li key={code}><code>{code}</code> · {range} · 必需</li>)}
      {Object.entries(plugin.optionalDependencies).map(([code, range]) => <li key={code}><code>{code}</code> · {range} · 可选</li>)}
    </ul> : <p className={styles.note}>未声明依赖。</p>}</section>
    <section><h3>声明能力</h3>{pluginCapabilityLabels(plugin).length ? <Space wrap>{pluginCapabilityLabels(plugin).map(label => <Tag key={label}>{label}</Tag>)}</Space> : <p className={styles.note}>清单未声明能力条目；这不表示业务接口已验证可用。</p>}
      <ul className={styles.compactList}>
        {capabilities.featureFlags.map(flag => <li key={flag.code}>能力开关 <code>{flag.code}</code> · 默认关闭</li>)}
        {capabilities.events.map(code => <li key={`event:${code}`}>事件 <code>{code}</code></li>)}
        {capabilities.jobs.map(code => <li key={`job:${code}`}>任务 <code>{code}</code></li>)}
        {capabilities.transferTemplates.map(item => <li key={`transfer:${item.code}`}>导入导出 <code>{item.code}</code> · {item.direction} / {item.format}</li>)}
        {capabilities.openApiRoutes.map(item => <li key={`${item.method}:${item.path}`}>开放接口 <code>{item.method} {item.path}</code> · {item.scope}</li>)}
        {capabilities.webhookEvents.map(code => <li key={`webhook:${code}`}>Webhook <code>{code}</code></li>)}
      </ul>
    </section>
    <section><h3>菜单与页面声明</h3><Table size="small" pagination={false} rowKey="key" dataSource={declarationRows} scroll={{ x: 560 }} locale={{ emptyText: "未声明菜单或页面" }} columns={[
      { title: "类型 / 名称", key: "name", render: (_, row) => `${row.kind} · ${row.name}` }, { title: "路径", dataIndex: "path" }, { title: "权限码", dataIndex: "permission" }
    ]} /><p className={styles.note}>此处只展示声明；实际入口还需宿主页面登记、菜单状态和当前账号授权共同满足。</p></section>
    <section><h3>权限声明</h3>{permissions.length ? <ul className={styles.compactList}>{permissions.map(permission => <li key={permission.permissionCode}>{permission.permissionName} · <code>{permission.permissionCode}</code>{permission.apiPath && <> · {permission.apiPath}</>}</li>)}</ul> : <p className={styles.note}>未声明权限；不会自动授予管理权限。</p>}</section>
  </div>;
}

export function AdminPlugins() {
  const { request, can, session, permissions, refresh } = useAdmin();
  const allowed = can("admin.plugin.manage");
  const identity = JSON.stringify([session.user.id, session.csrfToken, [...permissions.effectivePermissions].sort(), [...permissions.roles].sort()]);
  const api = useRef(request), activeIdentity = useRef(identity), refreshAccess = useRef(refresh);
  useLayoutEffect(() => { api.current = request; activeIdentity.current = identity; refreshAccess.current = refresh; }, [request, identity, refresh]);
  const [data, setData] = useState<PluginList>(empty), [loaded, setLoaded] = useState(false), [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0), [filter, setFilter] = useState("all"), [dialog, setDialog] = useState<Dialog | null>(null);
  const [check, setCheck] = useState<PluginCheck | null>(null), [checking, setChecking] = useState(false), [saving, setSaving] = useState(false);
  const [error, setError] = useState(""), [dialogError, setDialogError] = useState(""), [success, setSuccess] = useState("");
  const checkGeneration = useRef(0), mutation = useRef(false);

  useEffect(() => {
    const abort = new AbortController();
    const checkControl = checkGeneration;
    const timer = setTimeout(() => {
      setLoading(true); setLoaded(false); setData(empty); setDialog(null); setCheck(null); setDialogError(""); checkControl.current++;
      void api.current<PluginList>("/admin/plugins", "GET", undefined, AbortSignal.any([abort.signal, AbortSignal.timeout(8000)])).then(value => {
        if (abort.signal.aborted || activeIdentity.current !== identity) return;
        setData(value); setLoaded(true); setError("");
      }).catch(failure => { if (!abort.signal.aborted && activeIdentity.current === identity) setError(requestMessage(failure)); })
        .finally(() => { if (!abort.signal.aborted && activeIdentity.current === identity) setLoading(false); });
    }, 0);
    return () => { clearTimeout(timer); abort.abort(); checkControl.current++; };
  }, [identity, revision]);

  const close = useCallback(() => { if (mutation.current) return; checkGeneration.current++; setDialog(null); setCheck(null); setChecking(false); setDialogError(""); }, []);
  function open(next: Dialog) {
    checkGeneration.current++; setDialog(next); setCheck(null); setChecking(false); setDialogError(""); setSuccess("");
  }
  async function inspect(action: PluginAction) {
    if (!dialog || !dialog.code || !allowed || mutation.current) return;
    const generation = ++checkGeneration.current, currentIdentity = identity;
    setDialog({ ...dialog, action }); setCheck(null); setChecking(true); setDialogError("");
    try {
      const result = await api.current<PluginCheck>(`/admin/plugins/${encodeURIComponent(dialog.code)}/check?action=${action}`);
      if (generation === checkGeneration.current && activeIdentity.current === currentIdentity) setCheck(result);
    } catch (failure) {
      if (generation === checkGeneration.current && activeIdentity.current === currentIdentity) setDialogError(requestMessage(failure));
    } finally { if (generation === checkGeneration.current && activeIdentity.current === currentIdentity) setChecking(false); }
  }
  async function execute() {
    if (!dialog || !check?.executable || check.pluginCode !== dialog.code || !allowed || mutation.current) return;
    const currentIdentity = identity, code = dialog.code, action = check.action;
    mutation.current = true; setSaving(true); setDialogError(""); setError("");
    try {
      await api.current(`/admin/plugins/${encodeURIComponent(code)}/${action}`, "POST", action === "install" ? { version: check.version } : {});
      if (activeIdentity.current !== currentIdentity) return;
      setSuccess(`${code} 已${PLUGIN_ACTION_LABEL[action]}${check.unchanged ? "，状态保持不变" : ""}。`);
      checkGeneration.current++; setDialog(null); setCheck(null); setRevision(value => value + 1);
      void refreshAccess.current();
    } catch (failure) {
      if (activeIdentity.current !== currentIdentity) return;
      setCheck(null);
      setDialogError(failure instanceof RequestFailure && failure.status === 409
        ? "插件或依赖状态已变化，本次操作未完成。请重新检查依赖后确认。"
        : failure instanceof RequestFailure && failure.status === 404 ? "此插件已不在当前可信目录或尚未登记，请关闭并刷新列表。" : requestMessage(failure));
    } finally { mutation.current = false; setSaving(false); }
  }

  const choices = registrationOptions(data);
  const plugin = data.available.find(row => row.code === dialog?.code);
  const installation = data.installations.find(row => row.pluginCode === dialog?.code);
  const rows = data.installations.map(row => ({ ...row, declaration: data.available.find(plugin => plugin.code === row.pluginCode) }));
  const filtered = rows.filter(row => filter === "all" || row.declaration?.type === filter);
  const counts = (type: string) => rows.filter(row => type === "all" || row.declaration?.type === type).length;

  if (!allowed) return <Alert type="warning" showIcon title="你没有插件管理权限" description="请联系管理员调整授权。" />;
  return <div className={styles.page}>
    <div className={styles.heading}><PageHeading eyebrow="系统管理" title="插件管理" description="在当前项目登记可信插件，核对版本、依赖和声明，管理启用状态。" />
      <Space wrap><Button onClick={() => setRevision(value => value + 1)} disabled={loading || saving}>刷新</Button><Button type="primary" disabled={!loaded || !choices.length || saving} onClick={() => open({ code: choices[0].code, action: "install", register: true })}>登记可信插件</Button></Space>
    </div>
    {error && <Alert type="error" showIcon title={error} action={<Button size="small" onClick={() => setRevision(value => value + 1)}>重试</Button>} />}
    {success && <div role="status"><Alert type="success" showIcon title={success} /></div>}
    <Alert type="info" showIcon title="启用状态与宿主加载分别生效" description="宿主在启动时选用插件模块；这里的登记、启用和停用更新当前项目的数据库状态，不会热加载代码。实际访问还需模块已加载、启用检查及接口权限全部通过。停用保留配置和业务数据。" />
    <Tabs activeKey={filter} onChange={setFilter} items={[{ key: "all", label: `全部插件 ${counts("all")}` }, { key: "system", label: `系统插件 ${counts("system")}` }, { key: "business", label: `业务插件 ${counts("business")}` }]} />
    <section className={styles.panel} aria-label="已登记插件"><div className={styles.panelHead}><h2>已登记插件</h2><span>{rows.filter(row => row.status === "enabled").length} 个已启用 · 共 {rows.length} 个</span></div>
      <Table rowKey="id" loading={loading} dataSource={filtered} pagination={{ pageSize: 10, hideOnSinglePage: true }} scroll={{ x: 1000 }} locale={{ emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={loaded ? filter === "business" ? "此类别暂无已登记插件。论文通、易修尚无合法业务包，保持未交付。" : choices.length ? "暂无已登记插件，请从可信目录选择并检查后登记。" : "可信目录暂无可登记插件。" : "插件列表尚未载入，请重试。"} /> }} columns={[
        { title: "插件 / 编码", key: "name", width: 200, render: (_, row) => <><strong className={styles.rowTitle}>{row.declaration?.name ?? row.pluginCode}</strong><code>{row.pluginCode}</code></> },
        { title: "类型", key: "type", render: (_, row) => typeLabel(row.declaration?.type) },
        { title: "登记版本", dataIndex: "version" },
        { title: "声明能力", key: "capabilities", render: (_, row) => row.declaration ? pluginCapabilityLabels(row.declaration).join("、") || "未声明" : "可信声明不可用" },
        { title: "状态 / 宿主", key: "status", width: 255, render: (_, row) => <><Status value={row.status} /><small className={styles.runtime}>{runtimeLabel(row.declaration, row)}</small></> },
        { title: "操作", key: "actions", width: 180, render: (_, row) => <Space><Button type="link" onClick={() => open({ code: row.pluginCode })} disabled={saving}>查看</Button><Button size="small" disabled={!row.declaration || !["installed", "enabled"].includes(row.status) || saving} onClick={() => open({ code: row.pluginCode, action: row.status === "enabled" ? "disable" : "enable" })}>{row.status === "enabled" ? "停用" : "启用"}</Button></Space> }
      ]} />
    </section>
    {loaded && !choices.length && <p className={styles.note}>当前可信目录中没有待登记插件。只有宿主审核并打包的插件会进入此目录。</p>}
    <Modal open={!!dialog} title={dialog?.register ? "登记可信插件" : plugin?.name ?? dialog?.code ?? "插件声明"} width={820} onCancel={close} closable={!saving} maskClosable={!saving} keyboard={!saving} footer={<Space wrap>
      <Button onClick={close} disabled={saving}>关闭</Button>
      {plugin && (dialog?.action ? <Button loading={checking} disabled={saving} onClick={() => void inspect(dialog.action!)}>检查{PLUGIN_ACTION_LABEL[dialog.action]}条件</Button> : <>
        <Button disabled={saving} loading={checking} onClick={() => void inspect(installation?.status === "enabled" ? "disable" : "enable")}>检查{installation?.status === "enabled" ? "停用" : "启用"}条件</Button>
      </>)}
      {check && <Button type="primary" danger={check.action === "disable"} loading={saving} disabled={!check.executable || checking} onClick={() => void execute()}>确认{PLUGIN_ACTION_LABEL[check.action]}</Button>}
    </Space>}>
      <div className={styles.dialog}>
        {dialog?.register && <label className={styles.picker}>可信目录插件<Select aria-label="可信目录插件" value={dialog.code} disabled={checking || saving} options={choices.map(row => ({ value: row.code, label: `${row.name} · ${row.code} · ${row.version}` }))} onChange={code => open({ code, action: "install", register: true })} /></label>}
        {dialogError && <div role="alert"><Alert type="error" showIcon title={dialogError} /></div>}
        {installation && <Status value={installation.status} />}
        {plugin ? <Declarations plugin={plugin} /> : <Alert type="warning" title="此安装记录已不在当前可信目录" description="当前宿主不提供可信声明，无法在这里执行生命周期操作。请由负责人核对宿主版本和受控恢复方案。" />}
        {check && <section className={styles.check} aria-label="依赖预检结果"><h3>{PLUGIN_ACTION_LABEL[check.action]}条件检查</h3>
          <Alert showIcon type={check.executable ? "success" : "warning"} title={check.executable ? check.unchanged ? "条件满足，重复操作将保持当前状态" : "当前条件满足，可以确认执行" : "当前条件不满足"} description={check.reasons.length ? <ul className={styles.compactList}>{check.reasons.map((reason, index) => <li key={`${reason.code}:${index}`}>{reason.message}</li>)}</ul> : "确认后会在写事务内再次检查，期间状态变化可能导致拒绝。"} />
          {check.dependencies.length > 0 && <Table size="small" rowKey="pluginCode" pagination={false} scroll={{ x: 560 }} dataSource={check.dependencies} columns={[
            { title: "依赖", dataIndex: "pluginCode" }, { title: "要求", key: "range", render: (_, row) => `${row.requiredRange} · ${row.optional ? "可选" : "必需"}` },
            { title: "当前版本 / 状态", key: "state", render: (_, row) => `${row.version ?? "—"} · ${pluginStatusLabel(row.status)}${row.trusted ? "" : " · 目录未提供"}` }
          ]} />}
          {check.dependents.length > 0 && <div><h4>依赖此插件的插件</h4><ul className={styles.compactList}>{check.dependents.map(row => <li key={row.pluginCode}><code>{row.pluginCode}</code> · {pluginStatusLabel(row.status)}{row.blocksDisable && " · 须先停用"}</li>)}</ul></div>}
          {!check.runtime.hostSelected && check.action !== "disable" && <Alert type="info" showIcon title="宿主尚未选用此模块" description="确认只更新登记或启用状态。负责人仍需调整宿主启动选择并重启，模块才可能提供服务。" />}
        </section>}
      </div>
    </Modal>
  </div>;
}
