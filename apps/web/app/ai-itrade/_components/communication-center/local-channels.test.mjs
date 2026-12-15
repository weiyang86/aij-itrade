import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { captureRender } from "../marketing-experience/locale-test-helpers.mjs";
import { renderWithHooks } from "../business-overview/test-render.mjs";

const require = createRequire(import.meta.url);
require("ts-node").register({ project: fileURLToPath(new URL("./tsconfig.json", import.meta.url)), transpileOnly: true,
  compilerOptions: { module: "commonjs", moduleResolution: "node", jsx: "react-jsx" } });
require.extensions[".css"] = module => { module.exports = new Proxy({}, { get: (_target, key) => key === "__esModule" ? false : String(key) }); };
const React = require("react"), { renderToStaticMarkup } = require("react-dom/server");
const { CommunicationCenter, CommunicationCenterView } = require("./panel.tsx");
const { LocalConversationView, LocalChannelTabs, formatLocalTimestamp } = require("./local-panel.tsx");
const { LOCAL_CHANNEL_FIXTURE: fixture } = require("./local-fixtures.v1.ts");
const { localMessages } = require("./local-messages.ts");
const { localChannelsRequested, canBrowseLocalChannels, createLocalConversationBrowser, filterLocalConversations, localChannelSummary } = require("./local-state.ts");
const { createCommunicationController } = require("../cross-border-communication/state.ts");
const { createCommunicationSettingsStore } = require("./state.ts");
const { defaultCommunicationSettings, clientCommunicationSettings } = require("./contract.ts");
const { BusinessLocaleProvider } = require("../business-locale/context.tsx");
const { businessText } = require("../business-locale/text.ts");
const locales = ["zh", "en", "id", "th", "vi"], channels = ["telegram", "whatsapp", "wecom"];
const render = (Component, props, locale = "zh") => renderToStaticMarkup(React.createElement(BusinessLocaleProvider, { locale }, React.createElement(Component, props)));
const elements = tree => !tree || typeof tree !== "object" ? [] : Array.isArray(tree) ? tree.flatMap(elements) : [tree, ...elements(tree.props?.children)];
const settingsValue = () => clientCommunicationSettings({ settings: defaultCommunicationSettings(), version: 0, source: "default", updatedAt: null, auditLogId: null, canEdit: true }, "zh");
const originalAt = "2026-12-02T01:00:00.000Z";
const originalLead = { id: "original-lead-A", enterpriseId: "enterprise-A", campaignId: "campaign-A", sourceRecordId: "task-A", publicationId: "publication-A",
  contactName: "Original business contact", company: "Original company", email: "original@example.invalid", phone: "", message: "Original inquiry content",
  consent: true, consentAt: originalAt, status: "new", note: "", revision: 1, synthetic: true, createdAt: originalAt, updatedAt: originalAt };
async function center(patch = {}, overrides = {}) {
  const calls = [];
  const api = {
    list: async () => { calls.push("list"); return { items: [originalLead], total: 1, page: 1, pageSize: 20 }; },
    detail: async () => { calls.push("detail"); return { lead: originalLead, changes: [] }; },
    update: async (id, body) => { calls.push(["update", id, body]); const lead = { ...originalLead, ...body, revision: 2, updatedAt: "2026-12-04T10:00:00.000Z" };
      return { lead, changes: [{ revision: 2, status: body.status, note: body.note, actorMemberId: "member-A", createdAt: lead.updatedAt }] }; },
    export: async () => { throw Error("Unexpected export"); }, createManual: async () => { throw Error("Unexpected creation"); }, ...overrides,
  };
  const settingsApi = { read: async () => { calls.push("settings"); return settingsValue(); } };
  const props = { localChannels: true, api, settingsApi, enterprise: { id: "enterprise-A", name: "Authorized synthetic enterprise", synthetic: true },
    sessionKey: "session-A", permissions: { view: true, operate: true, export: false }, ...patch };
  const controller = createCommunicationController({ api, enterpriseId: "enterprise-A", permissions: props.permissions });
  const settingsStore = createCommunicationSettingsStore(settingsApi, "enterprise-A");
  await controller.start(); await settingsStore.read();
  const viewProps = more => ({ props: { ...props, ...more }, state: controller.getSnapshot(), controller, configuration: settingsStore.getSnapshot(), settingsStore });
  return { props, calls, controller, settingsStore, viewProps, html: (more, locale) => render(CommunicationCenterView, viewProps(more), locale) };
}

