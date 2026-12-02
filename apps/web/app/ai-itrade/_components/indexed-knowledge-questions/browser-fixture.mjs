/* global __INDEXED_QUESTION_SAMPLES__ */
// COMPONENT ONLY: real producer payloads, synthetic transport, original React/Ant and identity fence.
import React from "react";
import { createRoot } from "react-dom/client";
import { IndexedKnowledgeQuestionsPanel } from "./panel.tsx";
import { createIndexedKnowledgeQuestionsApi } from "./api.ts";
import { SideEffectFence } from "../../_host/side-effect-fence.ts";

const root = createRoot(document.getElementById("root")), samples = __INDEXED_QUESTION_SAMPLES__;
const rights = { view: true, operate: true, query: true, modelExecute: true };
let fence, release = null, calls = [];
function render(mode = "ready", sessionKey = "session-A", enterpriseId = "enterprise-A") {
  fence?.invalidate(); fence = new SideEffectFence(); fence.activate(); release = null;
  const request = async (path, init = {}) => {
    calls.push({ path, method: init.method ?? "GET", body: init.body }); const route = path.split("?")[0];
    if (mode === "failure") throw { status: 503 };
    if (route.endsWith("/indexes")) {
      if (mode === "loading") return new Promise(resolve => { release = () => resolve(samples.indexes); });
      return mode === "empty" ? { items: [], total: 0, page: 1, pageSize: 20 } : samples.indexes;
    }
    if (route.endsWith("/questions") && init.method === "POST") {
      if (mode === "conflict") throw { status: 409 };
      return samples.submitted;
    }
    if (route.endsWith("/questions")) return mode === "empty" ? { items: [], total: 0, page: 1, pageSize: 20 } : samples.history;
    if (route.includes("/citations/")) {
      if (mode === "expired") throw { status: 410 };
      if (mode === "late") return new Promise(resolve => { release = () => resolve(samples.citation); });
      return samples.citation;
    }
    return samples.detail;
  };
  root.render(React.createElement(IndexedKnowledgeQuestionsPanel, { api: createIndexedKnowledgeQuestionsApi(request, fence),
    enterprise: { id: enterpriseId, name: "组件测试企业" }, sessionKey, memberId: "member-A",
    permissions: mode === "readonly" ? { ...rights, operate: false, modelExecute: false } : rights }));
}
window.__indexedQuestionsHarness = {
  render, calls: () => [...calls], release: () => release?.(), captureRelease: () => { window.__releaseOldCitation = release; },
  layout: () => ({ width: innerWidth, scrollWidth: document.documentElement.scrollWidth,
    overflow: [...document.querySelectorAll("section,label,textarea,button,select,pre,[role=dialog]")].filter(el => {
      const r = el.getBoundingClientRect(); return r.width > 0 && (r.left < -1 || r.right > innerWidth + 1);
    }).map(el => `${el.tagName}:${el.className}`),
    focusRule: [...document.styleSheets].some(sheet => [...sheet.cssRules].some(rule => rule.cssText.includes(":focus-visible"))) }),
};
render();
