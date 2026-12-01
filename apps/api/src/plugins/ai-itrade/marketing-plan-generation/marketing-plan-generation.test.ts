import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import { BadRequestException, ForbiddenException, HttpException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import { ITRADE_ENTRY_AUDIT } from "../entry-audit";
import { MarketingPlanGenerationController } from "./marketing-plan-generation.controller";
import { MarketingPlanGenerationService } from "./marketing-plan-generation.service";
import type { MarketingPlanGenerationOwnerPort, PlanGenerationExport } from "./owner.port";
import { PLAN_GENERATION_DETAIL_SAMPLE, PLAN_GENERATION_PAGE_SAMPLE, PLAN_GENERATION_SUBMIT_SAMPLE } from "./contract-sample";
import { serializePlanGenerationDetail } from "./serializer";

const sample = PLAN_GENERATION_DETAIL_SAMPLE, row = sample.generation, query = { enterpriseId: row.enterpriseId };
const request = { headers: { origin: "http://localhost:3655" }, correlationId: "test-original-cid" } as ClientRequest;
const exported: PlanGenerationExport = { format: "ai-itrade-marketing-result/v1", exportedAt: row.createdAt,
  generation: row, planBinding: sample.planBinding,
  source: { revision: row.sourceRevision, draft: { ...query, product: "合成设备", markets: ["欧洲"], countries: ["德国"], languages: ["中文"], goal: "推广产品与品牌" } },
  version: { revision: 1, text: "仅用于适配器契约测试，非真实生成。", origin: "generated", actorMemberId: "member-contract", runId: "run-contract",
    promptVersion: "itrade-marketing-copy/v1", createdAt: row.createdAt } };
function fixture(error?: unknown) {
  const calls: { method: string; args: unknown[] }[] = [];
  const call = <T>(method: string, value: T) => async (...args: unknown[]) => { calls.push({ method, args }); if (error) throw error; return value; };
  const owner: MarketingPlanGenerationOwnerPort = {
    submitFromPlan: call("submit", sample), listFromPlan: call("list", PLAN_GENERATION_PAGE_SAMPLE), detailFromPlan: call("detail", sample),
    refreshFromPlan: call("refresh", sample), saveFromPlan: call("save", sample), exportFromPlan: call("export", exported),
  };
  return { service: new MarketingPlanGenerationService(owner), calls };
}

test("all six operations delegate exact original identity, selectors and CAS to the root owner", async () => {
  const { service, calls } = fixture();
  assert.deepEqual(await service.submit(request, row.recordId, PLAN_GENERATION_SUBMIT_SAMPLE), sample);
  assert.deepEqual(await service.list(request, row.recordId, query), PLAN_GENERATION_PAGE_SAMPLE);
  await service.detail(request, row.recordId, row.id, query);
  await service.refresh(request, row.recordId, row.id, query);
  await service.save(request, row.recordId, row.id, { ...query, expectedResultRevision: 7, text: "  人工审阅  " });
  assert.deepEqual(await service.exportVersion(request, row.recordId, row.id, "1", query), exported);
  assert.deepEqual(calls.map(c => c.method), ["submit", "list", "detail", "refresh", "save", "export"]);
  for (const c of calls) { assert.equal(c.args[0], request); assert.equal(c.args[1], row.recordId); }
  assert.deepEqual({ ...calls[0].args[2] as object }, PLAN_GENERATION_SUBMIT_SAMPLE);
  assert.deepEqual({ ...calls[1].args[2] as object }, { ...query, page: 1, pageSize: 20 });
  assert.deepEqual({ ...calls[4].args[3] as object }, { ...query, expectedResultRevision: 7, text: "人工审阅" });
  assert.equal(calls[5].args[3], "1");
});

test("direct service calls reject forged content, source/actor/runtime fields and malformed saved selectors before owner", async () => {
  const { service, calls } = fixture();
  for (const patch of [{ content: {} }, { sources: [] }, { actorMemberId: "foreign" }, { runId: "foreign" }, { planId: "coriginal-id-is-not-a-new-plan-uuid" },
    { planRevision: 0 }, { planRevision: 1001 }, { planRevision: "1" }, { expectedSourceRevision: 0 }, { language: "unsupported" },
    { requestKey: "short" }, { requestKey: "abcdefghijklmnop\n" }, { enterpriseId: "enterprise\n" }]) {
    await assert.rejects(service.submit(request, row.recordId, { ...PLAN_GENERATION_SUBMIT_SAMPLE, ...patch }), BadRequestException);
  }
  for (const recordId of ["../foreign", "id\n", "", "x".repeat(129)]) await assert.rejects(service.submit(request, recordId, PLAN_GENERATION_SUBMIT_SAMPLE), BadRequestException);
  assert.equal(calls.length, 0);
});

test("list, read, edit, refresh and export retain strict direct-call validation", async () => {
  const { service, calls } = fixture();
  for (const input of [{ ...query, page: 0 }, { ...query, pageSize: 101 }, { ...query, sources: [] }, { enterpriseId: "id\n" }]) await assert.rejects(service.list(request, row.recordId, input), BadRequestException);
  await assert.rejects(service.detail(request, row.recordId, "id\n", query), BadRequestException);
  await assert.rejects(service.refresh(request, row.recordId, row.id, { ...query, authorMemberId: "foreign" }), BadRequestException);
  for (const patch of [{ expectedResultRevision: 0 }, { text: " " }, { text: "a".repeat(20001) }, { planRevision: 2 }]) {
    await assert.rejects(service.save(request, row.recordId, row.id, { ...query, expectedResultRevision: 1, text: "review", ...patch }), BadRequestException);
  }
  for (const revision of ["0", "01", "1001", "1\n", "1/foreign"]) await assert.rejects(service.exportVersion(request, row.recordId, row.id, revision, query), BadRequestException);
  assert.equal(calls.length, 0);
});

test("source denial, stale binding, audit failure and original unknown errors propagate without replacement result", async () => {
  for (const status of [401, 403, 404, 409, 503]) {
    const denied = new HttpException({ code: status === 503 ? "ORIGINAL_AUDIT_FAILED" : "ORIGINAL_SOURCE_DENIED" }, status), { service } = fixture(denied);
    for (const operation of [() => service.submit(request, row.recordId, PLAN_GENERATION_SUBMIT_SAMPLE), () => service.list(request, row.recordId, query),
      () => service.detail(request, row.recordId, row.id, query), () => service.refresh(request, row.recordId, row.id, query),
      () => service.save(request, row.recordId, row.id, { ...query, expectedResultRevision: 1, text: "review" }),
      () => service.exportVersion(request, row.recordId, row.id, "1", query)]) await assert.rejects(operation(), e => e === denied);
  }
});

test("producer keeps canonical original objects and projects only immutable source metadata", () => {
  const value = serializePlanGenerationDetail({ ...sample, planBinding: { ...sample.planBinding, hidden: "not-exported" } as typeof sample.planBinding });
  assert.equal(value.generation, sample.generation); assert.equal(value.versions, sample.versions);
  assert.equal(value.planBinding.sources[0].publicationId, null);
  assert.doesNotMatch(JSON.stringify(value), /hidden|not-exported|idempotencyKey|provider|apiKey/);
  for (const patch of [{ generationId: "foreign" }, { recordId: "foreign" }, { enterpriseId: "foreign" }, { sourceRevision: 999 }, { sources: [] }]) {
    assert.throws(() => serializePlanGenerationDetail({ ...sample, planBinding: { ...sample.planBinding, ...patch } }));
  }
});

test("controller reuses fixed original guard/audit routes and browser origin before mutation", async () => {
  const { service, calls } = fixture(), controller = new MarketingPlanGenerationController(service, new ConfigService({ webUrl: "http://localhost:3655" }));
  assert.equal(Reflect.getMetadata("path", MarketingPlanGenerationController), "client/plugins/ai-itrade/marketing-tasks/:recordId/plan-generations");
  for (const [method, action] of [["list", "view"], ["detail", "view"], ["submit", "operate"], ["refresh", "operate"], ["save", "operate"], ["export", "export"]] as const) {
    assert.equal(Reflect.getMetadata(ITRADE_ENTRY_AUDIT, controller[method]).action, action);
  }
  const cross = { ...request, headers: { origin: "https://foreign.invalid" } } as ClientRequest;
  assert.throws(() => controller.submit(cross, row.recordId, PLAN_GENERATION_SUBMIT_SAMPLE), ForbiddenException);
  assert.throws(() => controller.refresh(cross, row.recordId, row.id, query), ForbiddenException);
  assert.throws(() => controller.save(cross, row.recordId, row.id, { ...query, text: "review", expectedResultRevision: 1 }), ForbiddenException);
  assert.equal(calls.length, 0);
});

test("export headers remain absent until original export and audit succeed", async () => {
  const denied = new HttpException("audit failed", 503), { service } = fixture(denied);
  const controller = new MarketingPlanGenerationController(service, new ConfigService()), headers: unknown[] = [];
  await assert.rejects(controller.export(request, row.recordId, row.id, "1", query, { setHeader: (...args: unknown[]) => headers.push(args) } as never), e => e === denied);
  assert.equal(headers.length, 0);
});
