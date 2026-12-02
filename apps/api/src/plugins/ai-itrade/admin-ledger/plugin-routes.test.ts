import assert from "node:assert/strict";
import { test } from "node:test";
import { definePluginManifest } from "../../../plugin-runtime/plugin-manifest";
import { iTradePluginManifest } from "../ai-itrade-plugin";
const manifest = { manifestVersion: 2 as const, code: "ai-itrade", name: "AI-iTrade", version: "0.1.0", coreVersionRange: "^0.1.0",
  dependencies: {}, optionalDependencies: {}, permissions: [], menus: [], frontendRoutes: [], configSchema: {},
  migrations: [], lifecycle: {}, events: [], jobs: [], featureFlags: [] };
test("Only the two exact business ledger routes extend the existing iTrade host namespace", () => {
  for (const path of ["/admin/plugins/ai-itrade/records/marketing", "/admin/plugins/ai-itrade/records/trade"]) {
    assert.doesNotThrow(() => definePluginManifest({ ...manifest, frontendRoutes: [{ path }] }));
  }
  for (const path of ["/admin/plugins/ai-itrade/records/products", "/admin/plugins/ai-itrade/records/marketing/extra",
    "/admin/plugins/ai-itrade/records/marketing?all=true", "/admin/plugins/ai-itrade/records/%6darketing",
    "/admin/plugins/ai-itrade/records/../marketing", "/admin/plugins/other/records/marketing"]) {
    assert.throws(() => definePluginManifest({ ...manifest, frontendRoutes: [{ path }] }));
  }
  assert.throws(() => definePluginManifest({ ...manifest, code: "other", frontendRoutes: [{ path: "/admin/plugins/ai-itrade/records/marketing" }] }));
  assert.doesNotThrow(() => definePluginManifest({ ...manifest, frontendRoutes: [{ path: "/plugins/ai-itrade/known" }] }));
});
test("B13 registers one exact model metadata workbench without widening the admin namespace", () => {
  assert.doesNotThrow(() => definePluginManifest({ ...manifest, frontendRoutes: [{ path: "/admin/plugins/ai-itrade/model-operations" }] }));
  for (const path of ["/admin/plugins/ai-itrade/model-operations/secret", "/admin/plugins/ai-itrade/model-operations?all=true", "/admin/plugins/other/model-operations"]) {
    assert.throws(() => definePluginManifest({ ...manifest, frontendRoutes: [{ path }] }));
  }
});
test("B15 admits only the delivered exact enterprise directory route", () => {
  assert.ok(iTradePluginManifest.frontendRoutes.some(route => route.path === "/admin/plugins/ai-itrade/enterprise-ledger"));
  assert.doesNotThrow(() => definePluginManifest({ ...manifest, frontendRoutes: [{ path: "/admin/plugins/ai-itrade/enterprise-ledger" }] }));
  for (const path of ["/admin/plugins/ai-itrade/enterprise-ledger/all", "/admin/plugins/ai-itrade/enterprise-ledger?all=true", "/admin/plugins/other/enterprise-ledger"])
    assert.throws(() => definePluginManifest({ ...manifest, frontendRoutes: [{ path }] }));
});
test("B15 portal settings reuses the core permission without widening plugin routes", () => {
  assert.ok(iTradePluginManifest.frontendRoutes.some(route => route.path === "/admin/plugins/ai-itrade/plugin-settings"));
  for (const path of ["/admin/plugins/ai-itrade/plugin-settings/secret", "/admin/plugins/ai-itrade/plugin-settings?all=true", "/admin/plugins/other/plugin-settings"])
    assert.throws(() => definePluginManifest({ ...manifest, frontendRoutes: [{ path }] }));
});
test("B16 admits only the exact independently reviewed enterprise access page", () => {
  const path = "/admin/plugins/ai-itrade/admin-access-review";
  assert.ok(iTradePluginManifest.frontendRoutes.some(route => route.path === path && route.permissionCode === "plugin.ai-itrade.admin-access.view"));
  for (const other of [path + "/all", path + "?all=true", "/admin/plugins/other/admin-access-review"])
    assert.throws(() => definePluginManifest({ ...manifest, frontendRoutes: [{ path: other }] }));
});
test("B27 communication settings admits the exact delivered core-permission page without widening paths", () => {
  const path = "/admin/plugins/ai-itrade/communication-settings";
  assert.ok(iTradePluginManifest.frontendRoutes.some(route => route.path === path));
  for (const other of [path + "/secret", path + "?all=true", path + "/../plugin-settings", "/admin/plugins/other/communication-settings"])
    assert.throws(() => definePluginManifest({ ...manifest, frontendRoutes: [{ path: other }] }));
});
