"use client";

import { useBusinessText } from "../business-locale/context";
import { messages, uiStatus } from "./messages";

import { useLayoutEffect, useState, useSyncExternalStore } from "react";
import type { MarketingResultVersion } from "../marketing-workbench/marketing-generation-api";
import { compareSavedText } from "./compare";
import { createResultCompareController, type CompareState, type ResultCompareController } from "./state";
import { validResultId } from "./response";
import type { MarketingResultCompareProps } from "./types";
import styles from "./styles.module.css";

type ViewProps = MarketingResultCompareProps & { state: CompareState; controller: ResultCompareController };
function Provenance({ version, sourceRevision }: { version: MarketingResultVersion; sourceRevision: number }) {
  const t = useBusinessText(messages);
  return <dl className={styles.metadata}>
    {[["结果版本", String(version.revision)], ["来源", version.origin === "generated" ? t("AI 生成") : t("审阅编辑")],
      ["保存时间", version.createdAt], ["源任务版本", String(sourceRevision)]].map(([label, value]) =>
      <div key={label}><dt>{t(label)}</dt><dd>{value}</dd></div>)}
  </dl>;
}

/** Native keyboard controls and escaped text only. Source history never becomes editable history. */
export function MarketingResultCompareView(props: ViewProps) {
  const t = useBusinessText(messages);
  const { state, controller, enterprise } = props;
  const row = state.detail?.generation;
  const versions = [...(state.detail?.versions ?? [])].sort((a, b) => a.revision - b.revision);
  const left = versions.find(v => v.revision === state.left), right = versions.find(v => v.revision === state.right);
  const comparison = left && right ? compareSavedText(left.text, right.text) : null;
  const blocked = !!state.pending || !!state.confirmation || state.denied;
  const reason = controller.blockedReason();
  const sourceBlocked = props.sourceDirty || props.sourceBusy || row?.sourceRevision !== props.currentSourceRevision;
  const cannotWrite = !!reason || !!sourceBlocked;
  return <section className={styles.card} aria-label={t("营销文案版本比较与恢复")} aria-busy={!!state.pending}
    onKeyDown={event => { if (event.key === "Escape" && state.confirmation) { event.preventDefault(); controller.cancel(); } }}>
    <div className={styles.toolbar}><div><h2>{t("版本比较与恢复")}</h2><p>{t("{value1} · 仅比较当前任务的服务器保存版本", { value1: enterprise.name })}</p></div>
      <button type="button" disabled={blocked} onClick={() => void controller.reload()}>{t("重新读取服务器版本")}</button></div>
    {state.pending && <p role="status">{state.pending === "detail" ? t("正在读取服务器版本…") : state.pending === "save" ? t("正在保存新结果版本…") : t("正在校验权限并读取保存版本…")}</p>}
    {state.error && <p className={styles.error} role="alert">{t(state.error)}</p>}
    {state.notice && <p className={styles.notice} role="status">{uiStatus(t, state.notice)}</p>}
    {row && <p className={styles.hint}>{t("任务版本 {value1} · 最新文案版本 {value2}", { value1: row.sourceRevision, value2: row.resultRevision })}</p>}
    {reason && <p className={styles.notice}>{t(reason)}</p>}
    {props.sourceDirty && <p className={styles.notice}>{t("源任务有未保存输入，恢复保存暂不可用。")}</p>}
    {props.sourceBusy && <p className={styles.notice}>{t("源任务正在处理，恢复保存暂不可用。")}</p>}
    {row && !versions.length && <p>{t("此生成尚无已保存结果版本，不能比较或恢复。")}</p>}
    {versions.length === 1 && <p className={styles.hint}>{t("当前只有一个已保存版本，两栏展示同一版本；保存新版本后可比较。")}</p>}
    {!!versions.length && <>
      <div className={styles.columns}>{(["left", "right"] as const).map(side => {
        const selected = side === "left" ? left : right;
        return <div key={side} className={styles.column}>
          <label>{side === "left" ? t("基准版本（恢复来源）") : t("对照版本")}<select value={state[side] ?? ""} disabled={blocked}
            onChange={event => controller.select(side, Number(event.currentTarget.value))}>
            {versions.map(v => <option key={v.revision} value={v.revision}>{t("版本 {value1} · {value2}", { value1: v.revision, value2: v.origin === "generated" ? t("AI 生成") : t("审阅编辑") })}</option>)}
          </select></label>
          {selected && <><Provenance version={selected} sourceRevision={row!.sourceRevision} />
            <button type="button" disabled={blocked || !enterprise.canExport || !props.onExport}
              onClick={() => void controller.exportRevision(selected.revision)}>{t("导出{value1}保存版本 {value2}", { value1: side === "left" ? t("基准") : t("对照"), value2: selected.revision })}</button></>}
        </div>;
      })}</div>
      <p className={styles.hint}>{t("导出只包含选定服务器保存版本，独立草稿不包含在内。{value1}{value2}", { value1: !enterprise.canExport ? t(" 当前账号没有导出权限。") : "", value2: !props.onExport ? t(" 宿主尚未提供下载端口。") : "" })}</p>
      {comparison?.mode === "lines" && <>
        <p className={styles.hint}>{t("按相同行号比较，共 {value1} 行不同；插入或删除行会影响后续位置，不进行段落对齐。{value2}", { value1: comparison.changed, value2: state.left === state.right ? t(" 当前选择相同版本。") : "" })}</p>
        <div className={styles.lines} role="region" aria-label={t("按行号比较的保存文案")} tabIndex={0}>
          {comparison.lines.map(line => <div key={line.number} className={line.changed ? styles.changed : styles.line}>
            <span className={styles.lineNumber}>{line.number}{line.changed ? t(" · 不同") : t(" · 相同")}</span>
            <pre aria-label={t("基准第 {value1} 行", { value1: line.number })}>{line.left ?? t("（无此行）")}</pre>
            <pre aria-label={t("对照第 {value1} 行", { value1: line.number })}>{line.right ?? t("（无此行）")}</pre>
          </div>)}
        </div>
      </>}
      {comparison?.mode === "columns" && <><p role="status" className={styles.notice}>{t(comparison.reason)}</p>
        <div className={styles.columns}><pre className={styles.fullText} tabIndex={0} aria-label={t("基准保存文案原文")}>{left!.text}</pre>
          <pre className={styles.fullText} tabIndex={0} aria-label={t("对照保存文案原文")}>{right!.text}</pre></div></>}
      <div className={styles.actions}><button type="button" disabled={blocked || cannotWrite || !left}
        onClick={() => controller.requestLoad()}>{t("载入基准版本为独立草稿")}</button></div>
    </>}
    {state.hasDraft && <div className={styles.draft}>
      <h3>{t("独立恢复草稿 · 未保存")}</h3><p className={styles.hint}>{t("来自保存版本 {value1}。重新读取服务器版本会保留此输入；切换身份、企业、任务、生成记录或离开页面会清空。", { value1: state.draftFrom ?? "" })}</p>
      <label>{t("恢复文案")}<textarea rows={10} maxLength={20000} value={state.draft} disabled={!!state.pending || state.denied}
        readOnly={cannotWrite || !!state.confirmation} onChange={event => controller.edit(event.currentTarget.value)} /></label>
      <p className={styles.hint}>{t("{value1}/20000 字 · 保存会新增结果版本，原版本保持不变。", { value1: state.draft.length })}</p>
      <button type="button" disabled={blocked || cannotWrite || !state.draft.trim() || state.draft.length > 20000}
        onClick={() => controller.requestSave()}>{t("保存恢复草稿为新版本")}</button>
    </div>}
    {state.confirmation && <fieldset className={styles.confirmation}><legend>{state.confirmation === "save" ? t("确认保存新版本") : t("确认替换独立草稿")}</legend>
      <p>{state.confirmation === "save" ? t("将基于服务器最新结果版本 {value1} 保存为新版本；历史版本不会修改。", { value1: row?.resultRevision ?? "" }) : t("当前有未保存草稿；继续载入基准版本会替换草稿。")}</p>
      <div className={styles.actions}><button type="button" ref={node => { node?.focus(); }} onClick={() => controller.cancel()}>{t("取消并保留草稿")}</button>
        <button type="button" onClick={() => state.confirmation === "save" ? void controller.confirmSave() : controller.confirmLoad()}>
          {state.confirmation === "save" ? t("确认创建新版本") : t("确认替换草稿")}</button></div>
      <p className={styles.hint}>{t("Tab 选择按钮，Enter 确认当前按钮，Escape 取消。")}</p>
    </fieldset>}
    {!row && !state.pending && !state.error && <p>{t("请选择一条服务器已保存的营销任务与生成记录。")}</p>}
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
  const t = useBusinessText(messages);
  if (!props.sessionKey || !validResultId(props.enterprise?.id) || !validResultId(props.taskId) || !validResultId(props.generationId)
    || !Number.isInteger(props.currentSourceRevision) || props.currentSourceRevision < 1) {
    return <section className={styles.card} aria-label={t("营销文案版本比较与恢复")}><h2>{t("版本比较与恢复")}</h2><p>{t("请先从原面板选择当前授权企业的已保存任务与生成记录。")}</p></section>;
  }
  const key = JSON.stringify([props.sessionKey, props.enterprise.id, props.taskId, props.generationId, props.enterprise.canEdit, props.enterprise.canExport]);
  return <CompareSession key={key} {...props} />;
}
