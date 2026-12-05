import "reflect-metadata";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { BadRequestException, ConflictException, ForbiddenException, NotFoundException, ServiceUnavailableException, ValidationPipe } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { Prisma } from "@prisma/client";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import type { CampaignBusinessAccess, CampaignScope } from "./business-access.port";
import { campaignInput, CampaignListDto, CreateCampaignDto, EnsureGenerationCampaignDto, UpdateCampaignDto } from "./campaigns.dto";
import { CampaignsService } from "./campaigns.service";
import { CampaignsController } from "./campaigns.controller";

const req = { headers: { origin: "http://127.0.0.1:3655", "sec-fetch-site": "same-origin" } } as ClientRequest;
const template = () => ({ heading: "Saved heading", body: "Human-edited plain text", ctaText: "Contact us" });
const input = () => ({ enterpriseId: "enterprise-A", taskId: "task-A", generationId: "generation-A", resultRevision: 2, idempotencyKey: "campaign-unique-key-0001", template: template() });
const hash = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const payload = () => hash(["project-A", "enterprise-A", "member-A", "task-A", "generation-A", 2, template()]);
const stored = (patch: Record<string, unknown> = {}) => ({ id: "campaign-A", enterpriseId: "enterprise-A", taskId: "task-A", generationId: "generation-A", resultRevision: 2,
  sourceTaskRevision: 3, revision: 1, status: "draft", heading: "Saved heading", template: template(), sourceText: "Server saved source",
  synthetic: true, createdByMemberId: "member-A", createdAt: new Date("2026-11-28T00:00:00Z"), updatedAt: new Date("2026-11-28T00:00:00Z"), ...patch });
type Call = { sql: string; values: unknown[]; kind: string };
type Reply = unknown | ((call: Call) => unknown);
function fixture(replies: Reply[], options: { deny?: boolean; auditFail?: boolean; scope?: Partial<CampaignScope> } = {}) {
  const calls: Call[] = [], selections: Parameters<CampaignBusinessAccess["run"]>[2][] = [];
  let active = false, committed = 0;
  const invoke = async (kind: string, strings: TemplateStringsArray, ...values: unknown[]) => {
    assert.equal(active, true); const call = { kind, sql: strings.join("?"), values }; calls.push(call);
    assert.ok(replies.length, "Unexpected SQL: " + call.sql); const reply = replies.shift();
    if (reply instanceof Error) throw reply; return typeof reply === "function" ? reply(call) : reply;
  };
  const scope: CampaignScope = { tx: { $queryRaw: (s: TemplateStringsArray, ...v: unknown[]) => invoke("query", s, ...v),
    $executeRaw: (s: TemplateStringsArray, ...v: unknown[]) => invoke("execute", s, ...v), auditLog: { create: async () => { if (options.auditFail) throw new ServiceUnavailableException(); } } } as unknown as Prisma.TransactionClient,
    projectId: "project-A", enterpriseId: "enterprise-A", workspaceId: "workspace-A", memberId: "member-A", role: "user", recordVisibility: "own-or-assigned", synthetic: true,
    recordId: "task-A", ...options.scope };
  const access: CampaignBusinessAccess = { async run(_request, _action, selection, operation) {
    selections.push(selection); if (options.deny) throw new ForbiddenException(); active = true;
    try { const result = await operation(scope); if (options.auditFail) throw new ServiceUnavailableException(); committed++; return result; }
    finally { active = false; }
  } };
  const service = new CampaignsService(access);
  return { service, calls, selections, committed: () => committed, unused: () => replies.length,
    ensure: () => access.run(req,"operate",{ enterpriseId: "enterprise-A",kind: "marketing-task",event: "marketing-task.campaign-create",recordId: "task-A" },
      activeScope => service.ensureForGenerationInTransaction(activeScope,{ taskId: "task-A",generationId: "generation-A",resultRevision: 2 })) };
}
const source = [{ text: "Server saved source", sourceTaskRevision: 3 }];
const binding = (requestHash = payload()) => [{ id: "campaign-A", taskId: "task-A", requestHash }];

