import assert from "node:assert/strict";
import test from "node:test";
import { exactAnalysisQuote } from "./analysis-quote";
import { parseAnalysisOutput, savedSuggestion } from "./analysis-output";

test("PDF Han layout gaps map back to the exact immutable UTF-16 source substring", () => {
  const source = "😀 原\n \t文项\r\n目。trade\nvalue。";
  const result = exactAnalysisQuote(source, "原文项目", 1);
  assert.ok(result); assert.equal(result.start, 3); assert.equal(source.slice(result.start, result.end), result.quote);
  assert.equal(result.quote, "原\n \t文项\r\n目"); assert.equal(result.occurrence, 1);
  assert.equal(exactAnalysisQuote(source, "trade value", 1)?.quote, "trade\nvalue");
  assert.equal(exactAnalysisQuote("𠀀\n𠀁", "𠀀𠀁", 1)?.quote, "𠀀\n𠀁");
});
test("only whitespace changes are allowed; ASCII word/number boundaries, punctuation and evidence remain strict", () => {
  for (const [source, quote] of [["not able", "notable"], ["USD 1 000", "USD 1000"], ["AB", "A B"],
    ["合同，金额100", "合同金额100"], ["合同金额100", "合同金额1000"], ["原文项目", "原文方案"], ["甲乙", " "]]) {
    assert.equal(exactAnalysisQuote(source, quote, 1), null, JSON.stringify({ source, quote }));
  }
});
test("ambiguous layout matches and invalid occurrences are refused; exact overlapping occurrences stay compatible", () => {
  const source = "合\n同。合 同。";
  assert.equal(exactAnalysisQuote(source, "合同", 1), null);
  assert.equal(exactAnalysisQuote("合\n同", "合同", 2), null);
  assert.equal(exactAnalysisQuote("甲甲甲", "甲甲", 2)?.start, 1);
  assert.equal(exactAnalysisQuote("甲" + " ".repeat(600) + "乙", "甲乙", 1), null);
});
test("stored suggestions must already contain the exact mapped quote; read cannot silently repair forged persisted evidence", () => {
  const source = "😀 原\n文项\n目。";
  const raw = JSON.stringify({ documentType: "contract", summary: "合成分析", items: [
    { id: "fact", kind: "observation", title: "资料事实", detail: "仅核对原文", quote: "原文项目", occurrence: 1 },
  ] });
  const result = parseAnalysisOutput(raw, source, "contract");
  assert.deepEqual(savedSuggestion(result, source, "contract"), result);
  assert.throws(() => savedSuggestion({ ...result, items: [{ ...result.items[0], quote: "原文项目" }] }, source, "contract"));
});
