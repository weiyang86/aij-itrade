"use client";

import { PageHeading } from "@aij/ui";
import { Alert, Button, Checkbox, Descriptions, Empty, Form, Input, Select, Space, Spin, Tag } from "antd";
import { useEffect, useState, useSyncExternalStore } from "react";
import { BUSINESS_LANGUAGES, CLIENT_MODULE_IDS, validProjectDisplayName, type BusinessLanguage, type ClientModuleId } from "./contract";
import { createPluginSettingsStore, type PluginSettingsStore } from "./state";
import type { PluginSettingsProps, PluginSettingsState } from "./types";
import styles from "./plugin-settings.module.css";

const languageLabels: Record<BusinessLanguage, string> = { zh: "中文", en: "English", id: "Bahasa Indonesia", th: "ไทย", vi: "Tiếng Việt" };
const moduleLabels: Record<ClientModuleId, string> = {
  "marketing-tasks": "营销任务", "trade-documents": "贸易文档", "business-overview": "业务概览", "business-questions": "业务问答",
  "marketing-collaboration": "营销协作", "trade-collaboration": "贸易协作", campaigns: "营销活动", "enterprise-knowledge": "企业知识",
  "trade-news": "贸易资讯", "knowledge-sharing": "知识分享", "shared-knowledge-questions": "共享知识问答", "pdf-knowledge": "PDF 知识", inbox: "消息收件箱",
};
const lifecycleLabels = { uninstalled: "未安装", installed: "已安装", enabled: "已启用", failed: "异常" };
const time = (value: string | null) => value === null ? "尚未保存" : new Date(value).toLocaleString("zh-CN", { hour12: false });