test("versioned fixtures contain only fixed synthetic history for three products on each channel", () => {
  assert.equal(fixture.version, "b47-communication-v1"); assert.equal(fixture.transport, "in-memory-readonly");
  assert.deepEqual(localChannelSummary(), { total: 9, unreviewed: 3, messages: 39 });
  assert.equal(new Set(fixture.conversations.map(row => row.id)).size, 9);
  for (const channel of channels) {
    const rows = filterLocalConversations(channel, "", false);
    assert.equal(rows.length, 3); assert.deepEqual(rows.map(row => row.product.split(" · ")[0]), ["P500", "H30", "F12"]);
    for (const row of rows) {
      assert.equal(row.synthetic, true); assert.ok(row.id.startsWith("synthetic-")); assert.ok(row.email.endsWith(".example.invalid"));
      assert.equal("enterpriseId" in row, false); assert.equal("leadId" in row, false);
      assert.ok(row.messages.some(message => message.direction === "inbound")); assert.ok(row.messages.some(message => message.direction === "outbound"));
      assert.ok(row.messages.every((message, i) => message.text.length > 35 && Number.isFinite(Date.parse(message.at)) && message.at <= fixture.snapshotAt && (!i || message.at > row.messages[i - 1].at)));
    }
  }
});

test("local eligibility requires exact opt-in, synthetic enterprise, session, permission and original authorized reads", () => {
  const scope = { localChannels: true, enterprise: { id: "enterprise-A", synthetic: true }, sessionKey: "session-A", permissions: { view: true } };
  const access = { leadLoaded: true, configurationReady: true, denied: false };
  assert.equal(canBrowseLocalChannels(scope, access), true);
  for (const patch of [{ localChannels: undefined }, { localChannels: false }, { localChannels: "true" }, { enterprise: null }, { enterprise: { id: "", synthetic: true } },
    { enterprise: { id: "enterprise-A" } }, { enterprise: { id: "enterprise-A", synthetic: false } }, { sessionKey: "" }, { permissions: { view: false } }]) {
    assert.equal(localChannelsRequested({ ...scope, ...patch }), false); assert.equal(canBrowseLocalChannels({ ...scope, ...patch }, access), false);
  }
  for (const patch of [{ leadLoaded: false }, { configurationReady: false }, { denied: true }]) assert.equal(canBrowseLocalChannels(scope, { ...access, ...patch }), false);
});

test("default/live and non-synthetic centers retain original capability truth and exclude all local transcripts", async () => {
  const f = await center();
  for (const patch of [{ localChannels: undefined }, { localChannels: false }, { enterprise: { ...f.props.enterprise, synthetic: false } }]) {
    const html = f.html(patch);
    assert.match(html, /外部渠道需企业自行对接/); assert.match(html, /Telegram|WhatsApp|企业微信/); assert.match(html, /Original inquiry content/);
    assert.doesNotMatch(html, /待收发接入|data-local-transport|Maya Pratama|Nusa Outdoor|本地连接正常/);
  }
  assert.deepEqual(settingsValue().capabilities, { mode: "local-inquiry", externalSend: false, automaticTranslation: false, modelReply: false, unread: false, following: false });
});

test("opted-in center renders populated local history without provider receipts, fake send or pending-channel wording", async () => {
  const f = await center(), before = JSON.stringify(f.controller.getSnapshot()), html = f.html();
  for (const text of ["本地连接正常", "Telegram", "WhatsApp", "企业微信", "P500", "H30", "F12", "Maya Pratama", "120 P500 512Wh", "只读会话", "UTC", "b47-communication-v1", "未查看"]) assert.ok(html.includes(text), text);
  assert.doesNotMatch(html, /待接入|尚未接入|未连接|演示|已发送|已投递|已读回执|<textarea|<form|type="submit"/);
  assert.match(html, /data-local-transport="in-memory-readonly"/); assert.match(html, /dateTime="2026-12-04T08:35:00Z"/i);
  assert.equal(JSON.stringify(f.controller.getSnapshot()), before); assert.deepEqual(f.calls, ["list", "detail", "settings"]);
});

