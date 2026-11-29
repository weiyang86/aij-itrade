import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { EnterpriseKnowledgePanel } from "./panel.tsx";

// Synthetic isolated component collaborator. No auth, product API, database or model.
const version = "2026-11-29T00:00:00.000Z", id = "cknowledge00000000000001";
const content = "售后响应时限为两个工作日。售后工单需要记录资料编号。";
const row = { id, workspaceId: "workspace-A", documentCode: "synthetic-support", title: "合成售后资料".repeat(12), content, status: "active", createdAt: version, updatedAt: version };
const evidence = { documentId: id, documentCode: row.documentCode, title: row.title, excerpt: content, evidenceCoverage: 1, updatedAt: version,
  locations: [{ start: 0, end: content.length, text: content }] };
const page = items => ({ items, total: items.length, page: 1, pageSize: 20 });
let mode = "ready", refreshes = 0, resolvePending = null;
const api = {
  async list() {
    refreshes++;
    if (mode === "loading") return new Promise(resolve => { resolvePending = resolve; });
    if (mode === "failed") throw { status: 503 };
    if (mode === "denied") throw { status: 403 };
    return page(mode === "empty" ? [] : [row]);
  },
  async create(_enterprise, input) { return { ...row, ...input }; },
  async importFile() { return row; },
  async read() { return row; },
  async update() { throw { status: 409 }; },
  async query() { return { result: "EVIDENCE_FOUND", refusalCode: null, evidenceCoverage: 1, citations: [evidence] }; },
  async source() {
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(content));
    return { ...evidence, content, checksum: Array.from(new Uint8Array(digest), x => x.toString(16).padStart(2, "0")).join(""), sourceState: "CURRENT" };
  },
  async listQuestions() { return page([]); },
  async readQuestion() { throw { status: 410 }; },
  async submitQuestion() { throw new Error("Closed gate must never submit"); },
  async citation() { throw { status: 404 }; },
};
function App() {
  const [identity, setIdentity] = useState(1), [readonly, setReadonly] = useState(false);
  useEffect(() => { window.__knowledgeFixture = {
    mode(next) { mode = next; setIdentity(i => i + 1); },
    readonly(next) { setReadonly(next); },
    switchIdentity() { setIdentity(i => i + 1); },
    resolveOld() { resolvePending?.(page([row])); },
    refreshes: () => refreshes,
    layout() {
      const width = innerWidth;
      return { width, scrollWidth: document.documentElement.scrollWidth,
        overflow: [...document.querySelectorAll("main *")].filter(el => {
          const r = el.getBoundingClientRect(), s = getComputedStyle(el);
          return r.width > 0 && s.display !== "none" && !el.closest("[aria-hidden=true]") && (r.left < -1 || r.right > width + 1);
        }).map(el => ({ tag: el.tagName, class: el.className })).slice(0, 10) };
    },
  }; return () => { delete window.__knowledgeFixture; }; }, []);
  return React.createElement("main", null, React.createElement(EnterpriseKnowledgePanel, { api,
    enterprise: { id: "enterprise-A", name: "合成企业长名称".repeat(20), synthetic: true },
    sessionKey: `synthetic-session-${identity}`, permissions: { view: true, operate: !readonly, manage: true, query: true } }));
}
createRoot(document.getElementById("root")).render(React.createElement(App));
