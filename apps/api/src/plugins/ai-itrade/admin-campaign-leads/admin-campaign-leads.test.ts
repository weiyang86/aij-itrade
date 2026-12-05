import "reflect-metadata";
import assert from "node:assert/strict";
import { test } from "node:test";
import { BadRequestException, ForbiddenException, HttpException, NotFoundException, ServiceUnavailableException, UnauthorizedException, ValidationPipe,
  type ArgumentsHost, type ExecutionContext } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { ModuleRef, Reflector } from "@nestjs/core";
import { JwtService } from "@nestjs/jwt";
import type { Prisma } from "@prisma/client";
import type { AuthService } from "../../../auth/auth.service";
import type { AdminRequest } from "../../../auth/auth.types";
import { PERMISSIONS_KEY } from "../../../common/decorators/permissions.decorator";
import { JwtAuthGuard } from "../../../common/guards/jwt-auth.guard";
import { AdminAuthorizationGuard } from "../../../common/guards/admin-authorization.guard";
import { PermissionsGuard } from "../../../common/guards/permissions.guard";
import type { PermissionsService } from "../../../rbac/permissions.service";
import { ITradeExceptionFilter } from "../ai-itrade-exception.filter";
import { ITradeAdminGuard } from "../ai-itrade.guards";
import { ITRADE_ADMIN_LEDGER_ENTRY } from "../admin-entry-audit";
import type { AdminBusinessAccess, AdminBusinessScope, AdminPublicationValidity } from "./access.port";
import { AdminCampaignLeadsService } from "./admin-campaign-leads.service";
import { AdminCampaignLeadsController, AdminCampaignLeadsDirectoryController } from "./admin-campaign-leads.controller";
import { CAMPAIGN_LEADS_PERMISSION } from "./contracts";
import { producerSamples, sampleCampaignRow, sampleLeadRow } from "./contract.samples";
import { auditKind, campaignQuery, directoryKind, enterpriseQuery, leadQuery, pageQuery, recordId } from "./dto";
import { campaignDetail, campaignSummary, leadSummary } from "./serializers";

const request = { user: { id: "sys-sample", isSuperAdmin: true } } as AdminRequest;
const q = { enterpriseId: "enterprise-sample" };
type Sql = { sql: string; values: unknown[] };
type Selection = Parameters<AdminBusinessAccess["run"]>[1];
function fixture(replies: unknown[] = [], validity?: AdminPublicationValidity) {
  const calls: Sql[] = [], selections: Selection[] = [], directories: string[] = [];
  let denied: Error | undefined, commitError: Error | undefined, active = false;
  const tx = { async $queryRaw(sql: Sql) {
    assert.equal(active, true); assert.equal(typeof sql.sql, "string"); assert.ok(Array.isArray(sql.values));
    calls.push(sql); assert.ok(replies.length, "unexpected SQL"); const reply = replies.shift(); if (reply instanceof Error) throw reply; return reply;
  } } as unknown as Prisma.TransactionClient;
  const scope: AdminBusinessScope = { tx, projectId: "project-trusted", workspaceId: "workspace-trusted", enterpriseId: q.enterpriseId,
    actorSysUserId: "sys-sample", correlationId: "cid-sample" };
  const access: AdminBusinessAccess = {
    async directory(req, permission) {
      assert.equal(req, request); directories.push(permission); if (denied) throw denied;
      return { projectId: scope.projectId, enterprises: [{ id: q.enterpriseId, name: "Sample", synthetic: true }] };
    },
    async run(req, selection, operation) {
      assert.equal(req, request); selections.push(selection); if (denied) throw denied;
      active = true; try { const result = await operation(scope); if (commitError) throw commitError; return result; } finally { active = false; }
    },
  };
  return { service: new AdminCampaignLeadsService(access, validity), scope, calls, selections, directories,
    deny(error: Error) { denied = error; }, failCommit(error: Error) { commitError = error; }, unused: () => replies.length };
}
const campaign = () => structuredClone(sampleCampaignRow);
const lead = () => structuredClone(sampleLeadRow);
const status = (code: number) => (error: unknown) => error instanceof HttpException && error.getStatus() === code;

