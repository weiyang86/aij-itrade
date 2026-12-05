import "reflect-metadata";
import assert from "node:assert/strict";
import { test } from "node:test";
import { createHash } from "node:crypto";
import { BadRequestException, ConflictException, ForbiddenException, HttpException, NotFoundException, ServiceUnavailableException } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import { MarketingEnterpriseQueryDto } from "../marketing-tasks/marketing-tasks.dto";
import { CreateManualLeadDto, LeadListDto, SubmitLeadDto, UpdateLeadDto, leadInput, normalizeLeadEmailV1 } from "./leads.dto";
import { LeadsService } from "./leads.service";
import { leadCsv, leadCsvCell } from "./leads-csv";
import type { LeadBusinessAccess, LeadRateLimitPort, LeadScope, LeadSelection, PublishedCampaignPort, PublishedCampaignScope } from "./leads.ports";
const request = { correlationId: "lead-cid-1" } as ClientRequest;
const input = () => ({ contactName: "Synthetic Contact", email: "Synthetic.Lead+tag@EXAMPLE.INVALID", consent: true, company: "合成企业", phone: "+86 000000", message: "合成留资\n测试" });
const stored = (patch: Record<string, unknown> = {}) => ({ id: "lead-A", enterprise_id: "enterprise-A", publication_id: "publication-A", campaign_id: "campaign-A", source_record_id: "task-A",
  contact_name: "Synthetic Contact", email: "synthetic@example.invalid", company: "合成企业", phone: "00000", message: "合成留言", consent: true,
  consent_at: new Date("2026-11-29T00:00:00Z"), status: "new", note: "", revision: 1, synthetic: true,
  created_at: new Date("2026-11-29T00:00:00Z"), updated_at: new Date("2026-11-29T00:00:00Z"), ...patch });
type Call = { sql: string; values: unknown[]; kind: string };
type Reply = unknown | ((call: Call) => unknown);
function fixture(replies: Reply[] = [], options: { deny?: boolean; auditFail?: boolean; publicationUnavailable?: boolean; rateLimited?: boolean; noParent?: boolean } = {}) {
  const calls: Call[] = [], selections: { selection: LeadSelection; action: string }[] = [], audits: unknown[] = [], order: string[] = [];
  let active = false, commits = 0;
  const invoke = async (kind: string, sql: Prisma.Sql | TemplateStringsArray, ...values: unknown[]) => {
    assert.equal(active, true, "SQL must stay in the owner transaction");
    const call = { kind, sql: Array.isArray(sql) ? sql.join("?") : (sql as Prisma.Sql).sql, values: Array.isArray(sql) ? values : (sql as Prisma.Sql).values };
    calls.push(call); assert.ok(replies.length, "Unexpected SQL: " + call.sql); const reply = replies.shift();
    if (reply instanceof Error) throw reply; return typeof reply === "function" ? reply(call) : reply;
  };
  const tx = { $queryRaw: (sql: Prisma.Sql | TemplateStringsArray, ...v: unknown[]) => invoke("query", sql, ...v),
    $executeRaw: (sql: Prisma.Sql | TemplateStringsArray, ...v: unknown[]) => invoke("execute", sql, ...v), auditLog: { create: async (data: unknown) => {
      assert.equal(active, true); audits.push(data); if (options.auditFail) throw new ServiceUnavailableException(); return {};
    } } } as unknown as Prisma.TransactionClient;
  const scope: LeadScope = { tx, projectId: "project-A", enterpriseId: "enterprise-A", workspaceId: "workspace-A", memberId: "member-A", role: "user", recordVisibility: "own-or-assigned", synthetic: true,
    ...(options.noParent ? {} : { recordId: "task-A" }) };
  const publishedScope: PublishedCampaignScope = { tx, projectId: "project-A", enterpriseId: "enterprise-A", workspaceId: "workspace-A", publicationId: "publication-A", campaignId: "campaign-A", sourceRecordId: "task-A",
    sourceOwnerMemberId: "original-owner-A", synthetic: true, template: { heading: "Safe heading", body: "Safe body", ctaText: "Contact" }, publishedAt: "2026-11-29T00:00:00Z" };
  const access: LeadBusinessAccess = { async run(_r, action, selection, operation) {
    selections.push({ action, selection }); if (options.deny) throw new ForbiddenException(); active = true;
    try { const value = await operation(scope); if (options.auditFail) throw new ServiceUnavailableException(); commits++; return value; } finally { active = false; }
  } };
  const published: PublishedCampaignPort = { async withPublished(_r, _slug, operation) {
    order.push("published"); if (options.publicationUnavailable) throw new NotFoundException(); active = true;
    try { const value = await operation(publishedScope); commits++; return value; } finally { active = false; }
  } };
  const limiter: LeadRateLimitPort = { async assertAllowed() { order.push("rate"); if (options.rateLimited) throw new HttpException("rate", 429); } };
  return { service: new LeadsService(access, published, limiter), calls, selections, audits, order, commits: () => commits, unused: () => replies.length };
}

