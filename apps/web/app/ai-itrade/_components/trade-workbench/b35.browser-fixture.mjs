import React from "react";
import { createRoot } from "react-dom/client";
import { TradeDocumentsPanel } from "./trade-documents-panel.tsx";

const snapshot = window.__b35Snapshot, calls = [];
const clone = value => structuredClone(value), page = items => ({ items, total: items.length, page: 1, pageSize: 20 });
const record = { id: snapshot.source.recordId, enterpriseId: snapshot.enterprise.id, revision: 2, draft: snapshot.source.draft,
  ownerMemberId: "synthetic-member", sourceMode: "file", file: { id: "synthetic-file", originalName: snapshot.source.filename, mimeType: "application/pdf", size: 100, status: "active" },
  step: 2, createdAt: snapshot.createdAt, updatedAt: snapshot.createdAt, synthetic: true };
const summary = { id: snapshot.analysis.id, recordId: record.id, enterpriseId: record.enterpriseId, sourceRevision: 2, sourceIsCurrent: true,
  requestedByCurrentMember: true, runId: snapshot.analysis.runId, status: "succeeded", promptVersion: snapshot.analysis.promptVersion, parseErrorCode: null,
  reviewRevision: 1, createdAt: snapshot.createdAt, updatedAt: snapshot.createdAt };
const analysisDetail = { analysis: summary, source: { revision: 2, draft: record.draft }, suggestion: snapshot.analysis.suggestion, review: snapshot.analysis.review, traceId: snapshot.analysis.traceId };
const quote = snapshot.analysis.suggestion.items[0];
const recognition = { recognition: { ...summary, id: "synthetic-recognition", promptVersion: "itrade-trade-recognition/v2", reviewedRevision: null },
  suggestion: { documentType: "other", summary: "合成示例：设备采购和待确认的海运交付安排。", fields: [{ id: "quantity", label: "采购数量", value: "100 台设备",
    quote: quote.quote, start: quote.start, end: quote.end, occurrence: quote.occurrence }] }, review: null, reviewerMemberId: null };
const report = { id: "synthetic-report", enterpriseId: record.enterpriseId, recordId: record.id, sourceRevision: 2, format: "json", formatVersion: 3,
  title: snapshot.title, synthetic: true, createdBy: snapshot.createdBy, createdAt: snapshot.createdAt, analysisId: snapshot.analysis.id, analysisRevision: 1, snapshot };
const api = { list: async () => page([clone(record)]), read: async () => clone(record),
  versions: async () => [{ revision: 2, draft: clone(record.draft), step: 2, createdAt: record.createdAt, actorMemberId: "synthetic-member" }] };
const analyses = { list: async () => page([clone(summary)]), detail: async () => clone(analysisDetail), refresh: async () => clone(analysisDetail),
  submit: async () => { calls.push("analysis.submit"); throw new Error("No paid service in component fixture"); } };
const recognitionApi = { list: async () => page([clone(recognition.recognition)]), detail: async () => clone(recognition), refresh: async () => clone(recognition),
  submit: async () => { calls.push("recognition.submit"); throw new Error("No paid service in component fixture"); } };
const savedReports = [];
const reports = { list: async () => page(savedReports), read: async () => clone(report),
  create: async (_id, input) => { calls.push(["reports.create", clone(input)]); if (!savedReports.length) savedReports.push(clone(report)); return clone(report); },
  word: async () => { calls.push(["reports.word"]); return { originalName: "synthetic-component.docx", bytes: new Uint8Array([80, 75]) }; } };
createRoot(document.getElementById("root")).render(React.createElement(TradeDocumentsPanel, { enterprise: snapshot.enterprise, api,
  permissions: { view: true, operate: true, export: true }, sessionKey: "synthetic-session", initialRecordId: record.id,
  recognition: { api: recognitionApi, executeAllowed: true, readRunAllowed: true }, analysis: { api: analyses, executeAllowed: true, readRunAllowed: true },
  reports: { api: reports, onExport: () => { calls.push(["download.sink"]); } } }));
window.__b35Calls = calls;
window.__b35Layout = () => ({ width: innerWidth, scrollWidth: document.documentElement.scrollWidth,
  stepScroller: getComputedStyle(document.querySelector('nav[aria-label="贸易文档处理步骤"] ol')).overflowX,
  overflow: [...document.querySelectorAll("button,input,textarea,select,section")].filter(element => element.getClientRects().length)
    .filter(element => !element.closest('nav[aria-label="贸易文档处理步骤"]'))
    .filter(element => { const box = element.getBoundingClientRect(); return box.width > 0 && (box.right > innerWidth + 2 || box.left < -2); }).map(element => element.tagName + ":" + element.textContent.slice(0, 50)) });