test("direct publications and manual leads retain original masked ledger representations", () => {
  const direct = campaign();
  direct.publication!.reviewId = null;
  assert.equal(campaignSummary(direct).publication!.reviewId, null);
  const manual = lead();
  manual.publicationId = null;
  const result = leadSummary(manual);
  assert.equal(result.publicationId, null);
  assert.equal(result.maskedEmail, "***@***");
  assert.throws(() => campaignSummary({ ...direct, publication: { ...direct.publication!, reviewId: undefined } } as unknown as typeof direct));
  assert.throws(() => leadSummary({ ...manual, publicationId: undefined } as unknown as typeof manual));
});

test("strict selection rejects caller authority, duplicates, malformed IDs, noncanonical bounds and unknown states", () => {
  assert.deepEqual(campaignQuery(q), { ...q, page: 1, pageSize: 20 });
  assert.deepEqual(leadQuery({ ...q, page: "2", pageSize: "50", campaignId: "c", status: "qualified" }),
    { ...q, page: 2, pageSize: 50, campaignId: "c", status: "qualified" });
  for (const parser of [campaignQuery, leadQuery, pageQuery]) {
    for (const input of [null, [], {}, { ...q, enterpriseId: [q.enterpriseId] }, { ...q, enterpriseId: "x' OR 1=1" },
      ...["projectId", "workspaceId", "actorSysUserId", "permission", "ownerMemberId", "synthetic", "contacts", "export", "constructor", "__proto__"].map(key => ({ ...q, [key]: "x" })),
      ...[null, true, 0, -1, 1.5, [], {}, "01", "1e2", " 1", "1.0", 1000001].map(page => ({ ...q, page })),
      ...[null, true, 0, 51, "1e1"].map(pageSize => ({ ...q, pageSize }))]) assert.throws(() => parser(input), BadRequestException);
  }
  for (const value of [null, [], "published", "withdrawn", "approved", "Draft"]) assert.throws(() => campaignQuery({ ...q, status: value }), BadRequestException);
  for (const value of [null, [], "draft", "unknown"]) assert.throws(() => leadQuery({ ...q, status: value }), BadRequestException);
  for (const input of [{ ...q, page: "1" }, { ...q, campaignId: "c" }]) assert.throws(() => enterpriseQuery(input), BadRequestException);
  for (const input of [{}, { kind: ["lead"] }, { kind: "campaign", enterpriseId: "e" }]) assert.throws(() => directoryKind(input), BadRequestException);
  assert.equal(directoryKind({ kind: "lead" }), "lead"); assert.equal(auditKind("campaigns"), "campaign");
  assert.throws(() => auditKind("campaign"), BadRequestException); assert.throws(() => recordId("https://external"), BadRequestException);
});

test("global ValidationPipe preserves Object queries for strict module rejection", async () => {
  const pipe = new ValidationPipe({ whitelist: true, transform: true });
  for (const [name, index] of [["campaigns", 1], ["campaign", 2], ["leads", 1], ["lead", 2], ["campaignAudit", 2], ["leadAudit", 2]] as const) {
    const metatype = Reflect.getMetadata("design:paramtypes", AdminCampaignLeadsController.prototype, name)[index];
    assert.equal(metatype, Object);
    const value = await pipe.transform({ ...q, workspaceId: "forged" }, { type: "query", metatype });
    assert.throws(() => enterpriseQuery(value), BadRequestException);
  }
});

test("campaign list binds exact enterprise/Workspace/source versions; count shares filtered scope; stable bounded page", async () => {
  const row = { ...campaign(), unapprovedPrivatePrompt: "SECRET", leads: [{ email: "PRIVATE" }] };
  const f = fixture([[{ total: 3, items: [row] }]]);
  const result = await f.service.campaigns(request, { ...q, status: "draft", page: "2", pageSize: "2" });
  assert.equal(result.total, 3); assert.equal(result.page, 2); assert.equal(result.items.length, 1);
  assert.equal(result.items[0].sourceTaskRevision, 2); assert.equal(result.items[0].taskCurrentRevision, 3);
  assert.equal(result.items[0].publication?.historicalState, "published"); assert.equal(result.items[0].publication?.currentValidity, "unknown");
  assert.equal(JSON.stringify(result).includes("SECRET"), false); assert.equal(JSON.stringify(result).includes("PRIVATE"), false);
  assert.deepEqual(f.selections, [{ enterpriseId: q.enterpriseId, permission: CAMPAIGN_LEADS_PERMISSION.campaign, action: "list" }]);
  const sql = f.calls[0];
  for (const value of ["project-trusted", q.enterpriseId, "workspace-trusted", "draft", 2]) assert.ok(sql.values.includes(value));
  for (const pattern of [/e\.workspace_id=\?/, /e\.status='active'/, /r\.status='active'/, /rv\.revision=c\.result_revision/,
    /rv\.text=c\.source_text/, /v\.revision=c\.revision/, /tv\.revision=c\.source_task_revision/,
    /count\(\*\)::int FROM scoped/, /ORDER BY "createdAt" DESC,id DESC LIMIT \? OFFSET \?/]) assert.match(sql.sql, pattern);
  for (const forbidden of ["ai_itrade_lead", "source_ref", "public_slug", "prompt_version AS", "draft AS", "FOR SHARE", "FOR UPDATE"]) assert.equal(sql.sql.includes(forbidden), false);
  assert.equal(f.unused(), 0);
});

