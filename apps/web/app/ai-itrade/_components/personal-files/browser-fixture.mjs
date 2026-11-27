// Synthetic test fixture only. Never mounted by a product page or represented as API evidence.
import React, { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { PersonalFilesPanel } from "./index.ts";

const root = createRoot(document.getElementById("root"));
const results = [];
const assert = (value, message) => { if (!value) throw new Error(message); };
const text = () => document.getElementById("root").textContent;
const tick = () => new Promise(resolve => setTimeout(resolve, 0));
async function settle() { await tick(); await tick(); }
const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };
const row = (id = "synthetic-file") => ({ id, originalName: `${id}-合成附件.txt`, mimeType: "text/plain", size: 4, status: "active", createdAt: "2026-11-28T00:00:00.000Z" });
const page = (items = [row()], number = 1, total = items.length, pageSize = 20) => ({ items, page: number, pageSize, total });
function apiFor(items = [row()]) {
  return { list: async query => page(items, query.page, items.length, query.pageSize), upload: async () => row("uploaded"), download: async () => new Blob(["test"], { type: "text/plain" }) };
}
function mount(contextKey, api, onUnauthorized) {
  flushSync(() => root.render(React.createElement(StrictMode, null, React.createElement(PersonalFilesPanel, { contextKey, currentUserLabel: `测试本人-${contextKey}`, api, onUnauthorized }))));
}
function button(label) { const value = [...document.querySelectorAll("button")].find(item => item.textContent === label); assert(value, `Missing button ${label}`); return value; }
function choose(name = "合成选择.txt", content = "test", type = "text/plain") {
  const input = document.querySelector('input[type="file"]');
  const transfer = new DataTransfer(); transfer.items.add(new File([content], name, { type })); input.files = transfer.files;
  input.dispatchEvent(new Event("change", { bubbles: true }));
}
async function scenario(name, action) {
  try { await action(); results.push({ name, passed: true }); }
  catch (error) { results.push({ name, passed: false, message: error.message }); }
}

