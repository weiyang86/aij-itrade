"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import Image from "next/image";
import { Modal } from "antd";
import type { MarketingChannel, MarketingDraft } from "../marketing-workbench/types";
import type { SavedMarketingTask } from "../marketing-workbench/marketing-tasks-api";
import type { MarketingGenerationApi, MarketingResultExport } from "../marketing-workbench/marketing-generation-api";
import { createMarketingGenerationController, type MarketingGenerationState } from "../marketing-workbench/marketing-generation-state";
import { marketingChannelOutput, type MarketingChannelExport } from "../marketing-output/render";
import { createPlanGenerationComposition } from "../marketing-plan-generation/composition";
import type { MarketingPlanGenerationApi } from "../marketing-plan-generation/types";
import { MARKETING_CHANNEL_LABELS } from "./brief";
import { CHANNEL_TIPS, MarketingChannelSuggestions } from "./channels";
import styles from "./experience.module.css";

export type MarketingChannelIntegration = {
  api: Pick<MarketingGenerationApi, "list" | "detail" | "exportVersion">;
  /** Host consumes the ORIGINAL export receipt through its existing SideEffectFence. */
  onExport?: (snapshot: MarketingResultExport, request: MarketingChannelExport) => void | Promise<void>;
  /** Only enable with a fenced clipboard sink, never a browser-text shortcut. */
  copyAvailable?: boolean;
};
type WorkspaceProps = { draft: MarketingDraft; task: SavedMarketingTask | null; sessionKey: string; canExport: boolean;
  blocked: boolean; integration?: MarketingChannelIntegration; onGoToResults?: () => void };

