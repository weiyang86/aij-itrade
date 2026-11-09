"use client";

import type { DocumentGenerationRef } from "@aij/sdk";
import { Alert, Button, ConfigProvider, Modal, Space, Typography } from "antd";
import { useId, useLayoutEffect, useRef, useSyncExternalStore } from "react";
import { adminTheme } from "./admin-api";

// Structural injection boundary: the original generation controller owns every
// comparison, authorization check and draft handoff. No controller import here.
export type SectionDraft = Readonly<{
  documentId: string; expectedRevision: number; sourceSha256: string;
  sectionId: string; body: string; changed: boolean;
}>;
export type ApplicationState = Readonly<{
  runId: string; createdAt: string; expiresAt: string; origin: DocumentGenerationRef;
  outputSha256: string; comparison: SectionDraft; confirmation: boolean;
}>;
export type GenerationApplicationPanelState = Readonly<{
  contextKey: string | null; busy: boolean; allowed: readonly string[];
  issue: string; notice: string; application: ApplicationState | null;
}>;
export type GenerationApplicationPanelView = Readonly<{
  getSnapshot(): GenerationApplicationPanelState;
  subscribe(notify: () => void): () => void;
  compareResult(): Promise<void>;
  requestApplyConfirmation(): Promise<void>;
  cancelApplyConfirmation(): void;
  applyComparedResult(): Promise<void>;
  suspend(): void;
}>;
export type ClientDocumentGenerationApplicationPanelProps = Readonly<{
  contextKey: string | null; view: GenerationApplicationPanelView;
}>;
type Action = "compare-result" | "confirm-application" | "apply-result";
const bounded = { minWidth: 0, maxWidth: "100%", overflowWrap: "anywhere" } as const;
const saveNotice = "仅应用到全文草稿，仍需在原编辑器明确保存；不会重新生成或自动保存。";
function fresh(application: ApplicationState) { return Date.parse(application.expiresAt) > Date.now(); }

function Comparison({ application }: { application: ApplicationState }) {
  const { origin, comparison } = application, d = origin.document;
  return <section aria-label="章节替换比较与来源" style={bounded}>
    <dl style={{ ...bounded, marginInline: 0 }}>
      <dt>运行编号</dt><dd>{application.runId}</dd>
      <dt>原创建时间 / 原始到期时间</dt><dd>{application.createdAt} / {application.expiresAt}</dd>
      <dt>生成格式</dt><dd>{origin.format}</dd>
      <dt>来源格式 / 索引格式</dt><dd>{d.format} / {d.indexFormat}</dd>
      <dt>原文档 / 保存修订 / 章节</dt><dd>{d.documentId} / v{d.revision} / {d.sectionId}</dd>
      <dt>原全文 SHA256</dt><dd>{d.bodySha256}</dd>
      <dt>原章节 UTF-16 范围 / SHA256</dt><dd>[{d.start}, {d.end}) / {d.sectionSha256}</dd>
      <dt>Agent / 版本编号 / 修订</dt><dd>{origin.agentId} / {origin.agentVersionId} / v{origin.agentRevision}</dd>
      <dt>发布 epoch / catalog 版本</dt><dd>{origin.agentPublicationEpoch} / {origin.catalogVersion}</dd>
      <dt>模型 / 修订</dt><dd>{origin.modelCode} / v{origin.modelRevision}</dd>
      <dt>原指令 SHA256</dt><dd>{origin.instructionSha256}</dd>
      <dt>输入 SHA256</dt><dd>{origin.inputSha256}</dd>
      <dt>原内部估算上限（nanos，非实际扣费）</dt><dd>{origin.maximumEstimatedCostNanos}</dd>
      <dt>生成输出 SHA256</dt><dd>{application.outputSha256}</dd>
      <dt>比较目标文档 / 预期修订 / 章节</dt><dd>{comparison.documentId} / v{comparison.expectedRevision} / {comparison.sectionId}</dd>
      <dt>比较来源全文 SHA256</dt><dd>{comparison.sourceSha256}</dd>
    </dl>
    {fresh(application) ? <>
      <p role="status">{comparison.changed ? "章节替换将改变全文草稿，请核对合成后的全文。" : "替换结果与当前全文相同，无需应用。"}</p>
      <pre aria-label="章节替换后的全文草稿（只读）" tabIndex={0}
        style={{ ...bounded, whiteSpace: "pre-wrap", maxHeight: 320, overflow: "auto", marginBlock: 12 }}>{comparison.body}</pre>
    </> : <Alert showIcon type="warning" title="原结果已过期，不能确认或应用；请重新读取当前授权结果。" />}
  </section>;
}

