import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import { ForbiddenException, HttpException } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import { ITradePublicCampaignAccess } from "./campaign-public-access.service";

const actorInput = { enterpriseId: "enterprise-A", workspaceId: "workspace-A", publisherMemberId: "publisher-A", reviewerMemberId: "reviewer-A", sourceRecordId: "task-A" };
const review = "plugin.ai-itrade.campaign.review";
const status = (value: number) => (error: unknown) => error instanceof HttpException && error.getStatus() === value;
function fixture() {
  const state = { trace: [] as string[], audits: [] as Prisma.AuditLogCreateInput[], enabled: true, lifecycle: true, member: true, email: true,
    review: true, publish: true, operate: true, role: "ai-itrade-operator", parent: true, owner: "publisher-A", assigned: false, auditFailure: false, writes: [] as string[], commits: 0 };
  const tx = {
    $queryRaw: async (parts: TemplateStringsArray) => {
      const sql = parts.join("?");
      if (sql.includes("public.project_profile")) { state.trace.push("lifecycle"); return state.lifecycle ? [{ id: "project-A" }] : []; }
      if (sql.includes("public.ai_itrade_member_home")) { state.trace.push("home"); return [{ homeId: "enterprise-A", homeWorkspace: "workspace-A" }]; }
      if (sql.includes("public.ai_itrade_scoped_record")) { state.trace.push("parent"); return state.parent ? [{ owner: state.owner }] : []; }
      if (sql.includes("public.ai_itrade_record_assignment")) return state.assigned ? [{ member_id: "publisher-A" }] : [];
      assert.fail("Unexpected SQL");
    },
    clientWorkspaceMembership: { findFirst: async ({ where }: { where: { memberId: string } }) => state.member && state.email
      ? { role: { code: where.memberId === "reviewer-A" ? "ai-itrade-admin" : state.role } } : null },
    auditLog: { create: async ({ data }: { data: Prisma.AuditLogCreateInput }) => {
      state.trace.push("audit"); if (state.auditFailure) throw Error("secret-contact"); state.audits.push(data); return data;
    } },
  };
  const store = { auditLog: { create: async ({ data }: { data: Prisma.AuditLogCreateInput }) => { state.audits.push(data); return data; } },
    $transaction: async <T>(operation: (value: typeof tx) => Promise<T>) => {
      const initial = state.writes.length, audits = state.audits.length;
      try { const result = await operation(tx); state.commits++; return result; }
      catch (error) { state.writes.length = initial; state.audits.length = audits; throw error; }
    } };
  const plugins = { projectId: async () => "project-A", assertEnabledInTransaction: async () => { if (!state.enabled) throw new ForbiddenException(); } };
  const workspaces = { assertWritePermissionInTransaction: async (_tx: unknown, actor: string, workspace: string, permission: string) => {
    state.trace.push("permission:" + actor + ":" + permission); assert.equal(workspace, "workspace-A");
    if (!state.member || !state.operate || (permission === review && !state.review) || (permission === "plugin.ai-itrade.campaign.publish" && !state.publish)) throw new ForbiddenException();
  } };
  const service = new ITradePublicCampaignAccess(store as unknown as ConstructorParameters<typeof ITradePublicCampaignAccess>[0], plugins,
    workspaces as unknown as ConstructorParameters<typeof ITradePublicCampaignAccess>[2]);
  const request = { method: "POST", path: "/public/plugins/ai-itrade/campaigns/secret-slug/leads", correlationId: "safe-CID", body: { email: "secret-contact" } };
  return { state, service, request };
}

test("anonymous publication uses live original actor grants and locks all membership scopes before its parent", async () => {
  const h = fixture();
  assert.equal(await h.service.run(h.request, async scope => { await h.service.assertActors(scope, actorInput); return "safe public fields"; }), "safe public fields");
  assert.equal(h.state.commits, 1);
  const parent = h.state.trace.indexOf("parent");
  assert.ok(h.state.trace.every((value, index) => !value.startsWith("permission:") || index < parent));
  assert.equal(h.state.audits[0].userId, undefined);
  assert.doesNotMatch(JSON.stringify(h.state.audits), /secret-contact|secret-slug/);
});

for (const change of ["review", "operate", "member", "email", "parent", "enabled", "lifecycle"] as const) test("public access refuses current " + change + " loss without releasing callback data", async () => {
  const h = fixture(); h.state[change] = false;
  await assert.rejects(h.service.run(h.request, async scope => { await h.service.assertActors(scope, actorInput); h.state.writes.push("lead"); return "private"; }), status(404));
  assert.equal(h.state.commits, 0); assert.deepEqual(h.state.writes, []);
  assert.deepEqual(h.state.audits.map(row => row.status), ["failed"]);
});

test("ordinary publisher still needs the current original parent ownership or assignment", async () => {
  const h = fixture(); h.state.role = "ai-itrade-user"; h.state.owner = "other";
  await assert.rejects(h.service.run(h.request, scope => h.service.assertActors(scope, actorInput)), status(404));
  h.state.assigned = true;
  await h.service.run(h.request, scope => h.service.assertActors(scope, actorInput));
  h.state.assigned = false;
  await assert.rejects(h.service.run(h.request, scope => h.service.assertActors(scope, actorInput)), status(404));
});

test("original audit failure rolls back the public callback and never returns its result", async () => {
  const h = fixture(); h.state.auditFailure = true;
  await assert.rejects(h.service.run(h.request, async scope => { await h.service.assertActors(scope, actorInput); h.state.writes.push("lead"); return "not committed"; }), status(503));
  assert.deepEqual(h.state.writes, []); assert.equal(h.state.commits, 0);
  assert.deepEqual(h.state.audits.map(row => row.status), ["failed"]);
  assert.doesNotMatch(JSON.stringify(h.state.audits), /secret-contact|secret-slug/);
});

test("direct public actor needs live publish plus operate with no invented reviewer", async () => {
  const directActors = { ...actorInput,reviewerMemberId: null,publicationMode: "direct" as const };
  const allowed = fixture(); allowed.state.review = false;
  await allowed.service.run(allowed.request,scope => allowed.service.assertActors(scope,directActors));
  assert.ok(allowed.state.trace.includes("permission:publisher-A:plugin.ai-itrade.campaign.publish"));
  assert.equal(allowed.state.trace.some(entry => entry.includes("reviewer-A")),false);
  for (const permission of ["publish","operate"] as const) {
    const denied = fixture(); denied.state[permission] = false;
    await assert.rejects(denied.service.run(denied.request,scope => denied.service.assertActors(scope,directActors)),status(404));
    assert.equal(denied.state.commits,0);
  }
});
