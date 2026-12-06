"use client";
import type { SavedTradeDocument, TradeFileDescriptor } from "./documents-types";

import { useBusinessText } from "../business-locale/context";
import { messages } from "./messages";
import type { RecognitionDetail, RecognitionSuggestion } from "./recognition-types";
import { displayFileName } from "../file-display-name";
import styles from "./trade-workbench.module.css";
import recognitionStyles from "./recognition-panel.module.css";

export const recognitionTypeLabels = { contract: "合同", invoice: "发票", "packing-list": "单据 / 装箱单", customs: "报关资料", other: "其他文档" };
const formats: Record<string, string> = { "application/pdf": "PDF", "text/plain": "纯文本",
  "application/msword": "Word", "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "Word（DOCX）" };
function SavedTime({ value }: { value: string }) {
  const t = useBusinessText(messages);
  const label = new Intl.DateTimeFormat("zh-CN", { timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).format(new Date(value));
  return <time dateTime={value}>{t("{value1}（北京时间）", { value1: label })}</time>;
}

export function RecognitionResult({ suggestion, sourceLabel }: { suggestion: RecognitionSuggestion; sourceLabel?: string }) {
  const t = useBusinessText(messages);
  return <div className={recognitionStyles.result}>
    <div><h3>{t("内容梗概")}</h3><p className={styles.help}>{t("AI 识别摘要 · {value1}{value2} · 待人工核对", { value1: t(typeLabel(suggestion.documentType)), value2: sourceLabel ? ` · ${sourceLabel}` : "" })}</p></div>
    <p className={recognitionStyles.summary}>{suggestion.summary || t("此识别结果未提供内容梗概。")}</p>
    <h3>{t("提取的关键字段")}</h3><dl className={recognitionStyles.facts}>{suggestion.fields.map(field => <div key={field.id}>
      <dt>{field.label}</dt><dd>{field.value}
        <details className={recognitionStyles.evidence}><summary>{t("查看原文依据")}</summary><blockquote>{field.quote}</blockquote>
          <small>{t("原文 UTF-16 [{value1}, {value2}) · 第 {value3} 处", { value1: field.start, value2: field.end, value3: field.occurrence })}</small></details>
      </dd></div>)}</dl>
  </div>;
}
function typeLabel(value: keyof typeof recognitionTypeLabels) {
  return value === "other" ? "其他文档（尚未细分）" : recognitionTypeLabels[value];
}

/** Presents existing, authorized records only. It never infers a type or generates a summary. */
export function TradeDocumentIntroduction({ document, file = document?.file, detail, sourceDirty = false, conflict = false }: {
  document?: SavedTradeDocument | null; file?: TradeFileDescriptor | null; detail?: RecognitionDetail | null;
  sourceDirty?: boolean; conflict?: boolean;
}) {
  const t = useBusinessText(messages);
  const row = detail?.recognition;
  const suggestion = row?.status === "succeeded" ? detail?.suggestion : null;
  const current = !!row && row.sourceIsCurrent && row.sourceRevision === document?.revision && !conflict;
  const sourceLabel = row ? `源版本 ${row.sourceRevision} · ${current ? "与当前已保存资料一致" : `历史结果，当前资料版本 ${document?.revision ?? "未读取"}`}` : "";
  const text = document?.draft.text ?? "";
  const characters = Array.from(text), preview = characters.slice(0, 600).join("");
  return <div className={recognitionStyles.overview}>
    <section className={recognitionStyles.introduction} aria-label={t("文件简介")}>
      <p className={recognitionStyles.eyebrow}>{t("文件简介{value1}", { value1: document ? t(" · 已保存版本 {part1}", { part1: document.revision }) : t(" · 尚未关联保存") })}</p>
      <h3 className={recognitionStyles.fileName}>{file ? displayFileName(file.originalName) : document?.sourceMode === "text" ? t("人工粘贴的贸易文本") : t("待保存贸易资料")}</h3>
      {document?.synthetic && <p className={styles.help}>{t("合成资料 · 仅供验证")}</p>}
      <dl className={recognitionStyles.metadata}>
        <div><dt>{t("文件格式")}</dt><dd>{file ? formats[file.mimeType] ?? (file.mimeType || t("格式未提供")) : document?.sourceMode === "text" ? t("文本") : t("格式未提供")}</dd></div>
        <div><dt>{t("资料首次保存时间")}</dt><dd>{document ? <SavedTime value={document.createdAt} /> : t("尚未保存，无资料保存时间")}</dd></div>
        <div><dt>{t("已保存资料分类")}</dt><dd>{document ? t(typeLabel(document.draft.documentType)) : t("尚未保存分类")}<small>{t("资料分类不代表 AI 已识别内容")}</small></dd></div>
        {suggestion && <div><dt>{t("AI 识别分类")}</dt><dd>{t(typeLabel(suggestion.documentType))}<small>{t("{value1} · 待人工核对", { value1: sourceLabel })}</small></dd></div>}
        {detail?.review && row?.reviewedRevision && <div><dt>{t("已保存人工复核分类")}</dt><dd>{t(typeLabel(detail.review.documentType))}<small>{t("人工复核版本 {value1}{value2}", { value1: row.reviewedRevision, value2: row.reviewedRevision !== document?.revision ? t(" · 当前资料版本 {part1}", { part1: document?.revision ?? "未读取" }) : t(" · 当前已保存版本") })}</small></dd></div>}
      </dl>
      {sourceDirty && <p className={styles.help}>{t("当前草稿尚未保存；简介和下方内容对应已保存资料。")}</p>}
    </section>
    {suggestion ? <>
      {!current && <p className={recognitionStyles.sourceWarning} role="status">{t("历史识别 · 源版本 {value1}。当前资料版本 {value2}{value3}；下方梗概和字段不能视为当前资料的识别结论。", { value1: row!.sourceRevision, value2: document?.revision ?? t("未读取"), value3: conflict ? t("，存在版本冲突") : "" })}</p>}
      <RecognitionResult suggestion={suggestion} sourceLabel={sourceLabel} />
    </> : <section className={recognitionStyles.preview} aria-label={t("原文预览，尚未 AI 概括")}>
      <h3>{t("原文预览 · 尚未 AI 概括")}</h3>
      <p className={styles.help}>{t("尚未读取到成功的 AI 识别摘要；以下仅展示{value1}原文，不是 AI 生成的内容梗概。", { value1: document ? t("已保存版本 {part1} 的", { part1: document.revision }) : "" })}</p>
      {text.trim() ? <><pre tabIndex={0} className={recognitionStyles.original} aria-label={t("已保存原文预览")}>{preview}{characters.length > 600 ? "…" : ""}</pre>
        {characters.length > 600 && <p className={styles.help}>{t("仅预览前 600 个字符；完整内容可在下方“原文与人工字段”中查看。")}</p>}</>
        : <p className={styles.empty}>{document ? t("当前已保存资料尚无原文文本。文字 PDF 请先提取并保存原文；扫描件需提供可核对文字。") : t("文件信息已取得，资料尚未关联保存；保存原文后可查看预览。")}</p>}
    </section>}
  </div>;
}
