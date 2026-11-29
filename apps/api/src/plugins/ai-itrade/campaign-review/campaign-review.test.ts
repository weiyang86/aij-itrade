import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import { createHash } from "node:crypto";
import { BadRequestException, ConflictException, ForbiddenException, NotFoundException, ServiceUnavailableException, ValidationPipe } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { Prisma } from "@prisma/client";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import { CAMPAIGN_REVIEW_PERMISSION, type CampaignReviewBusinessAccess, type CampaignReviewScope } from "./business-access.port";
import { campaignReviewInput, CampaignReviewListDto, CampaignReviewQueryDto, DecideCampaignReviewDto, SubmitCampaignReviewDto } from "./campaign-review.dto";
import { campaignTemplateHash, CampaignReviewService } from "./campaign-review.service";
import { CampaignReviewController } from "./campaign-review.controller";

const req = {} as ClientRequest;
const hash = (v: unknown) => createHash("sha256").update(JSON.stringify(v)).digest("hex");
const template = () => ({ heading: "<img onerror=alert(1)>", body: "Versioned safe plain text", ctaText: "Contact us" });
const submit = () => ({ enterpriseId: "enterprise-A", campaignId: "campaign-A", expectedRevision: 1, idempotencyKey: "review-request-key-A" });
const decide = () => ({ ...submit(), expectedDecisionRevision: 0, decision: "approved", reason: "Reviewed source and template" });
const current = (patch = {}) => ({ campaignId: "campaign-A", revision: 1, taskId: "task-A", generationId: "generation-A",
  sourceTaskRevision: 3, resultRevision: 2, taskRevision: 3, latestResultRevision: 2, template: template(), createdByMemberId: "creator-A", synthetic: true, ...patch });
const application = (patch = {}) => ({ id: "review-A", enterprise_id: "enterprise-A", campaign_id: "campaign-A", campaign_revision: 1,
  source_record_id: "task-A", generation_id: "generation-A", source_task_revision: 3, result_revision: 2,
  template_hash: campaignTemplateHash(template()), template: template(), synthetic: true,
  created_by_member_id: "creator-A", submitted_by_member_id: "submitter-A", submitted_at: "2026-11-29T12:00:00Z",
  idempotency_key: "private", request_hash: "private", decision: null, current: true, ...patch });
const decisionRow = (patch = {}) => ({ decision: "approved", reason: decide().reason, reviewer_member_id: "reviewer-A", decided_at: "2026-11-29T12:01:00Z",
  idempotency_key: hash(["project-A", "enterprise-A", "reviewer-A", decide().idempotencyKey]),
  request_hash: hash(["review-A", "campaign-A", 1, 0, "approved", decide().reason, "reviewer-A"]), ...patch });
const binding = (patch = {}) => ({ id: "review-A", campaignId: "campaign-A", revision: 1,
  requestHash: hash(["project-A", "enterprise-A", "reviewer-A", "campaign-A", 1, "task-A", "generation-A", 3, 2, campaignTemplateHash(template())]), ...patch });
type Call = { sql: string; values: unknown[]; kind: string };
type Reply = unknown | ((call: Call) => unknown);
function fixture(replies: Reply[], options: { deny?: boolean; auditFail?: boolean; scope?: Partial<CampaignReviewScope> } = {}) {
  const calls: Call[] = [], selections: Parameters<CampaignReviewBusinessAccess["run"]>[2][] = [], actions: string[] = [];
  let active = false, commits = 0;
  const invoke = async (kind: string, strings: TemplateStringsArray, ...values: unknown[]) => {
    assert.equal(active, true); const call = { sql: strings.join("?"), values, kind }; calls.push(call);
    assert.ok(replies.length, "Unexpected SQL " + call.sql); const reply = replies.shift();
    if (reply instanceof Error) throw reply; return typeof reply === "function" ? reply(call) : reply;
  };
  const scope: CampaignReviewScope = { tx: { $queryRaw: (s: TemplateStringsArray, ...v: unknown[]) => invoke("query", s, ...v),
    $executeRaw: (s: TemplateStringsArray, ...v: unknown[]) => invoke("execute", s, ...v) } as unknown as Prisma.TransactionClient,
    projectId: "project-A", enterpriseId: "enterprise-A", workspaceId: "workspace-A", memberId: "reviewer-A", role: "user", recordVisibility: "own-or-assigned",
    synthetic: true, recordId: "task-A", ...options.scope };
  const access: CampaignReviewBusinessAccess = { async run(_request, action, selection, operation) {
    actions.push(action); selections.push(selection); if (options.deny) throw new ForbiddenException(); active = true;
    try { const result = await operation(scope); if (options.auditFail) throw new ServiceUnavailableException(); commits++; return result; }
    finally { active = false; }
  } };
  return { service: new CampaignReviewService(access), scope, calls, selections, actions, commits: () => commits, unused: () => replies.length,
    async within<T>(operation: (s: CampaignReviewScope) => Promise<T>) { active = true; try { return await operation(scope); } finally { active = false; } } };
}