test("lead projection only returns constant masks and actor/time followup; campaign source never includes body under lead permission", async () => {
  const poisoned = { ...lead(), email: "person@private.test", phone: "+8613900000000", contact_name: "PRIVATE PERSON", note: "PRIVATE NOTE",
    message: "PRIVATE MESSAGE", normalized_email: "PRIVATE HASH", rawIp: "127.1.2.3", campaign: { body: "PRIVATE BODY" } };
  const f = fixture([[{ total: 1, items: [poisoned] }]]);
  const result = await f.service.leads(request, { ...q, campaignId: "campaign-sample", status: "contacted" });
  assert.equal(result.items[0].maskedName, "***"); assert.equal(result.items[0].maskedEmail, "***@***"); assert.equal(result.items[0].maskedPhone, null);
  assert.deepEqual(result.items[0].followup, { state: "contacted", actorMemberId: "member-sample", changedAt: "2026-12-01T00:04:00.000Z" });
  for (const secret of ["PRIVATE", "private.test", "13900000000", "127.1.2.3"]) assert.equal(JSON.stringify(result).includes(secret), false);
  assert.deepEqual(f.selections, [{ enterpriseId: q.enterpriseId, permission: CAMPAIGN_LEADS_PERMISSION.lead, action: "list" }]);
  const sql = f.calls[0];
  for (const value of ["project-trusted", q.enterpriseId, "workspace-trusted", "campaign-sample", "contacted"]) assert.ok(sql.values.includes(value));
  assert.match(sql.sql, /p\.source_record_id=l\.source_record_id/); assert.match(sql.sql, /ch\.revision=l\.revision/);
  assert.match(sql.sql, /length\(l\.email\)>0/); assert.match(sql.sql, /l\.campaign_id=\?/);
  for (const forbidden of ["l.*", "template", "public_slug", "normalized_email", "l.note", "ch.note", "l.message", "headers", "raw_ip"]) assert.equal(sql.sql.includes(forbidden), false);
  assert.equal(sql.sql.includes("p.status='published'"), false, "withdrawn-publication leads remain historical reads");
});

test("details select exact original child ID; accurate saved template/result allowlist strips extra private JSON", async () => {
  const c = { ...campaign(), template: { ...campaign().template, prompt: "SECRET" }, sourceText: "SECRET" };
  const f = fixture([[c], [lead()]]);
  const detail = await f.service.campaign(request, "campaign-sample", q);
  assert.deepEqual(detail.template, sampleCampaignRow.template); assert.equal(detail.sourceResult.text, sampleCampaignRow.sourceResultText);
  assert.equal(JSON.stringify(detail).includes("SECRET"), false); assert.equal(f.calls[0].values.at(-1), "campaign-sample");
  const l = await f.service.lead(request, "lead-sample", q);
  assert.deepEqual(Object.keys(l), ["lead"]); assert.equal(f.calls[1].values.at(-1), "lead-sample");
  assert.deepEqual(f.selections.map(x => [x.permission, x.recordId]), [
    [CAMPAIGN_LEADS_PERMISSION.campaign, "campaign-sample"], [CAMPAIGN_LEADS_PERMISSION.lead, "lead-sample"],
  ]);
});