/** Render inside the existing AdminShell. Host identity includes user/session/permissions. */
export function PluginSettings(props: PluginSettingsProps) {
  return <PluginSettingsSession key={JSON.stringify([props.sessionKey, props.canManage, !!props.api])} {...props} />;
}
function PluginSettingsSession(props: PluginSettingsProps) {
  const [store] = useState(() => createPluginSettingsStore(props.api, props.canManage));
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  useEffect(() => { store.setApi(props.api); }, [props.api, store]);
  useEffect(() => {
    store.activate();
    const timer = setTimeout(() => void store.read(), 0);
    return () => { clearTimeout(timer); store.dispose(); };
  }, [store]);
  return <PluginSettingsView state={state} store={store} enabled={props.canManage && !!props.api}
    connected={!!props.api} revalidate={props.revalidate} />;
}
export function PluginSettingsView({ state, store, enabled, connected, revalidate }: {
  state: PluginSettingsState; store: PluginSettingsStore; enabled: boolean; connected: boolean; revalidate?: () => Promise<void>;
}) {
  const [verifying, setVerifying] = useState(false);
  const snapshot = state.snapshot, draft = state.draft;
  const busy = state.loading || state.saving || verifying;
  const editable = enabled && snapshot?.canEdit === true && !state.accessRejected && !busy;
  const validName = !draft || validProjectDisplayName(draft.projectDisplayName);
  async function verify() {
    setVerifying(true);
    try { await revalidate?.(); await store.read(); }
    catch (error) { store.accessFailed(error); }
    finally { setVerifying(false); }
  }
  return <div className={styles.root}>
    <PageHeading eyebrow="AI-iTrade · 插件配置" title="门户显示与业务默认值"
      description="调整当前项目的门户显示名、默认业务语言和已有入口的可见性。保存后，门户重新读取时生效。" />
    {!connected && <Alert type="warning" showIcon title="插件配置接口尚未接入，读取和保存暂不可用。" />}
    {snapshot?.source === "default" && <Alert type="info" title="尚未保存门户配置" description="显示名默认使用适合安全显示的原项目名称；不适合时明确使用产品默认 AI-iTrade，不截断或改写原项目身份。" />}
    {connected && !enabled && <Alert type="warning" showIcon title="当前账号没有配置管理权限，请联系管理员。" />}
    {state.error && <Alert type="error" showIcon role="alert" title={state.error} />}
    {state.success && <div role="status"><Alert type="success" showIcon title={state.success} /></div>}
    <div className={styles.actions}>
      <Button href="/admin/plugins/ai-itrade/communication-settings">跨境沟通设置</Button>
      <Button onClick={() => void store.read()} loading={state.loading} disabled={!enabled || state.saving || verifying}>重新读取</Button>
      {revalidate && <Button onClick={() => void verify()} loading={verifying} disabled={!enabled || busy}>重新验证访问</Button>}
      {state.dirty && <Tag color="orange">有未保存的输入</Tag>}
    </div>
    {state.loading && !snapshot && <div role="status" className={styles.loading}><Spin size="small" /> 正在读取当前项目配置…</div>}
    {!snapshot && !state.loading && <Empty description={enabled ? "尚未读取到当前项目配置，请重新读取。" : "配置当前不可访问。"} />}
    {snapshot && draft && <>
      <section className={`admin-table-panel ${styles.panel}`} aria-label="当前插件配置状态">
        <div className={styles.heading}><h2>当前保存状态</h2><Tag>{lifecycleLabels[snapshot.lifecycle.status]} · 生命周期只读</Tag></div>
        <Descriptions column={1} size="small" items={[
          { key: "source", label: "配置来源", children: snapshot.source === "default" ? "尚无覆盖，使用当前项目默认值" : "当前项目已保存的插件配置" },
          { key: "version", label: "保存版本", children: snapshot.version === 0 ? "首次保存" : `v${snapshot.version}` },
          { key: "updated", label: "更新时间", children: time(snapshot.updatedAt) },
          { key: "lifecycle", label: "插件版本 / 状态时间", children: `${snapshot.lifecycle.version ?? "未提供"} / ${time(snapshot.lifecycle.updatedAt)}` },
          { key: "audit", label: "配置审计关联", children: <span className={styles.wrap}>{snapshot.auditLogId ?? "尚无配置变更"}</span> },
        ]} />
      </section>
      {!snapshot.canEdit && <Alert type="info" showIcon title="当前配置为只读，保存暂不可用。" />}
      {state.conflict && <section className={`admin-table-panel ${styles.panel}`} aria-label="核对最新保存值">
        <h2>核对最新保存值</h2>
        <p>输入已保留。请比较下方保存值，再决定保留输入继续编辑或恢复保存值。</p>
        <dl className={styles.comparison}>
          <dt>保存版本</dt><dd>{state.conflictVersionReady ? `v${snapshot.version}` : "最新版本尚未读取"}</dd>
          <dt>门户显示名</dt><dd>{snapshot.settings.projectDisplayName}</dd>
          <dt>默认业务语言</dt><dd>{languageLabels[snapshot.settings.defaultBusinessLanguage]}</dd>
          <dt>隐藏入口</dt><dd>{snapshot.settings.hiddenClientModules.map(id => moduleLabels[id]).join("、") || "无"}</dd>
        </dl>
        <Space wrap>
          <Button onClick={store.acceptLatest} disabled={!editable || !state.conflictVersionReady}>已核对，保留输入继续编辑</Button>
          <Button onClick={store.restoreSaved} disabled={!enabled || busy || !state.conflictVersionReady}>恢复最新保存值</Button>
        </Space>
      </section>}
      <section className={`admin-table-panel ${styles.panel}`} aria-label="插件显示配置表单">
        <h2>编辑显示配置</h2>
        <Form layout="vertical" onFinish={() => void store.save()}>
          <div className={styles.fields}>
            <Form.Item label="门户显示名" htmlFor="itrade-project-display-name" validateStatus={validName ? undefined : "error"}
              help={<span id="itrade-project-display-name-help">{validName ? "1–64 字，仅覆盖门户显示名称。" : "请输入 1–64 字，不能包含换行、HTML 或密钥形态。"}</span>}>
              <Input id="itrade-project-display-name" value={draft.projectDisplayName} maxLength={128} autoComplete="off"
                aria-invalid={!validName} aria-describedby="itrade-project-display-name-help" disabled={!editable} onChange={event => store.edit({ projectDisplayName: event.target.value })} />
            </Form.Item>
            <Form.Item label="默认业务语言" htmlFor="itrade-default-business-language" extra="用于后续业务的默认选择，已保存任务语言保持原值。">
              <Select id="itrade-default-business-language" value={draft.defaultBusinessLanguage} disabled={!editable}
                onChange={(value: BusinessLanguage) => store.edit({ defaultBusinessLanguage: value })}
                options={BUSINESS_LANGUAGES.map(value => ({ value, label: languageLabels[value] }))} />
            </Form.Item>
          </div>
          <Form.Item label={<span id="itrade-hidden-modules-label">隐藏已有客户端入口</span>} extra="可留空。仅隐藏已有入口；账号与个人设置入口始终保留，API 继续检查原权限。">
            <Checkbox.Group role="group" aria-labelledby="itrade-hidden-modules-label" className={styles.modules} value={draft.hiddenClientModules}
              disabled={!editable} onChange={values => store.edit({ hiddenClientModules: values as ClientModuleId[] })}
              options={CLIENT_MODULE_IDS.map(value => ({ value, label: moduleLabels[value] }))} />
          </Form.Item>
          <Space wrap>
            <Button htmlType="submit" type="primary" loading={state.saving} disabled={!editable || !validName || state.conflict}>保存配置</Button>
            <Button onClick={store.restoreSaved} disabled={!enabled || busy || !state.dirty || state.conflict}>恢复已保存值</Button>
          </Space>
        </Form>
        <p className="admin-help">这些设置仅表达显示和默认值，已保存任务、源版本及独立审核流程保持原有规则。</p>
      </section>
    </>}
  </div>;
}
