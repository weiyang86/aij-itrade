import "reflect-metadata";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { ForbiddenException, HttpException, NotFoundException, ServiceUnavailableException } from "@nestjs/common";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import { CampaignPublicationListDto, DirectPublishCampaignDto, PublishCampaignDto, WithdrawCampaignPublicationDto, campaignPublicationInput } from "./campaign-publication.dto";
import { CampaignPublicationService, publicationTemplateHash, safePublicationTemplate } from "./campaign-publication.service";
import type { CampaignPublicationBusinessAccess, CampaignPublicationScope, CampaignReview, PublicCampaignAccess, PublicCampaignAccessScope } from "./campaign-publication.ports";

const request = {} as ClientRequest;
const hash = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const template = { heading: "Approved heading", body: "Plain <script>alert(1)</script>\nBody", ctaText: "Contact us" };
const slug = "abcdefghijklmnopqrstuvwxyz123456";
const publish = { enterpriseId: "enterprise-A", campaignId: "campaign-A", reviewId: "review-A", expectedRevision: 2, idempotencyKey: "request-unique-0001" };
const withdraw = { enterpriseId: "enterprise-A", campaignId: "campaign-A", expectedPublicationRevision: 1, idempotencyKey: "withdraw-unique-0001" };
const row = (patch: Record<string, unknown> = {}) => ({ id: "publication-A", project_id: "project-A", enterprise_id: "enterprise-A", workspace_id: "workspace-A",
  campaign_id: "campaign-A", campaign_revision: 2, review_id: "review-A", source_record_id: "task-A", generation_id: "generation-A",
  source_task_revision: 3, result_revision: 4, template_hash: publicationTemplateHash(template), template, synthetic: true,
  published_by_member_id: "publisher-A", public_slug: slug, status: "published", revision: 1,
  idempotency_key: hash(["project-A", "enterprise-A", "publisher-A", publish.idempotencyKey]),
  request_hash: hash(["project-A", "enterprise-A", "publisher-A", publish.campaignId, publish.reviewId, publish.expectedRevision]),
  published_at: "2026-11-29T00:00:00Z", withdrawn_at: null, withdrawn_by_member_id: null, withdraw_idempotency_key: null, withdraw_request_hash: null,
  source_owner_member_id: "owner-A", reviewer_member_id: "reviewer-A", ...patch });
const approved = (patch: Partial<CampaignReview> = {}): CampaignReview => ({ id: "review-A", enterpriseId: "enterprise-A", campaignId: "campaign-A", campaignRevision: 2,
  taskId: "task-A", generationId: "generation-A", sourceTaskRevision: 3, resultRevision: 4, templateHash: publicationTemplateHash(template), template, synthetic: true,
  createdByMemberId: "creator-A", submittedByMemberId: "submitter-A", submittedAt: "2026-11-29T00:00:00Z", status: "approved", decisionRevision: 1,
  decision: { decision: "approved", reason: "Internal reason", reviewerMemberId: "reviewer-A", decidedAt: "2026-11-29T00:00:01Z" }, current: true, ...patch });