test("strict service and Nest DTO reject caller authority, malformed paging and coercion", async () => {
  for (const [Dto, input] of [[SubmitCampaignReviewDto, submit()], [DecideCampaignReviewDto, decide()], [CampaignReviewQueryDto, { enterpriseId: "enterprise-A", campaignId: "campaign-A" }]] as const) {
    const pipe = new ValidationPipe({ expectedType: Dto, whitelist: true, forbidNonWhitelisted: true, transform: true });
    for (const patch of [{ memberId: "other" }, { reviewerMemberId: "other" }, { role: "admin" }, { workspaceId: "foreign" }, { templateHash: "a" }, { status: "approved" }, { campaignId: "../foreign" }]) {
      assert.throws(() => campaignReviewInput(Dto, { ...input, ...patch }), BadRequestException);
      await assert.rejects(pipe.transform({ ...input, ...patch }, { type: "body" }), BadRequestException);
    }
  }
  for (const patch of [{ expectedRevision: "1" }, { expectedRevision: 0 }, { expectedRevision: 1001 }, { idempotencyKey: "short" }, { idempotencyKey: " ".repeat(20) }])
    assert.throws(() => campaignReviewInput(SubmitCampaignReviewDto, { ...submit(), ...patch }), BadRequestException);
  for (const patch of [{ decision: "approve" }, { expectedDecisionRevision: "0" }, { expectedDecisionRevision: 2 }, { reason: " " }, { reason: "x".repeat(2001) }])
    assert.throws(() => campaignReviewInput(DecideCampaignReviewDto, { ...decide(), ...patch }), BadRequestException);
  for (const value of [true, [], ["1"], " 1 ", "1e2", "0", "1000001"]) assert.throws(() => campaignReviewInput(CampaignReviewListDto, { enterpriseId: "enterprise-A", page: value }), BadRequestException);
  assert.equal(campaignReviewInput(CampaignReviewListDto, { enterpriseId: "enterprise-A", page: "2" }).page, 2);
  assert.equal(campaignReviewInput(DecideCampaignReviewDto, { ...decide(), reason: "  reviewed  " }).reason, "reviewed");
});

test("submit binds immutable campaign/source/template using original transaction and idempotency", async () => {
  const f = fixture([[current()], 1, [binding()], [application()]]);
  const saved = await f.service.submit(req, submit());
  assert.equal(saved.status, "pending"); assert.equal(saved.decisionRevision, 0); assert.equal(saved.current, true); assert.equal(f.unused(), 0);
  assert.deepEqual(f.selections, [{ enterpriseId: "enterprise-A", kind: "marketing-task", event: "marketing-task.campaign-review-submit", campaignId: "campaign-A" }]);
  assert.deepEqual(f.actions, ["operate"]); assert.equal(f.commits(), 1);
  assert.match(f.calls[0].sql, /FOR SHARE OF c,t,g/); assert.match(f.calls[0].sql, /g.workspace_id=/); assert.match(f.calls[0].sql, /rv.ai_run_id=g.ai_run_id/);
  assert.match(f.calls[0].sql, /rv.text=c.source_text/); assert.match(f.calls[0].sql, /r.owner_member_id=.* OR EXISTS/s);
  assert.match(f.calls[1].sql, /INSERT INTO ai_itrade_campaign_review/); assert.match(f.calls[1].sql, /ON CONFLICT DO NOTHING/);
  assert.ok(f.calls[1].values.includes(campaignTemplateHash(template())));
  assert.ok(f.calls[1].values.includes(hash(["project-A", "enterprise-A", "reviewer-A", submit().idempotencyKey])));
  assert.equal(JSON.stringify(saved).includes("idempotency_key"), false); assert.equal(JSON.stringify(saved).includes("request_hash"), false);
  assert.equal(f.calls.some(c => /UPDATE ai_itrade_campaign\b/.test(c.sql)), false);
});

