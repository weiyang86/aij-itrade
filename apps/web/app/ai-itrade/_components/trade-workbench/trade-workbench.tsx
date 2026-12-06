"use client";

import { useBusinessText } from "../business-locale/context";
import { messages, uiStatus } from "./messages";

import type { ChangeEvent, ReactNode } from "react";
import { ACCEPTED_FILES, MAX_FIELDS, MAX_TEXT_LENGTH, activeSource, addManualTradeField, apiUnavailableReasons,
  correctTradeField, documentTypes, hasSource, matchingTradeResults, moveTradeStep, tradeSteps, updateTradeDraft, validateTradeFiles } from "./model";
import type { TradeStep, TradeWorkbenchProps, TradeWorkbenchValue } from "./types";
import styles from "./trade-workbench.module.css";

function Card({ title, children }: { title: string; children: ReactNode }) {
  const t = useBusinessText(messages);
  return <section className={styles.card}><h2>{t(title)}</h2>{children}</section>;
}
function Empty({ children }: { children: ReactNode }) { return <p className={styles.empty}>{children}</p>; }
function Unavailable({ action, label }: { action: keyof typeof apiUnavailableReasons; label: string }) {
  const t = useBusinessText(messages);
  return <div className={styles.unavailable}><button type="button" className={styles.button} disabled
    title={t(apiUnavailableReasons[action])}>{t(label)}</button><small>{t(apiUnavailableReasons[action])}</small></div>;
}

