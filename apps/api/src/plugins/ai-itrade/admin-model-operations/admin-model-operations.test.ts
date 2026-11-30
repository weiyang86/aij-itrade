import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import { BadRequestException, ForbiddenException, NotFoundException, ServiceUnavailableException, UnauthorizedException } from "@nestjs/common";
import type { AdminRequest } from "../../../auth/auth.types";
import { PERMISSIONS_KEY } from "../../../common/decorators/permissions.decorator";
import { AdminModelOperationsController } from "./admin-model-operations.controller";
import { AdminModelOperationsService } from "./admin-model-operations.service";
import { modelRunsQuery } from "./dto";
import { MODEL_OPERATIONS_EXPORT_PERMISSION, MODEL_OPERATIONS_READ_PERMISSION, type AdminModelOperationsOwner, type RunDetail } from "./owner.port";
import { runDetail } from "./projection";

const request = { user: { id: "sys-A" }, adminSession: { sessionId: "live-A" } } as AdminRequest;
const record = (patch: Record<string, unknown> = {}) => ({
  runId: "run-A", agentCode: "itrade.marketing", agentRevision: 2, catalogVersion: 3, status: "unknown", budgetStatus: "reserved",
  failureCode: "timeout", modelCode: "model-a", createdAt: "2026-11-29T00:00:00Z", completedAt: null, estimatedCostNanos: "3500000",
  promptVersion: null, durationMs: null, auditIds: [], source: null, sourceStatus: "unmapped",
  traces: [{ id: "trace-A", attempt: 1, capabilityCode: "text.generate", providerCode: "provider-a", modelCode: "model-a", status: "failed",
    failureCategory: "timeout", inputShape: { redacted: true, kind: "object", fieldCount: "1-4", raw: "PRIVATE" }, outputShape: null,
    promptTokens: null, completionTokens: null, cachedTokens: null, costAmountNanos: null, costCurrency: null, costSource: "unreported",
    startedAt: "2026-11-29T00:00:00Z", completedAt: null, correlationId: "PRIVATE", input: "PRIVATE", output: "PRIVATE" }],
  memberId: "PRIVATE", workspaceId: "PRIVATE", snapshot: { secret: "PRIVATE" }, input: "PRIVATE", output: "PRIVATE", ...patch,
});
function fixture(failure?: Error) {
  const calls: { method: string; request: AdminRequest; value: unknown }[] = [];
  const owner: AdminModelOperationsOwner = {
    async list(r, query) { calls.push({ method: "list", request: r, value: query }); if (failure) throw failure;
      return { items: [record() as RunDetail], page: query.page, pageSize: query.pageSize, total: 101 }; },
    async read(r, id) { calls.push({ method: "read", request: r, value: id }); if (failure) throw failure; return record() as RunDetail; },
    async export(r, id) { calls.push({ method: "export", request: r, value: id }); if (failure) throw failure; return record() as RunDetail; },
  };
  return { calls, owner, service: new AdminModelOperationsService(owner) };
}
test("strict pagination and original-compatible filters reject unknown scope/arrays/date ranges before owner access", async () => {
  assert.deepEqual(JSON.parse(JSON.stringify(modelRunsQuery({}))), { page: 1, pageSize: 25 });
  assert.equal(modelRunsQuery({ page: "3", pageSize: "50", status: "unknown", modelCode: "gpt-5.1", startAt: "2026-11-01T00:00:00+08:00" }).page, 3);
  for (const query of [null, [], JSON.parse('{"__proto__":{}}'), { constructor: "A" }, { enterpriseId: "A" }, { projectId: "B" }, { page: "0" }, { page: "1e2" }, { page: ["1"] }, { page: true },
    { pageSize: 101 }, { status: "all" }, { status: null }, { modelCode: ["gpt"] }, { startAt: "2026-02-30T00:00:00Z" },
    { startAt: "2026-11-01" }, { startAt: "2026-11-02T00:00:00Z", endAt: "2026-11-01T00:00:00Z" }]) {
    const f = fixture(); await assert.rejects(f.service.list(request, query), BadRequestException); assert.equal(f.calls.length, 0);
  }
});
test("each valid operation forwards original AdminRequest and exact query/id to its mandatory authorized owner", async () => {
  const f = fixture(); const page = await f.service.list(request, { page: "2", pageSize: "10", status: "failed", modelCode: "model-a" });
  await f.service.read(request, "run-A", {}); const exported = await f.service.export(request, "run-A", {});
  assert.deepEqual(f.calls.map(c => c.method), ["list", "read", "export"]);
  assert.ok(f.calls.every(c => c.request === request)); assert.equal(page.total, 101); assert.equal(page.page, 2); assert.equal(page.pageSize, 10);
  assert.deepEqual(JSON.parse(JSON.stringify(f.calls[0].value)), { page: 2, pageSize: 10, status: "failed", modelCode: "model-a" });
  assert.equal(exported.format, "ai-itrade.run-metadata.v1"); assert.equal(exported.redacted, true);
  assert.equal(JSON.stringify(exported).includes("PRIVATE"), false);
  assert.deepEqual(Object.keys(page.items[0]).sort(), ["agentCode", "agentRevision", "budgetStatus", "catalogVersion", "completedAt", "createdAt", "estimatedCostNanos", "failureCode", "modelCode", "runId", "status"]);
});
test("view/export independently fail closed for revoked sessions, permission, lifecycle, missing run or audit/storage failures", async () => {
  for (const failure of [new UnauthorizedException(), new ForbiddenException(), new NotFoundException(), new ServiceUnavailableException(), new Error("PRIVATE")]) {
    const f = fixture(failure);
    for (const action of [() => f.service.list(request, {}), () => f.service.read(request, "run-A", {}), () => f.service.export(request, "run-A", {})]) {
      await assert.rejects(action(), error => error === failure);
    }
    assert.equal(f.calls.length, 3);
  }
});
test("unknown and failed states stay truthful; unreported amounts/tokens remain null and Trace projection never widens original shape/code contract", () => {
  const run = runDetail(record()); assert.equal(run.status, "unknown"); assert.equal(run.budgetStatus, "reserved");
  assert.equal(run.estimatedCostNanos, "3500000"); assert.equal(run.traces[0].costAmountNanos, null); assert.equal(run.traces[0].promptTokens, null);
  assert.deepEqual(run.traces[0].inputShape, { redacted: true, kind: "object", fieldCount: "1-4" });
  const raw = record(); Object.assign(raw.traces[0], { providerCode: "PRIVATE/invalid", failureCategory: "PRIVATE", costAmountNanos: "0", costCurrency: "USD" });
  const t = runDetail(raw).traces[0]; assert.equal(t.providerCode, null); assert.equal(t.failureCategory, null);
  assert.equal(t.costAmountNanos, null); assert.equal(t.costCurrency, null);
  Object.assign(raw.traces[0], { costSource: "provider_reported", costAmountNanos: "0", costCurrency: "USD" });
  assert.equal(runDetail(raw).traces[0].costAmountNanos, "0"); assert.equal(runDetail(record({ status: "failed", budgetStatus: "released", estimatedCostNanos: "0" })).status, "failed");
});
test("source is absent without mapping/grant; only exact root-authorized relative ledger URLs survive projection", () => {
  for (const sourceStatus of ["unmapped", "unauthorized"]) {
    const result = runDetail(record({ sourceStatus, source: { kind: "marketing", href: "https://PRIVATE" }, title: "PRIVATE" }));
    assert.equal(result.source, null); assert.equal(result.sourceStatus, sourceStatus); assert.ok(!JSON.stringify(result).includes("PRIVATE"));
  }
  for (const kind of ["marketing", "trade"]) {
    const source = { kind, href: `/admin/plugins/ai-itrade/records/${kind}?enterpriseId=enterprise-A`, title: "PRIVATE" };
    assert.deepEqual(runDetail(record({ sourceStatus: "available", source })).source, { kind, href: source.href });
  }
  for (const href of ["https://evil", "//evil", "javascript:alert(1)", "/admin/plugins/ai-itrade/records/marketing?enterpriseId=A&next=//evil",
    "/admin/plugins/ai-itrade/records/trade?enterpriseId=A", "/admin/plugins/ai-itrade/records/marketing?enterpriseId=%2e%2e", "/admin/plugins/ai-itrade/records/marketing?enterpriseId=A#evil"]) {
    assert.throws(() => runDetail(record({ sourceStatus: "available", source: { kind: "marketing", href } })), ServiceUnavailableException);
  }
});
test("malformed pages, mismatched detail/export and invalid identifiers never fabricate success", async () => {
  const f = fixture();
  for (const id of ["../A", "A?next=x", "A/B", "", "A\r\nB"]) {
    await assert.rejects(f.service.read(request, id, {}), BadRequestException); await assert.rejects(f.service.export(request, id, {}), BadRequestException);
  }
  await assert.rejects(f.service.read(request, "run-A", { enterpriseId: "A" }), BadRequestException); assert.equal(f.calls.length, 0);
  await assert.rejects(f.service.read(request, "run-B", {}), ServiceUnavailableException);
  await assert.rejects(f.service.export(request, "run-B", {}), ServiceUnavailableException);
  f.owner.list = async () => ({ items: [], total: 0, page: 100, pageSize: 25 });
  await assert.rejects(f.service.list(request, {}), ServiceUnavailableException);
});
test("controller exposes exactly three GET routes with original Admin guard/plugin lifecycle and strict view/export permissions", () => {
  const c = AdminModelOperationsController;
  assert.equal(Reflect.getMetadata("path", c), "plugins/ai-itrade/admin/model-operations");
  assert.deepEqual(Reflect.getMetadata("__guards__", c).map((g: { name: string }) => g.name), ["ITradePrivateGuard", "ITradeAdminGuard", "PluginEnabledGuard"]);
  assert.equal(Reflect.getMetadata("__exceptionFilters__", c)[0].name, "ITradeExceptionFilter");
  for (const [method, path] of [["list", "runs"], ["read", "runs/:id"], ["export", "runs/:id/export"]] as const) {
    const fn = c.prototype[method]; assert.equal(Reflect.getMetadata("method", fn), 0); assert.equal(Reflect.getMetadata("path", fn), path);
    assert.deepEqual(Reflect.getMetadata(PERMISSIONS_KEY, fn), method === "export" ? [MODEL_OPERATIONS_READ_PERMISSION, MODEL_OPERATIONS_EXPORT_PERMISSION] : [MODEL_OPERATIONS_READ_PERMISSION]);
    assert.ok(Reflect.getMetadata("__headers__", fn).some((h: { name: string; value: string }) => h.name === "Cache-Control" && h.value === "private, no-store"));
  }
});