test("public DTO strictly rejects client authority, reserved unknown keys, invalid consent and plaintext violations", () => {
  for (const patch of [{ enterpriseId: "other" }, { workspaceId: "other" }, { publicationId: "other" }, { owner: "admin" }, { sourceRecordId: "task" }, { synthetic: false },
    { consent: false }, { consent: "true" }, { consent: 1 }, { email: "bad" }, { email: "用户@example.invalid" }, { email: "a@例子.测试" },
    { contactName: " " }, { contactName: "<script>" }, { contactName: "name\nline" }, { contactName: "a".repeat(101) }, { company: null }, { phone: null }, { message: null },
    { company: "a".repeat(161) }, { phone: "a".repeat(41) }, { message: "a".repeat(2001) }, { message: "hidden" + String.fromCharCode(0) }, { constructor: "ignored by transformer" }]) {
    assert.throws(() => leadInput(SubmitLeadDto, { ...input(), ...patch }), BadRequestException);
  }
  assert.throws(() => leadInput(SubmitLeadDto, JSON.parse('{"contactName":"Synthetic","email":"a@example.invalid","consent":true,"__proto__":{"role":"admin"}}')), BadRequestException);
  for (const value of [null, [], true, "value"]) assert.throws(() => leadInput(SubmitLeadDto, value), BadRequestException);
  assert.equal(leadInput(SubmitLeadDto, { ...input(), message: "first\r\nsecond" }).message, "first\nsecond");
  const minimal = leadInput(SubmitLeadDto, { contactName: " Contact ", email: " A@EXAMPLE.INVALID ", consent: true });
  assert.equal(minimal.contactName, "Contact"); assert.equal(minimal.email, "A@EXAMPLE.INVALID");
});
test("email normalization v1 folds case/edge whitespace and preserves provider-specific dots and plus tags", () => {
  assert.equal(normalizeLeadEmailV1("  Synthetic.Lead+TAG@EXAMPLE.INVALID  "), "synthetic.lead+tag@example.invalid");
  assert.notEqual(normalizeLeadEmailV1("a+b@example.invalid"), normalizeLeadEmailV1("a@example.invalid"));
  assert.notEqual(normalizeLeadEmailV1("a.b@example.invalid"), normalizeLeadEmailV1("ab@example.invalid"));
});
test("list/update DTO rejects coercion and extra authority; follow-up note/status/revision are required", () => {
  for (const page of [true, " 2 ", "1e2", [], "0", "1000001"]) assert.throws(() => leadInput(LeadListDto, { enterpriseId: "e", page }), BadRequestException);
  assert.equal(leadInput(LeadListDto, { enterpriseId: "e", page: "2" }).page, 2);
  for (const patch of [{ expectedRevision: "1" }, { expectedRevision: 0 }, { expectedRevision: 2147483647 }, { status: "published" }, { note: undefined }, { note: null }, { owner: "a" }, { leadId: "a" }]) {
    assert.throws(() => leadInput(UpdateLeadDto, { enterpriseId: "e", expectedRevision: 1, status: "contacted", note: "", ...patch }), BadRequestException);
  }
  assert.throws(() => leadInput(MarketingEnterpriseQueryDto, { enterpriseId: "e", status: "new" }), BadRequestException);
});
test("public submit uses rate owner first and only server publication scope in the same tx; no member impersonation or PII audit", async () => {
  const f = fixture([1]); const value = await f.service.submit(request, "published-slug", input());
  assert.deepEqual(f.order, ["rate", "published"]); assert.deepEqual(value, { received: true }); assert.equal(f.commits(), 1);
  for (const binding of ["project-A", "enterprise-A", "workspace-A", "publication-A", "campaign-A", "task-A", "lead-cid-1", "synthetic.lead+tag@example.invalid"]) assert.ok(f.calls[0].values.includes(binding));
  assert.match(f.calls[0].sql, /ON CONFLICT \(project_id,publication_id,normalized_email\) DO NOTHING/);
  assert.doesNotMatch(f.calls[0].sql, /created_by_member|owner_member|UPDATE/);
  const audit = JSON.stringify(f.audits); assert.equal(audit.includes(input().email), false); assert.equal(audit.includes(input().contactName), false); assert.equal(audit.includes(input().message), false);
  assert.equal(audit.includes('"userId"'), false); assert.equal(f.unused(), 0);
});
test("duplicate changed payload uniformly acknowledges without reading or overwriting original contact/follow-up", async () => {
  const f = fixture([0]); const value = await f.service.submit(request, "slug", { ...input(), contactName: "Different Synthetic", message: "Different message" });
  assert.deepEqual(value, { received: true }); assert.equal(f.calls.length, 1); assert.equal(f.calls[0].kind, "execute"); assert.equal(f.commits(), 1);
});
test("rate denial and unavailable/withdrawn publication never enter the insert callback", async () => {
  const limited = fixture([], { rateLimited: true }); await assert.rejects(limited.service.submit(request, "slug", input()), (e: HttpException) => e.getStatus() === 429);
  assert.deepEqual(limited.order, ["rate"]); assert.equal(limited.calls.length, 0);
  const missing = fixture([], { publicationUnavailable: true }); await assert.rejects(missing.service.submit(request, "slug", input()), NotFoundException);
  assert.equal(missing.calls.length, 0); assert.equal(missing.audits.length, 0);
});
test("public audit failure prevents a success return and owner transaction commit", async () => {
  const f = fixture([1], { auditFail: true }); await assert.rejects(f.service.submit(request, "slug", input()), ServiceUnavailableException); assert.equal(f.commits(), 0);
});
test("collection SQL uses current parent owner/assignment and accurate publication bindings; withdrawn history remains readable", async () => {
  const f = fixture([[{ total: 1, items: [stored()] }]]); const value = await f.service.list(request, { enterpriseId: "enterprise-A", page: "1", status: "new" });
  assert.equal(value.items[0].contactName, "Synthetic Contact"); assert.equal(value.items[0].createdAt, "2026-11-29T00:00:00.000Z");
  assert.deepEqual(f.selections, [{ action: "view", selection: { enterpriseId: "enterprise-A", kind: "marketing-task", event: "marketing-task.lead-list" } }]);
  const query = f.calls[0].sql;
  assert.match(query, /r.owner_member_id=.* OR EXISTS/s); assert.match(query, /a.enterprise_id=r.enterprise_id/); assert.match(query, /p.source_record_id=l.source_record_id/);
  assert.match(query, /p.workspace_id=l.workspace_id/); assert.doesNotMatch(query, /p.status='published'|source_owner_member_id/);
  assert.ok(f.calls[0].values.includes(false)); assert.equal(f.unused(), 0);
});
test("detail requires gate-resolved parent and still applies current scope; browser parent selectors rejected", async () => {
  const f = fixture([[stored()], []]); const value = await f.service.detail(request, "lead-A", { enterpriseId: "enterprise-A" });
  assert.equal(value.lead.id, "lead-A"); assert.deepEqual(f.selections[0].selection, { enterpriseId: "enterprise-A", kind: "marketing-task", event: "marketing-task.lead-read", leadId: "lead-A" });
  assert.match(f.calls[0].sql, /l.source_record_id=/); assert.ok(f.calls[0].values.includes("task-A"));
  const noParent = fixture([], { noParent: true }); await assert.rejects(noParent.service.detail(request, "lead-A", { enterpriseId: "enterprise-A" }), ServiceUnavailableException);
  assert.equal(noParent.calls.length, 0);
  assert.throws(() => f.service.detail(request, "lead-A", { enterpriseId: "enterprise-A", sourceRecordId: "other" }), BadRequestException);
});
test("follow-up CAS appends one immutable revision and writes minimal AuditLog before returning", async () => {
  const change = { revision: 2, status: "contacted", note: "Synthetic follow-up", actorMemberId: "member-A", createdAt: new Date("2026-11-29T01:00:00Z") };
  const f = fixture([[stored()], [], 1, 1, [stored({ revision: 2, status: "contacted", note: change.note })], [change]]);
  const value = await f.service.update(request, "lead-A", { enterpriseId: "enterprise-A", expectedRevision: 1, status: "contacted", note: change.note });
  assert.equal(value.lead.revision, 2); assert.equal(value.changes[0].note, change.note); assert.equal(f.commits(), 1);
  assert.equal(f.selections[0].action, "operate"); assert.match(f.calls[2].sql, /AND revision=/); assert.match(f.calls[3].sql, /INSERT INTO ai_itrade_lead_change/);
  assert.equal(JSON.stringify(f.audits).includes(change.note), false); assert.equal(JSON.stringify(f.audits).includes('"revision":2'), true); assert.equal(f.unused(), 0);
});
test("stale expected revision and CAS race return 409 without an appended change", async () => {
  const stale = fixture([[stored({ revision: 2 })], []]); await assert.rejects(stale.service.update(request, "lead-A", { enterpriseId: "enterprise-A", expectedRevision: 1, status: "contacted", note: "keep this" }), ConflictException);
  assert.equal(stale.calls.length, 2); assert.equal(stale.commits(), 0);
  const race = fixture([[stored()], [], 0]); await assert.rejects(race.service.update(request, "lead-A", { enterpriseId: "enterprise-A", expectedRevision: 1, status: "contacted", note: "keep this" }), ConflictException);
  assert.equal(race.calls.length, 3); assert.equal(race.audits.length, 0);
});
test("follow-up audit failure returns no result and does not commit fixture transaction", async () => {
  const f = fixture([[stored()], [], 1, 1], { auditFail: true }); await assert.rejects(f.service.update(request, "lead-A", { enterpriseId: "enterprise-A", expectedRevision: 1, status: "closed", note: "Synthetic note" }), ServiceUnavailableException);
  assert.equal(f.commits(), 0); assert.equal(f.unused(), 0);
});
test("original denied read/update/export cannot query, return contacts, or create export payload", async () => {
  const f = fixture([], { deny: true });
  await assert.rejects(f.service.list(request, { enterpriseId: "enterprise-other" }), ForbiddenException);
  await assert.rejects(f.service.detail(request, "lead-other", { enterpriseId: "enterprise-other" }), ForbiddenException);
  await assert.rejects(f.service.update(request, "lead-other", { enterpriseId: "enterprise-other", expectedRevision: 1, status: "new", note: "" }), ForbiddenException);
  await assert.rejects(f.service.export(request, { enterpriseId: "enterprise-other" }), ForbiddenException);
  assert.equal(f.calls.length, 0); assert.equal(f.selections[3].action, "export"); assert.equal(f.commits(), 0);
});
test("CSV quotes commas/newlines/quotes and neutralizes formula operators and tab-prefix attacks", () => {
  assert.equal(leadCsvCell('one,"two"\r\nthree'), '"one,""two""\nthree"');
  for (const dangerous of ["=1+1", "+1+1", "-1+1", "@SUM(A1)", "  =SUM(A1)", "\tvalue", "\n=1"]) assert.ok(leadCsvCell(dangerous).startsWith('"\''));
  assert.equal(leadCsv([["a", "b"], ["x", "y"]]), '\ufeff"a","b"\r\n"x","y"\r\n');
});
test("authorized export is JSON data after original export gate, complete current scoped records only", async () => {
  const f = fixture([[stored({ contact_name: "=HYPERLINK(1)", message: 'first, "second"\nthird', note: "@SUM(A1)" })]]);
  const result = await f.service.export(request, { enterpriseId: "enterprise-A" });
  assert.equal(result.filename, "leads-enterprise-A.csv"); assert.equal(result.total, 1); assert.equal(result.contentType, "text/csv;charset=utf-8"); assert.equal(result.enterpriseId, "enterprise-A");
  assert.ok(result.csv.includes("'=HYPERLINK(1)")); assert.ok(result.csv.includes('first, ""second""\nthird')); assert.ok(result.csv.includes("'@SUM(A1)"));
  assert.deepEqual(f.selections[0], { action: "export", selection: { enterpriseId: "enterprise-A", kind: "marketing-task", event: "marketing-task.lead-export" } });
  assert.match(f.calls[0].sql, /ai_itrade_record_assignment/); assert.equal(f.commits(), 1);
});
test("export audit failure and oversized export fail closed without returning a partial download", async () => {
  const audit = fixture([[stored()]], { auditFail: true });
  await assert.rejects(audit.service.export(request, { enterpriseId: "enterprise-A" }), ServiceUnavailableException); assert.equal(audit.commits(), 0);
  const oversized = fixture([Array.from({ length: 2001 }, () => stored())]);
  await assert.rejects(oversized.service.export(request, { enterpriseId: "enterprise-A" }), BadRequestException); assert.equal(oversized.commits(), 0);
});