type SqlCall = { text: string; values: unknown[] };
function fixture(options: { queries?: unknown[][]; review?: CampaignReview; reviewError?: Error; actorError?: Error; gateError?: Error; auditError?: Error; executeCount?: number } = {}) {
  const queries = [...(options.queries ?? [])], calls: SqlCall[] = [], writes: SqlCall[] = [], selections: unknown[] = [], actors: unknown[] = [];
  let reviewCalls = 0, publicTransactions = 0;
  const tx = {
    $queryRaw: async (parts: TemplateStringsArray, ...values: unknown[]) => { calls.push({ text: parts.join("?"), values }); return queries.shift() ?? []; },
    $executeRaw: async (parts: TemplateStringsArray, ...values: unknown[]) => { writes.push({ text: parts.join("?"), values }); return options.executeCount ?? 1; },
  } as unknown as CampaignPublicationScope["tx"];
  const scope: CampaignPublicationScope = { tx, projectId: "project-A", enterpriseId: "enterprise-A", workspaceId: "workspace-A", memberId: "publisher-A",
    role: "user", recordVisibility: "own-or-assigned", synthetic: true, recordId: "task-A" };
  const gate: CampaignPublicationBusinessAccess = { async run(_r, action, selection, operation) {
    selections.push({ action, selection }); if (options.gateError) throw options.gateError;
    const value = await operation(scope); if (options.auditError) throw options.auditError; return value;
  } };
  const publicAccess: PublicCampaignAccess = {
    async run(_r, operation) { publicTransactions++; const value = await operation({ tx, projectId: scope.projectId }); if (options.auditError) throw options.auditError; return value; },
    async assertActors(s: PublicCampaignAccessScope, a) { assert.equal(s.tx, tx); actors.push(a); if (options.actorError) throw options.actorError; },
  };
  const service = new CampaignPublicationService(gate, { async requireApprovedSnapshot(s, id, campaignId, revision) {
    assert.equal(s, scope); assert.equal(id, publish.reviewId); assert.equal(campaignId, publish.campaignId); assert.equal(revision, publish.expectedRevision);
    reviewCalls++; if (options.reviewError) throw options.reviewError; return options.review ?? approved();
  } }, publicAccess);
  return { service, calls, writes, selections, actors, scope, get reviewCalls() { return reviewCalls; }, get publicTransactions() { return publicTransactions; } };
}
async function rejectsStatus(operation: Promise<unknown>, status: number) { await assert.rejects(operation, e => e instanceof HttpException && e.getStatus() === status); }
const publicQueries = (p: Record<string, unknown> = row()) => [[p], [p]];

test("strict DTO rejects caller authority, templates, malformed keys, permissive page conversion", () => {
  assert.equal(campaignPublicationInput(PublishCampaignDto, publish).expectedRevision, 2);
  for (const input of [{ ...publish, template }, { ...publish, memberId: "admin" }, { ...publish, current: true }, { ...publish, expectedRevision: "2" }, { ...publish, idempotencyKey: "short" }])
    assert.throws(() => campaignPublicationInput(PublishCampaignDto, input));
  for (const page of [true, [], "1e1", " 2", "01", "", 0]) assert.throws(() => campaignPublicationInput(CampaignPublicationListDto, { enterpriseId: "enterprise-A", page }));
  assert.equal(campaignPublicationInput(CampaignPublicationListDto, { enterpriseId: "enterprise-A", page: "2" }).page, 2);
  assert.throws(() => campaignPublicationInput(WithdrawCampaignPublicationDto, { ...withdraw, expectedPublicationRevision: 0 }));
});

test("publication requires exact current approved non-self snapshot inside the same original gate tx", async () => {
  const f = fixture({ queries: [[], [row()], [row()]] });
  const result = await f.service.publish(request, publish);
  assert.equal(result.status, "published"); assert.equal(f.reviewCalls, 1); assert.equal(f.writes.length, 1);
  assert.deepEqual(f.selections, [{ action: "operate", selection: { enterpriseId: "enterprise-A", kind: "marketing-task", campaignId: "campaign-A", event: "marketing-task.campaign-publication-publish" } }]);
  assert.equal(f.actors.length, 1); assert.equal(f.publicTransactions, 0);
  for (const patch of [{ status: "pending", decision: null, decisionRevision: 0 }, { status: "returned", decision: { ...approved().decision!, decision: "returned" } },
    { current: false }, { campaignRevision: 1 }, { campaignId: "campaign-B" }, { enterpriseId: "enterprise-B" }, { taskId: "task-B" },
    { synthetic: false }, { templateHash: "0".repeat(64) }, { decision: { ...approved().decision!, reviewerMemberId: "creator-A" } },
    { decision: { ...approved().decision!, reviewerMemberId: "submitter-A" } }] as Partial<CampaignReview>[]) {
    const rejected = fixture({ queries: [[]], review: approved(patch) });
    await rejectsStatus(rejected.service.publish(request, publish), 409); assert.equal(rejected.writes.length, 0);
  }
  const stale = fixture({ queries: [[]], reviewError: new ConflictForTest() });
  await assert.rejects(stale.service.publish(request, publish), ConflictForTest); assert.equal(stale.writes.length, 0);
});
class ConflictForTest extends Error {}