test("publication validity invokes original owner on same tx with bounded page IDs and preserves historical state", async () => {
  const calls: unknown[] = [];
  const port: AdminPublicationValidity = { async current(scope, selected) { calls.push({ scope, selected }); return { currentValidity: "invalid", reason: "source-changed" }; } };
  const f = fixture([[{ total: 1, items: [campaign()] }]], port);
  const result = await f.service.campaigns(request, q);
  assert.deepEqual(calls, [{ scope: f.scope, selected: { campaignId: "campaign-sample", publicationId: "publication-sample" } }]);
  assert.equal(result.items[0].publication?.historicalState, "published"); assert.equal(result.items[0].publication?.currentValidity, "invalid");
  const valid = fixture([[campaign()]], { current: async () => ({ currentValidity: "valid", reason: "current" }) });
  assert.equal((await valid.service.campaign(request, "campaign-sample", q)).campaign.publication?.currentValidity, "valid");
  const absent = fixture([[{ total: 1, items: [{ ...campaign(), publication: null }] }]], { current: async () => { throw new Error("unexpected owner call"); } });
  assert.equal((await absent.service.campaigns(request, q)).items[0].publication, null);
});

test("validity owner outages and contradictory/unsafe results reject safely, rather than assert current publication", async () => {
  for (const current of [async () => { throw new Error("PRIVATE SQL"); },
    async () => ({ currentValidity: "valid", reason: "withdrawn" }), async () => ({ currentValidity: "valid", reason: "PRIVATE REASON" })]) {
    const f = fixture([[campaign()]], { current } as AdminPublicationValidity);
    await assert.rejects(f.service.campaign(request, "campaign-sample", q), status(503));
  }
  const f = fixture([[{ ...campaign(), publication: { ...campaign().publication!, historicalState: "withdrawn" } }]],
    { current: async () => ({ currentValidity: "valid", reason: "current" }) });
  await assert.rejects(f.service.campaign(request, "campaign-sample", q), status(503));
});

for (const kind of ["campaigns", "leads"] as const) {
  test(`${kind} audit verifies existing scope first and reads only exact original resource/parent association and safe CID metadata`, async () => {
    const item = { id: "audit-sample", action: "ledger.detail", status: "success", actorId: "sys-sample", correlationId: "cid-sample",
      createdAt: "2026-12-01T00:00:00Z", beforeData: { secret: "PRIVATE" }, requestSummary: { token: "PRIVATE" }, ip: "PRIVATE" };
    const f = fixture([[{ marketingTaskId: "task-sample" }], [{ total: 1, items: [item] }]]);
    const page = await f.service.audit(request, kind, "child-sample", q);
    assert.equal(page.items[0].correlationId, "cid-sample"); assert.equal(JSON.stringify(page).includes("PRIVATE"), false);
    assert.equal(f.calls.length, 2); const sql = f.calls[1];
    for (const key of ["a.workspace_id", "request_summary->>'projectId'", "request_summary->>'enterpriseId'", "a.resource_type", "a.resource_id", "correlationId"]) assert.ok(sql.sql.includes(key));
    assert.ok(sql.values.includes("child-sample")); assert.ok(sql.values.includes("task-sample"));
    assert.match(sql.sql, kind === "campaigns" ? /request_summary->>'campaignId'=\?/ : /request_summary->>'leadId'=\?/);
    for (const key of ["a.request_summary,", "before_data", "after_data", "error_message", "user_name", "a.ip", "path", "user_agent"]) assert.equal(sql.sql.includes(key), false);
    const missing = fixture([[]]); await assert.rejects(missing.service.audit(request, kind, "foreign-child", q), NotFoundException);
    assert.equal(missing.calls.length, 1);
  });
}

test("every request re-enters original access gate; revocation and separate feature permission reject before SQL", async () => {
  const f = fixture([[{ total: 0, items: [] }]]);
  await f.service.campaigns(request, q); f.deny(new ForbiddenException());
  await assert.rejects(f.service.campaigns(request, q), status(403));
  await assert.rejects(f.service.leads(request, q), status(403));
  await assert.rejects(f.service.directory(request, { kind: "lead" }), status(403));
  assert.equal(f.calls.length, 1); assert.equal(f.selections.length, 3); assert.deepEqual(f.directories, [CAMPAIGN_LEADS_PERMISSION.lead]);
  for (const error of [new UnauthorizedException(), new ForbiddenException()]) {
    const denied = fixture(); denied.deny(error);
    await assert.rejects(denied.service.lead(request, "lead-sample", q), status(error.getStatus())); assert.equal(denied.calls.length, 0);
  }
});

