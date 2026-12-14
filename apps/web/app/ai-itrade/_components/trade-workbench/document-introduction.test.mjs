import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
require("ts-node").register({ project: fileURLToPath(new URL("./tsconfig.json", import.meta.url)), transpileOnly: true,
  compilerOptions: { module: "commonjs", moduleResolution: "node", jsx: "react-jsx" } });
require.extensions[".css"] = module => { module.exports = new Proxy({}, { get: (_target, name) => String(name) }); };
const React = require("react"), { renderToStaticMarkup } = require("react-dom/server");
const { TradeDocumentIntroduction } = require("./document-introduction.tsx");
const { TradeDocumentsView } = require("./trade-documents-panel.tsx");
const { TradeDocumentsSession } = require("./documents-model.ts");
const file = { id: "synthetic-file", originalName: "合成合同发票.pdf", mimeType: "application/pdf", size: 100, status: "active" };
const saved = (patch = {}) => ({ id: "synthetic-record", enterpriseId: "synthetic-enterprise", ownerMemberId: "synthetic-member", revision: 3,
  sourceMode: "file", file, draft: { documentType: "other", text: "合成原文：这是客户提供的文字，不是模型摘要。", fields: [] }, step: 2,
  createdAt: "2026-12-01T01:02:03.000Z", updatedAt: "2026-12-05T04:05:06.000Z", synthetic: true, ...patch });
const detail = (patch = {}) => ({ recognition: { id: "synthetic-recognition", sourceRevision: 3, sourceIsCurrent: true,
  status: "succeeded", reviewedRevision: null, ...patch }, review: null,
  suggestion: { documentType: "invoice", summary: "合成 AI 摘要。\n" + "完整摘要内容".repeat(190) + "摘要结束标记", fields: [
    { id: "amount", label: "金额", value: "合成 100 美元", quote: "合成原文", occurrence: 1, start: 0, end: 4 }] } });
const html = props => renderToStaticMarkup(React.createElement(TradeDocumentIntroduction, { document: saved(), ...props }));

test("synthetic PDF introduction shows stored facts without inferring a type from its filename or text", () => {
  const rendered = html();
  for (const text of ["合成合同发票.pdf", "PDF", "资料首次保存时间", "2026/12/01 09:02:03", "北京时间", "已保存资料分类", "其他文档（尚未细分）", "原文预览 · 尚未 AI 概括", "不是 AI 生成的内容梗概", "合成原文"]) assert.ok(rendered.includes(text), text);
  assert.doesNotMatch(rendered, /合成资料 · 仅供验证/);
  assert.match(rendered, /dateTime="2026-12-01T01:02:03.000Z"/);
  assert.doesNotMatch(rendered, /上传时间|AI 识别分类|提取的关键字段|2026\/12\/05/);
});

test("only a successful saved suggestion supplies complete synopsis before key fields", () => {
  const value = detail(), rendered = html({ detail: value });
  assert.ok(rendered.includes(value.suggestion.summary));
  assert.ok(rendered.indexOf("合成合同发票.pdf") < rendered.indexOf("内容梗概"));
  assert.ok(rendered.indexOf("摘要结束标记") < rendered.indexOf("提取的关键字段"));
  assert.ok(rendered.includes("AI 识别分类")); assert.ok(rendered.includes("与当前已保存资料一致"));
  assert.doesNotMatch(rendered, /尚未 AI 概括|历史识别/);
  for (const status of [null, "queued", "running", "failed", "unknown"]) {
    const pending = html({ detail: detail({ status }) });
    assert.match(pending, /原文预览 · 尚未 AI 概括/); assert.doesNotMatch(pending, /摘要结束标记|AI 识别分类|提取的关键字段/);
  }
});

test("historical or conflicting source is labelled before the synopsis and retains its exact source version", () => {
  for (const patch of [{ sourceRevision: 1, sourceIsCurrent: false }, { sourceRevision: 1 }, { sourceIsCurrent: false }]) {
    const rendered = html({ detail: detail(patch) });
    assert.ok(rendered.indexOf("历史识别") < rendered.indexOf("内容梗概"));
    assert.ok(rendered.includes(`源版本 ${patch.sourceRevision ?? 3}`)); assert.match(rendered, /当前资料版本 3/);
    assert.doesNotMatch(rendered, /与当前已保存资料一致/);
  }
  assert.match(html({ detail: detail(), conflict: true }), /存在版本冲突/);
  const reviewed = { ...detail({ sourceRevision: 2, sourceIsCurrent: false, reviewedRevision: 3 }), review: { documentType: "contract", summary: "人工内容", fields: [] } };
  const rendered = html({ detail: reviewed, sourceDirty: true });
  assert.match(rendered, /已保存人工复核分类/); assert.match(rendered, /人工复核版本 3 · 当前已保存版本/);
  assert.match(rendered, /当前草稿尚未保存/); assert.match(rendered, /历史识别 · 源版本 2/);
});

test("pending association has no invented save time; empty saved PDF and pasted text retain honest descriptions", () => {
  const pending = html({ document: null, file });
  assert.match(pending, /尚未关联保存/); assert.match(pending, /尚未保存，无资料保存时间/); assert.doesNotMatch(pending, /<time|上传时间/);
  assert.match(html({ document: saved({ draft: { ...saved().draft, text: "" } }) }), /当前已保存资料尚无原文文本/);
  const text = html({ document: saved({ sourceMode: "text", file: null }) });
  assert.match(text, /人工粘贴的贸易文本/); assert.doesNotMatch(text, /合成合同发票.pdf/);
  assert.match(html({ document: saved({ file: { ...file, mimeType: "application/custom-format" } }) }), /application\/custom-format/);
});

test("preview is explicitly truncated original text, keyboard focusable, and safely escaped", () => {
  const text = "<script>synthetic</script>" + "😀".repeat(700), rendered = html({ document: saved({ draft: { ...saved().draft, text } }) });
  assert.match(rendered, /仅预览前 600 个字符/); assert.match(rendered, /tabindex="0"/); assert.match(rendered, /&lt;script&gt;/);
  assert.doesNotMatch(rendered, /<script|�|提取的关键字段/);
  const model = detail(); model.suggestion.summary = "<img src=x onerror=alert(1)>";
  assert.match(html({ detail: model }), /&lt;img/); assert.doesNotMatch(html({ detail: model }), /<img/);
});

test("unextracted PDF uses the introduction in the existing authorized workflow without extra I/O", async () => {
  const record = saved({ draft: { ...saved().draft, text: "" } }), calls = [];
  const api = { read: async () => { calls.push("read"); return record; } };
  const session = new TradeDocumentsSession(api, record.enterpriseId);
  await session.open(record.id);
  const rendered = renderToStaticMarkup(React.createElement(TradeDocumentsView, { enterprise: { id: record.enterpriseId, name: "合成企业" }, api,
    session, state: session.snapshot(), permissions: { view: true, operate: true, export: false }, sessionKey: "synthetic-session",
    activity: { recognition: { dirty: false, busy: false }, analysis: { dirty: false, busy: false } }, onLoadDraft: () => false }));
  assert.match(rendered, /文件简介/); assert.match(rendered, /资料首次保存时间/); assert.match(rendered, /原文预览 · 尚未 AI 概括/);
  assert.match(rendered, /提取并保存 PDF 原文，继续识别/); assert.deepEqual(calls, ["read"]);
});