async function run() {
  await scenario("StrictMode initial load, native selection, cancel and file validation", async () => {
    mount("selection", apiFor([])); await settle();
    assert(text().includes("还没有个人附件"), "Missing empty state");
    assert(button("上传附件").disabled, "Unselected upload enabled");
    choose(); await settle(); assert(text().includes("已选择：合成选择.txt"), "Selection did not render");
    assert(!button("上传附件").disabled, "Valid selection disabled");
    assert(document.querySelector('input[type="file"]').value === "", "Input not reset for same-file retry");
    button("取消选择").click(); await settle(); assert(button("上传附件").disabled, "Cancel did not clear selection");
    choose("empty.txt", ""); await settle(); assert(text().includes("不能上传空文件"), "Empty file accepted");
  });
  await scenario("upload waits for real port completion, suppresses duplicate clicks and refreshes", async () => {
    const pending = deferred(); let calls = 0; let uploaded = false;
    const api = apiFor([]); api.upload = () => { calls++; return pending.promise; }; api.list = async query => page(uploaded ? [row("uploaded")] : [], query.page, uploaded ? 1 : 0, query.pageSize);
    mount("upload", api); await settle(); choose(); await settle(); button("上传附件").click(); await settle();
    assert(button("上传中…").disabled && !document.querySelector(".notice"), "Premature success");
    button("上传中…").click(); assert(calls === 1, "Double upload");
    uploaded = true; pending.resolve(row("uploaded")); await settle();
    assert(text().includes("上传成功") && text().includes("uploaded-合成附件.txt"), "Real response did not refresh");
  });
  await scenario("account switch immediately hides selected file and old list results", async () => {
    const pending = deferred(); const a = apiFor([row("PRIVATE-A")]);
    mount("account-A", a); await settle(); choose("PRIVATE-SELECTION-A.txt"); await settle();
    assert(text().includes("PRIVATE-A"), "Missing original row");
    a.list = () => pending.promise; button("刷新列表").click(); await settle();
    mount("account-B", apiFor([row("ONLY-B")]));
    assert(!text().includes("PRIVATE-A") && !text().includes("PRIVATE-SELECTION-A"), "Old account leaked in commit");
    await settle(); pending.resolve(page([row("LATE-PRIVATE-A")])); await settle();
    assert(text().includes("ONLY-B") && !text().includes("PRIVATE-A"), "Old async list leaked");
  });
  await scenario("pending upload from old account cannot alter new account or claim success", async () => {
    const pending = deferred(); const api = apiFor([]); api.upload = () => pending.promise;
    mount("upload-old", api); await settle(); choose("OLD-UPLOAD.txt"); await settle(); button("上传附件").click(); await settle();
    mount("upload-new", apiFor([row("NEW-ACCOUNT")])); await settle(); pending.resolve(row("OLD-UPLOAD")); await settle();
    assert(!text().includes("OLD-UPLOAD") && !text().includes("上传成功"), "Late upload changed account");
  });
  await scenario("pending download from old account cannot create an object URL", async () => {
    const pending = deferred(); const api = apiFor([row("DOWNLOAD-OLD")]); api.download = () => pending.promise;
    const original = URL.createObjectURL; let created = 0; URL.createObjectURL = () => { created++; return "blob:synthetic-test"; };
    try {
      mount("download-old", api); await settle(); button("下载").click(); await settle();
      mount("download-new", apiFor([row("DOWNLOAD-NEW")])); await settle(); pending.resolve(new Blob(["test"])); await settle();
      assert(created === 0, "Late download created a URL"); assert(!text().includes("DOWNLOAD-OLD"), "Old download row remained");
    } finally { URL.createObjectURL = original; }
  });
  await scenario("late old-account 401 cannot invoke new account invalidation", async () => {
    const pending = deferred(); let unauthorized = 0; const api = apiFor([]); api.upload = () => pending.promise;
    mount("401-old", api, () => { unauthorized++; }); await settle(); choose(); await settle(); button("上传附件").click(); await settle();
    mount("401-new", apiFor([row("SAFE-NEW")])); await settle(); pending.reject({ status: 401 }); await settle();
    assert(unauthorized === 0 && text().includes("SAFE-NEW"), "Stale 401 affected new identity");
  });
  await scenario("current 401 and 403 clear all file controls and rows", async () => {
    for (const status of [401, 403]) {
      let unauthorized = 0; const api = apiFor([row(`PRIVATE-${status}`)]);
      mount(`deny-${status}`, api, () => { unauthorized++; }); await settle(); choose(); await settle();
      api.upload = async () => { throw { status }; }; button("上传附件").click(); await settle();
      assert(!text().includes(`PRIVATE-${status}`) && !document.querySelector('input[type="file"]'), "Denied files visible");
      assert(unauthorized === (status === 401 ? 1 : 0), "Wrong invalidation callback count");
      assert(document.querySelector('[role="alert"]'), "No accessible failure notice");
    }
  });
  await scenario("unavailable statuses disable downloads while active file stays usable", async () => {
    mount("status", apiFor([row("active"), { ...row("missing"), status: "missing" }, { ...row("corrupt"), status: "corrupt" }])); await settle();
    const controls = [...document.querySelectorAll('button[aria-label^="下载 "]')];
    assert(controls.length === 3 && !controls[0].disabled && controls[1].disabled && controls[2].disabled, "Status download permissions wrong");
    assert(text().includes("文件缺失") && text().includes("校验失败"), "Status labels missing");
  });
  await scenario("refresh failure removes retained rows and retry restores list", async () => {
    const api = apiFor([row("RETRY-PRIVATE")]); mount("retry", api); await settle();
    api.list = async () => { throw { status: 503 }; }; button("刷新列表").click(); await settle();
    assert(!text().includes("RETRY-PRIVATE") && text().includes("附件列表读取失败"), "Failed refresh retained row");
    api.list = apiFor([row("RECOVERED")]).list; button("重新加载").click(); await settle(); assert(text().includes("RECOVERED"), "Retry failed");
  });
  await scenario("native pagination and page-size events call injected list contract", async () => {
    const calls = []; const api = apiFor(); api.list = async query => { calls.push(query); return page([row(`PAGE-${query.page}`)], query.page, 21, query.pageSize); };
    mount("pagination", api); await settle(); button("下一页").click(); await settle();
    assert(text().includes("PAGE-2") && text().includes("第 2 / 2 页"), "Page did not change");
    const select = document.querySelector("select"); select.value = "10"; select.dispatchEvent(new Event("change", { bubbles: true })); await settle();
    assert(calls.at(-1).page === 1 && calls.at(-1).pageSize === 10 && text().includes("第 1 / 3 页"), "Size change contract wrong");
  });
  // Leave a long-name state for real browser viewport and keyboard checks.
  let refreshes = 0;
  const longRows = [row(`长文件名_${"个人附件边界".repeat(14)}`), { ...row("missing"), status: "missing" }, { ...row("corrupt"), status: "corrupt" }];
  const api = apiFor(longRows); api.list = async query => { refreshes++; return page(longRows, query.page, 3, query.pageSize); };
  mount("layout", api); await settle();
  window.__personalFilesKeyboardCount = () => refreshes;
  window.__personalFilesResults = results;
  window.__personalFilesLayout = () => ({ width: innerWidth, scrollWidth: document.documentElement.scrollWidth,
    overflow: [...document.querySelectorAll("#root *")].filter(element => element.getBoundingClientRect().right > innerWidth + 1).map(element => element.tagName),
    focusable: document.querySelector('input[type="file"]').tabIndex >= 0 && !!document.querySelector('label[for]'),
    noStaticDownload: document.querySelectorAll('a[href]').length === 0 });
  document.body.dataset.testStatus = "done";
}
run().catch(error => { window.__personalFilesResults = [{ name: "fixture", passed: false, message: error.message }]; document.body.dataset.testStatus = "done"; });
