// Synthetic unit inputs exercise the real views/controllers, not HTTP or model acceptance.
import "../operating-cockpit/locales-runtime.mjs";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import { apiDouble as questionApi, detail as questionDetail, exported, page as questionPage } from "../business-questions/test-fixtures.mjs";
import { apiDouble as reportApi, detail as reportDetail, page as reportPage, word } from "./test-fixtures.mjs";

const require = createRequire(import.meta.url);
const React = require("react"), { renderToStaticMarkup } = require("react-dom/server");
const { BusinessLocaleProvider } = require("../business-locale/context.tsx");
const { businessText } = require("../business-locale/text.ts");
const { messages: workspaceMessages } = require("../analysis-question-workspace/messages.ts");
const { fixedQuestionTitle } = require("../business-questions/title-text.ts");
const { fixedDecisionTitle, fixedDecisionHistoryTitle } = require("./title-text.ts");
const { BusinessQuestionsView } = require("../business-questions/panel.tsx");
const { AnalysisQuestionWorkspaceView } = require("../analysis-question-workspace/workspace.tsx");
const { AnalysisReportsView } = require("./reports.tsx");
const { createBusinessQuestionsController } = require("../business-questions/state.ts");
const { createDecisionController } = require("./state.ts");
const locales = ["zh", "en", "id", "th", "vi"];
const titles = {
  q1: ["近七天业务处理记录概览", "Last seven days' business processing overview", "Ikhtisar proses bisnis tujuh hari", "ภาพรวมดำเนินธุรกิจเจ็ดวันล่าสุด", "Tổng quan xử lý nghiệp vụ bảy ngày qua"],
  q2: ["近三十天营销任务与已保存文案版本", "Last 30 days' marketing tasks and saved copy versions", "Tugas pemasaran dan versi teks 30 hari", "งานการตลาดและเวอร์ชันข้อความ 30 วันล่าสุด", "Tác vụ tiếp thị và phiên bản nội dung 30 ngày qua"],
  q3: ["近三十天贸易文档与有效识别", "Last 30 days' trade documents and valid recognition", "Dokumen perdagangan dan pengenalan valid 30 hari", "เอกสารการค้าและการรู้จำที่ถูกต้อง 30 วันล่าสุด", "Tài liệu thương mại và nhận dạng hợp lệ 30 ngày qua"],
  q4: ["近三十天已保存报告与活动草稿", "Last 30 days' saved reports and campaign drafts", "Laporan dan draf kampanye 30 hari", "รายงานที่บันทึกและร่างแคมเปญ 30 วันล่าสุด", "Báo cáo đã lưu và nháp chiến dịch 30 ngày qua"],
  q5: ["近九十天记录结构及后续人工核实建议", "Last 90 days' record mix and suggested human checks", "Komposisi catatan 90 hari dan saran pemeriksaan", "โครงสร้างบันทึก 90 วันและข้อเสนอให้คนตรวจต่อ", "Cơ cấu bản ghi 90 ngày và đề xuất xác minh thủ công"],
};
const reportTitles = ["业务综合分析报告", "Business analysis report", "Laporan analisis bisnis", "รายงานวิเคราะห์ธุรกิจ", "Báo cáo phân tích kinh doanh"];
const historyTitles = days => [`最近 ${days} 天报告`, `Last ${days} days report`, `Laporan ${days} hari terakhir`, `รายงาน ${days} วันที่ผ่านมา`, `Báo cáo ${days} ngày qua`];
const escape = text => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#x27;");
function render(locale, View, props) {
  const element = React.createElement(View, props);
  return renderToStaticMarkup(locale === undefined ? element : React.createElement(BusinessLocaleProvider, { locale }, element));
}
function immutable(value) {
  for (const child of Object.values(value)) if (child && typeof child === "object") immutable(child);
  return Object.freeze(value);
}