/** Controlled presentation only. Host owns scope, file handling, all results and persistence. */
export function TradeWorkbench(props: TradeWorkbenchProps) {
  const t = useBusinessText(messages);
  const { value, onChange } = props;
  const status = props.status?.kind ?? "ready";
  const source = activeSource(value);
  const selected = hasSource(value);
  const results = matchingTradeResults(value, props.results);
  const editable = !props.readOnly && !!onChange && status === "ready";
  const persistence = props.persistence;
  const workflow = props.workflow;
  const saved = persistence?.state === "saved";
  const savedLabel = saved ? t("已保存 · 版本 {revision}", { revision: persistence.revision ?? "" }) : persistence?.state === "saving" ? "正在保存" : "人工草稿 · 未保存";
  const change = (next: TradeWorkbenchValue) => { if (status === "ready" && onChange) onChange(next); };
  const editDraft = (update: Parameters<typeof updateTradeDraft>[1]) => {
    if (editable) change(updateTradeDraft(value, update));
  };
  const browse = (next: TradeWorkbenchValue) => { if (status === "ready") (props.onBrowse ?? onChange)?.(next); };
  const navigate = (step: TradeStep) => { const next = moveTradeStep(value, step); if (next !== value && step !== value.step) browse(next); };
  const selectFiles = (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    if (!editable || !props.onFilesSelected || props.sourceLocked) return;
    const { accepted, rejected } = validateTradeFiles(Array.from(input.files ?? []));
    props.onFilesRejected?.(rejected);
    input.setCustomValidity(rejected.map(item => `${item.name}：${t(item.reason)}`).join("\n"));
    if (rejected.length) input.reportValidity();
    else if (accepted.length) props.onFilesSelected(accepted);
    input.value = "";
  };
  if (status !== "ready") return <div className={styles.workbench} aria-busy={status === "loading"}>
    <header className={styles.heading}><h1>{t("AI 数字贸易")}</h1><p>{t("贸易文档工作台")}</p></header>
    <div className={styles.notice} role={status === "error" ? "alert" : "status"}>
      <h2>{status === "loading" ? t("正在加载贸易资料") : t("贸易资料加载失败")}</h2>
      <p>{t(props.status?.message ?? "") || (status === "loading" ? t("请稍候，资料加载完成后可继续复核。") : t("请重新加载，原有草稿由宿主保留。"))}</p>
      {status === "error" && <button type="button" className={styles.button} disabled={!props.onRetry}
        title={props.onRetry ? t("重新加载贸易资料") : t("重新加载入口尚未接入")} onClick={props.onRetry}>{t("重新加载")}</button>}
    </div>
  </div>;

  const fields = <>
    <p className={styles.help}>{t("人工录入与更正会标记为人工内容，不代表 AI 识别结果。")}</p>
    {source?.draft.fields.length ? <div className={styles.fields}>
      {source.draft.fields.map((field, index) => <div key={field.id} className={styles.fieldRow}>
        <label>{t("字段 {value1} 名称", { value1: index + 1 })}<input value={field.label} maxLength={80} readOnly={!editable}
          placeholder={t("填写字段名称")} onChange={event => { if (editable) change(correctTradeField(value, field.id, { label: event.currentTarget.value })); }} /></label>
        <label>{t("字段 {value1} 内容", { value1: index + 1 })}<textarea value={field.value} maxLength={4000} readOnly={!editable}
          placeholder={t("填写字段内容")} rows={2} onChange={event => { if (editable) change(correctTradeField(value, field.id, { value: event.currentTarget.value })); }} /></label>
        <div className={styles.fieldMeta}><span className={field.provenance === "manual" ? styles.manual : styles.provenance}>
          {field.provenance === "manual" ? saved ? t("人工内容 · 已保存版本 {value1}", { value1: persistence.revision ?? "" }) : t("人工录入 / 更正 · 未保存") : t("宿主提供 · {value1}", { value1: field.sourceLabel || t("来源未注明，请核实") })}</span>
          <button type="button" className={styles.textButton} disabled={!editable} onClick={() => {
            if (editable) editDraft(draft => ({ ...draft, fields: draft.fields.filter(item => item.id !== field.id) }));
          }} aria-label={t("移除字段 {value1}", { value1: index + 1 })}>{t("移除")}</button></div>
      </div>)}
    </div> : <Empty>{t("暂无已保存字段。可添加人工字段；AI 识别建议需核对后保存。")}</Empty>}
    <button type="button" className={styles.button} disabled={!editable || !selected || (source?.draft.fields.length ?? 0) >= MAX_FIELDS}
      title={!editable ? t("当前为只读状态") : !selected ? t("请先选择文档或粘贴文本") : t("最多 {value1} 个人工字段", { value1: MAX_FIELDS })}
      onClick={() => { if (editable && selected) change(addManualTradeField(value)); }}>{t("添加人工字段")}</button>
  </>;
  const original = <>{source?.draft.text ? <pre className={styles.original} tabIndex={0} aria-label={t("原文内容")}>{source.draft.text}</pre>
    : <Empty>{source ? t("此文档尚无原文文本。文件尚未读取或解析。") : t("选择文档或粘贴文本后，可在此查看原文。")}</Empty>}
    {persistence && source && <label className={styles.textInput}>{t("人工文本 / 更正")}<textarea value={source.draft.text}
      maxLength={MAX_TEXT_LENGTH} rows={8} readOnly={!editable} onChange={event => editDraft(draft => ({ ...draft, text: event.currentTarget.value }))} />
      <small>{t("人工提供或转录，不代表 OCR 已执行。原文件可通过授权入口另行取回。")}</small></label>}</>;

  return <div className={`${styles.workbench} ${workflow && persistence?.state === "dirty" ? styles.sourceDirty : ""}`}>
    <header className={styles.heading}><div><h1>{t("AI 数字贸易")}</h1><p>{t("贸易文档复核、经营分析与合规风险")}</p></div>
      <span className={styles.badge}>{persistence ? t(savedLabel) : editable ? t("人工草稿 · 未保存") : t("只读查看")}</span></header>
    <nav aria-label={t("贸易文档处理步骤")}><ol className={styles.steps}>
      {tradeSteps.map(item => <li key={item.step}><button type="button" disabled={!onChange || (item.step > 1 && !selected)}
        aria-current={value.step === item.step ? "step" : undefined} onClick={() => navigate(item.step)}
        title={item.step > 1 && !selected ? t("请先选择文档或粘贴文本") : t("查看{value1}，不会执行处理", { value1: t(item.title) })}>
        <span className={styles.stepNumber}>{item.step}</span><span><strong>{t(item.title)}</strong><small>{t(item.detail)}</small></span>
      </button></li>)}
    </ol></nav>
    {!workflow && <p className={styles.help}>{persistence ? t("步骤切换仅用于查看与人工复核，不会执行识别或分析。请点击保存并等待保存完成。") : t("步骤切换仅用于查看与复核。识别、分析、保存和导出尚未接入，不会自动执行。")}</p>}
    {workflow && <div className={styles.stageHeading}><div><p className={styles.help}>{t("第 {value1} / 5 步", { value1: value.step })}</p>
      <h2>{t(tradeSteps.find(item => item.step === value.step)?.title ?? "")}</h2><p className={styles.help}>{t(workflow.nextAction ?? "")}</p></div>
      {workflow.primaryAction}</div>}
    <div className={styles.columns}>
      <div className={styles.stage}>
        {(workflow || value.step === 1) && <div className={styles.stageRegion} hidden={value.step !== 1}><Card title={t("导入贸易资料")}>
          {!props.sourceLocked && workflow?.importTools}
          <div className={styles.modeSwitch} role="group" aria-label={t("资料输入方式")}>
            {(["document", "text"] as const).map(mode => <button key={mode} type="button" className={styles.button}
              aria-pressed={value.inputMode === mode} disabled={!onChange || props.sourceLocked || !!persistence && !editable} onClick={() => { if (!props.sourceLocked) change({ ...value, inputMode: mode }); }}>
              {mode === "document" ? t("选择文档") : t("粘贴文本")}</button>)}
          </div>
          {value.inputMode === "document" ? <>
            {!props.sourceLocked && <div className={styles.dropZone}><span className={styles.fileSymbol} aria-hidden="true">↥</span><strong>{t("选择贸易文档")}</strong>
              <p>{t("PDF、TXT、JPG/PNG/WebP · 单个文件不超过 5 MB；Office 请先另存为文字 PDF。")}</p>
              <label className={styles.fileLabel}>{t("选择本地文件")}<input type="file" multiple accept={ACCEPTED_FILES}
                disabled={!editable || !props.onFilesSelected || props.sourceLocked} onChange={selectFiles} /></label>
              <small>{persistence ? props.sourceLocked ? source?.draft.text.trim() ? t("原文件关联已固定；已有保存的来源文本，请按准确源版本核对。") : t("原文件关联已固定。文件未解析，不会自动生成文本。") : props.onFilesSelected ? t("文件将通过底座上传；保存后才关联到当前企业。") : t("上传入口未接入，可先粘贴文本。") : props.onFilesSelected ? t("仅将文件选择交给宿主，不会自动上传或解析。") : t("文件选择入口尚未接入，可先粘贴文本。")}</small>
            </div>}
            {workflow?.uploadProgress}
            <h3 className={styles.subheading}>{props.sourceLocked ? t("当前文件") : t("可选文档")}</h3>
            {value.documents.length ? <ul className={styles.documents}>
              {value.documents.map(document => <li key={document.id}><button type="button" disabled={!onChange}
                aria-pressed={document.id === value.selectedDocumentId} onClick={() => change({ ...value, selectedDocumentId: document.id })}>
                <strong>{document.name}</strong><small>{document.sizeLabel ? uiStatus(t, document.sizeLabel) : t("宿主提供的文档")} · {persistence ? document.draft.text.trim() ? t("真实文件引用 · 已保存来源文本") : t("真实文件引用 · 未解析") : t("未在本组件上传")}</small>
              </button></li>)}
            </ul> : <Empty>{t("尚未选择文档。也可以切换到粘贴文本。")}</Empty>}
          </> : <label className={styles.textInput}>{t("贸易文档原文")}<textarea value={value.textDraft.text} maxLength={MAX_TEXT_LENGTH}
            rows={11} readOnly={!editable} placeholder={t("粘贴需要复核的贸易资料，不会自动生成识别结果")}
            onChange={event => editDraft(draft => ({ ...draft, text: event.currentTarget.value.slice(0, MAX_TEXT_LENGTH) }))} />
            <small>{t("{value1} / {value2} 字符 · 人工提供原文", { value1: value.textDraft.text.length.toLocaleString(), value2: MAX_TEXT_LENGTH.toLocaleString() })}</small></label>}
          {props.fileRejections?.length ? <ul className={styles.errors} role="alert">{props.fileRejections.map((item, index) =>
            <li key={index}>{item.name}：{item.reason}</li>)}</ul> : null}
          <label className={styles.typeInput}>{t("文档类型")}<select value={source?.draft.documentType ?? "other"} disabled={!editable || !source}
            onChange={event => { const type = documentTypes.find(item => item.value === event.currentTarget.value)?.value;
              if (type) editDraft(draft => ({ ...draft, documentType: type })); }}>
            {documentTypes.map(type => <option key={type.value} value={type.value}>{t(type.label)}</option>)}
          </select></label><p className={styles.help}>{props.sourceLocked && !source?.draft.text.trim() ? t("当前文件尚无来源文本。文字 PDF 可使用上方提取动作；其他文件请先核对原文件。") : t("类型由人工指定，不代表已识别文档内容。")}</p>
        </Card></div>}
        {(workflow || value.step === 2) && <div className={styles.stageRegion} hidden={value.step !== 2}>{workflow?.review}<details className={styles.trace} open={workflow ? undefined : true}><summary>{t("原文与人工字段（可编辑）")}</summary><Card title={t("已保存原文与人工字段")}>
          <div className={styles.modeSwitch} role="group" aria-label={t("识别结果查看方式")}>
            {([ ["fields", t("字段复核")], ["summary", t("文档摘要")], ["original", t("查看原文")] ] as const).map(([tab, label]) =>
              <button key={tab} type="button" className={styles.button} aria-pressed={value.resultTab === tab} disabled={!onChange}
                onClick={() => browse({ ...value, resultTab: tab })}>{t(label)}</button>)}
          </div>
          {value.resultTab === "fields" ? fields : value.resultTab === "original" ? original
            : results?.summary ? <><p className={styles.result}>{results.summary}</p><p className={styles.help}>{t("来源：{value1}", { value1: results.sourceLabel })}</p></>
              : <Empty>{props.recognitionAvailable ? t("本区显示当前人工文档版本。AI 摘要、原文引用和识别历史请查看本步骤的 AI 贸易文本识别区。") : t("暂无文档摘要。未调用识别或模型服务。")}</Empty>}
          {props.recognitionAvailable ? <p className={styles.help}>{t("保存原文后，可在本步骤的 AI 贸易文本识别区按当前权限操作。文本识别不会解析原文件。")}</p>
            : <Unavailable action="recognize" label={t("运行识别")} />}
        </Card></details>{workflow?.versions}</div>}
        {!workflow && value.step === 3 && <Card title={t("经营分析结果")}>
          {results?.businessAnalysis ? <><p className={styles.result}>{results.businessAnalysis}</p><p className={styles.help}>{t("来源：{value1}", { value1: results.sourceLabel })}</p></>
            : <Empty>{t("暂无经营分析。人工字段不会自动转为模型结论。")}</Empty>}
          <Unavailable action="analyze" label={t("生成经营分析")} />
        </Card>}
        {!workflow && value.step === 4 && <Card title={t("合规与物流风险")}>
          {results?.risks?.length ? <ul className={styles.risks}>{results.risks.map(risk => <li key={risk.id}>
            <div><strong>{risk.title}</strong><span className={styles.badge}>{risk.level}</span></div><p>{risk.detail}</p>
            <small>{t("来源：{value1}", { value1: risk.sourceLabel || t("未注明，请核实") })}</small></li>)}</ul>
            : <Empty>{t("暂无风险分析结果。未生成结论不代表没有风险。")}</Empty>}
          <Unavailable action="analyze" label={t("分析合规与物流风险")} />
        </Card>}
        {workflow && <div className={styles.stageRegion} hidden={value.step !== 3 && value.step !== 4}>{workflow.analysis}</div>}
        {workflow && <div className={styles.stageRegion} hidden={value.step !== 5}>{workflow.reports}</div>}
        {!workflow && value.step === 5 && <Card title={t("报告与处理记录")}>
          <p className={styles.result}>{t("当前资料：{value1}", { value1: source ? value.inputMode === "text" ? t("粘贴文本") : source.name : t("待选择") })}</p><p className={styles.help}>{t("人工字段")} {source?.draft.fields.filter(field => field.provenance === "manual").length ?? 0} {t("项 · {value1}", { value1: persistence ? t(savedLabel) : t("草稿未保存") })}</p>
          {persistence ? <><p className={styles.help}>{t("保存的是原文与人工复核内容，尚无 AI 分析报告。")}</p><button type="button"
            className={`${styles.button} ${styles.primary}`} disabled={!persistence.onSave} onClick={persistence.onSave}>{t("保存人工复核")}</button></>
            : <><Empty>{t("暂无已保存报告或处理编号。步骤切换与人工编辑不会创建系统记录。")}</Empty><Unavailable action="save" label={t("保存分析结果")} /></>}
          <Unavailable action="export" label={t("导出报告")} />
        </Card>}
      </div>
      <aside className={styles.aside} aria-label={t("资料来源与处理状态")}>
        <Card title={t("本次处理")}><dl className={styles.facts}>
          <div><dt>{t("资料名称")}</dt><dd>{source ? value.inputMode === "text" ? t("粘贴文本") : source.name : t("待选择")}</dd></div>
          <div><dt>{t("文档类型")}</dt><dd>{t(documentTypes.find(type => type.value === source?.draft.documentType)?.label ?? "待指定")}</dd></div>
          {!workflow && <div><dt>{t("识别与分析")}</dt><dd>{t("未在本组件执行")}</dd></div>}<div><dt>{t("保存状态")}</dt><dd>{persistence ? t(savedLabel) : t("未保存")}</dd></div>
        </dl>{workflow?.sourceStatus}{workflow?.sourceActions}</Card>
        <Card title={t("来源追溯")}><p className={styles.help}>{source ? t("{value1} · 宿主提供原文 / 人工粘贴", { value1: value.inputMode === "text" ? t("粘贴文本") : source.name }) : t("尚无资料来源")}</p>
          {source?.draft.text ? <p className={styles.excerpt}>{source.draft.text.slice(0, 220)}{source.draft.text.length > 220 ? "…" : ""}</p>
            : <Empty>{t("暂无原文摘录，文件未在本组件解析。")}</Empty>}
          <button type="button" className={styles.button} disabled={!onChange || !selected} onClick={() => {
            if (selected) browse({ ...value, step: 2, resultTab: "original" });
          }}>{t("查看原文")}</button>
        </Card>
        <div className={styles.notice}><strong>{t("人工复核提示")}</strong><p>{persistence ? t("请核对原文件、人工文本与字段。未保存更改仅在本页，刷新后请从文档列表重新读取已保存版本。") : t("请核对原文、字段内容与来源。人工更正仅保留在宿主草稿中，提交与报告需等待服务接入。")}</p></div>
      </aside>
    </div>
    <footer className={styles.footer}><button type="button" className={styles.button} disabled={!onChange || value.step === 1}
      onClick={() => { if (value.step > 1) navigate(selected ? (value.step - 1) as TradeStep : 1); }}>{t("上一步")}</button>
      <span>{t("第 {value1} / 5 步", { value1: value.step })}</span>{(!workflow || value.step !== 5 || persistence?.state === "dirty") && <button type="button" className={`${styles.button} ${styles.primary}`}
        disabled={workflow?.nextDisabled ?? (!onChange || !selected || value.step === 5)} title={t(workflow?.nextReason ?? (!selected ? "请先选择文档或粘贴文本" : "切换查看，不会执行识别或分析"))}
        onClick={() => { if (workflow?.onNext) workflow.onNext(); else if (value.step < 5 && selected) navigate((value.step + 1) as TradeStep); }}>{t(workflow?.nextLabel ?? "下一步")}</button>}</footer>
  </div>;
}