/** A read-only leaf. Only explicit gestures invoke the injected original view. */
export function ClientDocumentGenerationApplicationPanel({ contextKey, view }: ClientDocumentGenerationApplicationPanelProps) {
  const titleId = useId();
  const state = useSyncExternalStore(view.subscribe, view.getSnapshot, view.getSnapshot);
  const binding = useRef({ contextKey, view, active: true });
  useLayoutEffect(() => { binding.current = { contextKey, view, active: true }; }, [contextKey, view]);
  useLayoutEffect(() => {
    let suspended = false;
    return () => {
      if (suspended) return;
      suspended = true;
      if (binding.current.view === view) binding.current.active = false;
      view.suspend();
    };
  }, [view]);
  // The portal, issue and notice are private too: mask during render, not an effect.
  if (contextKey === null || state.contextKey !== contextKey) return null;

  const application = state.application;
  const allowed = (action: Action) => !state.busy && state.allowed.includes(action);
  const currentBinding = () => {
    const current = binding.current;
    if (!current.active || current.contextKey !== contextKey || current.view !== view) return null;
    const snapshot = current.view.getSnapshot();
    return snapshot.contextKey === contextKey ? { view: current.view, snapshot } : null;
  };
  const invoke = (action: Action, act: (current: GenerationApplicationPanelView, snapshot: GenerationApplicationPanelState) => void) => {
    const current = currentBinding();
    if (current && !current.snapshot.busy && current.snapshot.allowed.includes(action)) act(current.view, current.snapshot);
  };
  // Object identity fences callbacks from a superseded immutable comparison.
  const currentComparison = (snapshot: GenerationApplicationPanelState) => !!application && snapshot.application === application && fresh(application) && application.comparison.changed;
  const applicable = !!application && fresh(application) && application.comparison.changed;

  return <ConfigProvider theme={adminTheme}><section className="admin-overview-section" aria-labelledby={titleId} aria-busy={state.busy} style={bounded}>
    <h3 id={titleId}>章节生成结果比较与应用</h3>
    {state.issue && <Alert role="alert" showIcon type="warning" title={state.issue} />}
    {state.notice && <Alert role="status" showIcon type="info" title={state.notice} />}
    <Alert showIcon type="info" title={saveNotice} />
    <Space wrap style={{ ...bounded, marginBlock: 12 }}>
      <Button style={{ height: "auto", minHeight: 40, whiteSpace: "normal" }}
        disabled={!allowed("compare-result") || !!application && !fresh(application)}
        onClick={() => invoke("compare-result", (current, snapshot) => {
          if (!snapshot.application || fresh(snapshot.application)) void current.compareResult();
        })}>按当前结果比较章节替换</Button>
      <Button type="primary" style={{ height: "auto", minHeight: 40, whiteSpace: "normal" }}
        disabled={!allowed("confirm-application") || !applicable}
        onClick={() => invoke("confirm-application", (current, snapshot) => {
          if (currentComparison(snapshot)) void current.requestApplyConfirmation();
        })}>核对并确认应用到全文草稿</Button>
    </Space>
    {application ? <Comparison application={application} /> : <Typography.Paragraph type="secondary">请先主动读取当前授权生成结果，再比较章节替换。</Typography.Paragraph>}
    {application?.confirmation && applicable && <Modal open title="确认应用生成结果到全文草稿"
      okText="确认应用到草稿" cancelText="取消，保留比较" destroyOnHidden mask={{ closable: false }}
      width="min(720px, calc(100vw - 32px))"
      styles={{ body: { maxHeight: "60dvh", overflowY: "auto", overflowWrap: "anywhere" }, footer: { display: "flex", flexWrap: "wrap", justifyContent: "flex-end", gap: 8 } }}
      confirmLoading={state.busy} okButtonProps={{ disabled: !allowed("apply-result") }}
      onCancel={() => {
        const current = currentBinding();
        // Cancellation must remain reachable while an apply/read is in flight.
        if (current && current.snapshot.application === application && current.snapshot.application.confirmation) current.view.cancelApplyConfirmation();
      }}
      onOk={() => invoke("apply-result", (current, snapshot) => {
        if (currentComparison(snapshot) && snapshot.application?.confirmation) void current.applyComparedResult();
      })}>
      <Alert showIcon type="info" title={saveNotice} />
      <Comparison application={application} />
    </Modal>}
  </section></ConfigProvider>;
}
