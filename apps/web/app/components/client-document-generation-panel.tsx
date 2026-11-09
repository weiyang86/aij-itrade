"use client";

import type { DocumentGenerationPreview, DocumentGenerationRecovery, DocumentGenerationRef, DocumentGenerationRunEnvelope } from "@aij/sdk";
import { Alert, Button, Checkbox, ConfigProvider, Input, Modal, Select, Space, Tag, Typography } from "antd";
import { useId, useLayoutEffect, useSyncExternalStore } from "react";
import { adminTheme } from "./admin-api";

export type AgentChoice = Readonly<{ id: string; revision: number; name: string }>;
export type Availability = "unchecked" | "ready" | "unpublished" | "incompatible" | "not_configured" | "unavailable";
export type GenerationAction = "agents" | "nextAgents" | "agent" | "instruction" | "preview" | "confirm" | "submit" | "recover" | "acknowledge" | "read" | "compare-result" | "confirm-application" | "apply-result";
export type GenerationPanelState = Readonly<{
  contextKey: string | null; busy: boolean; allowed: readonly GenerationAction[];
  source: Readonly<{ documentId: string; revision: number; bodySha256: string; sectionId: string; sectionTitle: string; start: number; end: number; text: string }> | null;
  agents: readonly AgentChoice[]; hasNextAgents: boolean; agentId: string; instruction: string; availability: Availability;
  preview: DocumentGenerationPreview | null; confirmation: boolean; acknowledged: boolean;
  run: DocumentGenerationRunEnvelope | null; recovery: DocumentGenerationRecovery | null; recoveryPending: boolean; issue: string; notice: string;
}>;
export type GenerationPanelView = Readonly<{
  getSnapshot(): GenerationPanelState; subscribe(notify: () => void): () => void;
  loadAgents(next: boolean): Promise<void>; selectAgent(id: string): Promise<void>; setInstruction(value: string): void;
  preview(): Promise<void>; requestConfirmation(): Promise<void>; setAcknowledged(value: boolean): void; cancelConfirmation(): void;
  confirmSubmit(): Promise<void>; recover(): Promise<void>; acknowledgeRecovery(): Promise<void>; readResult(): Promise<void>; suspend(): void;
}>;
export type ClientDocumentGenerationPanelProps = Readonly<{ contextKey: string | null; view: GenerationPanelView }>;

const bounded = { minWidth: 0, maxWidth: "100%", overflowWrap: "anywhere" } as const;
const availabilityText: Record<Availability, string> = {
  unchecked: "尚未检查，请显式选择 Agent。", ready: "当前自有 Agent 已发布且兼容。", unpublished: "Agent 尚未发布。",
  incompatible: "Agent 的输入或输出与章节生成不兼容。", not_configured: "模型执行待配置。", unavailable: "Agent 当前不可用。"
};
const statusText = { queued: "排队中", running: "执行中", succeeded: "已完成", failed: "失败", unknown: "结果未知" } as const;
const budgetText = { reserved: "预留中", settled: "已结算", released: "已释放" } as const;