test("publish replays original record after withdrawal; mismatched input or competing review binding is 409", async () => {
  const old = row({ status: "withdrawn", revision: 2, withdrawn_at: "2026-11-29T01:00:00Z" });
  const f = fixture({ queries: [[old], [old]] });
  const result = await f.service.publish(request, publish);
  assert.equal(result.status, "withdrawn"); assert.equal(result.publicSlug, slug); assert.equal(f.reviewCalls, 0); assert.equal(f.writes.length, 0);
  await rejectsStatus(fixture({ queries: [[row({ request_hash: "different" })]] }).service.publish(request, publish), 409);
  await rejectsStatus(fixture({ queries: [[], []], executeCount: 0 }).service.publish(request, publish), 409);
});

test("withdraw is a same-parent locked CAS and retains keyed replay without reviving links", async () => {
  const retired = row({ status: "withdrawn", revision: 2, withdrawn_at: "2026-11-29T01:00:00Z", withdrawn_by_member_id: "publisher-A",
    withdraw_idempotency_key: hash(["project-A", "enterprise-A", "publisher-A", withdraw.idempotencyKey]),
    withdraw_request_hash: hash(["project-A", "enterprise-A", "publisher-A", "publication-A", "campaign-A", 1]) });
  const f = fixture({ queries: [[row()], [retired]] });
  assert.equal((await f.service.withdraw(request, "publication-A", withdraw)).revision, 2);
  assert.match(f.calls[0].text, /FOR UPDATE OF p/); assert.match(f.writes[0].text, /status='published' AND revision=/);
  assert.ok(f.calls[0].values.includes("workspace-A")); assert.ok(f.calls[0].values.includes("task-A"));
  const replay = fixture({ queries: [[retired]] }); await replay.service.withdraw(request, "publication-A", withdraw); assert.equal(replay.writes.length, 0);
  await rejectsStatus(fixture({ queries: [[row()]] }).service.withdraw(request, "publication-A", { ...withdraw, expectedPublicationRevision: 2 }), 409);
  await rejectsStatus(fixture({ queries: [[retired]] }).service.withdraw(request, "publication-A", { ...withdraw, idempotencyKey: "different-key-0001" }), 409);
});

test("private detail and list retain original gate and explicit enterprise/owner/assignment SQL filters", async () => {
  const denied = fixture({ gateError: new NotFoundException() });
  await rejectsStatus(denied.service.detail(request, "publication-A", { enterpriseId: "enterprise-B", campaignId: "campaign-A" }), 404);
  assert.equal(denied.calls.length, 0);
  const f = fixture({ queries: [[{ total: 1, items: [row()] }]] });
  assert.equal((await f.service.list(request, { enterpriseId: "enterprise-A" })).total, 1);
  for (const fragment of ["p.project_id=", "p.enterprise_id=", "p.workspace_id=", "r.owner_member_id=", "ai_itrade_record_assignment", "r.status='active'", "c.status='draft'"]) assert.ok(f.calls[0].text.includes(fragment));
  assert.ok(f.calls[0].values.includes(false)); // ordinary user never receives enterprise-wide SQL scope
});

test("public read allowlists fields and checks all current/source/approval bindings with held row locks", async () => {
  const f = fixture({ queries: publicQueries() });
  const result = await f.service.publicDetail({ method: "GET", path: `/public/plugins/ai-itrade/campaigns/${slug}` }, slug);
  assert.deepEqual(Object.keys(result).sort(), ["body", "ctaText", "heading", "publicationId", "publishedAt", "synthetic"]);
  assert.equal(result.body, template.body); assert.equal(f.publicTransactions, 1);
  assert.doesNotMatch(f.calls[0].text, /FOR SHARE/); // original membership locks precede parent/child locks
  const sql = f.calls[1].text;
  for (const fragment of ["p.project_id=", "p.public_slug=", "p.status='published'", "p.revision=1", "e.status='active'", "c.revision=p.campaign_revision",
    "t.revision=p.source_task_revision", "g.result_revision=p.result_revision", "rv.text=c.source_text", "d.decision='approved'", "a.template_hash=p.template_hash",
    "d.reviewer_member_id<>a.created_by_member_id", "d.reviewer_member_id<>a.submitted_by_member_id", "FOR SHARE OF e,r,c,t,g,a,d,p"]) assert.ok(sql.includes(fragment), fragment);
  assert.equal(f.actors.length, 2);
  assert.deepEqual(f.actors[0], { enterpriseId: "enterprise-A", workspaceId: "workspace-A", publisherMemberId: "publisher-A", reviewerMemberId: "reviewer-A", sourceRecordId: "task-A" });
});