for (const [questionId, expected] of Object.entries(titles)) test(`${questionId}: both saved question views and histories follow five locales without rewriting saved/exported content`, async () => {
  const details = Object.keys(titles).map(id => {
    const d = questionDetail(id);
    d.question.id = `question-${id}`;
    // Deliberately differ from the canonical title: the stable type owns the UI label.
    d.question.title = `保存原始题目 ${id}`;
    d.answer.summary = titles[id][0];
    d.snapshot.sources[0].title = titles[id][0];
    return immutable(d);
  });
  const selected = details.find(d => d.question.questionId === questionId);
  const receipt = immutable(exported(selected));
  const original = JSON.stringify({ details, receipt });
  const calls = { list: 0, detail: 0, create: 0, refresh: 0, export: 0 };
  let handedOff;
  const api = questionApi({
    list: async () => { calls.list++; return questionPage(1, { items: details.map(d => d.question), total: details.length }); },
    detail: async (_enterprise, id) => { calls.detail++; return details.find(d => d.question.id === id); },
    create: async () => { calls.create++; throw new Error("unexpected create"); },
    refresh: async () => { calls.refresh++; throw new Error("unexpected refresh"); },
    exportVersion: async () => { calls.export++; return receipt; },
  });
  const props = { api, enterprise: { id: "enterprise-A", name: "近七天业务处理记录概览", synthetic: true }, sessionKey: "session-A",
    permissions: { view: true, operate: true, export: true }, executeAllowed: true, readRunAllowed: true, onExport: value => { handedOff = value; } };
  const controller = createBusinessQuestionsController({ ...props, enterpriseId: props.enterprise.id, synthetic: true });
  try {
    await controller.start(); await controller.open(selected.question.id);
    const state = controller.getSnapshot();
    assert.equal(state.detail, selected);
    for (const [index, locale] of locales.entries()) {
      for (const View of [AnalysisQuestionWorkspaceView, BusinessQuestionsView]) {
        const html = render(locale, View, { props, controller, state });
        assert.ok(html.includes(`<h3>${escape(expected[index])}</h3>`), `${View.name}/${locale}: saved heading`);
        for (const values of Object.values(titles)) assert.ok(html.includes(`<strong>${escape(values[index])}</strong>`), `${View.name}/${locale}: history`);
        assert.ok(html.includes(`>${escape(selected.answer.summary)}</p>`), `${View.name}/${locale}: original model body`);
        assert.ok(html.includes(`>${escape(selected.snapshot.sources[0].title)}</${View === BusinessQuestionsView ? "a" : "button"}>`), `${View.name}/${locale}: original source title`);
        assert.ok(html.includes(escape(props.enterprise.name)) || View === AnalysisQuestionWorkspaceView);
        if (View === AnalysisQuestionWorkspaceView) {
          assert.ok(html.includes(`<dd>${questionId.toUpperCase()} · ${escape(expected[index])}</dd>`), `${locale}: run metadata`);
          if (questionId !== "q1") {
            const message = businessText(locale, workspaceMessages, "当前选题为 {value0}「{value1}」；正在查看的已保存记录属于 {value2}「{value3}」，该快照不属于当前选题。",
              { value0: "Q1", value1: titles.q1[index], value2: questionId.toUpperCase(), value3: expected[index] });
            assert.ok(html.includes(escape(message)), `${locale}: selection mismatch`);
          }
        }
        assert.equal(controller.getSnapshot(), state);
      }
    }
    for (const View of [AnalysisQuestionWorkspaceView, BusinessQuestionsView])
      assert.equal(render(undefined, View, { props, controller, state }), render("zh", View, { props, controller, state }), "default locale remains zh");
    assert.deepEqual(calls, { list: 1, detail: 1, create: 0, refresh: 0, export: 0 });
    assert.equal(JSON.stringify({ details, receipt }), original);
    await controller.exportVersion();
    assert.equal(handedOff, receipt);
    assert.equal(handedOff.question.title, selected.question.title);
    assert.equal(JSON.stringify({ details, receipt }), original);
  } finally { controller.dispose(); }
});