test("same submission key replays one application; alternate key/version payload conflicts", async () => {
  const replay = fixture([[current()], 0, [binding()], [application()]]);
  assert.equal((await replay.service.submit(req, submit())).id, "review-A");
  for (const bindings of [[], [binding({ requestHash: "different" })], [binding({ campaignId: "foreign" })], [binding({ revision: 2 })]]) {
    const f = fixture([[current()], 0, bindings]); await assert.rejects(f.service.submit(req, submit()), ConflictException); assert.equal(f.commits(), 0);
  }
});

test("changed campaign, task input or saved result revision rejects before insert", async () => {
  for (const patch of [{ revision: 2 }, { taskRevision: 4 }, { latestResultRevision: 3 }]) {
    for (const method of ["submit", "decide"] as const) {
      const f = fixture([[current(patch)]]);
      await assert.rejects(method === "submit" ? f.service.submit(req, submit()) : f.service.decide(req, "review-A", decide()), ConflictException);
      assert.equal(f.calls.length, 1); assert.equal(f.commits(), 0);
    }
  }
});

test("review gate denied operate/view never touches SQL; missing trusted parent fails closed", async () => {
  for (const method of ["submit", "decide", "detail", "list"] as const) {
    const f = fixture([], { deny: true });
    const call = method === "submit" ? f.service.submit(req, submit()) : method === "decide" ? f.service.decide(req, "review-A", decide())
      : method === "list" ? f.service.list(req, { enterpriseId: "enterprise-A" }) : f.service.detail(req, "review-A", { enterpriseId: "enterprise-A", campaignId: "campaign-A" });
    await assert.rejects(call, ForbiddenException); assert.equal(f.calls.length, 0);
  }
  const unmapped = fixture([], { scope: { recordId: undefined } });
  await assert.rejects(unmapped.service.submit(req, submit()), ServiceUnavailableException); assert.equal(unmapped.calls.length, 0);
  assert.equal(CAMPAIGN_REVIEW_PERMISSION, "plugin.ai-itrade.campaign.review");
});

test("creator AND submitter self-review forbidden within same ClientMember namespace", async () => {
  for (const memberId of ["creator-A", "submitter-A"]) {
    const f = fixture([[current()], [application()]], { scope: { memberId } });
    await assert.rejects(f.service.decide(req, "review-A", decide()), ForbiddenException);
    assert.equal(f.calls.some(c => c.kind === "execute"), false); assert.equal(f.commits(), 0);
  }
});

test("approve/return append exactly one immutable decision with expected CAS revision and fixed event", async () => {
  for (const decision of ["approved", "returned"] as const) {
    const row = decisionRow({ decision, request_hash: hash(["review-A", "campaign-A", 1, 0, decision, decide().reason, "reviewer-A"]) });
    const f = fixture([[current()], [application()], 1, [application({ decision: row })]]);
    const saved = await f.service.decide(req, "review-A", { ...decide(), decision });
    assert.equal(saved.status, decision); assert.equal(saved.decisionRevision, 1); assert.equal(saved.decision?.reviewerMemberId, "reviewer-A");
    assert.equal(f.selections[0].event, "marketing-task.campaign-review-decide"); assert.equal(f.actions[0], "operate");
    assert.match(f.calls[2].sql, /INSERT INTO ai_itrade_campaign_review_decision/); assert.match(f.calls[2].sql, /ON CONFLICT DO NOTHING/);
    assert.equal(f.calls.some(c => /UPDATE|DELETE/.test(c.sql)), false);
  }
  for (const row of [application({ current: false }), application({ campaign_revision: 2 }), application({ template_hash: "f".repeat(64) }),
    application({ source_record_id: "foreign" }), application({ generation_id: "foreign" }), application({ source_task_revision: 2 }),
    application({ result_revision: 1 }), application({ synthetic: false }), application({ created_by_member_id: "foreign" })]) {
    const f = fixture([[current()], [row]]); await assert.rejects(f.service.decide(req, "review-A", decide()), ConflictException);
  }
  const staleCAS = fixture([[current()], [application()]]);
  await assert.rejects(staleCAS.service.decide(req, "review-A", { ...decide(), expectedDecisionRevision: 1 }), ConflictException);
});