test("unverified/denied reads never reveal fixture messages; recovery keeps the original inquiry entry", async () => {
  const f = await center();
  for (const patch of [{ configuration: { ...f.settingsStore.getSnapshot(), denied: true } }, { configuration: { ...f.settingsStore.getSnapshot(), value: null, error: "读取失败" } },
    { state: { ...f.controller.getSnapshot(), loaded: false } }, { props: { ...f.props, permissions: { view: false, operate: false, export: false } } },
    { props: { ...f.props, enterprise: null } }, { props: { ...f.props, sessionKey: "" } }]) {
    const html = render(CommunicationCenterView, { ...f.viewProps(), ...patch });
    assert.doesNotMatch(html, /data-local-transport|Maya Pratama|Nusa Outdoor|120 P500 512Wh|本地连接正常/);
  }
  const loading = render(CommunicationCenterView, { ...f.viewProps(), configuration: { value: null, loading: false, error: "读取失败", denied: false } });
  assert.match(loading, /返回活动询盘/); assert.match(loading, /刷新/);
  for (const status of [401, 403]) {
    const denied = await center({}, { list: async () => { throw { status }; } });
    assert.equal(denied.controller.getSnapshot().loaded, false); assert.doesNotMatch(denied.html(), /Maya Pratama|data-local-transport/);
  }
});

test("native search/filter/contact handlers browse every channel without mutating fixture data or calling the lead writer", async () => {
  const f = await center(), savedFixture = JSON.stringify(fixture), savedOwner = JSON.stringify(f.controller.getSnapshot());
  for (const channel of channels) {
    const browser = createLocalConversationBrowser(channel);
    const view = () => ({ channel, navigation: null, browser, state: browser.getSnapshot() });
    const tree = captureRender(LocalConversationView, view());
    const search = elements(tree).find(element => element.type === "input");
    search.props.onChange({ currentTarget: { value: "F12" } });
    const html = render(LocalConversationView, view());
    assert.match(html, /F12/); assert.doesNotMatch(html, /P500|H30/);
    assert.equal(filterLocalConversations(channel, browser.getSnapshot().query, false).length, 1);
    browser.search("nOnExIsTeNt"); assert.match(render(LocalConversationView, view()), /没有匹配会话/); assert.equal(browser.getSnapshot().selectedId, "");
    const emptyTree = captureRender(LocalConversationView, view());
    elements(emptyTree).find(element => element.type === "button" && element.props.children === "清空筛选").props.onClick();
    assert.equal(browser.getSnapshot().query, "");
    browser.filter(true); assert.equal(filterLocalConversations(channel, "", browser.getSnapshot().unreviewedOnly).length, 1);
    browser.filter(false); const rows = filterLocalConversations(channel, "", false);
    browser.open(rows[2].id); assert.match(render(LocalConversationView, view()), new RegExp(rows[2].contact));
    const before = browser.getSnapshot(); browser.open("original-lead-A"); browser.open("synthetic-other-channel"); assert.equal(browser.getSnapshot(), before);
    browser.search(rows[1].messages[0].text.slice(0, 30)); assert.equal(browser.getSnapshot().selectedId, rows[1].id);
    browser.dispose(); browser.search("changed after disposal"); browser.filter(true); browser.open(rows[0].id); assert.equal(browser.getSnapshot().selectedId, rows[1].id);
  }
  assert.equal(JSON.stringify(fixture), savedFixture); assert.equal(JSON.stringify(f.controller.getSnapshot()), savedOwner); assert.deepEqual(f.calls, ["list", "detail", "settings"]);
});