export function MarketingChannelDialogBody({ channel, task, state, blocked, canExport, exportAvailable, copyAvailable, onSelect, onExport, onReload, onGoToResults }: {
  channel: MarketingChannel; task: SavedMarketingTask; state: MarketingGenerationState; blocked: boolean; canExport: boolean;
  exportAvailable: boolean; copyAvailable: boolean; onSelect: (channel: MarketingChannel) => void;
  onExport: (request: MarketingChannelExport) => void; onReload: () => void; onGoToResults?: () => void;
}) {
  const row = state.detail?.generation;
  const version = state.detail?.versions.find(value => value.revision === row?.resultRevision);
  let result;
  try {
    if (row?.enterpriseId === task.enterpriseId && row.recordId === task.id && row.sourceRevision === task.revision && row.sourceIsCurrent
      && row.status === "succeeded" && !row.outcomeUncertain && version?.runId === row.runId) result = marketingChannelOutput(version, row.language, channel);
  } catch { /* Invalid saved content is an explicit empty state, never demo content. */ }
  const unavailable = blocked || !!state.pending || state.conflict || !!state.error || !result || !canExport || !exportAvailable;
  const request = (representation: MarketingChannelExport["representation"], action: MarketingChannelExport["action"]) => {
    if (!unavailable && (action !== "copy" || copyAvailable)) onExport({ kind: "channel", channel, representation, action });
  };
  return <div className={`${styles.experience} ${styles.channelDialog}`}>
    <div className={styles.channelTabs} role="group" aria-label="切换渠道预览">{CHANNEL_TIPS.map(tip => <button type="button" key={tip.channel}
      aria-pressed={channel === tip.channel} onClick={() => onSelect(tip.channel)}>{MARKETING_CHANNEL_LABELS[tip.channel]}</button>)}</div>
    {state.error && <p className={styles.channelError} role="alert">{state.error}</p>}
    {state.notice && <p className={styles.channelNotice} role="status">{state.notice}</p>}
    {state.pending && <p className={styles.channelNotice} role="status">{state.pending === "export" ? "正在核验导出权限…" : "正在读取当前保存成果…"}</p>}
    {blocked && <p className={styles.channelNotice} role="status">请先完成当前操作并保存修改。此处只显示已保存成果。</p>}
    {result && version && row ? <>
      <div className={styles.channelMeta}><span>派生排版 · 非平台重新 AI 生成</span><span>任务版本 {task.revision} · 文案版本 {version.revision} · {row.language}</span></div>
      <div className={styles.channelResult}>
        <div className={styles.channelCopy} tabIndex={0} role="region" aria-label={`${MARKETING_CHANNEL_LABELS[channel]} 渠道文案全文，可滚动查看`}><h3>{CHANNEL_TIPS.find(tip => tip.channel === channel)?.format}</h3>
          {result.sections.map((section, index) => <section className={styles.copySection} key={index}><h4>{section.label}</h4><div>{section.text}</div></section>)}
        </div>
        <div className={styles.channelImage}><Image unoptimized width={result.width} height={result.height}
          src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(result.poster)}`} alt={`${MARKETING_CHANNEL_LABELS[channel]} 文案排版${channel === "wechat" ? "海报" : "封面"}：${result.sections[0].text.slice(0, 120)}`} />
          <p>SVG 文案排版{channel === "wechat" ? "海报" : "封面"} · {result.width} × {result.height} · 画面文字为节选，非 AI 绘画。</p>
        </div>
      </div>
      <div className={styles.channelActions}><button type="button" disabled={unavailable || !copyAvailable} onClick={() => request("text", "copy")}>复制渠道文案</button>
        <button type="button" disabled={unavailable} onClick={() => request("text", "download")}>下载渠道文案</button>
        <button type="button" disabled={unavailable} onClick={() => request("poster", "download")}>下载 SVG {channel === "wechat" ? "海报" : "封面"}</button></div>
      {!canExport ? <p className={styles.helper}>当前账号没有导出权限，可查看预览，不能复制或下载。</p>
        : !exportAvailable ? <p className={styles.helper}>当前尚未接入授权导出，请联系管理员。</p>
          : !copyAvailable && <p className={styles.helper}>复制功能尚未接入授权剪贴板，可下载渠道文案。</p>}
      <p className={styles.helper}>{result.note}</p>
      <details className={styles.originalCopy}><summary>查看完整保存原文 · {Array.from(result.original).length} 个字符</summary><div>{result.original}</div></details>
    </> : !state.pending && <div className={styles.channelEmpty}><h3>当前任务还没有可用成果</h3><p>请回到第三步，查看当前任务版本的保存文案。历史源版本、失败或待核查记录不会作为本次渠道成果。</p>
      <button type="button" onClick={onGoToResults} disabled={!onGoToResults}>前往第三步：成果预览</button></div>}
    <button type="button" className={styles.textButton} disabled={!!state.pending || blocked} onClick={onReload}>重新读取保存成果</button>
  </div>;
}

/** Native plan ports retain their original immutable plan/source binding decoder too. */
export function createMarketingChannelController(task: SavedMarketingTask, integration: MarketingChannelIntegration, canExport: boolean) {
  const api = "submitFromPlan" in integration.api ? createPlanGenerationComposition({ api: integration.api as MarketingPlanGenerationApi, task,
    context: { selection: null, sourceDirty: false, planDirty: false }, canOperate: false, canExport, executeAllowed: false, readRunAllowed: false }).api : integration.api;
  const readOnly = async (): Promise<never> => { throw new Error("Channel previews only read saved results"); };
  return createMarketingGenerationController({ task, api: { ...api, submit: readOnly, refresh: readOnly, save: readOnly },
    canOperate: false, canExport, executeAllowed: false, readRunAllowed: false, currentResultOnly: true,
    onOutputExport: integration.onExport ? (snapshot, representation) => {
      if (typeof representation !== "object") throw new Error("Channel representation required");
      return integration.onExport!(snapshot, representation);
    } : undefined });
}

function ChannelSession(props: WorkspaceProps & { task: SavedMarketingTask; integration: MarketingChannelIntegration; channel: MarketingChannel; onSelect: (channel: MarketingChannel) => void }) {
  const [controller] = useState(() => createMarketingChannelController(props.task, props.integration, props.canExport));
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
  useEffect(() => { void controller.start(); return () => controller.dispose(); }, [controller]);
  return <MarketingChannelDialogBody channel={props.channel} task={props.task} state={state} blocked={props.blocked} canExport={props.canExport}
    exportAvailable={!!props.integration.onExport} copyAvailable={!!props.integration.copyAvailable} onSelect={props.onSelect}
    onExport={request => void controller.exportSelected(request)} onReload={() => void controller.start()} onGoToResults={props.onGoToResults} />;
}

export function MarketingChannelWorkspace(props: WorkspaceProps) {
  const [channel, setChannel] = useState<MarketingChannel | null>(null);
  const valid = !!props.sessionKey && !!props.task && props.task.enterpriseId === props.draft.enterpriseId;
  const goToResults = () => { setChannel(null); props.onGoToResults?.(); };
  return <><MarketingChannelSuggestions draft={props.draft} onOpen={setChannel} />
    <Modal title={channel ? `${MARKETING_CHANNEL_LABELS[channel]} · 当前保存成果` : "渠道成果"} open={!!channel} footer={null}
      width={1120} style={{ maxWidth: "calc(100vw - 24px)", top: 24 }} keyboard focusable={{ focusTriggerAfterClose: true }} destroyOnHidden
      onCancel={() => setChannel(null)}>
      {channel && valid && props.task && props.integration ? <ChannelSession {...props} task={props.task} integration={props.integration} channel={channel} onSelect={setChannel}
        key={JSON.stringify([props.sessionKey, props.task.enterpriseId, props.task.id, props.task.revision, props.canExport, props.blocked])} onGoToResults={goToResults} />
        : <div className={styles.channelEmpty}><h3>先在第三步准备保存成果</h3><p>选择已保存任务并查看生成结果后，即可预览各渠道的实际文案与配图。</p>
          <button type="button" disabled={!props.onGoToResults} onClick={goToResults}>前往第三步：成果预览</button></div>}
    </Modal>
  </>;
}
