import { renderWithHooks } from "../business-overview/test-render.mjs";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import test from "node:test";

// Requires the host's independently installed original React/ts-node packages.
const require = createRequire(import.meta.url);
require("ts-node").register({ project: fileURLToPath(new URL("./tsconfig.json", import.meta.url)), transpileOnly: true,
  compilerOptions: { module: "commonjs", moduleResolution: "node", jsx: "react-jsx" } });
require.extensions[".css"] = module => { module.exports = new Proxy({}, { get: (_target, key) => key === "__esModule" ? false : String(key) }); };
const React = require("react"), { renderToStaticMarkup } = require("react-dom/server");
const { CrossBorderCommunication, CrossBorderCommunicationView } = require("./panel.tsx");
const { createCommunicationController } = require("./state.ts");
const stamp = "2026-12-02T00:00:00Z", row = { id: "lead-A", enterpriseId: "enterprise-A", publicationId: "publication-A", campaignId: "campaign-A", sourceRecordId: "task-A",
  contactName: "Synthetic Contact", email: "synthetic@example.invalid", company: "合成企业", phone: "000000", message: "原始访客询盘 & 文本",
  consent: true, consentAt: stamp, status: "new", note: "", revision: 1, synthetic: true, createdAt: stamp, updatedAt: stamp };
function fixture(patch = {}, overrides = {}) {
  const api = { list: async () => ({ items: [row], total: 1, page: 1, pageSize: 20 }), detail: async () => ({ lead: row, changes: [] }),
    update: async () => { throw { status: 409 }; }, export: async () => { throw new Error("No export sink"); }, ...overrides };
  const props = { api, enterprise: { id: "enterprise-A", name: "合成企业", synthetic: true }, sessionKey: "identity-A",
    permissions: { view: true, operate: true, export: true }, ...patch };
  const controller = createCommunicationController({ api, enterpriseId: props.enterprise?.id ?? "", permissions: props.permissions });
  const html = () => renderToStaticMarkup(React.createElement(CrossBorderCommunicationView, { props, state: controller.getSnapshot(), controller }));
  return { props, controller, html };
}
test("SSR renders loaded three panes with accurate channel, inquiry, source and manual-draft labels", async () => {
  const f = fixture(); await f.controller.start(); const html = f.html();
  for (const text of ["线索收件箱", "访客询盘与跟进", "联系人与来源", "原始访客询盘 &amp; 文本", "尚无跟进记录", "本页筛选", "WhatsApp · 未配置", "邮件渠道 · 未配置", "task-A", "publication-A", "保存草稿与跟进", "重读并保留输入", "原活动线索页"]) assert.ok(html.includes(text), text);
  assert.match(html, /maxLength="2000"/); assert.match(html, /aria-label="线索分页"/); assert.doesNotMatch(html, /已发送|已投递|已读|href=/);
});
test("SSR accurately distinguishes missing scope, first/loading, empty and readonly states", async () => {
  const first = fixture(); assert.match(first.html(), /列表尚未加载/);
  const loading = first.controller.start(); assert.match(first.html(), /正在读取线索/); await loading;
  const empty = fixture({}, { list: async () => ({ items: [], total: 0, page: 1, pageSize: 20 }) }); await empty.controller.start(); assert.match(empty.html(), /当前状态暂无线索/);
  const readonly = fixture({ permissions: { view: true, operate: false, export: false } }); await readonly.controller.start();
  assert.match(readonly.html(), /当前为只读/); assert.match(readonly.html(), /textarea[^>]*disabled=""/); assert.match(readonly.html(), /当前账号没有线索导出权限/);
  for (const patch of [{ enterprise: null }, { sessionKey: "" }]) assert.match(renderToStaticMarkup(React.createElement(CrossBorderCommunication, { ...first.props, ...patch })), /请选择已授权企业/);
});
test("SSR keeps dirty conflict input visible and escapes plain text without showing protected data on denial", async () => {
  const f = fixture(); await f.controller.start(); f.controller.edit("note", 'Manual draft & "quoted"'); await f.controller.save();
  assert.match(f.html(), /输入已保留/); assert.match(f.html(), /Manual draft &amp;/); assert.match(f.html(), /有未保存输入/);
  const unsafe = { ...f.controller.getSnapshot(), detail: { lead: { ...row, message: "<img src=x onerror=alert(1)>" }, changes: [] } };
  const html = renderToStaticMarkup(React.createElement(CrossBorderCommunicationView, { props: f.props, state: unsafe, controller: f.controller }));
  assert.match(html, /&lt;img/); assert.doesNotMatch(html, /<img/);
  const denied = renderToStaticMarkup(React.createElement(CrossBorderCommunicationView, { props: { ...f.props, permissions: { view: false, operate: false, export: false } }, state: unsafe, controller: f.controller }));
  assert.match(denied, /当前无查看权限/); assert.doesNotMatch(denied, /synthetic@example.invalid|lead-A|<img/);
});
test("identity and enterprise boundaries remount the original owner instead of sharing local drafts", () => {
  const f = fixture(), key = renderWithHooks(CrossBorderCommunication, f.props).key;
  for (const patch of [{ sessionKey: "identity-B" }, { enterprise: { ...f.props.enterprise, id: "enterprise-B" } }]) assert.notEqual(renderWithHooks(CrossBorderCommunication, { ...f.props, ...patch }).key, key);
});
