"use client";

import { useId, useLayoutEffect, useRef, useState, useSyncExternalStore, type RefObject } from "react";
import type { SavedTradeVersion } from "../trade-workbench/documents-types";
import { documentTypes } from "../trade-workbench/model";
import { compareManualFields, compareSavedText } from "./comparison";
import { comparisonReasons, createTradeVersionCompareController, type ComparisonState, type LoadConfirmation, type TradeVersionCompareController } from "./state";
import type { TradeVersionCompareProps } from "./types";
import base from "../trade-workbench/trade-workbench.module.css";
import styles from "./styles.module.css";

function VersionMetadata({ version }: { version: SavedTradeVersion }) {
  return <dl className={styles.metadata}>
    <div><dt>保存版本</dt><dd>{version.revision}</dd></div>
    <div><dt>操作成员</dt><dd>{version.actorMemberId}</dd></div>
    <div><dt>保存时间</dt><dd><time dateTime={version.createdAt}>{version.createdAt}</time></dd></div>
  </dl>;
}

function LoadDialog({ token, controller, returnFocus, rejected }: { token: LoadConfirmation; controller: TradeVersionCompareController; returnFocus: RefObject<HTMLButtonElement | null>; rejected: boolean }) {
  const ref = useRef<HTMLDialogElement>(null), cancelRef = useRef<HTMLButtonElement>(null), id = useId();
  useLayoutEffect(() => {
    const dialog = ref.current, trigger = returnFocus.current;
    if (dialog && !dialog.open) dialog.showModal();
    cancelRef.current?.focus();
    return () => {
      dialog?.close();
      // React removes the focused dialog after layout cleanup; return focus after that commit.
      queueMicrotask(() => { if (trigger?.isConnected && !trigger.disabled && !dialog?.open) trigger.focus(); });
    };
  }, [returnFocus]);
  useLayoutEffect(() => { if (rejected) cancelRef.current?.focus(); }, [rejected]);
  return <dialog ref={ref} className={styles.dialog} aria-labelledby={`${id}-title`} aria-describedby={`${id}-help`}
    onKeyDown={event => {
      if (event.key !== "Tab") return;
      const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")];
      const first = buttons[0], last = buttons.at(-1), active = event.currentTarget.ownerDocument.activeElement;
      if (event.shiftKey && active === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && active === last) { event.preventDefault(); first?.focus(); }
    }}
    onCancel={event => { event.preventDefault(); controller.cancel(token); }}>
    <h3 id={`${id}-title`}>确认载入人工版本 {token.source.revision}</h3>
    <p className={base.help}>企业 {token.enterpriseId} · 记录 {token.documentId}</p>
    <VersionMetadata version={token.source} />
    <p id={`${id}-help`}>当前读取版本 {token.currentRevision}。载入仅改变未保存人工草稿；请到原编辑区审阅，再明确点击原“保存人工复核”才会新建版本。</p>
    <p>旧版本、原文件（FileAsset）、AI 识别和报告均不修改。</p>
    {rejected && <p role="alert">宿主未接收载入：范围、权限或草稿已变化，请取消并重新读取文档与历史版本。</p>}
    <div className={styles.actions}>
      <button type="button" ref={cancelRef} className={base.button} onClick={() => controller.cancel(token)}>取消载入</button>
      <button type="button" disabled={rejected} className={`${base.button} ${base.primary}`} onClick={() => controller.confirm(token)}>确认载入未保存草稿</button>
    </div>
    <p className={base.help}>Tab 在弹窗内选择按钮，Enter 执行当前按钮，Escape 取消并返回载入按钮。</p>
  </dialog>;
}

