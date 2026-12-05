import { writeFile } from "node:fs/promises";
import { buildAnalysisReportSnapshot } from "./analysis-snapshot";
import { parseAnalysisOutput } from "../trade-analysis/analysis-output";
import { renderTradeReportWord } from "./word-renderer";

export function syntheticWordSnapshot() {
  const text = "合成贸易资料：示例买方向示例卖方采购 100 台设备，金额 USD 12000。双方计划采用海运，交付日期待双方确认。此资料仅供软件测试，不代表真实交易。";
  const items = [
    { id: "background", kind: "business-background", title: "设备采购交易", detail: "原文记载示例买方向示例卖方采购 100 台设备，金额 USD 12000。买卖双方完整主体信息仍需根据原件核实。", quote: "示例买方向示例卖方采购 100 台设备，金额 USD 12000", occurrence: 1 },
    { id: "value", kind: "business-value", title: "采购规模与商业安排", detail: "采购数量与金额可以作为后续核对采购安排的基础。原文没有成本、利润或市场需求依据，不能判断盈利能力；建议补充采购用途与费用构成。", quote: "100 台设备，金额 USD 12000", occurrence: 1 },
    { id: "shipping", kind: "logistics-check", title: "确认交付日期与海运安排", detail: "信息不足，需核实。原文仅列明拟采用海运，交付日期待确认。建议向双方确认约定交期、装运港、目的港及运输文件要求，并保留书面答复。", quote: "双方计划采用海运，交付日期待双方确认", occurrence: 1 },
    { id: "gap", kind: "data-gap", title: "补充商品与证明资料", detail: "信息不足，需核实。原文只写设备数量与总金额，没有规格、产地或证明文件。建议向业务负责人索取商品明细及已有文件，再核对是否需要进一步专业意见。", quote: "采购 100 台设备", occurrence: 1 }
  ];
  const suggestion = parseAnalysisOutput(JSON.stringify({ documentType: "other", summary: "本资料描述一项设备采购及待确认的海运交付安排。以下内容仅以已保存原文为依据，商业判断与运输要求仍需补充信息核实。", items }), text, "other", "itrade-trade-analysis/v2");
  return buildAnalysisReportSnapshot({ format: "json", enterprise: { id: "synthetic-enterprise", name: "合成示例企业（非客户资料）", synthetic: true },
    source: { recordId: "synthetic-record", sourceRevision: 2, sourceMode: "file", filename: "合成贸易说明.pdf", versionActorMemberId: "synthetic-member",
      versionCreatedAt: "2026-12-05T00:00:00.000Z", step: 5, draft: { documentType: "other", text,
        fields: [{ id: "amount", label: "交易金额", value: "USD 12000", provenance: "manual" }, { id: "quantity", label: "采购数量", value: "100 台设备", provenance: "manual" }] },
      originalFile: { recordId: "synthetic-record", access: "original-document-file-endpoint", status: "requires-original-file-authorization" } },
    createdBy: "synthetic-member", createdAt: "2026-12-05T01:00:00.000Z" },
  { id: "synthetic-analysis", sourceRevision: 2, runId: "synthetic-run", traceId: "synthetic-trace", promptVersion: "itrade-trade-analysis/v2", suggestion,
    review: { revision: 1, summary: suggestion.summary, items: suggestion.items.map(({ id, kind, title, detail }) => ({ id, kind, title, detail })),
      confirmedBy: "synthetic-member", confirmedAt: "2026-12-05T01:00:00.000Z" } });
}
if (require.main === module) {
  const destination = process.argv[2];
  if (!destination?.endsWith(".docx")) throw new Error("Supply a synthetic DOCX output path");
  void renderTradeReportWord(syntheticWordSnapshot()).then(bytes => writeFile(destination, bytes));
}
