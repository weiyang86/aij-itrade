import { AlignmentType, BorderStyle, Document, Footer, HeadingLevel, LevelFormat, Packer, PageNumber, Paragraph, Table, TableCell, TableRow, TextRun, WidthType } from "docx";
import type { TradeReportSnapshot } from "./types";
import { DOCUMENT_MAX_OUTPUT } from "../../../documents/document-renderer";

const font = { ascii: "Times New Roman", hAnsi: "Times New Roman", eastAsia: "Noto Sans CJK SC", cs: "Times New Roman" };
const kinds = { "business-background": "交易背景", "business-value": "商业价值", observation: "重要事实", "data-gap": "待确认问题", "logistics-check": "物流核对" };
function paragraph(text: string, heading?: typeof HeadingLevel.HEADING_1 | typeof HeadingLevel.HEADING_2, keepNext = false) {
  return new Paragraph({ keepNext: !!heading || keepNext, ...(heading ? { heading } : {}), children: [new TextRun({ text, font })] });
}
function fieldTable(fields: { label: string; value: string }[]) {
  return new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, columnWidths: [2200, 7160],
    borders: Object.fromEntries(["top", "bottom", "left", "right", "insideHorizontal", "insideVertical"].map(side => [side, { style: BorderStyle.SINGLE, color: "D9D9D9", size: 4 }])),
    rows: [{ label: "关键字段", value: "文档内容" }, ...fields].map((field, index) => new TableRow({ tableHeader: index === 0, cantSplit: true,
      children: [field.label, field.value].map((text, column) => new TableCell({ width: { size: column === 0 ? 2200 : 7160, type: WidthType.DXA },
        margins: { top: 100, bottom: 100, left: 140, right: 140 }, shading: { fill: index === 0 ? "EDEFF2" : "FFFFFF" },
        children: [new Paragraph({ children: [new TextRun({ text, font, bold: index === 0 })] })] })) })) });
}
function coverMetadata(snapshot: TradeReportSnapshot) {
  const rows = [["企业", snapshot.enterprise.name], ["来源文件", snapshot.source.filename ?? (snapshot.source.sourceMode === "file" ? "历史原文件" : "粘贴文本")],
    ["报告日期", snapshot.createdAt.slice(0, 10)], ["来源版本", String(snapshot.source.sourceRevision)]];
  return new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, columnWidths: [1800, 7560],
    borders: Object.fromEntries(["top", "bottom", "left", "right", "insideHorizontal", "insideVertical"].map(side => [side, { style: BorderStyle.NONE, color: "FFFFFF", size: 0 }])),
    rows: rows.map(([label, value]) => new TableRow({ cantSplit: true, children: [label, value].map((text, index) => new TableCell({
      width: { size: index === 0 ? 1800 : 7560, type: WidthType.DXA }, margins: { top: 80, bottom: 80, left: 0, right: 160 },
      children: [new Paragraph({ spacing: { after: 60 }, children: [new TextRun({ text, font, size: 23, color: index === 0 ? "64748B" : "20344F", bold: index !== 0 })] })] })) })) });
}
export async function renderTradeReportWord(snapshot: TradeReportSnapshot): Promise<Buffer> {
  const analysis = snapshot.formatVersion === 3 ? snapshot.analysis : null;
  const recognition = snapshot.recognition;
  const fields = snapshot.source.draft.fields;
  const summary = recognition?.appliesToSelectedRevision ? recognition.review.summary || recognition.suggestion.summary : analysis?.review.summary;
  const content: (Paragraph | Table)[] = [new Paragraph({ pageBreakBefore: true, heading: HeadingLevel.HEADING_1, keepNext: true,
    children: [new TextRun({ text: "文档摘要与关键字段", font })] }),
    paragraph(summary || "此历史快照没有保存文档摘要。请结合已保存原文核对。")];
  if (fields.length) content.push(fieldTable(fields));
  else content.push(paragraph("此快照没有保存关键字段。"));
  if (analysis) {
    content.push(paragraph("交易背景与商业价值", HeadingLevel.HEADING_1));
    const business = analysis.review.items.filter(item => item.kind === "business-background" || item.kind === "business-value");
    if (!business.length) content.push(paragraph("旧版分析没有单独保存交易背景与商业价值，以下保留原分析摘要。"), paragraph(analysis.review.summary));
    for (const item of business) {
      const source = analysis.suggestion.items.find(original => original.id === item.id)!;
      content.push(paragraph(`${kinds[item.kind]}：${item.title}`, HeadingLevel.HEADING_2), paragraph(item.detail, undefined, true),
        paragraph(`原文依据：${source.quote}`, undefined, true), paragraph(`来源版本 ${snapshot.source.sourceRevision}，原文位置 ${source.start}–${source.end}，第 ${source.occurrence} 处`));
    }
    content.push(paragraph("合规与物流核对", HeadingLevel.HEADING_1));
    for (const item of analysis.review.items.filter(item => item.kind !== "business-background" && item.kind !== "business-value")) {
      const source = analysis.suggestion.items.find(original => original.id === item.id)!;
      content.push(paragraph(`${kinds[item.kind]}：${item.title}`, HeadingLevel.HEADING_2), paragraph(item.detail, undefined, true),
        paragraph(`原文依据：${source.quote}`, undefined, true), paragraph(`来源版本 ${snapshot.source.sourceRevision}，原文位置 ${source.start}–${source.end}，第 ${source.occurrence} 处`));
    }
    content.push(paragraph("后续行动", HeadingLevel.HEADING_1));
    const actions = analysis.review.items.filter(item => item.kind === "data-gap" || item.kind === "logistics-check");
    if (!actions.length) content.push(paragraph("本快照没有单列待办。请结合原文与业务情况核实，不能据此认定没有风险。"));
    actions.forEach(item => content.push(new Paragraph({ numbering: { reference: "trade-actions", level: 0 },
      children: [new TextRun({ text: `${item.title}。具体需核实的信息和建议动作见上文对应条目。`, font })] })));
  } else content.push(paragraph("经营与风险分析", HeadingLevel.HEADING_1), paragraph("此历史快照没有保存经营与风险分析。Word 仅呈现已有内容。"));
  if (recognition) {
    content.push(paragraph("识别来源引用", HeadingLevel.HEADING_1));
    recognition.suggestion.fields.forEach(field => content.push(paragraph(`${field.label}：${field.quote}（原文位置 ${field.start}–${field.end}，第 ${field.occurrence} 处）`)));
  }
  content.push(paragraph("来源与使用说明", HeadingLevel.HEADING_1),
    paragraph(`来源文件：${snapshot.source.filename ?? (snapshot.source.sourceMode === "file" ? "历史快照未保存文件名" : "粘贴文本")}`),
    paragraph(`来源记录：${snapshot.source.recordId}，不可变版本 ${snapshot.source.sourceRevision}`),
    paragraph(`源版本保存时间：${snapshot.source.versionCreatedAt}`),
    paragraph(`报告保存时间：${snapshot.createdAt}`),
    paragraph("本报告包含 AI 草稿与用户选择保存的内容。保存不表示事实已核实，也不构成法律、合规或风险结论。请依据原文补充资料并核实建议。"));
  const bytes = await Packer.toBuffer(new Document({ title: snapshot.title, creator: "AI-iTrade", description: "已保存 JSON 报告快照的 Word 表示",
    numbering: { config: [{ reference: "trade-actions", levels: [{ level: 0, format: LevelFormat.DECIMAL, text: "%1.", alignment: AlignmentType.START,
      style: { paragraph: { indent: { left: 360, hanging: 260 } }, run: { font } } }] }] },
    styles: { default: { document: { run: { font, size: 24, color: "111111" }, paragraph: { spacing: { line: 264, after: 120 } } } },
      paragraphStyles: [{ id: "Heading1", name: "Heading 1", basedOn: "Normal", next: "Normal", quickFormat: true,
        run: { font, size: 30, bold: true, color: "111111" }, paragraph: { keepNext: true, spacing: { before: 240, after: 120 } } },
      { id: "Heading2", name: "Heading 2", basedOn: "Normal", next: "Normal", quickFormat: true,
        run: { font, size: 26, bold: true, color: "111111" }, paragraph: { keepNext: true, spacing: { before: 160, after: 100 } } }] },
    sections: [{ properties: { page: { size: { width: 12240, height: 15840 }, margin: { top: 1440, bottom: 1440, left: 1440, right: 1440 } } },
      footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER,
        children: [new TextRun({ children: [PageNumber.CURRENT], font, size: 20 })] })] }) },
      children: [new Paragraph({ spacing: { before: 1000, after: 360 }, children: [new TextRun({ text: "AI-iTrade", font, size: 24, bold: true, color: "173F68" })] }),
        new Paragraph({ spacing: { after: 320, line: 264 }, children: [new TextRun({ text: "贸易文档", font, size: 56, bold: true, color: "173F68" }),
          new TextRun({ text: "经营与风险分析报告", break: 1, font, size: 56, bold: true, color: "173F68" })] }),
        new Paragraph({ border: { bottom: { style: BorderStyle.SINGLE, color: "377BAE", size: 18, space: 20 } }, spacing: { after: 700 },
          children: [new TextRun({ text: "交易背景 · 商业价值 · 合规与物流核对", font, size: 24, color: "52667D" })] }),
        coverMetadata(snapshot),
        new Paragraph({ spacing: { before: 360 }, children: [new TextRun({ text: "AI 分析草稿，待核实。用户保存不表示事实已验证。", font, size: 22, color: "64748B" })] }), ...content] }] }));
  if (bytes.length > DOCUMENT_MAX_OUTPUT) throw new Error("TRADE_REPORT_WORD_TOO_LARGE");
  return bytes;
}