function Value({ label, value }: { label: string; value: string }) {
  return <div style={bounded}><strong>{label}</strong><pre tabIndex={0} aria-label={label}
    style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", maxHeight: 240, overflow: "auto", marginBlock: 8 }}>{value}</pre></div>;
}
function Source({ source, label }: { source: NonNullable<GenerationPanelState["source"]>; label: string }) {
  return <section aria-label={label} style={bounded}>
    <h4>{source.sectionTitle} <Tag>完整已保存章节，含标题</Tag></h4>
    <p>文档 {source.documentId} · 已保存版本 v{source.revision} · 章节 {source.sectionId}</p>
    <p>全文 SHA256：{source.bodySha256}</p>
    <p>UTF-16 范围 [{source.start}, {source.end}) · {source.text.length} 个 UTF-16 代码单元</p>
    <Value label={`${label}正文`} value={source.text} />
  </section>;
}
function Origin({ origin }: { origin: DocumentGenerationRef }) {
  const d = origin.document;
  return <section aria-label="生成来源与内部估算" style={bounded}>
    <h4>原来源与模型版本</h4>
    <dl style={bounded}>
      <dt>生成格式</dt><dd>{origin.format}</dd>
      <dt>来源格式 / 索引格式</dt><dd>{d.format} / {d.indexFormat}</dd>
      <dt>文档 / 保存版本 / 章节</dt><dd>{d.documentId} / v{d.revision} / {d.sectionId}</dd>
      <dt>全文 SHA256</dt><dd>{d.bodySha256}</dd>
      <dt>原章节 UTF-16 范围 / SHA256</dt><dd>[{d.start}, {d.end}) / {d.sectionSha256}</dd>
      <dt>Agent / 版本编号 / 修订</dt><dd>{origin.agentId} / {origin.agentVersionId} / v{origin.agentRevision}</dd>
      <dt>发布 epoch / catalog 版本</dt><dd>{origin.agentPublicationEpoch} / {origin.catalogVersion}</dd>
      <dt>模型 / 修订</dt><dd>{origin.modelCode} / v{origin.modelRevision}</dd>
      <dt>原指令 SHA256</dt><dd>{origin.instructionSha256}</dd>
      <dt>输入 SHA256</dt><dd>{origin.inputSha256}</dd>
    </dl>
    <p>原模型执行内部估算上限：{origin.maximumEstimatedCostNanos} nanos；非销售报价，非实际扣费；预览不预留、不执行，提交时重新核验</p>
  </section>;
}
function matchesSource(source: GenerationPanelState["source"], origin: DocumentGenerationRef) {
  const d = origin.document;
  return !!source && source.documentId === d.documentId && source.revision === d.revision && source.bodySha256 === d.bodySha256 &&
    source.sectionId === d.sectionId && source.start === d.start && source.end === d.end;
}
function sameOrigin(a: DocumentGenerationRef, b: DocumentGenerationRef) {
  return a.format === b.format && a.document.format === b.document.format && a.document.indexFormat === b.document.indexFormat &&
    a.document.documentId === b.document.documentId && a.document.revision === b.document.revision && a.document.bodySha256 === b.document.bodySha256 &&
    a.document.sectionId === b.document.sectionId && a.document.start === b.document.start && a.document.end === b.document.end &&
    a.document.sectionSha256 === b.document.sectionSha256 &&
    a.agentId === b.agentId && a.agentVersionId === b.agentVersionId && a.agentRevision === b.agentRevision &&
    a.agentPublicationEpoch === b.agentPublicationEpoch && a.catalogVersion === b.catalogVersion && a.modelCode === b.modelCode &&
    a.modelRevision === b.modelRevision && a.instructionSha256 === b.instructionSha256 && a.inputSha256 === b.inputSha256 &&
    a.maximumEstimatedCostNanos === b.maximumEstimatedCostNanos;
}
function fresh(expiresAt: string) { return Date.parse(expiresAt) > Date.now(); }
function canRead(state: GenerationPanelState) {
  const origin = state.recovery?.origin ?? state.run?.origin, metadata = state.recovery?.request ?? state.run?.run;
  return !!origin && !!metadata && matchesSource(state.source, origin) && state.recovery?.documentCurrent !== false &&
    metadata.status === "succeeded" && metadata.budgetStatus === "settled" && fresh(metadata.expiresAt) &&
    (!state.recovery || state.recovery.request.contentAvailable);
}