test("invalid/missing/withdrawn/stale SQL results, unsafe templates and revoked stored actors are uniformly 404", async () => {
  const badSlug = fixture(); await rejectsStatus(badSlug.service.publicDetail({}, "../admin"), 404); assert.equal(badSlug.publicTransactions, 0);
  for (const queries of [[[]], [[row()], []]]) await rejectsStatus(fixture({ queries }).service.publicDetail({}, slug), 404);
  for (const p of [row({ template: { ...template, url: "https://invalid.test" } }), row({ template_hash: "0".repeat(64) }), row({ template: { ...template, body: "" } })])
    await rejectsStatus(fixture({ queries: publicQueries(p) }).service.publicDetail({}, slug), 404);
  const f = fixture({ queries: publicQueries(), actorError: new ForbiddenException() }); let callback = false;
  await rejectsStatus(f.service.withPublished({}, slug, async () => { callback = true; }), 404); assert.equal(callback, false);
});

test("C callback receives server-owned enterprise and the same tx; audit failure rejects result and callback errors propagate", async () => {
  const f = fixture({ queries: publicQueries(), auditError: new ServiceUnavailableException("Audit unavailable") });
  let callback = 0;
  await rejectsStatus(f.service.withPublished({ method: "POST" }, slug, async s => {
    callback++; assert.equal(s.tx, f.scope.tx); assert.equal(s.enterpriseId, "enterprise-A"); assert.equal(s.sourceOwnerMemberId, "owner-A");
    assert.deepEqual(s.template, template); assert.equal(Object.isFrozen(s.template), true); return "not committed";
  }), 503);
  assert.equal(callback, 1);
  const error = new Error("C insert failed"); await assert.rejects(fixture({ queries: publicQueries() }).service.withPublished({}, slug, async () => { throw error; }), e => e === error);
  await rejectsStatus(fixture({ queries: [[], [row()], [row()]], auditError: new ServiceUnavailableException() }).service.publish(request, publish), 503);
});

test("safe template permits literal text, forbids executable/URL fields and disallowed controls", () => {
  assert.equal(safePublicationTemplate(template), true);
  for (const value of [null, [], { ...template, href: "/admin" }, { ...template, body: "\x00" }, { ...template, heading: "x".repeat(161) }]) assert.equal(safePublicationTemplate(value), false);
});

test("Admin trusted same-tx validity reuses the original public rules without opening another Gate", async () => {
  const f = fixture({ queries: publicQueries() });
  const result = await f.service.withPublishedInTransaction({ tx: f.scope.tx, projectId: f.scope.projectId }, slug, async s => {
    assert.equal(s.tx, f.scope.tx); return { id: s.publicationId, source: s.sourceRecordId };
  });
  assert.deepEqual(result, { id: "publication-A", source: "task-A" });
  assert.equal(f.publicTransactions, 0); assert.equal(f.actors.length, 2); assert.equal(f.writes.length, 0);
  assert.ok(f.calls[1].text.includes("d.reviewer_member_id<>a.submitted_by_member_id"));
  const revoked = fixture({ queries: publicQueries(), actorError: new ForbiddenException() });
  await rejectsStatus(revoked.service.withPublishedInTransaction(revoked.scope, slug, async () => "must not return"), 403);
  const malformed = fixture();
  await rejectsStatus(malformed.service.withPublishedInTransaction(malformed.scope, "../bad", async () => "must not return"), 404);
  assert.equal(malformed.calls.length, 0);
});

const directBody = { enterpriseId: "enterprise-A",campaignId: "campaign-A",expectedRevision: 2,idempotencyKey: "direct-publish-0001" };
const directRow = (patch: Record<string,unknown> = {}) => row({ review_id: null,publication_mode: "direct",reviewer_member_id: null,
  request_hash: hash(["direct","project-A","enterprise-A","publisher-A","campaign-A",2]),
  idempotency_key: hash(["project-A","enterprise-A","publisher-A",directBody.idempotencyKey]),...patch });