const manualInput = { enterpriseId: "enterprise-A",campaignId: "campaign-A",idempotencyKey: "manual-request-0001",contactName: "Contact",email: "contact@example.invalid",message: "Met at trade fair" };
const manualStored = () => stored({ publication_id: null,source: "manual",consent: null,consent_at: null,recorded_by_member_id: "member-A",recorded_by_name: "成员甲",
  request_hash: createHash("sha256").update(JSON.stringify(["campaign-A","Contact","contact@example.invalid","","","Met at trade fair"])).digest("hex") });

test("manual lead records truthful member provenance without public consent and keeps original parent gate", async () => {
  assert.equal(leadInput(CreateManualLeadDto,manualInput).campaignId,"campaign-A");
  for (const patch of [{ consent: true },{ source: "landing-form" },{ recordedByMemberId: "fake" },{ publicationId: "fake" },{ synthetic: false }]) {
    assert.throws(() => leadInput(CreateManualLeadDto,{ ...manualInput,...patch }),BadRequestException);
  }
  const result = fixture([[{ id: "campaign-A" }],1,[manualStored()],[manualStored()],[]]);
  const detail = await result.service.createManual(request,manualInput);
  assert.equal(detail.lead.source,"manual"); assert.equal(detail.lead.consent,null); assert.equal(detail.lead.consentAt,null); assert.equal(detail.lead.publicationId,null);
  assert.equal(detail.lead.recordedByMemberId,"member-A"); assert.equal(detail.lead.recordedByName,"成员甲");
  assert.deepEqual(result.selections[0],{ action: "operate",selection: { enterpriseId: "enterprise-A",kind: "marketing-task",event: "marketing-task.lead-create",campaignId: "campaign-A" } });
  assert.match(result.calls[1].sql,/NULL,NULL,'manual'/); assert.equal(result.audits.length,1);
  assert.doesNotMatch(JSON.stringify(result.audits),/contact@example.invalid|Met at trade fair/);
});

