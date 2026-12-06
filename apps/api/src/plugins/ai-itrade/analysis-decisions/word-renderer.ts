// Business-only adaptation of trade-reports/word-renderer.ts at afcacf9; the saved question owner supplies all content.
import { AlignmentType, BorderStyle, Document, Footer, Header, HeadingLevel, Packer, PageNumber, Paragraph, Table, TableCell, TableRow, TextRun, WidthType } from "docx";
import { DOCUMENT_MAX_OUTPUT } from "../../../documents/document-renderer";
import { decisionAnswer, decisionSnapshot } from "../business-questions/question-validation";
import type { DecisionDetail } from "../business-questions/decision-types";

export const DECISION_WORD_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const font = { ascii: "Times New Roman", hAnsi: "Times New Roman", eastAsia: "Noto Sans CJK SC", cs: "Times New Roman" };
function paragraph(text: string, heading = false) {
  return new Paragraph({ ...(heading ? { heading: HeadingLevel.HEADING_1, keepNext: true } : {}),
    children: [new TextRun({ text, font })] });
}
function table(rows: string[][], widths: number[]) {
  return new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, columnWidths: widths,
    borders: Object.fromEntries(["top", "bottom", "left", "right", "insideHorizontal", "insideVertical"].map(side => [side, { style: BorderStyle.SINGLE, color: "D9D9D9", size: 4 }])),
    rows: rows.map((row, index) => new TableRow({ tableHeader: index === 0, cantSplit: true,
      children: row.map((text, column) => new TableCell({ width: { size: widths[column], type: WidthType.DXA },
        margins: { top: 100, bottom: 100, left: 140, right: 140 }, shading: { fill: index === 0 ? "EDEFF2" : "FFFFFF" },
        children: [new Paragraph({ children: [new TextRun({ text, font, bold: index === 0 })] })] })) })) });
}
/** Only immutable, already-authorized saved snapshots. Rendering creates neither model calls nor another report record. */
export async function renderDecisionWord(detail: DecisionDetail): Promise<Buffer> {
  const { question } = detail;
  if (!["succeeded", "empty"].includes(question.status)) throw new Error("DECISION_REPORT_NOT_READY");
  const snapshot = decisionSnapshot(detail.snapshot, question.questionId, question.enterpriseId);
  const answer = detail.answer === null ? null : decisionAnswer(detail.answer, snapshot);
  if ((question.status === "succeeded") !== (answer !== null)
    || (question.status === "empty" && (snapshot.metrics.some(m => m.value !== 0) || question.runId !== null || question.traceId !== null))) throw new Error("DECISION_REPORT_INVALID");
  const label = (id: string) => snapshot.metrics.find(m => m.id === id)!.label;
  const scope = snapshot.recordVisibility === "enterprise" ? "当前企业内当前账号获准的企业范围记录" : "当前企业内当前账号本人或获分派的记录";
  const formatTime = (iso: string) => new Intl.DateTimeFormat("zh-CN", { timeZone: snapshot.timeZone, dateStyle: "medium", timeStyle: "medium", hour12: false }).format(new Date(iso));
  const content: (Paragraph | Table)[] = [new Paragraph({ pageBreakBefore: true, heading: HeadingLevel.HEADING_1, keepNext: true,
    children: [new TextRun({ text: "报告摘要", font })] }),
    paragraph(answer?.summary ?? "此保存周期内，已安装且当前授权范围的各项统计均为空。未调用 AI，未生成分析或行动建议。"),
    paragraph("准确指标", true), table([["统计指标", "保存值"], ...snapshot.metrics.map(m => [m.label, String(m.value)])], [7160, 2200]),
    paragraph("重点发现", true)];
  if (answer) for (const item of answer.observations) content.push(paragraph(`${label(item.metricId)}（${item.value}）：${item.text}`));
  else content.push(paragraph("空数据报告仅呈现已保存统计，暂无 AI 重点发现。"));
  content.push(paragraph("优先行动建议", true));
  if (answer?.nextChecks.length) answer.nextChecks.forEach((item, i) => content.push(paragraph(`${i + 1}. ${label(item.metricId)}：${item.text}`)));
  else content.push(paragraph("此报告未保存行动建议。可先核实授权范围与业务记录是否完整。"));
  content.push(paragraph("统计口径与覆盖范围", true), paragraph(scope),
    paragraph(`数据类别：${snapshot.synthetic ? "合成测试记录" : "真实业务记录"}；时区：${snapshot.timeZone}；窗口左闭右开。`),
    paragraph(`从 ${formatTime(snapshot.from)} 至 ${formatTime(snapshot.to)}，截止时间与快照保持一致。`),
    paragraph("各指标按各自实体计数，不加总为经营总量；异实体数量不能作为转化漏斗、收入、成交、增长或风险结论。建议需要人工核实。"));
  for (const metric of snapshot.metrics) content.push(paragraph(`${metric.label}：${metric.definition}`),
    paragraph(`时间字段：${metric.timeField}；去重键：${metric.dedupKey}`));
  content.push(paragraph("已保存来源", true), paragraph(`授权来源父记录共 ${snapshot.sourceRecordIds.length} 条；以下为保存时选取的有界来源示例，并非全部业务明细。`));
  for (const source of snapshot.sources) content.push(paragraph(`${label(source.metricId)}：${source.title}`),
    paragraph(`记录 ${source.recordId}；实体 ${source.id}；时间 ${formatTime(source.createdAt)}${"status" in source ? `；保存状态 ${source.status}；活动 ${source.campaignId}；发布 ${source.publicationId ?? "无（手工录入）"}` : ""}`));
  if (!snapshot.sources.length) content.push(paragraph("当前保存快照没有来源示例。"));
  content.push(paragraph(`报告标识：${question.id}；保存时间：${formatTime(question.createdAt)}`),
    paragraph("本文件与选定的已保存报告同源，不包含下载时重新计算的事实。下载前已重新核验当前权限和全部保存来源父记录。"));
  const bytes = await Packer.toBuffer(new Document({ title: "业务综合分析报告", creator: "AI-iTrade", description: "已保存授权业务快照的 Word 表示",
    styles: { default: { document: { run: { font, size: 24, color: "111111" }, paragraph: { spacing: { line: 264, after: 120 } } } },
      paragraphStyles: [{ id: "Heading1", name: "Heading 1", basedOn: "Normal", next: "Normal", quickFormat: true,
        run: { font, size: 30, bold: true, color: "173F68" }, paragraph: { keepNext: true, spacing: { before: 240, after: 120 } } }] },
    sections: [{ properties: { page: { size: { width: 12240, height: 15840 }, margin: { top: 1440, bottom: 1440, left: 1440, right: 1440 } } },
      headers: { default: new Header({ children: [paragraph("AI-iTrade · 业务综合分析报告")] }) },
      footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER,
        children: [new TextRun({ text: "第 ", font, size: 20 }), new TextRun({ children: [PageNumber.CURRENT], font, size: 20 }), new TextRun({ text: " 页", font, size: 20 })] })] }) },
      children: [new Paragraph({ spacing: { before: 1000, after: 360 }, children: [new TextRun({ text: "AI-iTrade", font, size: 24, bold: true, color: "173F68" })] }),
        new Paragraph({ spacing: { after: 600 }, children: [new TextRun({ text: "业务综合分析报告", font, size: 52, bold: true, color: "173F68" })] }),
        paragraph(`企业标识：${snapshot.enterpriseId}`), paragraph(`分析周期：近 ${snapshot.days} 天`),
        paragraph(`统计截止：${formatTime(snapshot.asOf)}（${snapshot.timeZone}）`), paragraph(scope),
        paragraph(snapshot.synthetic ? "合成测试报告" : "真实业务报告"),
        paragraph(answer ? "AI 分析建议，待人工核实。" : "空数据报告，未调用 AI。"), ...content] }] }));
  if (bytes.length > DOCUMENT_MAX_OUTPUT) throw new Error("DECISION_WORD_TOO_LARGE");
  return bytes;
}