test("strict nested DTO rejects caller authority, absent template, executable fields and coercion", async () => {
  const pipe = new ValidationPipe({ expectedType: CreateCampaignDto, whitelist: true, forbidNonWhitelisted: true, transform: true });
  for (const patch of [{ role: "admin" }, { projectId: "foreign" }, { ownerMemberId: "foreign" }, { status: "approved" }, { synthetic: false },
    { template: undefined }, { template: null }, { template: [] }, { template: { ...template(), html: "<script>" } },
    { template: { ...template(), url: "https://external.invalid" } }, { template: { ...template(), heading: " " } },
    { resultRevision: "2" }, { resultRevision: 0 }, { resultRevision: 1001 }, { idempotencyKey: "short" }]) {
    assert.throws(() => campaignInput(CreateCampaignDto, { ...input(), ...patch }), BadRequestException);
    await assert.rejects(pipe.transform({ ...input(), ...patch }, { type: "body" }), BadRequestException);
  }
  for (const value of [[], true, "1e2", " 2 ", "", ["1"], "0", "1000001"]) assert.throws(() => campaignInput(CampaignListDto, { enterpriseId: "enterprise-A", page: value }), BadRequestException);
  assert.throws(() => campaignInput(CampaignListDto, { enterpriseId: "enterprise-A", status: "draft" }), BadRequestException);
  assert.throws(() => campaignInput(UpdateCampaignDto, { enterpriseId: "enterprise-A", expectedRevision: 1000, template: template() }), BadRequestException);
  assert.equal(campaignInput(CampaignListDto, { enterpriseId: "enterprise-A", page: "2" }).page, 2);
});

test("creation uses saved source SQL, original parent gate, bound key and a single immutable version", async () => {
  let newId: unknown;
  const f = fixture([source, (c: Call) => { newId = c.values[0]; return 1; }, (c: Call) => { assert.equal(c.values[0], newId); return 1; },
    () => [{ id: newId, taskId: "task-A", requestHash: payload() }], () => [stored({ id: newId })]]);
  const result = await f.service.create(req, input());
  assert.equal(f.unused(), 0); assert.equal(f.committed(), 1); assert.equal(result.sourceText, "Server saved source");
  assert.match(String(result.campaign.id), /^[a-f0-9-]{36}$/); assert.equal(result.campaign.status, "draft");
  assert.deepEqual(f.selections, [{ enterpriseId: "enterprise-A", kind: "marketing-task", event: "marketing-task.campaign-create", recordId: "task-A" }]);
  assert.match(f.calls[0].sql, /JOIN ai_itrade_marketing_result_version/); assert.match(f.calls[0].sql, /g.status = 'succeeded'/);
  assert.match(f.calls[0].sql, /v.ai_run_id = g.ai_run_id/); assert.match(f.calls[0].sql, /g.workspace_id =/);
  assert.match(f.calls[0].sql, /r.owner_member_id = .* OR EXISTS/s); assert.match(f.calls[0].sql, /a.enterprise_id = r.enterprise_id/);
  assert.ok(f.calls[1].values.includes("Server saved source")); assert.ok(f.calls[1].values.includes(payload()));
  assert.ok(f.calls[1].values.includes(hash(["project-A", "enterprise-A", "member-A", input().idempotencyKey])));
  assert.match(f.calls[1].sql, /ON CONFLICT \(project_id, enterprise_id, created_by_member_id, idempotency_key\) DO NOTHING/);
  assert.match(f.calls[2].sql, /INSERT INTO ai_itrade_campaign_version/);
  assert.equal(JSON.stringify(result).includes("requestHash"), false);
});

test("same key retries do not insert versions; changed payload/source conflicts", async () => {
  const retry = fixture([source, 0, binding(), [stored({ revision: 4 })]]);
  assert.equal((await retry.service.create(req, input())).campaign.revision, 4);
  assert.equal(retry.calls.some(c => /INSERT INTO ai_itrade_campaign_version/.test(c.sql)), false);
  for (const patch of [{ template: { ...template(), body: "Different" } }, { resultRevision: 1 }, { generationId: "other-generation" }, { taskId: "other-task" }]) {
    const changed = fixture([source, 0, binding()]);
    await assert.rejects(changed.service.create(req, { ...input(), ...patch }), ConflictException);
    assert.equal(changed.committed(), 0);
  }
});