for (const days of [7, 30, 90]) test(`d${days}: saved report and period history follow five locales while original Word bytes stay unchanged`, async () => {
  const details = [7, 30, 90].map(period => {
    const d = reportDetail(period);
    d.question.title = `保存原始报告 ${period}`;
    d.answer.summary = "业务综合分析报告";
    d.snapshot.sources[0].title = "业务综合分析报告";
    return immutable(d);
  });
  const selected = details.find(d => d.question.days === days), file = word(selected.question.id);
  const bytes = Buffer.from(await file.blob.arrayBuffer()), original = JSON.stringify(details), originalName = file.originalName;
  const calls = { list: 0, detail: 0, create: 0, refresh: 0, word: 0 };
  let handedOff;
  const api = reportApi({
    list: async () => { calls.list++; return reportPage(details.map(d => d.question)); },
    detail: async (_enterprise, id) => { calls.detail++; return details.find(d => d.question.id === id); },
    create: async () => { calls.create++; throw new Error("unexpected create"); },
    refresh: async () => { calls.refresh++; throw new Error("unexpected refresh"); },
    word: async (_enterprise, id) => { calls.word++; assert.equal(id, selected.question.id); return file; },
  });
  const props = { api, enterprise: { id: "enterprise-A", name: "业务综合分析报告", synthetic: true }, sessionKey: "session-A", days: 30,
    permissions: { operate: true, export: true, execute: true, readRun: true }, onDownload: value => { handedOff = value; } };
  const controller = createDecisionController({ ...props, enterpriseId: props.enterprise.id, synthetic: true });
  try {
    await controller.start(); await controller.open(selected.question.id);
    const state = controller.getSnapshot();
    assert.equal(state.detail, selected);
    for (const [index, locale] of locales.entries()) {
      const html = render(locale, AnalysisReportsView, { props, controller, state });
      assert.ok(html.includes(`<h2>${escape(reportTitles[index])}</h2>`), `${locale}: saved report heading`);
      for (const period of [7, 30, 90]) assert.ok(html.includes(`class="historyTitle">${escape(historyTitles(period)[index])}<span`), `${locale}: history ${period}`);
      assert.ok(html.includes(`>${selected.answer.summary}</p>`), `${locale}: original model body`);
      assert.ok(html.includes(` · ${selected.snapshot.sources[0].title}</span>`), `${locale}: original source title`);
      assert.ok(html.includes(`class="company">${props.enterprise.name}</p>`), `${locale}: original enterprise name`);
      assert.equal(controller.getSnapshot(), state);
    }
    assert.equal(render(undefined, AnalysisReportsView, { props, controller, state }), render("zh", AnalysisReportsView, { props, controller, state }));
    assert.deepEqual(calls, { list: 1, detail: 1, create: 0, refresh: 0, word: 0 });
    assert.equal(JSON.stringify(details), original);
    assert.deepEqual(Buffer.from(await file.blob.arrayBuffer()), bytes);
    await controller.download();
    assert.equal(handedOff, file);
    assert.equal(handedOff.originalName, originalName);
    assert.deepEqual(Buffer.from(await handedOff.blob.arrayBuffer()), bytes);
    assert.equal(JSON.stringify(details), original);
  } finally { controller.dispose(); }
});

test("unknown and prototype-looking type IDs preserve arbitrary original titles without translation guesses", () => {
  const t = source => `translated:${source}`;
  for (const questionId of ["custom", "toString", "__proto__", "q6", "d365"]) {
    for (const title of ["近七天业务处理记录概览", "业务综合分析报告", "客户自定标题"]) {
      const question = Object.freeze({ questionId, title });
      assert.equal(fixedQuestionTitle(t, question), title);
      assert.equal(fixedDecisionTitle(t, question), title);
      assert.equal(fixedDecisionHistoryTitle(t, question), title);
    }
  }
});