test("local channel navigation preserves dirty inquiry controls and original explicit CAS follow-up writer", async () => {
  const f = await center(); f.controller.edit("note", "Keep the original human follow-up");
  const tree = captureRender(CommunicationCenterView, f.viewProps());
  const workspace = elements(tree).find(element => element.props?.navigation);
  assert.equal(workspace.props.navigation.props.disabled, true);
  const tabs = captureRender(LocalChannelTabs, workspace.props.navigation.props);
  assert.ok(elements(tabs).filter(element => element.type === "button").every(button => button.props.disabled));
  await f.controller.list(2); assert.deepEqual(f.calls, ["list", "detail", "settings"]); assert.equal(f.controller.getSnapshot().dirty, true);
  await f.controller.save();
  assert.deepEqual(f.calls[3], ["update", "original-lead-A", { enterpriseId: "enterprise-A", expectedRevision: 1, status: "new", note: "Keep the original human follow-up" }]);
  assert.equal(f.controller.getSnapshot().dirty, false); assert.equal(f.controller.getSnapshot().detail.lead.revision, 2);
  const readonly = await center({ permissions: { view: true, operate: false, export: false } });
  assert.match(readonly.html(), /Maya Pratama/); readonly.controller.edit("note", "must not write"); await readonly.controller.save(); assert.deepEqual(readonly.calls, ["list", "detail", "settings"]);
});

test("session, enterprise, permission and local-mode changes remount browsing; disposed selection cannot enter a fresh context", async () => {
  const f = await center(), key = renderWithHooks(CommunicationCenter, f.props).key;
  for (const patch of [{ sessionKey: "session-B" }, { enterprise: { ...f.props.enterprise, id: "enterprise-B" } }, { enterprise: { ...f.props.enterprise, synthetic: false } },
    { permissions: { view: true, operate: false, export: false } }, { localChannels: false }]) assert.notEqual(renderWithHooks(CommunicationCenter, { ...f.props, ...patch }).key, key);
  const old = createLocalConversationBrowser("telegram"), first = old.getSnapshot().selectedId;
  old.search("F12"); old.dispose(); const fresh = createLocalConversationBrowser("telegram");
  old.open(first); old.search("H30"); assert.equal(fresh.getSnapshot().query, ""); assert.equal(fresh.getSnapshot().selectedId, first);
  fresh.dispose(); fresh.resume(); fresh.search("H30"); assert.match(fresh.getSnapshot().selectedId, /h30/);
  for (const patch of [{ enterprise: null }, { sessionKey: "" }]) assert.match(render(CommunicationCenter, { ...f.props, ...patch }), /请选择已授权企业/);
});

test("all local interface labels have four translations with exact placeholders and literal business history", async () => {
  const parameters = text => [...text.matchAll(/\{([A-Za-z][A-Za-z0-9_]*)\}/g)].map(match => match[1]).sort();
  for (const [source, values] of Object.entries(localMessages)) {
    assert.equal(values.length, 4);
    for (const value of values) { assert.ok(value.trim()); assert.doesNotMatch(value, /\p{Script=Han}/u); assert.deepEqual(parameters(value), parameters(source)); }
  }
  const f = await center(), before = JSON.stringify(fixture);
  for (const locale of locales) for (const channel of channels) {
    const browser = createLocalConversationBrowser(channel), navigation = React.createElement(LocalChannelTabs, { channel, onSelect() {} });
    const html = render(LocalConversationView, { channel, navigation, browser, state: browser.getSnapshot() }, locale);
    assert.ok(html.includes(businessText(locale, localMessages, "只读会话"))); assert.ok(html.includes(businessText(locale, localMessages, "本地连接正常")));
    const rows = filterLocalConversations(channel, "", false), selected = rows[0];
    assert.ok(html.includes(selected.messages[0].text)); assert.ok(html.includes(selected.company));
    assert.ok(html.includes(formatLocalTimestamp(selected.messages[0].at, locale))); assert.match(html, /UTC/);
    if (locale !== "zh") {
      let ui = html.replace(/<[^>]*>/g, "");
      for (const row of rows) for (const value of [row.contact, row.company, row.subject, ...row.messages.map(message => message.text), row.contact.slice(0, 1)]) ui = ui.replaceAll(value, "");
      assert.doesNotMatch(ui, /\p{Script=Han}/u, `${locale}/${channel}`);
    }
    assert.ok(f.html({}, locale).includes(businessText(locale, localMessages, "本地会话统计")));
  }
  assert.equal(JSON.stringify(fixture), before); assert.deepEqual(f.calls, ["list", "detail", "settings"]);
});