test("missing/failed/foreign unsaved source never inserts a campaign and denial runs no SQL", async () => {
  const missing = fixture([[]]); await assert.rejects(missing.service.create(req, input()), NotFoundException);
  assert.equal(missing.calls.length, 1);
  for (const method of ["create", "detail", "update", "versions", "list"] as const) {
    const denied = fixture([], { deny: true });
    const call = method === "create" ? denied.service.create(req, input()) : method === "list" ? denied.service.list(req, { enterpriseId: "enterprise-A" })
      : method === "update" ? denied.service.update(req, "campaign-A", { enterpriseId: "enterprise-A", expectedRevision: 1, template: template() })
        : denied.service[method](req, "campaign-A", { enterpriseId: "enterprise-A" });
    await assert.rejects(call, ForbiddenException); assert.equal(denied.calls.length, 0);
  }
});

test("single reads require original gate to map trusted parent and SQL repeats full parent visibility", async () => {
  const unmapped = fixture([], { scope: { recordId: undefined } });
  await assert.rejects(unmapped.service.detail(req, "campaign-A", { enterpriseId: "enterprise-A" }), ServiceUnavailableException);
  const f = fixture([[stored()]]); await f.service.detail(req, "campaign-A", { enterpriseId: "enterprise-A" });
  assert.deepEqual(f.selections[0], { enterpriseId: "enterprise-A", kind: "marketing-task", event: "marketing-task.campaign-read", campaignId: "campaign-A" });
  assert.match(f.calls[0].sql, /c.source_record_id =/); assert.ok(f.calls[0].values.includes("task-A"));
  assert.match(f.calls[0].sql, /r.status = 'active'/); assert.match(f.calls[0].sql, /ai_itrade_record_assignment/);
});

test("list filters project/enterprise/active parent/owner-or-assigned before deterministic pagination", async () => {
  const f = fixture([[{ total: 0, items: [] }]]); const page = await f.service.list(req, { enterpriseId: "enterprise-A", page: "2", pageSize: "10" });
  assert.equal(page.page, 2); assert.equal(page.pageSize, 10); assert.equal(f.selections[0].recordId, undefined);
  const sql = f.calls[0].sql;
  assert.ok(sql.indexOf("r.owner_member_id") < sql.indexOf("LIMIT")); assert.match(sql, /ORDER BY "createdAt" DESC, id DESC LIMIT/);
  assert.match(sql, /c.project_id = .* AND c.enterprise_id =/s); assert.match(sql, /r.project_id = c.project_id AND r.enterprise_id = c.enterprise_id/);
  assert.ok(f.calls[0].values.includes(false), "ordinary user cannot select enterprise visibility");
});

test("updates append one version; stale/concurrent revisions cannot overwrite; audit errors return no success", async () => {
  const b = { enterpriseId: "enterprise-A", expectedRevision: 1, template: template() };
  const success = fixture([[stored()], 1, 1, [stored({ revision: 2 })]]);
  assert.equal((await success.service.update(req, "campaign-A", b)).campaign.revision, 2);
  assert.match(success.calls[1].sql, /status = 'draft' AND revision =/); assert.equal(success.calls[2].values[1], 2);
  for (const replies of [[[stored({ revision: 2 })]], [[stored()], 0]]) {
    const f = fixture(replies); await assert.rejects(f.service.update(req, "campaign-A", b), ConflictException);
    assert.equal(f.calls.some(c => /INSERT INTO ai_itrade_campaign_version/.test(c.sql)), false);
  }
  const failedAudit = fixture([[stored()], 1, 1, [stored({ revision: 2 })]], { auditFail: true });
  await assert.rejects(failedAudit.service.update(req, "campaign-A", b), ServiceUnavailableException); assert.equal(failedAudit.committed(), 0);
  const failedCreateAudit = fixture([source, 0, binding(), [stored()]], { auditFail: true });
  await assert.rejects(failedCreateAudit.service.create(req, input()), ServiceUnavailableException);
});

