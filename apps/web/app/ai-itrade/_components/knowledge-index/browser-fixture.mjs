/* global __INDEX_BROWSER_SAMPLES__ */
// COMPONENT ONLY: actual producer payloads, synthetic transport, actual React/AntD and host fence.
import React from "react";
import { createRoot } from "react-dom/client";
import { KnowledgeIndexPanel } from "./panel.tsx";
import { createKnowledgeIndexApi } from "./api.ts";
import { SideEffectFence } from "../../_host/side-effect-fence.ts";

const root = createRoot(document.getElementById("root"));
const samples = __INDEX_BROWSER_SAMPLES__;
let fence, currentMode = "ready", calls = [], release = null;
const rights = { view: true, operate: true, manage: true, query: true };
function render(mode = "ready", sessionKey = "session-A", enterpriseId = "enterprise-A") {
  fence?.invalidate(); fence = new SideEffectFence(); fence.activate(); currentMode = mode;
  const request = async path => {
    calls.push(path); const route = path.split("?")[0];
    if (mode === "failure") throw { status: 503 };
    if (mode === "conflict" && route.endsWith("/builds")) throw { status: 409, code: "VERSION_CONFLICT" };
    if (mode === "empty" && route.endsWith("/sources")) return samples.emptySources;
    if (mode === "empty" && route.endsWith("/indexes")) return samples.emptyIndexes;
    if (route.endsWith("/sources")) return samples.sources;
    if (route.endsWith("/indexes")) return samples.indexes;
    if (route.endsWith("/search")) return samples.search;
    if (route.endsWith("/chunks")) return samples.chunks;
    if (route.includes("/chunks/")) {
      if (mode === "late") return new Promise(resolve => { release = () => resolve(samples.chunkSource); });
      return samples.chunkSource;
    }
    return samples.detail;
  };
  const api = createKnowledgeIndexApi(request, fence);
  root.render(React.createElement(KnowledgeIndexPanel, { api, enterprise: { id: enterpriseId, name: "组件测试企业" }, sessionKey,
    permissions: mode === "readonly" ? { ...rights, operate: false, manage: false } : rights }));
}
window.__indexHarness = {
  render, release: () => release?.(), calls: () => [...calls], mode: () => currentMode,
  layout: () => ({ width: innerWidth, scrollWidth: document.documentElement.scrollWidth,
    overflow: [...document.querySelectorAll("section,label,input,button,select,pre,[role=dialog]")].filter(el => {
      const r = el.getBoundingClientRect(); return r.width > 0 && (r.left < -1 || r.right > innerWidth + 1);
    }).map(el => `${el.tagName}:${el.className}`),
    focusRule: [...document.styleSheets].some(sheet => [...sheet.cssRules].some(rule => rule.cssText.includes(":focus-visible"))) }),
};
render();