export function TradeVersionCompareView(props: TradeVersionCompareProps & { controller: TradeVersionCompareController; state: ComparisonState; returnFocus: RefObject<HTMLButtonElement | null> }) {
  const { controller, state, returnFocus } = props;
  const reasons = comparisonReasons(props);
  const valid = props.permissions.view && !!props.sessionKey && !!props.current && props.current.enterpriseId === props.enterpriseId;
  // Never display stale snapshots while the layout effect invalidates a changed context.
  const synchronized = controller.isCurrent(props);
  const versions = valid && synchronized ? [...props.versions].sort((a, b) => a.revision - b.revision) : [];
  const left = versions.find(version => version.revision === state.left), right = versions.find(version => version.revision === state.right);
  const text = left && right ? compareSavedText(left.draft.text, right.draft.text) : null;
  const fields = left && right ? compareManualFields(left.draft, right.draft) : [];
  const disabled = props.busy || !!state.confirmation || versions.length < 2;
  const typeLabel = (value: string) => documentTypes.find(type => type.value === value)?.label ?? value;
  return <div className={base.workbench}><section className={`${base.card} ${styles.card}`} aria-label="贸易人工版本比较与恢复" aria-busy={props.busy}>
    <h2>人工版本比较与恢复</h2>
    <p className={base.help}>仅比较当前文档经授权读取的服务端保存版本。载入仅改变未保存人工草稿；在原编辑区审阅并点击原“保存人工复核”后才新建版本。旧版本、原文件、AI 识别和报告不变。</p>
    {valid && <p className={base.help}>记录 {props.current!.id} · 当前读取版本 {props.current!.revision}</p>}
    <div aria-live="polite">{reasons.map(reason => <p key={reason} className={base.notice}>{reason}</p>)}
      {valid && synchronized && state.feedback === "loaded" && <p role="status">已载入未保存人工草稿，请在原编辑区审阅并点击原“保存人工复核”。</p>}
      {valid && synchronized && state.feedback === "rejected" && <p role="alert">范围、权限或草稿已变化，宿主拒绝载入。请重新读取文档与历史版本。</p>}
      {!synchronized && <p role="status">文档或权限已变化，正在清空旧选择与确认。</p>}</div>
    {!!versions.length && <>
      <div className={styles.columns}>{(["left", "right"] as const).map(side => {
        const version = side === "left" ? left : right;
        return <div key={side} className={styles.column}>
          <label className={styles.label}>{side === "left" ? "基准版本（载入来源）" : "对照版本"}
            <select value={state[side] ?? ""} disabled={disabled} onChange={event => controller.select(side, Number(event.currentTarget.value))}>
              {versions.map(item => <option key={item.revision} value={item.revision}>版本 {item.revision}</option>)}
            </select></label>
          {version && <VersionMetadata version={version} />}
        </div>;
      })}</div>
      {left && right && <>
        <h3>文档类型 · {left.draft.documentType === right.draft.documentType ? "相同" : "更正"}</h3>
        <div className={styles.columns}><p>基准：{typeLabel(left.draft.documentType)}</p><p>对照：{typeLabel(right.draft.documentType)}</p></div>
        <h3>正文</h3>
        <p className={base.help}>方向为基准 → 对照；按相同行号显示新增、删除与更正，插入行会影响后续位置，不做段落对齐。{state.left === state.right && "当前选择相同版本。"}</p>
        {text?.mode === "lines" && <><p className={base.help}>共 {text.changed} 行不同。{!left.draft.text && !right.draft.text && "两版均无正文（文件未解析或未人工转录）。"}</p>
          <div className={styles.lines} role="region" aria-label="已保存正文逐行比较" tabIndex={0}>
            {text.lines.map(line => <div key={line.number} className={line.changed ? styles.changed : styles.line}>
              <span className={styles.lineNumber}>第 {line.number} 行 · {!line.changed ? "相同" : line.left === null ? "新增" : line.right === null ? "删除" : "更正"}</span>
              <pre aria-label={`基准第 ${line.number} 行`}>{line.left ?? "（无此行）"}</pre>
              <pre aria-label={`对照第 ${line.number} 行`}>{line.right ?? "（无此行）"}</pre>
            </div>)}</div></>}
        {text?.mode === "columns" && <><p role="status" className={base.notice}>{text.reason}</p>
          <div className={styles.columns}><pre className={styles.fullText} tabIndex={0} aria-label="基准保存正文原文">{left.draft.text}</pre>
            <pre className={styles.fullText} tabIndex={0} aria-label="对照保存正文原文">{right.draft.text}</pre></div></>}
        <h3>人工字段</h3><p className={base.help}>按字段 ID 稳定对应；名称或值的变化均标为更正。字段顺序变化不视为新增或删除。</p>
        {!fields.length && <p className={base.help}>两版均无人工字段。</p>}
        <ul className={styles.fields}>{fields.map(field => <li key={field.id}>
          <p><strong>{field.change}</strong> · 字段 ID {field.id}</p>
          <div className={styles.columns}>{(["left", "right"] as const).map(side => <div key={side}>
            <p className={base.help}>{side === "left" ? "基准" : "对照"}</p>
            {field[side] ? <><p>{field[side].label}</p><pre className={styles.fieldValue}>{field[side].value}</pre></> : <p>（无此字段）</p>}
          </div>)}</div>
        </li>)}</ul>
        <div className={styles.actions}><button ref={returnFocus} type="button" className={base.button}
          disabled={disabled || !!reasons.length || left.revision >= props.current!.revision} onClick={() => controller.requestLoad()}>将基准旧版本载入人工草稿</button>
          {left.revision >= props.current!.revision && <p className={base.help}>请选择低于当前读取版本的基准旧版本。</p>}</div>
      </>}
    </>}
    {valid && synchronized && state.confirmation && <LoadDialog token={state.confirmation} controller={controller} returnFocus={returnFocus} rejected={state.feedback === "rejected"} />}
  </section></div>;
}

function CompareSession(props: TradeVersionCompareProps) {
  const [controller] = useState(() => createTradeVersionCompareController(props));
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
  const returnFocus = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => { controller.activate(); return () => controller.dispose(); }, [controller]);
  useLayoutEffect(() => { controller.update(props); }, [controller, props]);
  return <TradeVersionCompareView {...props} controller={controller} state={state} returnFocus={returnFocus} />;
}

/** Mount inside the original TradeDocumentsPanel client boundary; keep its restore/save owner. */
export function TradeVersionCompare(props: TradeVersionCompareProps) {
  return <CompareSession key={JSON.stringify([props.sessionKey, props.enterpriseId, props.current?.id])} {...props} />;
}
export type { TradeVersionCompareProps } from "./types";