test("empty and out-of-range pages retain total; malformed page, DB and commit errors never fabricate success", async () => {
  const f = fixture([[{ total: 0, items: [] }], [{ total: 1, items: [] }]]);
  assert.deepEqual(await f.service.leads(request, q), { items: [], total: 0, page: 1, pageSize: 20 });
  assert.deepEqual(await f.service.campaigns(request, { ...q, page: 2 }), { items: [], total: 1, page: 2, pageSize: 20 });
  for (const reply of [new Error("SECRET DB query"), [], [{ total: -1, items: [] }], [{ total: 0, items: null }],
    [{ total: 1, items: [] }], [{ total: 1, items: [{ ...lead(), enterpriseId: "foreign-enterprise" }] }]]) {
    const broken = fixture([reply]); await assert.rejects(broken.service.leads(request, q), status(503));
  }
  const commit = fixture([[{ total: 1, items: [lead()] }]]); commit.failCommit(new Error("PRIVATE AUDIT"));
  await assert.rejects(commit.service.leads(request, q), status(503));
  for (const action of ["campaign", "lead"] as const) await assert.rejects(fixture([[]]).service[action](request, "foreign", q), status(404));
});

test("serializers reject corrupt metadata, safely mask all available contacts and preserve original returned decision", () => {
  assert.equal(campaignSummary({ ...campaign(), review: { ...campaign().review!, decision: "returned" } }).review?.decision, "returned");
  assert.equal(leadSummary({ ...lead(), hasPhone: true }).maskedPhone, "***");
  for (const value of [{ ...campaign(), createdAt: "invalid" }, { ...campaign(), resultRevision: 0 }, { ...campaign(), id: "https://evil" }]) {
    assert.throws(() => campaignSummary(value), ServiceUnavailableException);
  }
  assert.throws(() => campaignDetail({ ...campaign(), template: null } as unknown as ReturnType<typeof campaign>), ServiceUnavailableException);
  assert.deepEqual(producerSamples().leadDetail.lead, leadSummary(sampleLeadRow));
});

test("only GET routes expose individual feature permission and original guard/filter/cache/entry metadata", () => {
  assert.equal(Reflect.getMetadata("path", AdminCampaignLeadsController), "admin/plugins/ai-itrade/campaign-leads");
  assert.deepEqual(Reflect.getMetadata("__guards__", AdminCampaignLeadsController).map((x: { name: string }) => x.name), ["ITradePrivateGuard", "ITradeAdminGuard", "PluginEnabledGuard"]);
  assert.equal(Reflect.getMetadata("__exceptionFilters__", AdminCampaignLeadsController)[0].name, "ITradeExceptionFilter");
  for (const name of ["campaigns", "campaign", "leads", "lead", "campaignAudit", "leadAudit"] as const) {
    const method = AdminCampaignLeadsController.prototype[name], kind = name.startsWith("campaign") ? "campaign" : "lead";
    assert.equal(Reflect.getMetadata("method", method), 0); assert.deepEqual(Reflect.getMetadata(PERMISSIONS_KEY, method), [CAMPAIGN_LEADS_PERMISSION[kind]]);
    assert.equal(Reflect.getMetadata(ITRADE_ADMIN_LEDGER_ENTRY, method).kind, kind);
    assert.deepEqual(Reflect.getMetadata("__headers__", method), [{ name: "Cache-Control", value: "private, no-store" }]);
  }
  assert.deepEqual(Object.getOwnPropertyNames(AdminCampaignLeadsController.prototype).sort(), ["constructor", "campaigns", "campaign", "leads", "lead", "campaignAudit", "leadAudit"].sort());
});

test("static feature directories pass original GLOBAL then local guards and reject the other feature", async () => {
  let allowed = CAMPAIGN_LEADS_PERMISSION.campaign as string, authentications = 0;
  const seen: string[][] = [];
  const permissions = new PermissionsGuard(new Reflector(), { async requirePermissions(_id, codes) {
    seen.push(codes); if (codes.some(c => c !== allowed)) throw new ForbiddenException();
  } } as PermissionsService);
  const jwt = { async canActivate() { authentications++; return true; } } as unknown as JwtAuthGuard;
  const global = new AdminAuthorizationGuard(new Reflector(), jwt, permissions);
  const context = (name: "campaigns" | "leads") => ({ switchToHttp: () => ({ getRequest: () => request }),
    getHandler: () => AdminCampaignLeadsDirectoryController.prototype[name], getClass: () => AdminCampaignLeadsDirectoryController }) as unknown as ExecutionContext;
  await global.canActivate(context("campaigns"));
  await assert.rejects(global.canActivate(context("leads")), status(403));
  allowed = CAMPAIGN_LEADS_PERMISSION.lead;
  await global.canActivate(context("leads"));
  await assert.rejects(global.canActivate(context("campaigns")), status(403));
  assert.equal(authentications, 4);
  assert.deepEqual(seen, [[CAMPAIGN_LEADS_PERMISSION.campaign], [CAMPAIGN_LEADS_PERMISSION.lead], [CAMPAIGN_LEADS_PERMISSION.lead], [CAMPAIGN_LEADS_PERMISSION.campaign]]);
});