test("manual lead keyed replay never inserts contact changes, conflicts reject and audit failure returns no success", async () => {
  const replay = fixture([[{ id: "campaign-A" }],0,[manualStored()],[manualStored()],[]]);
  await replay.service.createManual(request,manualInput); assert.equal(replay.audits.length,0); assert.equal(replay.commits(),1);
  const conflict = fixture([[{ id: "campaign-A" }],0,[manualStored()]]);
  await assert.rejects(conflict.service.createManual(request,{ ...manualInput,message: "changed" }),ConflictException); assert.equal(conflict.commits(),0);
  const audit = fixture([[{ id: "campaign-A" }],1,[manualStored()]],{ auditFail: true });
  await assert.rejects(audit.service.createManual(request,manualInput),ServiceUnavailableException); assert.equal(audit.commits(),0);
  const foreign = fixture([],{ deny: true }); await assert.rejects(foreign.service.createManual(request,manualInput),ForbiddenException); assert.equal(foreign.calls.length,0);
  const missing = fixture([[]]); await assert.rejects(missing.service.createManual(request,manualInput),NotFoundException);
});

test("activity-filtered list and CSV include manual and landing leads through original current owner or assignment", async () => {
  const result = fixture([[{ total: 2,items: [manualStored(),stored()] }]]);
  const page = await result.service.list(request,{ enterpriseId: "enterprise-A",campaignId: "campaign-A" }); assert.equal(page.total,2);
  assert.match(result.calls[0].sql,/LEFT JOIN ai_itrade_campaign_publication/); assert.match(result.calls[0].sql,/l.campaign_id=/);
  assert.match(result.calls[0].sql,/r.owner_member_id=/); assert.ok(result.calls[0].values.includes("campaign-A"));
  const csv = await fixture([[manualStored()]]).service.export(request,{ enterpriseId: "enterprise-A",campaignId: "campaign-A" });
  assert.ok(csv.csv.includes('"manual"')); assert.ok(csv.csv.includes('"成员甲"')); assert.equal(csv.csv.includes("null"),false);
});
