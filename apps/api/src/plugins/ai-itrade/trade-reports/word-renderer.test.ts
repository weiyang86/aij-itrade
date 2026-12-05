import assert from "node:assert/strict";
import test from "node:test";
import { unzipSync, strFromU8 } from "fflate";
import { renderTradeReportWord } from "./word-renderer";
import { syntheticWordSnapshot } from "./word-sample";
import { buildAnalysisReportSnapshot } from "./analysis-snapshot";

test("Word represents the exact immutable snapshot with cover, native headings/table, citations and draft status", async () => {
  const snapshot = syntheticWordSnapshot(), before = JSON.stringify(snapshot);
  const bytes = await renderTradeReportWord(snapshot);
  assert.equal(bytes.subarray(0, 2).toString(), "PK"); assert.ok(bytes.length < 5 * 1024 * 1024);
  const archive = unzipSync(bytes), xml = strFromU8(archive["word/document.xml"]);
  for (const value of [snapshot.enterprise.name, snapshot.source.filename!, "2026-12-05", "交易背景与商业价值", "合规与物流核对", "后续行动", "USD 12000", "AI 分析草稿，待核实", ...snapshot.analysis.suggestion.items.map(item => item.quote)]) assert.ok(xml.includes(value), value);
  assert.match(xml, /w:pageBreakBefore/); assert.match(xml, /w:tbl/); assert.match(xml, /Heading1/);
  assert.doesNotMatch(xml, /已验证合规|base64/);
  assert.ok(xml.includes("保存不表示事实已核实"));
  assert.equal(JSON.stringify(snapshot), before);
  const relationships = strFromU8(archive["word/_rels/document.xml.rels"]);
  assert.doesNotMatch(relationships, /TargetMode="External"/);
});
test("v2 canonical projection rejects forged quotes, missing business sections and legacy reclassification", () => {
  const snapshot = syntheticWordSnapshot(), projection = structuredClone(snapshot.analysis);
  projection.suggestion.items[0].quote = "fabricated";
  assert.throws(() => buildAnalysisReportSnapshot(snapshot, projection));
  const missing = structuredClone(snapshot.analysis); missing.suggestion.items[0].kind = "observation";
  assert.throws(() => buildAnalysisReportSnapshot(snapshot, missing));
  const legacy = structuredClone(snapshot.analysis); legacy.promptVersion = "itrade-trade-analysis/v1";
  assert.throws(() => buildAnalysisReportSnapshot(snapshot, legacy));
});