test("ORIGINAL JWT/admin guards reject anonymous, ClientMember and other-product claims before any identity or permission lookup", async () => {
  const config = new ConfigService({ capabilities: { auth: true }, projectId: "project-trusted", environment: "test",
    issuer: "urn:test", namespace: "campaign-leads-test", cookiePrefix: "campaign-leads-test" });
  // Synthetic test key only; no environment, real credential, DB or network is used.
  const jwt = new JwtService({ secret: "synthetic-campaign-leads-test-key" });
  let authentications = 0, permissionChecks = 0;
  const auth = { async authenticate() { authentications++; return { id: "sys-sample", username: "sample", realName: "Sample", isSuperAdmin: false }; } } as unknown as AuthService;
  const originalJwt = new JwtAuthGuard(jwt, auth, config);
  const permissions = new PermissionsGuard(new Reflector(), { async requirePermissions(_id, codes) {
    permissionChecks++; assert.deepEqual(codes, [CAMPAIGN_LEADS_PERMISSION.lead]);
  } } as PermissionsService);
  const modules = { get(token: unknown) {
    if (token === JwtAuthGuard) return originalJwt; if (token === PermissionsGuard) return permissions; throw new Error("Unexpected owner");
  } } as ModuleRef;
  const originalAdmin = new ITradeAdminGuard(config, modules);
  const context = (headers: object) => ({ switchToHttp: () => ({ getRequest: () => ({ headers, method: "GET" }) }),
    getHandler: () => AdminCampaignLeadsController.prototype.leads, getClass: () => AdminCampaignLeadsController }) as unknown as ExecutionContext;
  // Use one stable request object for JWT's authenticated identity to reach the following original guard.
  const stableContext = (headers: object) => {
    const r = { headers, method: "GET" };
    return { ...context(headers), switchToHttp: () => ({ getRequest: () => r }) } as unknown as ExecutionContext;
  };
  await assert.rejects(originalAdmin.canActivate(stableContext({})), status(401));
  const claims = { sub: "sys-sample", tokenKind: "admin", projectId: "project-trusted", environment: "test", issuer: "unused",
    iss: "urn:test", aud: "urn:aij:campaign-leads-test:admin", sessionId: "00000000-0000-0000-0000-000000000001", tokenVersion: 1, transport: "bearer" };
  for (const override of [{ tokenKind: "client", sub: "member-sample" }, { projectId: "other-product" }, { aud: "urn:aij:other:admin" }]) {
    const token = await jwt.signAsync({ ...claims, ...override }, { expiresIn: 60 });
    await assert.rejects(originalAdmin.canActivate(stableContext({ authorization: "Bearer " + token })), status(401));
  }
  assert.equal(authentications, 0); assert.equal(permissionChecks, 0);
  const token = await jwt.signAsync(claims, { expiresIn: 60 });
  await originalAdmin.canActivate(stableContext({ authorization: "Bearer " + token }));
  assert.equal(authentications, 1); assert.equal(permissionChecks, 1);
});

test("original exception filter renders actual safe 401/403/404/503 envelope without PII or SQL", async () => {
  for (const error of [new UnauthorizedException("SECRET"), new ForbiddenException("SECRET"), new NotFoundException("SECRET"), new Error("SECRET DB SQL")]) {
    let body = ""; const headers = new Map<string, string>(), response = { statusCode: 0, setHeader(k: string, v: string) { headers.set(k, v); }, end(value: string) { body = value; } };
    const host = { switchToHttp: () => ({ getRequest: () => ({ correlationId: "cid-sample" }), getResponse: () => response }) } as ArgumentsHost;
    await new ITradeExceptionFilter().catch(error, host);
    assert.equal(body.includes("SECRET"), false); assert.equal(JSON.parse(body).success, false); assert.equal(JSON.parse(body).data, null);
    assert.equal(response.statusCode, error instanceof HttpException ? error.getStatus() : 503); assert.equal(headers.get("Cache-Control"), "private, no-store");
  }
});