test("exact decision replay succeeds; changed payload/reviewer/key or concurrent winner cannot overwrite", async () => {
  const replay = fixture([[current()], [application({ decision: decisionRow() })]]);
  assert.equal((await replay.service.decide(req, "review-A", decide())).status, "approved");
  for (const patch of [{ decision: "returned" }, { reason: "Different" }, { idempotencyKey: "different-request-key" }, { expectedDecisionRevision: 1 }]) {
    const f = fixture([[current()], [application({ decision: decisionRow() })]]);
    await assert.rejects(f.service.decide(req, "review-A", { ...decide(), ...patch }), ConflictException); assert.equal(f.calls.length, 2);
  }
  const concurrent = fixture([[current()], [application()], 0, [application({ decision: decisionRow({ reviewer_member_id: "winner-B" }) })]]);
  await assert.rejects(concurrent.service.decide(req, "review-A", decide()), ConflictException); assert.equal(concurrent.commits(), 0);
  const sameWinner = fixture([[current()], [application()], 0, [application({ decision: decisionRow() })]]);
  assert.equal((await sameWinner.service.decide(req, "review-A", decide())).status, "approved");
});

test("original AuditLog failure rejects operation result, never commits a review success", async () => {
  const f = fixture([[current()], [application()], 1, [application({ decision: decisionRow() })]], { auditFail: true });
  await assert.rejects(f.service.decide(req, "review-A", decide()), ServiceUnavailableException); assert.equal(f.commits(), 0);
  const submitAudit = fixture([[current()], 1, [binding()], [application()]], { auditFail: true });
  await assert.rejects(submitAudit.service.submit(req, submit()), ServiceUnavailableException); assert.equal(submitAudit.commits(), 0);
});

test("read/list keep parent scope, deterministic pagination and historical decision without publication authority", async () => {
  const f = fixture([[application({ current: false, decision: decisionRow() })]]);
  const a = await f.service.detail(req, "review-A", { enterpriseId: "enterprise-A", campaignId: "campaign-A" });
  assert.equal(a.status, "approved"); assert.equal(a.current, false);
  assert.match(f.calls[0].sql, /a.campaign_id=/); assert.match(f.calls[0].sql, /c.source_record_id=/);
  assert.match(f.calls[0].sql, /r.project_id=c.project_id AND r.enterprise_id=c.enterprise_id/); assert.match(f.calls[0].sql, /x.member_id=/);
  const page = fixture([[{ total: 0, items: [] }]]);
  assert.equal((await page.service.list(req, { enterpriseId: "enterprise-A", page: "2", pageSize: "10" })).pageSize, 10);
  assert.deepEqual(page.selections[0], { enterpriseId: "enterprise-A", kind: "marketing-task", event: "marketing-task.campaign-review-list" });
  assert.ok(page.calls[0].sql.indexOf("r.owner_member_id") < page.calls[0].sql.indexOf("LIMIT"));
  assert.match(page.calls[0].sql, /ORDER BY submitted_at DESC,id DESC LIMIT/); assert.ok(page.calls[0].values.includes(false));
  const wrong = fixture([[]]); await assert.rejects(wrong.service.detail(req, "review-A", { enterpriseId: "enterprise-A", campaignId: "foreign" }), NotFoundException);
});

test("B approved snapshot port locks and rejects pending/returned/expired/different revision or corrupt hash", async () => {
  const ok = fixture([[current()], [application({ decision: decisionRow() })]]);
  const a = await ok.within(s => ok.service.requireApprovedSnapshot(s, "review-A", "campaign-A", 1));
  assert.equal(a.status, "approved"); assert.equal(a.templateHash, campaignTemplateHash(template()));
  assert.match(ok.calls[0].sql, /FOR SHARE OF c,t,g/);
  for (const row of [application(), application({ decision: decisionRow({ decision: "returned" }) }), application({ current: false, decision: decisionRow() })]) {
    const f = fixture([[current()], [row]]);
    await assert.rejects(f.within(s => f.service.requireApprovedSnapshot(s, "review-A", "campaign-A", 1)), ConflictException);
  }
  const stale = fixture([[current({ revision: 2 })]]);
  await assert.rejects(stale.within(s => stale.service.requireApprovedSnapshot(s, "review-A", "campaign-A", 1)), ConflictException);
  const corrupt = fixture([[application({ template_hash: "0".repeat(64) })]]);
  await assert.rejects(corrupt.service.detail(req, "review-A", { enterpriseId: "enterprise-A", campaignId: "campaign-A" }), ServiceUnavailableException);
});