test("explicit direct publication freezes current campaign source without calling or fabricating approval", async () => {
  assert.equal(campaignPublicationInput(DirectPublishCampaignDto,directBody).expectedRevision,2);
  for (const patch of [{ reviewId: "fake" },{ publicationMode: "reviewed" },{ template },{ expectedRevision: "2" },{ memberId: "other" }]) {
    assert.throws(() => campaignPublicationInput(DirectPublishCampaignDto,{ ...directBody,...patch }));
  }
  const snapshot = { campaign_id: "campaign-A",campaign_revision: 2,source_record_id: "task-A",generation_id: "generation-A",source_task_revision: 3,result_revision: 4,template,synthetic: true };
  const result = fixture({ queries: [[],[snapshot],[directRow()],[directRow()]] });
  const publication = await result.service.publishDirect(request,directBody);
  assert.equal(publication.reviewId,null); assert.equal(publication.publicationMode,"direct"); assert.equal(result.reviewCalls,0);
  assert.deepEqual([publication.taskId,publication.generationId,publication.sourceTaskRevision,publication.resultRevision],["task-A","generation-A",3,4]);
  assert.equal(result.writes.length,1); assert.match(result.writes[0].text,/NULL,'direct'/);
  assert.equal(JSON.stringify(result.writes).includes("campaign_review"),false);
  assert.deepEqual(result.actors[0],{ enterpriseId: "enterprise-A",workspaceId: "workspace-A",publisherMemberId: "publisher-A",reviewerMemberId: null,sourceRecordId: "task-A",publicationMode: "direct" });
  assert.equal((result.selections[0] as { selection: { event: string } }).selection.event,"marketing-task.campaign-publication-direct-publish");
  for (const fragment of ["t.revision=c.source_task_revision","g.result_revision=c.result_revision","rv.text=c.source_text","FOR SHARE OF e,r,c,t,g","ai_itrade_record_assignment"]) {
    assert.ok(result.calls[1].text.includes(fragment));
  }
});

test("direct publish rejects stale CAS and denied actors, keyed retry returns immutable withdrawn publication", async () => {
  const stale = fixture({ queries: [[],[]] }); await rejectsStatus(stale.service.publishDirect(request,directBody),409); assert.equal(stale.writes.length,0);
  const denied = fixture({ gateError: new ForbiddenException() }); await rejectsStatus(denied.service.publishDirect(request,directBody),403); assert.equal(denied.calls.length,0);
  const replayRow = directRow({ status: "withdrawn",revision: 2,withdrawn_at: "2026-12-05T00:00:00Z" });
  const replay = fixture({ queries: [[replayRow],[replayRow]] });
  assert.equal((await replay.service.publishDirect(request,directBody)).status,"withdrawn"); assert.equal(replay.writes.length,0);
  await rejectsStatus(fixture({ queries: [[directRow({ request_hash: "changed" })]] }).service.publishDirect(request,directBody),409);
});

test("direct public access uses the real slug and current source locks without approval joins", async () => {
  const result = fixture({ queries: publicQueries(directRow()) });
  const publicData = await result.service.publicDetail({},slug);
  assert.deepEqual(Object.keys(publicData).sort(),["body","ctaText","heading","publicationId","publishedAt","synthetic"]);
  assert.equal(result.actors.length,2); assert.match(result.calls[1].text,/p.publication_mode='direct' AND p.review_id IS NULL/);
  assert.doesNotMatch(result.calls[1].text,/campaign_review/); assert.match(result.calls[1].text,/FOR SHARE OF e,r,c,t,g,p/);
  const revoked = fixture({ queries: publicQueries(directRow()),actorError: new ForbiddenException() });
  await rejectsStatus(revoked.service.publicDetail({},slug),404);
  await rejectsStatus(fixture({ queries: [[directRow()],[]] }).service.publicDetail({},slug),404);
  await rejectsStatus(fixture({ queries: publicQueries(directRow({ review_id: "fake" })) }).service.publicDetail({},slug),404);
});
