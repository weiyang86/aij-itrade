import React, { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { PersonalPreferencesPanel } from "./panel.tsx";
import { createPersonalPreferencesApi } from "./api.ts";
import { SideEffectFence } from "../../_host/side-effect-fence.ts";

// Synthetic browser collaborator ONLY: no authentication, product HTTP, DB, model or storage.
let mode = "ready", memberId = "member-A", writes = 0, pending = null;
const rows = new Map(), fence = new SideEffectFence(); fence.activate();
const defaults = owner => ({ projectId: "project-A", memberId: owner, revision: 0, uiLocale: "zh", defaultBusinessLanguage: "id", source: "project-default", updatedAt: null });
const latest = owner => rows.get(owner) ?? defaults(owner);
const request = async (_path, options) => {
  const owner = memberId;
  if (mode === "loading") return new Promise(resolve => { pending = () => resolve(latest(owner)); });
  if (mode === "failed") throw { status: 503 };
  if (mode === "denied") throw { status: 401 };
  if (options.method === "PUT") {
    writes++;
    if (mode === "conflict") {
      rows.set(owner, { ...latest(owner), revision: latest(owner).revision + 1, uiLocale: "en", defaultBusinessLanguage: "th", source: "personal", updatedAt: "2026-11-30T12:00:00.000Z" });
      throw { status: 409 };
    }
    const input = JSON.parse(options.body);
    rows.set(owner, { projectId: "project-A", memberId: owner, revision: input.expectedRevision + 1, uiLocale: input.uiLocale,
      defaultBusinessLanguage: input.defaultBusinessLanguage, source: "personal", updatedAt: "2026-11-30T12:00:00.000Z" });
  }
  return JSON.parse(JSON.stringify(latest(owner)));
};
function App() {
  const [epoch, setEpoch] = useState(1), [locale, setLocale] = useState("zh"), [readonly, setReadonly] = useState(false);
  const identity = useMemo(() => ({ projectId: "project-A", memberId, sessionKey: `synthetic-lifecycle-${epoch}` }), [epoch]);
  const api = useMemo(() => createPersonalPreferencesApi(request, identity, fence), [identity]);
  useEffect(() => {
    const remount = () => { fence.invalidate(); fence.activate(); setEpoch(value => value + 1); setLocale("zh"); };
    window.__preferencesFixture = {
      mode(value) { mode = value; remount(); },
      setModeWithoutRemount(value) { mode = value; },
      readonly(value) { setReadonly(value); remount(); },
      locale(value) { setLocale(value); },
      switchAccount() { memberId = memberId === "member-A" ? "member-B" : "member-A"; mode = "ready"; remount(); },
      resolveOld() { pending?.(); pending = null; },
      writes: () => writes,
      layout() { return { width: innerWidth, scrollWidth: document.documentElement.scrollWidth,
        overflow: [...document.querySelectorAll("main *")].filter(element => {
          const rect = element.getBoundingClientRect(); return rect.width > 0 && (rect.left < -1 || rect.right > innerWidth + 1);
        }).map(element => element.tagName).slice(0, 10) }; },
    };
    return () => { delete window.__preferencesFixture; };
  }, []);
  return React.createElement("main", null, React.createElement("p", { role: "note" }, "SYNTHETIC COMPONENT CHECK — no product acceptance"),
    React.createElement(PersonalPreferencesPanel, { api, identity, locale, writable: !readonly, onApplied: value => setLocale(value.uiLocale) }));
}
createRoot(document.getElementById("root")).render(React.createElement(App));