test("controller preserves original Origin and no-store metadata before write dispatch", () => {
  let calls = 0;
  const c = new CampaignReviewController({ submit: () => { calls++; }, decide: () => { calls++; } } as unknown as CampaignReviewService,
    new ConfigService({ webUrl: "http://127.0.0.1:3655" }));
  const foreign = { headers: { origin: "https://foreign.invalid" } } as ClientRequest;
  assert.throws(() => c.submit(foreign, submit()), ForbiddenException);
  assert.throws(() => c.decide(foreign, "review-A", decide()), ForbiddenException); assert.equal(calls, 0);
  c.submit({ headers: { origin: "http://127.0.0.1:3655" } } as ClientRequest, submit()); assert.equal(calls, 1);
  assert.deepEqual(Reflect.getMetadata("__headers__", CampaignReviewController.prototype.detail), [{ name: "Cache-Control", value: "private, no-store" }]);
});

// A transactional in-memory port, not PostgreSQL or real RBAC/AuditLog integration evidence.
// The original gate serializes the same parent; only its successful commit exposes a decision.
function transactionalPort() {
  let committed: ReturnType<typeof decisionRow> | null = null, failAudit = false, auditAttempts = 0;
  let queue: Promise<void> = Promise.resolve();
  const port: CampaignReviewBusinessAccess = { async run(request, _action, _selection, operation) {
    const previous = queue; let release = () => {};
    queue = new Promise<void>(resolve => { release = resolve; }); await previous;
    let staged = committed;
    const memberId = request.client!.id;
    const tx = {
      async $queryRaw(strings: TemplateStringsArray) {
        return strings.join("").includes('c.id AS "campaignId"') ? [current()] : [application({ decision: staged })];
      },
      async $executeRaw(_strings: TemplateStringsArray, ...values: unknown[]) {
        if (staged) return 0;
        staged = decisionRow({ decision: values[3], reason: values[4], reviewer_member_id: values[5], idempotency_key: values[6], request_hash: values[7] });
        return 1;
      },
    } as unknown as Prisma.TransactionClient;
    try {
      const result = await operation({ tx, projectId: "project-A", enterpriseId: "enterprise-A", workspaceId: "workspace-A", memberId,
        role: "user", recordVisibility: "own-or-assigned", synthetic: true, recordId: "task-A" });
      auditAttempts++; if (failAudit) throw new ServiceUnavailableException("audit failed");
      committed = staged; return result;
    } finally { release(); }
  } };
  return { service: new CampaignReviewService(port), decision: () => committed, audits: () => auditAttempts, failAudit(value: boolean) { failAudit = value; } };
}

test("parallel decision calls produce one committed winner and one conflict under parent serialization", async () => {
  const f = transactionalPort();
  const reviewerA = { client: { id: "reviewer-A" } } as ClientRequest, reviewerB = { client: { id: "reviewer-B" } } as ClientRequest;
  const results = await Promise.allSettled([
    f.service.decide(reviewerA, "review-A", decide()),
    f.service.decide(reviewerB, "review-A", { ...decide(), decision: "returned", idempotencyKey: "review-request-key-B" }),
  ]);
  assert.equal(results.filter(r => r.status === "fulfilled").length, 1);
  const failure = results.find(r => r.status === "rejected"); assert.ok(failure?.status === "rejected" && failure.reason instanceof ConflictException);
  assert.equal(f.decision()?.decision, "approved"); assert.equal(f.decision()?.reviewer_member_id, "reviewer-A"); assert.equal(f.audits(), 1);
});

test("failed audit discards staged decision and a later request can commit pending application", async () => {
  const f = transactionalPort(), request = { client: { id: "reviewer-A" } } as ClientRequest;
  f.failAudit(true); await assert.rejects(f.service.decide(request, "review-A", decide()), ServiceUnavailableException);
  assert.equal(f.decision(), null); f.failAudit(false);
  assert.equal((await f.service.decide(request, "review-A", decide())).status, "approved"); assert.equal(f.audits(), 2);
});