test("history reauthorizes parent and returns immutable snapshots with pagination", async () => {
  const f = fixture([[stored({ revision: 3 })], [{ revision: 2, template: template(), actorMemberId: "member-A", createdAt: new Date("2026-11-28T00:00:00Z") }]]);
  const result = await f.service.versions(req, "campaign-A", { enterpriseId: "enterprise-A", page: "2", pageSize: "1" });
  assert.equal(result.total, 3); assert.equal(result.items[0].revision, 2); assert.equal(f.selections[0].event, "marketing-task.campaign-versions");
  assert.match(f.calls[1].sql, /c.source_record_id =/); assert.match(f.calls[1].sql, /ORDER BY v.revision DESC LIMIT/);
});

test("write controller preserves original Origin requirement before dispatch", () => {
  let called = false;
  const controller = new CampaignsController({ create: () => { called = true; }, update: () => { called = true; } } as unknown as CampaignsService,
    new ConfigService({ webUrl: "http://127.0.0.1:3655" }));
  const foreign = { headers: { origin: "https://foreign.invalid" } } as ClientRequest;
  assert.throws(() => controller.create(foreign, input()), ForbiddenException);
  assert.throws(() => controller.update(foreign, "campaign-A", {}), ForbiddenException); assert.equal(called, false);
});

test("settlement ensures one original campaign and immutable version, replay preserves an edited activity", async () => {
  let insertedId: unknown;
  const initial = fixture([source,1,[],(call: Call) => { insertedId = call.values[0]; return 1; },1,() => [stored({ id: insertedId })]]);
  assert.equal((await initial.ensure()).campaign.id,insertedId);
  assert.equal(initial.calls.filter(call => /INSERT INTO ai_itrade_campaign_version/.test(call.sql)).length,1);
  assert.match(initial.calls[1].sql,/pg_advisory_xact_lock/);
  assert.equal(initial.calls[1].kind,"execute");
  assert.match(initial.calls[2].sql,/generation_id=/); assert.ok(initial.calls[2].values.includes("enterprise-A"));
  const replay = fixture([source,1,[{ id: "campaign-A" }],[stored({ revision: 7,template: { ...template(),body: "Edited activity" } })]]);
  const result = await replay.ensure(); assert.equal(result.campaign.revision,7); assert.equal(result.template.body,"Edited activity");
  assert.equal(replay.calls.filter(call => call.kind === "execute" && !call.sql.includes("pg_advisory_xact_lock")).length,0);
  const failed = fixture([[]]); await assert.rejects(failed.ensure(),NotFoundException); assert.equal(failed.calls.length,1);
  const foreign = fixture([],{ scope: { recordId: "task-B" } }); await assert.rejects(foreign.ensure(),NotFoundException); assert.equal(foreign.calls.length,0);
});

test("explicit saved-result ensure has a dedicated POST contract and naturally returns an existing source activity", async () => {
  const body = { enterpriseId: "enterprise-A",taskId: "task-A",generationId: "generation-A",resultRevision: 2 };
  for (const patch of [{ template: template() },{ resultRevision: "2" },{ ownerMemberId: "fake" },{ status: "succeeded" }]) {
    assert.throws(() => campaignInput(EnsureGenerationCampaignDto,{ ...body,...patch }),BadRequestException);
  }
  const existing = fixture([source,1,[{ id: "campaign-A" }],[stored({ revision: 4 })]]);
  assert.equal((await existing.service.ensureForGeneration(req,body)).campaign.revision,4);
  assert.equal(existing.selections[0].event,"marketing-task.campaign-ensure");
  assert.equal(existing.selections[0].recordId,"task-A"); assert.match(existing.calls[2].sql,/result_revision=/);
  assert.equal(existing.calls.filter(call => call.kind === "execute" && !call.sql.includes("pg_advisory_xact_lock")).length,0);
  const controller = new CampaignsController(existing.service,new ConfigService({ webUrl: "http://127.0.0.1:3655" }));
  assert.throws(() => controller.ensureForGeneration({ headers: { origin: "https://foreign.invalid" } } as ClientRequest,body),ForbiddenException);
});