/** The parent owns one persistent controller. Mount/render/focus never request data. */
export function ClientDocumentGenerationPanel({ contextKey, view }: ClientDocumentGenerationPanelProps) {
  const titleId = useId(), agentId = useId(), instructionId = useId();
  const state = useSyncExternalStore(view.subscribe, view.getSnapshot, view.getSnapshot);
  // Synchronous unmount cleanup also fences outstanding work when the injected view changes.
  useLayoutEffect(() => {
    let suspended = false;
    return () => { if (!suspended) { suspended = true; view.suspend(); } };
  }, [view]);
  // Fence all private JSX, including issues and the portal, before any effects can run.
  if (contextKey === null || state.contextKey !== contextKey) return null;

  const allowed = (action: GenerationAction) => !state.busy && state.allowed.includes(action);
  const invoke = (action: GenerationAction, fn: (current: GenerationPanelState) => void) => {
    const current = view.getSnapshot();
    if (current.contextKey === contextKey && !current.busy && current.allowed.includes(action)) fn(current);
  };
  const preview = state.preview;
  const confirmation = state.confirmation && !!preview && !!state.source && matchesSource(state.source, preview.origin);
  const consentAllowed = allowed("confirm") || allowed("submit");
  const metadata = state.recovery?.request ?? state.run?.run;
  const resultOrigin = state.recovery?.origin ?? state.run?.origin;
  const expired = !!metadata && !fresh(metadata.expiresAt);
  const safeTerminal = !!state.recovery && (state.recovery.request.status === "succeeded" && state.recovery.request.budgetStatus === "settled" ||
    state.recovery.request.status === "failed" && state.recovery.request.budgetStatus === "released");
  const readable = canRead(state);
  const output = allowed("read") && readable && state.run && state.run.run.status === "succeeded" && state.run.run.budgetStatus === "settled" &&
    fresh(state.run.run.expiresAt) && matchesSource(state.source, state.run.origin) &&
    (!state.recovery || state.recovery.request.id === state.run.run.id && sameOrigin(state.recovery.origin, state.run.origin)) &&
    typeof state.run.run.output === "string" && state.run.run.output.length <= 64000 ? state.run.run.output : null;

  return <ConfigProvider theme={adminTheme}><section className="admin-overview-section" aria-labelledby={titleId} aria-busy={state.busy} style={bounded}>
    <h3 id={titleId}>文档章节生成</h3>
    <p>选择完整已保存章节和当前自有已发布 Agent，预览并核对后明确提交一次。结果需主动读取当前授权版本。</p>
    {state.issue && <Alert role="alert" showIcon type="warning" title={state.issue} />}
    {state.notice && <Alert role="status" showIcon type="info" title={state.notice} />}
    {state.source ? <Source source={state.source} label="当前已保存来源" /> : <Alert type="info" showIcon title="请先选择可用的完整已保存章节。" description="当前仍可显式查回原请求元数据。" />}
    <Space wrap style={{ marginBlock: 12 }}>
      <Button disabled={!allowed("agents")} onClick={() => invoke("agents", () => void view.loadAgents(false))}>读取自有 Agent</Button>
      <Button disabled={!allowed("nextAgents") || !state.hasNextAgents} onClick={() => invoke("nextAgents", current => { if (current.hasNextAgents) void view.loadAgents(true); })}>读取下一页 Agent</Button>
    </Space>
    <div style={bounded}>
      <label htmlFor={agentId}>用于章节生成的 Agent</label>
      <Select id={agentId} value={state.agentId || undefined} placeholder="请选择当前自有 Agent" style={{ width: "100%", marginBlock: 8 }}
        disabled={!allowed("agent")} options={state.agents.map(agent => ({ value: agent.id, label: `${agent.name} · v${agent.revision}` }))}
        onChange={value => invoke("agent", () => void view.selectAgent(value))} />
      <p role="status">{availabilityText[state.availability]}</p>
      <label htmlFor={instructionId}>生成指令（最多 2000 个 UTF-16 代码单元）</label>
      <Input.TextArea id={instructionId} value={state.instruction} disabled={!allowed("instruction")} maxLength={2000}
        autoSize={{ minRows: 4, maxRows: 12 }} onChange={event => invoke("instruction", () => view.setInstruction(event.target.value))} />
      <p>{state.instruction.length} / 2000 个 UTF-16 代码单元</p>
    </div>
    <Button disabled={!allowed("preview")} onClick={() => invoke("preview", () => void view.preview())}>验证来源并预览</Button>
    {preview && <>
      <Origin origin={preview.origin} />
      {!preview.modelExecutionConfigured && <Alert type="info" showIcon title="模型执行待配置，当前不能提交生成。" />}
      <Button type="primary" disabled={!allowed("confirm") || !preview.modelExecutionConfigured || !matchesSource(state.source, preview.origin)}
        onClick={() => invoke("confirm", current => { if (current.preview?.modelExecutionConfigured && matchesSource(current.source, current.preview.origin)) void view.requestConfirmation(); })}>核对来源与内部估算</Button>
    </>}
    {state.recoveryPending && <Alert type="warning" showIcon title="存在原请求待核对" description="结果尚未确认，费用仍可能预留；仅按原标识查回；不会自动重试提交或创建新标识。" />}
    {metadata?.status === "unknown" && <Alert type="warning" showIcon title="结果未知，费用仍可能预留" description="请仅按原标识查回元数据。未知状态不能解除原请求锁。" />}
    {state.recovery?.documentCurrent === false && <Alert type="warning" showIcon title="原来源已变化，仅显示恢复元数据" description="当前不能读取或展示原输出。" />}
    {expired && <Alert type="warning" showIcon title="原结果已过期，不能读取或展示输出。" />}
    {metadata && <section aria-label="原生成请求元数据" style={bounded}>
      <h4>原请求当前状态</h4>
      <p>运行编号：{metadata.id}</p><p>状态：{statusText[metadata.status]} · 费用状态：{budgetText[metadata.budgetStatus]}</p>
      <p>创建时间：{metadata.createdAt} · 到期时间：{metadata.expiresAt}</p>
      {resultOrigin && <Origin origin={resultOrigin} />}
    </section>}
    <Space wrap style={{ marginBlock: 12 }}>
      <Button disabled={!allowed("recover")} onClick={() => invoke("recover", () => void view.recover())}>按原标识查回元数据</Button>
      <Button disabled={!allowed("read") || !readable} onClick={() => invoke("read", current => { if (canRead(current)) void view.readResult(); })}>读取当前授权结果</Button>
      <Button disabled={!allowed("acknowledge") || !safeTerminal} onClick={() => invoke("acknowledge", current => {
        const request = current.recovery?.request;
        if (request && (request.status === "succeeded" && request.budgetStatus === "settled" || request.status === "failed" && request.budgetStatus === "released")) void view.acknowledgeRecovery();
      })}>重新核验终态并结束原请求</Button>
    </Space>
    {output !== null && <Value label="当前授权生成结果" value={output} />}
    <Typography.Paragraph type="secondary">查回元数据与读取结果都需要明确点击。不会自动轮询；生成内容尚未写入文档。</Typography.Paragraph>
    {confirmation && preview && state.source && <Modal open title="确认文档章节生成" okText="确认并提交一次" cancelText="取消，返回核对"
      styles={{ body: { maxHeight: "60dvh", overflowY: "auto", overflowWrap: "anywhere" } }}
      destroyOnHidden mask={{ closable: false }} confirmLoading={state.busy} closable={!state.busy}
      okButtonProps={{ disabled: !allowed("submit") || !state.acknowledged || !preview.modelExecutionConfigured }} cancelButtonProps={{ disabled: state.busy }}
      onCancel={() => { const current = view.getSnapshot(); if (current.contextKey === contextKey && !current.busy) view.cancelConfirmation(); }}
      onOk={() => invoke("submit", current => {
        if (current.confirmation && current.acknowledged && current.preview?.modelExecutionConfigured && matchesSource(current.source, current.preview.origin)) void view.confirmSubmit();
      })}>
      <Source source={state.source} label="本次提交原来源" /><Origin origin={preview.origin} />
      <Value label="本次提交原指令" value={state.instruction} />
      <Checkbox checked={state.acknowledged} disabled={!consentAllowed} onChange={event => {
        const current = view.getSnapshot();
        if (current.contextKey === contextKey && current.confirmation && !current.busy && (current.allowed.includes("confirm") || current.allowed.includes("submit"))) view.setAcknowledged(event.target.checked);
      }}>我已核对原来源、Agent 与模型版本及内部估算，确认仅提交一次。</Checkbox>
    </Modal>}
  </section></ConfigProvider>;
}
