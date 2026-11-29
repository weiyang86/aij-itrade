"use client";

import { useLayoutEffect, useState, useSyncExternalStore } from "react";
import type { MarketingResultVersion } from "../marketing-workbench/marketing-generation-api";
import { compareSavedText } from "./compare";
import { createResultCompareController, type CompareState, type ResultCompareController } from "./state";
import { validResultId } from "./response";
import type { MarketingResultCompareProps } from "./types";
import styles from "./styles.module.css";

type ViewProps = MarketingResultCompareProps & { state: CompareState; controller: ResultCompareController };
function Provenance({ version, sourceRevision }: { version: MarketingResultVersion; sourceRevision: number }) {
  return <dl className={styles.metadata}>
    {[["结果版本", String(version.revision)], ["来源", version.origin === "generated" ? "AI 生成" : "审阅编辑"],
      ["保存成员", version.actorMemberId], ["保存时间", version.createdAt], ["模型执行 Run", version.runId],
      ["Prompt", version.promptVersion], ["源任务版本", String(sourceRevision)]].map(([label, value]) =>
      <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
  </dl>;
}

/** Native keyboard controls and escaped text only. Source history never becomes editable history. */
export function MarketingResultCompareView(props: ViewProps) {
  const { state, controller, enterprise } = props;
  const row = state.detail?.generation;
  const versions = [...(state.detail?.versions ?? [])].sort((a, b) => a.revision - b.revision);
  const left = versions.find(v => v.revision === state.left), right = versions.find(v => v.revision === state.right);
  const comparison = left && right ? compareSavedText(left.text, right.text) : null;
  const blocked = !!state.pending || !!state.confirmation || state.denied;
  const reason = controller.blockedReason();
  const sourceBlocked = props.sourceDirty || props.sourceBusy || row?.sourceRevision !== props.currentSourceRevision;
  const cannotWrite = !!reason || !!sourceBlocked;
  return <section className={styles.card} aria-label="营销文案版本比较与恢复" aria-busy={!!state.pending}
    onKeyDown={event => { if (event.key === "Escape" && state.confirmation) { event.preventDefault(); controller.cancel(); } }}>
    <div className={styles.toolbar}><div><h2>版本比较与恢复</h2><p>{enterprise.name} · 仅比较当前任务的服务器保存版本</p></div>
      <button type="button" disabled={blocked} onClick={() => void controller.reload()}>重新读取服务器版本</button></div>
    {state.pending && <p role="status">{state.pending === "detail" ? "正在读取服务器版本…" : state.pending === "save" ? "正在保存新结果版本…" : "正在校验权限并读取保存版本…"}</p>}
    {state.error && <p className={styles.error} role="alert">{state.error}</p>}
    {state.notice && <p className={styles.notice} role="status">{state.notice}</p>}
    {row && <p className={styles.hint}>任务 {row.recordId} · 生成请求 {row.id} · 源版本 {row.sourceRevision} · 最新保存结果 {row.resultRevision}</p>}
    {reason && <p className={styles.notice}>{reason}</p>}
    {props.sourceDirty && <p className={styles.notice}>源任务有未保存输入，恢复保存暂不可用。</p>}
    {props.sourceBusy && <p className={styles.notice}>源任务正在处理，恢复保存暂不可用。</p>}
    {row && !versions.length && <p>此生成尚无已保存结果版本，不能比较或恢复。</p>}
    {versions.length === 1 && <p className={styles.hint}>当前只有一个已保存版本，两栏展示同一版本；保存新版本后可比较。</p>}
    {!!versions.length && <>
      <div className={styles.columns}>{(["left", "right"] as const).map(side => {
        const selected = side === "left" ? left : right;
        return <div key={side} className={styles.column}>
          <label>{side === "left" ? "基准版本（恢复来源）" : "对照版本"}<select value={state[side] ?? ""} disabled={blocked}
            onChange={event => controller.select(side, Number(event.currentTarget.value))}>
            {versions.map(v => <option key={v.revision} value={v.revision}>版本 {v.revision} · {v.origin === "generated" ? "AI 生成" : "审阅编辑"}</option>)}
          </select></label>
          {selected && <><Provenance version={selected} sourceRevision={row!.sourceRevision} />
            <button type="button" disabled={blocked || !enterprise.canExport || !props.onExport}
              onClick={() => void controller.exportRevision(selected.revision)}>导出{side === "left" ? "基准" : "对照"}保存版本 {selected.revision}</button></>}
        </div>;
      })}</div>
      <p className={styles.hint}>导出只包含选定服务器保存版本，独立草稿不包含在内。{!enterprise.canExport && " 当前账号没有导出权限。"}{!props.onExport && " 宿主尚未提供下载端口。"}</p>
      {comparison?.mode === "lines" && <>
        <p className={styles.hint}>按相同行号比较，共 {comparison.changed} 行不同；插入或删除行会影响后续位置，不进行段落对齐。{state.left === state.right && " 当前选择相同版本。"}</p>
        <div className={styles.lines} role="region" aria-label="按行号比较的保存文案" tabIndex={0}>
          {comparison.lines.map(line => <div key={line.number} className={line.changed ? styles.changed : styles.line}>
            <span className={styles.lineNumber}>{line.number}{line.changed ? " · 不同" : " · 相同"}</span>
            <pre aria-label={`基准第 ${line.number} 行`}>{line.left ?? "（无此行）"}</pre>
            <pre aria-label={`对照第 ${line.number} 行`}>{line.right ?? "（无此行）"}</pre>
          </div>)}
        </div>
      </>}
      {comparison?.mode === "columns" && <><p role="status" className={styles.notice}>{comparison.reason}</p>
        <div className={styles.columns}><pre className={styles.fullText} tabIndex={0} aria-label="基准保存文案原文">{left!.text}</pre>
          <pre className={styles.fullText} tabIndex={0} aria-label="对照保存文案原文">{right!.text}</pre></div></>}
      <div className={styles.actions}><button type="button" disabled={blocked || cannotWrite || !left}
        onClick={() => controller.requestLoad()}>载入基准版本为独立草稿</button></div>
    </>}
    {state.hasDraft && <div className={styles.draft}>
      <h3>独立恢复草稿 · 未保存</h3><p className={styles.hint}>来自保存版本 {state.draftFrom}。重新读取服务器版本会保留此输入；切换身份、企业、任务、生成记录或离开页面会清空。</p>
      <label>恢复文案<textarea rows={10} maxLength={20000} value={state.draft} disabled={!!state.pending || state.denied}
        readOnly={cannotWrite || !!state.confirmation} onChange={event => controller.edit(event.currentTarget.value)} /></label>
      <p className={styles.hint}>{state.draft.length}/20000 字 · 保存会新增结果版本，原版本保持不变。</p>
      <button type="button" disabled={blocked || cannotWrite || !state.draft.trim() || state.draft.length > 20000}
        onClick={() => controller.requestSave()}>保存恢复草稿为新版本</button>
    </div>}
    {state.confirmation && <fieldset className={styles.confirmation}><legend>{state.confirmation === "save" ? "确认保存新版本" : "确认替换独立草稿"}</legend>
      <p>{state.confirmation === "save" ? `将基于服务器最新结果版本 ${row?.resultRevision} 保存为新版本；历史版本不会修改。` : "当前有未保存草稿；继续载入基准版本会替换草稿。"}</p>
      <div className={styles.actions}><button type="button" ref={node => { node?.focus(); }} onClick={() => controller.cancel()}>取消并保留草稿</button>
        <button type="button" onClick={() => state.confirmation === "save" ? void controller.confirmSave() : controller.confirmLoad()}>
          {state.confirmation === "save" ? "确认创建新版本" : "确认替换草稿"}</button></div>
      <p className={styles.hint}>Tab 选择按钮，Enter 确认当前按钮，Escape 取消。</p>
    </fieldset>}
    {!row && !state.pending && !state.error && <p>请选择一条服务器已保存的营销任务与生成记录。</p>}
  </section>;
}

function CompareSession(props: MarketingResultCompareProps) {
  const [controller] = useState(() => createResultCompareController(props));
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
  // Layout cleanup invalidates old responses/sinks before the next committed identity can interact.
  useLayoutEffect(() => { void controller.start(); return () => controller.dispose(); }, [controller]);
  useLayoutEffect(() => { controller.updateSource(props, props.onExport); }, [controller, props]);
  return <MarketingResultCompareView {...props} state={state} controller={controller} />;
}

export function MarketingResultCompare(props: MarketingResultCompareProps) {
  if (!props.sessionKey || !validResultId(props.enterprise?.id) || !validResultId(props.taskId) || !validResultId(props.generationId)
    || !Number.isInteger(props.currentSourceRevision) || props.currentSourceRevision < 1) {
    return <section className={styles.card} aria-label="营销文案版本比较与恢复"><h2>版本比较与恢复</h2><p>请先从原面板选择当前授权企业的已保存任务与生成记录。</p></section>;
  }
  const key = JSON.stringify([props.sessionKey, props.enterprise.id, props.taskId, props.generationId, props.enterprise.canEdit, props.enterprise.canExport]);
  return <CompareSession key={key} {...props} />;
}
