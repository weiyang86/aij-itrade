import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import { ForbiddenException, GoneException, HttpException, NotFoundException, ServiceUnavailableException, UnauthorizedException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import { ITradeBusinessAccessService } from "./business-access.service";
import type { BusinessAction, BusinessScope, BusinessSelection } from "./types";

type Role = BusinessScope["role"];
type Audit = Prisma.AuditLogCreateInput;
type Row = { id: string; project_id: string; enterprise_id: string; kind: string; status: string; owner_member_id: string };
const VIEW = "workspace.context.read", OPERATE = "plugin.ai-itrade.enterprise.operate", EXPORT = "plugin.ai-itrade.enterprise.export";
const REVIEW = "plugin.ai-itrade.campaign.review";
const ASSIGN = "plugin.ai-itrade.marketing.assign";
const selection = (action: BusinessAction, enterpriseId = "A", recordId?: string): BusinessSelection => ({ enterpriseId,
  kind: "marketing-task", event: action === "operate" ? "marketing-task.update" : action === "export" ? "marketing-task.export" : recordId ? "marketing-task.read" : "marketing-task.list",
  ...(recordId ? { recordId } : {}) });
const status = (code: number) => (error: unknown) => error instanceof HttpException && error.getStatus() === code;

test("PDF read collections admit only the original view scope and never create or arbitrary record operation authority", async () => {
  for (const suffix of ["preview", "list", "read", "source"]) {
    const h = harness("user"), input: BusinessSelection = { enterpriseId: "A", kind: "trade-document", event: "trade-document.pdf-" + suffix };
    const result = await h.service.run(h.request, "view", input, async s => ({ memberId: s.memberId, visibility: s.recordVisibility }));
    assert.deepEqual(result, { memberId: "member", visibility: "own-or-assigned" });
    await assert.rejects(h.service.run(h.request, "operate", input, async () => "not an operation"), status(400));
    await assert.rejects(h.service.run(h.request, "view", { ...input, create: true }, async () => "not a create"), status(400));
    await assert.rejects(h.service.run(h.request, "view", { ...input, recordId: "trade-A" }, async () => "not a record route"), status(400));
  }
});

for (const [suffix, action] of [["read", "view"], ["members", "view"], ["assign", "operate"], ["revoke", "operate"]] as const) {
  test(`collaboration ${suffix} requires original operate AND explicit current-enterprise assign and parent scope`, async () => {
    const s: BusinessSelection = { enterpriseId: "A", kind: "marketing-task", recordId: "own-A", event: "marketing-task.collaboration-" + suffix };
    const h = harness();
    await assert.rejects(h.service.run(h.request, action, s, async () => assert.fail("No implicit maintenance")), status(403));
    h.state.grants.get("workspace-B")!.add(ASSIGN);
    await assert.rejects(h.service.run(h.request, action, s, async () => "wrong enterprise"), status(403));
    h.state.grants.get("workspace-A")!.add(ASSIGN); h.state.grants.get("workspace-A")!.delete(OPERATE);
    await assert.rejects(h.service.run(h.request, action, s, async () => "view cannot delegate"), status(403));
    h.state.grants.get("workspace-A")!.add(OPERATE);
    await h.service.run(h.request, action, s, async scope => { assert.equal(scope.recordId, "own-A"); return "authorized maintenance"; });
    assert.equal(h.state.audits.at(-1)?.method, suffix === "assign" ? "PUT" : suffix === "revoke" ? "DELETE" : "GET");
    h.row("foreign-B", "B", "member");
    await assert.rejects(h.service.run(h.request, action, { ...s, recordId: "foreign-B" }, async () => "cross-enterprise"), status(403));
    const user = harness("user"); for (const p of [OPERATE, ASSIGN]) user.state.grants.get("workspace-A")!.add(p);
    await assert.rejects(user.service.run(user.request, action, s, async () => "ordinary users cannot re-delegate"), status(403));
    const malformed = harness();
    await assert.rejects(malformed.service.run(malformed.request, action, { ...s, recordId: undefined }, async () => "must have real parent"), status(400));
  });
}
test("collaboration grant revocation before original final fence rolls assignment work back", async () => {
  const h = harness(); h.state.grants.get("workspace-A")!.add(ASSIGN);
  await assert.rejects(h.service.run(h.request, "operate", { enterpriseId: "A", kind: "marketing-task", recordId: "own-A", event: "marketing-task.collaboration-assign" }, async () => {
    h.state.writes.push("existing assignment owner"); h.state.grants.get("workspace-A")!.delete(ASSIGN);
  }), status(403));
  assert.deepEqual(h.state.writes, []); assert.equal(h.state.commits, 0);
});

for (const [suffix, action] of [["read", "view"], ["members", "view"], ["assign", "operate"], ["revoke", "operate"]] as const) {
  test(`trade collaboration ${suffix} keeps explicit trade assign separate from marketing and ordinary users`, async () => {
    const h = harness(), code = "plugin.ai-itrade.trade-document.assign";
    const s: BusinessSelection = { enterpriseId: "A", kind: "trade-document", recordId: "trade-A", event: "trade-document.collaboration-" + suffix };
    h.state.grants.get("workspace-A")!.add(ASSIGN);
    await assert.rejects(h.service.run(h.request, action, s, async () => "marketing permission is insufficient"), status(403));
    h.state.grants.get("workspace-B")!.add(code);
    await assert.rejects(h.service.run(h.request, action, s, async () => "other enterprise"), status(403));
    h.state.grants.get("workspace-A")!.add(code);
    await h.service.run(h.request, action, s, async scope => { assert.equal(scope.recordId, "trade-A"); return "trade parent admitted"; });
    assert.equal(h.state.audits.at(-1)?.method, suffix === "assign" ? "PUT" : suffix === "revoke" ? "DELETE" : "GET");
    const user = harness("user"); for (const p of [code, OPERATE]) user.state.grants.get("workspace-A")!.add(p);
    await assert.rejects(user.service.run(user.request, action, s, async () => "cannot re-delegate"), status(403));
    h.state.grants.get("workspace-A")!.delete(OPERATE);
    await assert.rejects(h.service.run(h.request, action, s, async () => "assign does not imply operate"), status(403));
  });
}

test("shared question admission requires model execute/read while directory access stays query-only", async () => {
  const h = harness(); h.state.grants.get("workspace-A")!.add("workspace.knowledge.query");
  const selection: BusinessSelection = { enterpriseId: "A", kind: "enterprise-knowledge", event: "enterprise-knowledge.shared-operate" };
  h.state.grants.get("workspace-A")!.delete("workspace.ai.execute");
  await assert.rejects(h.service.run(h.request, "operate", selection, async () => "no implicit execution"), status(403));
  await h.service.run(h.request, "view", { ...selection, event: "enterprise-knowledge.shared-view" }, async () => "query allowed");
  h.state.grants.get("workspace-A")!.add("workspace.ai.execute"); h.state.grants.get("workspace-A")!.add("workspace.ai.read");
  await h.service.run(h.request, "operate", selection, async () => "original model conjunction");
  h.state.grants.get("workspace-A")!.delete("workspace.ai.read");
  await assert.rejects(h.service.run(h.request, "operate", selection, async () => "read also required"), status(403));
});

test("campaign review requires explicit current-enterprise authority in addition to operate", async () => {
  const chosen: BusinessSelection = { enterpriseId: "A", kind: "marketing-task", event: "marketing-task.campaign-review-decide", campaignId: "campaign-own" };
  const h = harness();
  await assert.rejects(h.service.run(h.request, "operate", chosen, async () => assert.fail("Admin is not an implicit reviewer")), status(403));
  h.state.grants.get("workspace-B")!.add(REVIEW);
  await assert.rejects(h.service.run(h.request, "operate", chosen, async () => assert.fail("Other enterprise grant is not enough")), status(403));
  h.state.grants.get("workspace-A")!.add(REVIEW);
  assert.equal(await h.service.run(h.request, "operate", chosen, async scope => {
    assert.equal(scope.recordId, "own-A"); return "explicit reviewer";
  }), "explicit reviewer");
  assert.equal(h.state.audits.at(-1)?.method, "POST");
  assert.equal(h.state.audits.at(-1)?.resourceId, "own-A");
});

test("revoked review authority rolls back a decision and its success audit", async () => {
  const h = harness(); h.state.grants.get("workspace-A")!.add(REVIEW);
  await assert.rejects(h.service.run(h.request, "operate", {
    enterpriseId: "A", kind: "marketing-task", event: "marketing-task.campaign-review-decide", campaignId: "campaign-own",
  }, async () => {
    h.state.writes.push("decision"); h.state.grants.get("workspace-A")!.delete(REVIEW); return "late approval";
  }), status(403));
  assert.deepEqual(h.state.writes, []); assert.equal(h.state.commits, 0);
  assert.deepEqual(h.state.audits.map(a => a.status), ["failed"]);
});

test("review permission does not extend a user's parent record visibility", async () => {
  const h = harness("user"); for (const grant of [OPERATE, REVIEW]) h.state.grants.get("workspace-A")!.add(grant);
  await assert.rejects(h.service.run(h.request, "operate", {
    enterpriseId: "A", kind: "marketing-task", event: "marketing-task.campaign-review-decide", campaignId: "campaign-other",
  }, async () => assert.fail("Reviewer is still outside the original record scope")), status(403));
  assert.equal(h.state.commits, 0);
});

test("publication child selectors retain original parent ACL and lead resolution is server-owned", async () => {
  const h = harness("user"); h.state.grants.get("workspace-A")!.add(OPERATE);
  for (const [event, action, child] of [
    ["campaign-publication-publish", "operate", { campaignId: "campaign-own" }],
    ["campaign-publication-read", "view", { campaignId: "campaign-own" }],
    ["campaign-publication-withdraw", "operate", { campaignId: "campaign-own" }],
    ["lead-read", "view", { leadId: "lead-own" }],
    ["lead-update", "operate", { leadId: "lead-assigned" }],
  ] as const) {
    await h.service.run(h.request, action, { enterpriseId: "A", kind: "marketing-task", event: "marketing-task." + event, ...child }, async scope => {
      assert.ok(["own-A", "assigned-A"].includes(scope.recordId!)); return "trusted parent";
    });
  }
  await assert.rejects(h.service.run(h.request, "view", { enterpriseId: "A", kind: "marketing-task", event: "marketing-task.lead-read", leadId: "lead-other" }, async () => "foreign"), status(403));
  await assert.rejects(h.service.run(h.request, "view", { enterpriseId: "A", kind: "marketing-task", event: "marketing-task.lead-read", leadId: "missing" }, async () => "missing"), status(404));
  await assert.rejects(h.service.run(h.request, "view", { enterpriseId: "B", kind: "marketing-task", event: "marketing-task.lead-read", leadId: "lead-own" }, async () => "cross-enterprise"), status(404));
});

test("lead collections cannot smuggle parent selectors or elevate an export grant", async () => {
  const h = harness("user");
  for (const suffix of ["lead-list", "campaign-publication-list"]) await h.service.run(h.request, "view", {
    enterpriseId: "A", kind: "marketing-task", event: "marketing-task." + suffix,
  }, async scope => { assert.equal(scope.recordVisibility, "own-or-assigned"); return []; });
  for (const forged of [
    { event: "marketing-task.lead-list", leadId: "lead-own" },
    { event: "marketing-task.lead-read", leadId: "lead-own", recordId: "own-A" },
    { event: "marketing-task.campaign-publication-read", campaignId: "campaign-own", leadId: "lead-own" },
    { event: "marketing-task.read", leadId: "lead-own", recordId: "own-A" },
  ]) await assert.rejects(h.service.run(h.request, "view", { enterpriseId: "A", kind: "marketing-task", ...forged }, async () => "invalid"), status(400));
  await assert.rejects(h.service.run(h.request, "export", { enterpriseId: "A", kind: "marketing-task", event: "marketing-task.lead-export" }, async () => "no grant"), status(403));
});

test("lead authorization is rechecked after work and rolls back on withdrawn assignment", async () => {
  const h = harness("user"); h.state.grants.get("workspace-A")!.add(OPERATE);
  await assert.rejects(h.service.run(h.request, "operate", { enterpriseId: "A", kind: "marketing-task", event: "marketing-task.lead-update", leadId: "lead-assigned" }, async () => {
    h.state.writes.push("lead and change"); h.state.assignments.delete("assigned-A"); return "late";
  }), status(403));
  assert.deepEqual(h.state.writes, []); assert.equal(h.state.commits, 0);
});

test("review submit/read/list retain the exact child and collection selection contracts", async () => {
  const h = harness("user"); h.state.grants.get("workspace-A")!.add(OPERATE);
  for (const [suffix, action] of [["submit", "operate"], ["read", "view"]] as const) {
    await h.service.run(h.request, action, { enterpriseId: "A", kind: "marketing-task",
      event: "marketing-task.campaign-review-" + suffix, campaignId: "campaign-own" }, async scope => {
      assert.equal(scope.recordId, "own-A"); return "own source";
    });
  }
  await h.service.run(h.request, "view", { enterpriseId: "A", kind: "marketing-task", event: "marketing-task.campaign-review-list" },
    async scope => { assert.equal(scope.recordVisibility, "own-or-assigned"); return "scoped query"; });
  await assert.rejects(h.service.run(h.request, "view", {
    enterpriseId: "A", kind: "marketing-task", event: "marketing-task.campaign-review-list", campaignId: "campaign-own",
  }, async () => "invalid"), status(400));
});

test("knowledge collection admission requires original knowledge grants and trusted mapped scope", async () => {
  const h = harness("user");
  const selection: BusinessSelection = { enterpriseId: "A", kind: "enterprise-knowledge", event: "enterprise-knowledge.list" };
  await assert.rejects(h.service.run(h.request, "view", selection, async () => "no knowledge grant"), status(403));
  h.state.grants.get("workspace-A")!.add("workspace.knowledge.manage");
  await h.service.run(h.request, "view", selection, async scope => {
    assert.equal(scope.memberId, "member"); assert.equal(scope.enterpriseId, "A");
    assert.equal(scope.workspaceId, "workspace-A"); assert.equal(scope.recordId, undefined);
    assert.equal(scope.recordVisibility, "own-or-assigned"); return "owner must filter author before pagination";
  });
  assert.equal(h.state.audits.at(-1)?.resourceType, "enterprise-knowledge");
});

test("knowledge query permission does not imply document management or operation", async () => {
  const h = harness("user"); h.state.grants.get("workspace-A")!.add("workspace.knowledge.query");
  await h.service.run(h.request, "view", { enterpriseId: "A", kind: "enterprise-knowledge", event: "enterprise-knowledge.query" }, async () => "own evidence");
  await assert.rejects(h.service.run(h.request, "view", { enterpriseId: "A", kind: "enterprise-knowledge", event: "enterprise-knowledge.read" }, async () => "no"), status(403));
  await assert.rejects(h.service.run(h.request, "operate", { enterpriseId: "A", kind: "enterprise-knowledge", event: "enterprise-knowledge.create" }, async () => "no"), status(403));
});

test("knowledge own-document mutation rechecks original manage and cannot fabricate a ScopedRecord", async () => {
  const h = harness("user"); for (const grant of [OPERATE, "workspace.knowledge.manage"]) h.state.grants.get("workspace-A")!.add(grant);
  const selected: BusinessSelection = { enterpriseId: "A", kind: "enterprise-knowledge", event: "enterprise-knowledge.create" };
  await assert.rejects(h.service.run(h.request, "operate", selected, async () => {
    h.state.writes.push("private original-owner document"); h.state.grants.get("workspace-A")!.delete("workspace.knowledge.manage"); return "late";
  }), status(403));
  assert.deepEqual(h.state.writes, []); assert.equal(h.state.commits, 0);
  for (const forged of [{ create: true }, { recordId: "own-A" }, { campaignId: "campaign-own" }]) {
    const malformed = harness();
    await assert.rejects(malformed.service.run(malformed.request, "operate", { ...selected, ...forged }, async () => "no"), status(400));
  }
});

test("knowledge lifecycle precedes membership even for an empty shared result, and disabled AI rejects before callback", async () => {
  const h = harness(); h.state.grants.get("workspace-A")!.add("workspace.knowledge.query");
  const selected: BusinessSelection = { enterpriseId: "A", kind: "enterprise-knowledge", event: "enterprise-knowledge.sharing-published" };
  assert.deepEqual(await h.service.run(h.request, "view", selected, async () => []), []);
  assert.ok(h.state.trace.indexOf("ai-lifecycle") < h.state.trace.findIndex(value => value.startsWith("permission:")));
  h.state.aiEnabled = false;
  await assert.rejects(h.service.run(h.request, "view", selected, async () => assert.fail("Empty page is still protected")), status(503));
});

test("sharing management admission does not silently require the independent query permission", async () => {
  const h = harness(); h.state.grants.get("workspace-A")!.add("workspace.knowledge.manage");
  assert.equal(h.state.grants.get("workspace-A")!.has("workspace.knowledge.query"), false);
  for (const [action, event] of [["view", "sources"], ["operate", "apply"], ["view", "mine"], ["operate", "publish"], ["operate", "withdraw"]] as const) {
    const result = await h.service.run(h.request, action, { enterpriseId: "A", kind: "enterprise-knowledge", event: "enterprise-knowledge.sharing-" + event }, async () => "admitted-to-service-AND-checks");
    assert.equal(result, "admitted-to-service-AND-checks");
  }
});

test("knowledge question admission requires execute/read and preserves rollback on revocation", async () => {
  const h = harness(); h.state.grants.get("workspace-A")!.add("workspace.knowledge.query");
  const selected: BusinessSelection = { enterpriseId: "A", kind: "enterprise-knowledge", event: "enterprise-knowledge.question-submit" };
  await assert.rejects(h.service.run(h.request, "operate", selected, async () => assert.fail("Not a model permission bypass")), status(403));
  for (const p of ["workspace.ai.execute", "workspace.ai.read"]) h.state.grants.get("workspace-A")!.add(p);
  await assert.rejects(h.service.run(h.request, "operate", selected, async () => {
    h.state.writes.push("original owner queue intent"); h.state.memberships.delete("workspace-A"); return "late";
  }), status(403));
  assert.deepEqual(h.state.writes, []); assert.equal(h.state.commits, 0); assert.equal(h.state.audits.at(-1)?.method, "POST");
});

test("knowledge vocabulary rejects export, other prefixes, action substitution and forged selectors", async () => {
  const h = harness();
  for (const [action, event] of [["export", "enterprise-knowledge.export"], ["operate", "enterprise-knowledge.query"],
    ["view", "enterprise-knowledge.question-refresh"], ["view", "trade-document.list"]] as const) {
    await assert.rejects(h.service.run(h.request, action, { enterpriseId: "A", kind: "enterprise-knowledge", event }, async () => "no"), status(400));
  }
});

test("knowledge immutable versions need management and expiry stays 410 through the public Gate", async () => {
  const h = harness(); h.state.grants.get("workspace-A")!.add("workspace.knowledge.query");
  for (const event of ["versions", "version-read"]) {
    const selected: BusinessSelection = { enterpriseId: "A", kind: "enterprise-knowledge", event: "enterprise-knowledge." + event };
    await assert.rejects(h.service.run(h.request, "view", selected, async () => "no management"), status(403));
    h.state.grants.get("workspace-A")!.add("workspace.knowledge.manage");
    await h.service.run(h.request, "view", selected, async () => "immutable source");
    h.state.grants.get("workspace-A")!.delete("workspace.knowledge.manage");
  }
  await assert.rejects(h.service.run(h.request, "view", { enterpriseId: "A", kind: "enterprise-knowledge", event: "enterprise-knowledge.question-read" },
    async () => { throw new GoneException("KNOWLEDGE_QUESTION_EXPIRED"); }), status(410));
});

for (const event of ["question-refresh", "question-settle"]) test(`knowledge ${event} rechecks original model permissions`, async () => {
  const h = harness(); h.state.grants.get("workspace-A")!.add("workspace.knowledge.query");
  const selected: BusinessSelection = { enterpriseId: "A", kind: "enterprise-knowledge", event: "enterprise-knowledge." + event };
  await assert.rejects(h.service.run(h.request, "operate", selected, async () => "denied"), status(403));
  for (const p of ["workspace.ai.execute", "workspace.ai.read"]) h.state.grants.get("workspace-A")!.add(p);
  await assert.rejects(h.service.run(h.request, "operate", selected, async () => {
    h.state.writes.push("late answer"); h.state.grants.get("workspace-A")!.delete("workspace.ai.execute"); return "late";
  }), status(403));
  assert.deepEqual(h.state.writes, []); assert.equal(h.state.commits, 0);
});

test("question create uses real self-owned ScopedRecord and original operate/execute/read grants", async () => {
  const chosen: BusinessSelection = { enterpriseId: "A", kind: "business-question", event: "business-question.create", create: true };
  const noModel = harness();
  await assert.rejects(noModel.service.run(noModel.request, "operate", chosen, async () => assert.fail("No admission")), status(403));
  const h = harness("user"); for (const p of [OPERATE, "workspace.ai.execute", "workspace.ai.read"]) h.state.grants.get("workspace-A")!.add(p);
  await h.service.run(h.request, "operate", chosen, async scope => {
    assert.equal(scope.recordVisibility, "own-or-assigned"); h.row("question-own", "A", "member", "business-question"); return { id: "question-own" };
  });
  assert.equal(h.state.audits.at(-1)?.resourceId, "question-own"); assert.equal(h.state.audits.at(-1)?.resourceType, "business-question");
  const forged = harness(); for (const p of ["workspace.ai.execute", "workspace.ai.read"]) forged.state.grants.get("workspace-A")!.add(p);
  await assert.rejects(forged.service.run(forged.request, "operate", chosen, async () => {
    forged.row("question-other", "A", "other", "business-question"); return { id: "question-other" };
  }), status(403));
});
for (const suffix of ["refresh", "settle"] as const) test(`question ${suffix} rechecks model permissions and preserves audit vocabulary`, async () => {
  const h = harness(); h.row("question-own", "A", "member", "business-question");
  for (const p of ["workspace.ai.execute", "workspace.ai.read"]) h.state.grants.get("workspace-A")!.add(p);
  await assert.rejects(h.service.run(h.request, "operate", { enterpriseId: "A", kind: "business-question", recordId: "question-own", event: "business-question." + suffix }, async () => {
    h.state.writes.push("question-answer"); h.state.grants.get("workspace-A")!.delete("workspace.ai.read"); return "late";
  }), status(403));
  assert.equal(h.state.commits, 0); assert.deepEqual(h.state.writes, []); assert.equal(h.state.audits.at(-1)?.method, "POST");
});
test("question gate rejects inherited unsupported record operations and kind spoofing", async () => {
  const h = harness(); h.row("question-own", "A", "member", "business-question");
  for (const suffix of ["update", "versions", "download"]) await assert.rejects(h.service.run(h.request, suffix === "update" ? "operate" : "view",
    { enterpriseId: "A", kind: "business-question", recordId: "question-own", event: "business-question." + suffix }, async () => "no"), status(400));
  await assert.rejects(h.service.run(h.request, "view", { enterpriseId: "A", kind: "trade-document", recordId: "question-own", event: "trade-document.read" }, async () => "no"), status(403));
});

for (const suffix of ["request", "refresh", "settle"] as const) {
  test(`analysis ${suffix} requires original execute/read and rechecks revocation before commit`, async () => {
    const chosen: BusinessSelection = { enterpriseId: "A", kind: "trade-document", recordId: "trade-A", event: "trade-document.analysis-" + suffix };
    const missing = harness();
    await assert.rejects(missing.service.run(missing.request, "operate", chosen, async () => assert.fail("No admission")), status(403));
    const h = harness(); h.state.grants.get("workspace-A")!.add("workspace.ai.execute"); h.state.grants.get("workspace-A")!.add("workspace.ai.read");
    await assert.rejects(h.service.run(h.request, "operate", chosen, async () => {
      h.state.writes.push("late-analysis"); h.state.grants.get("workspace-A")!.delete("workspace.ai.read"); return "no";
    }), status(403));
    assert.equal(h.state.commits, 0); assert.deepEqual(h.state.writes, []);
    assert.equal(h.state.audits.at(-1)?.method, "POST");
  });
}
for (const event of ["trade-document.overview-read", "trade-document.overview-details"]) {
  test(`overview collection ${event} retains trusted own-or-assigned scope and rejects a forged record selection`, async () => {
    const h = harness("user"), chosen: BusinessSelection = { enterpriseId: "A", kind: "trade-document", event };
    await h.service.run(h.request, "view", chosen, async scope => {
      assert.equal(scope.recordVisibility, "own-or-assigned"); assert.equal(scope.memberId, "member"); assert.equal(scope.enterpriseId, "A"); return "scoped SQL only";
    });
    await assert.rejects(h.service.run(h.request, "view", { ...chosen, recordId: "trade-A" }, async () => "no"), status(400));
    h.state.memberships.delete("workspace-A");
    await assert.rejects(h.service.run(h.request, "view", chosen, async () => "no"), status(403));
  });
}

/** Targeted transactional substitute. It is not a PostgreSQL or HTTP acceptance fixture. */
test("direct publication needs the exact current target publish grant and fences revocation", async () => {
  const fixture = harness();
  const selection: BusinessSelection = { enterpriseId: "A", kind: "marketing-task", campaignId: "campaign-own", event: "marketing-task.campaign-publication-direct-publish" };
  await assert.rejects(fixture.service.run(fixture.request, "operate", selection, async () => { throw new Error("No publication before grant"); }), status(403));
  fixture.state.grants.get("workspace-A")!.add("plugin.ai-itrade.campaign.publish");
  await fixture.service.run(fixture.request, "operate", selection, async scope => assert.equal(scope.recordId, "own-A"));
  await assert.rejects(fixture.service.run(fixture.request, "operate", selection, async () => {
    fixture.state.writes.push("must rollback");
    fixture.state.grants.get("workspace-A")!.delete("plugin.ai-itrade.campaign.publish");
  }), status(403));
  assert.deepEqual(fixture.state.writes, []);
});

test("handover uses operate and a trusted optional assign fact, including ordinary own-record members", async () => {
  const fixture = harness("user");
  fixture.state.grants.get("workspace-A")!.add(OPERATE);
  for (const [suffix, action] of [["read", "view"], ["members", "view"], ["confirm", "operate"]] as const) {
    await fixture.service.run(fixture.request, action, { enterpriseId: "A", kind: "marketing-task", recordId: "own-A", event: "marketing-task.handover-" + suffix }, async scope => {
      assert.equal(scope.recordId, "own-A");
      assert.equal(scope.assignAuthorized, false);
    });
  }
  fixture.state.grants.get("workspace-A")!.add("plugin.ai-itrade.marketing.assign");
  await assert.rejects(fixture.service.run(fixture.request, "operate", { enterpriseId: "A", kind: "marketing-task", recordId: "own-A", event: "marketing-task.handover-confirm" }, async scope => {
    assert.equal(scope.assignAuthorized, true);
    fixture.state.writes.push("must rollback");
    fixture.state.grants.get("workspace-A")!.delete("plugin.ai-itrade.marketing.assign");
  }), status(403));
  assert.deepEqual(fixture.state.writes, []);
});

test("campaign-filtered lead collections and manual create resolve the original campaign parent", async () => {
  const fixture = harness("user");
  fixture.state.grants.get("workspace-A")!.add(OPERATE);
  fixture.state.grants.get("workspace-A")!.add(EXPORT);
  for (const [suffix, action] of [["list", "view"], ["export", "export"], ["create", "operate"]] as const) {
    await fixture.service.run(fixture.request, action, { enterpriseId: "A", kind: "marketing-task", campaignId: "campaign-own", event: "marketing-task.lead-" + suffix }, async scope => assert.equal(scope.recordId, "own-A"));
    await assert.rejects(fixture.service.run(fixture.request, action, { enterpriseId: "A", kind: "marketing-task", campaignId: "campaign-other", event: "marketing-task.lead-" + suffix }, async () => "foreign"), status(403));
  }
  await fixture.service.run(fixture.request, "view", { enterpriseId: "A", kind: "marketing-task", leadId: "lead-own", event: "marketing-task.lead-read" }, async () => {});
  const query = fixture.state.queries.find(query => query.text.includes("public.ai_itrade_lead"))!;
  assert.match(query.text, /JOIN public.ai_itrade_campaign p/);
  assert.doesNotMatch(query.text, /JOIN public.ai_itrade_campaign_publication/);
});

test("explicit activity ensure admits only an existing authorized marketing parent", async () => {
  const fixture = harness("user");
  fixture.state.grants.get("workspace-A")!.add(OPERATE);
  await fixture.service.run(fixture.request, "operate", { enterpriseId: "A", kind: "marketing-task", recordId: "own-A", event: "marketing-task.campaign-ensure" }, async scope => assert.equal(scope.recordId, "own-A"));
  await assert.rejects(fixture.service.run(fixture.request, "operate", { enterpriseId: "A", kind: "marketing-task", event: "marketing-task.campaign-ensure" }, async () => "no parent"), status(400));
});

function harness(initialRole: Role = "admin") {
  const request = { client: { id: "member", nickname: "Name", email: "a@example.invalid" },
    clientClaims: { sub: "member", sessionId: "session", tokenVersion: 7 }, correlationId: "correlation" } as ClientRequest;
  const state = {
    role: initialRole, session: true, memberActive: true, emailVerified: true, home: "A" as string | null, enabled: true, aiEnabled: true, project: true,
    memberships: new Set(["workspace-A", "workspace-B"]), disabledRoles: new Set<string>(),
    grants: new Map(["workspace-A", "workspace-B"].map(id => [id, new Set(initialRole === "user" ? [VIEW] : [VIEW, OPERATE, EXPORT])])),
    inactive: new Set<string>(), targetRole: "ai-itrade-user", sessionChecks: 0, successAuditFails: false, failureAuditFails: false,
    expiresAt: new Date(Date.now() + 60_000), audits: [] as Audit[], commits: 0, rollbacks: 0,
    trace: [] as string[], queries: [] as { text: string; values: unknown[] }[], afterSuccessAudit: undefined as (() => void) | undefined,
    rows: new Map<string, Row>(), assignments: new Map<string, string[]>(), writes: [] as string[],
    campaigns: new Map([['campaign-own', { projectId: 'project', enterpriseId: 'A', recordId: 'own-A' }],
      ['campaign-other', { projectId: 'project', enterpriseId: 'A', recordId: 'other-A' }],
      ['campaign-foreign', { projectId: 'foreign', enterpriseId: 'A', recordId: 'own-A' }]]),
    leads: new Map([['lead-own', 'own-A'], ['lead-assigned', 'assigned-A'], ['lead-other', 'other-A']]),
  };
  function row(id: string, enterprise = "A", owner = "member", kind = "marketing-task") {
    const value = { id, project_id: "project", enterprise_id: enterprise, kind, status: "active", owner_member_id: owner };
    state.rows.set(id, value); return value;
  }
  row("own-A"); row("assigned-A", "A", "other"); row("other-A", "A", "other");
  row("own-B", "B"); row("trade-A", "A", "member", "trade-document");
  row("inactive-A").status = "disabled"; row("foreign-A").project_id = "foreign-project";
  state.assignments.set("assigned-A", ["member"]);
  const raw = async (strings: TemplateStringsArray | Prisma.Sql, ...params: unknown[]) => {
    const sql = Array.isArray(strings) ? strings.join("?") : (strings as Prisma.Sql).sql;
    const values = Array.isArray(strings) ? params : (strings as Prisma.Sql).values;
    const text = sql.replace(/\s+/g, " "); state.queries.push({ text, values });
    if (text.includes("public.project_profile")) return state.project ? [{ id: "project" }] : [];
    if (text.includes("public.plugin_installation")) return state.enabled ? [{ id: "installation" }] : [];
    if (text.includes("public.ai_itrade_member_home")) return state.home ? [{ home_enterprise_id: state.home }] : [];
    if (text.includes("public.ai_itrade_enterprise")) return [...new Set([values[1], values[2]])]
      .filter(id => id === "A" || id === "B").map(id => ({ id, project_id: "project", workspace_id: "workspace-" + id,
        status: state.inactive.has(String(id)) ? "disabled" : "active", synthetic: id === "B" }));
    if (text.includes("public.ai_itrade_scoped_record")) {
      const record = state.rows.get(String(values[0]));
      return record && record.project_id === values[1] && record.enterprise_id === values[2]
        && record.kind === values[3] && record.status === (text.includes("status='archived'") ? "archived" : "active") ? [{ ...record }] : [];
    }
    if (text.includes("public.ai_itrade_lead")) {
      const parent = state.leads.get(String(values[0]));
      return parent && values[1] === 'project' && values[2] === 'A' && values[3] === 'workspace-A' ? [{ recordId: parent }] : [];
    }
    if (text.includes("public.ai_itrade_campaign")) {
      const campaign = state.campaigns.get(String(values[0]));
      return campaign && campaign.projectId === values[1] && campaign.enterpriseId === values[2] ? [{ recordId: campaign.recordId }] : [];
    }
    if (text.includes("public.ai_itrade_record_assignment")) return (state.assignments.get(String(values[0])) ?? [])
      .filter(id => id === values[3]).map(member_id => ({ member_id }));
    throw new Error("Unexpected SQL: " + text);
  };
  const tx = {
    $queryRaw: raw,
    clientAuthSession: { findUnique: async () => ({ issuedAt: new Date(0), expiresAt: state.expiresAt }) },
    memberUser: { findFirst: async (query: unknown) => {
      assert.deepEqual(query, { where: { id: "member", emailVerifiedAt: { not: null } }, select: { id: true } });
      state.trace.push("verified-email"); return state.emailVerified ? { id: "member" } : null;
    } },
    clientWorkspaceMembership: { findFirst: async (query: { where: { workspaceId: string } }) =>
      state.memberships.has(query.where.workspaceId) && !state.disabledRoles.has(query.where.workspaceId)
        ? { role: { code: query.where.workspaceId === "workspace-" + state.home ? "ai-itrade-" + state.role : state.targetRole } } : null },
    auditLog: { create: async ({ data }: { data: Audit }) => {
      state.trace.push("success-audit");
      if (state.successAuditFails) throw new Error("SECRET BODY credential");
      state.audits.push(data); state.afterSuccessAudit?.(); return data;
    } },
  };
  const prisma = {
    $transaction: async <T>(operation: (client: typeof tx) => Promise<T>, options: unknown) => {
      assert.deepEqual(options, { isolationLevel: "ReadCommitted", maxWait: 5000, timeout: 10000 });
      const savedRows = structuredClone(state.rows), savedWrites = [...state.writes], savedAudits = [...state.audits];
      try { const result = await operation(tx); state.commits++; state.trace.push("commit"); return result; }
      catch (error) {
        state.rows = savedRows; state.writes = savedWrites; state.audits = savedAudits;
        state.rollbacks++; state.trace.push("rollback"); throw error;
      }
    },
    auditLog: { create: async ({ data }: { data: Audit }) => {
      assert.equal(state.trace.at(-1) === "rollback" || state.rollbacks === 0, true);
      if (state.failureAuditFails) throw new Error("failure audit unavailable");
      state.trace.push("failure-audit"); state.audits.push(data); return data;
    } },
  };
  const auth = { assertSessionInTransaction: async (client: unknown, claims: unknown) => {
    assert.equal(client, tx);
    state.trace.push("session"); state.sessionChecks++;
    if (!state.session || !state.memberActive || state.expiresAt.getTime() <= Date.now()
      || JSON.stringify(claims) !== JSON.stringify({ sub: "member", sessionId: "session", tokenVersion: 7 })) {
      throw new UnauthorizedException("secret-session");
    }
  } };
  const workspaces = { assertWritePermissionInTransaction: async (client: unknown, member: string, workspace: string, permission: string) => {
    assert.equal(client, tx); assert.equal(member, "member"); state.trace.push("permission:" + workspace + ":" + permission);
    if (!state.memberActive || !state.memberships.has(workspace) || state.disabledRoles.has(workspace) || !state.grants.get(workspace)?.has(permission)) {
      throw new ForbiddenException("secret-grant");
    }
  } };
  const plugins = {
    projectId: async (client: unknown) => { assert.equal(client, tx); if (!state.project) throw new ServiceUnavailableException(); return "project"; },
    assertEnabledInTransaction: async (client: unknown, project: string, code: string) => {
      assert.equal(client, tx); assert.equal(project, "project"); assert.ok(["ai-itrade", "aij-ai"].includes(code));
      state.trace.push(code === "ai-itrade" ? "lifecycle" : "ai-lifecycle");
      if (!state.enabled || (code === "aij-ai" && !state.aiEnabled)) throw new ServiceUnavailableException();
    },
  };
  const service = new ITradeBusinessAccessService(
    prisma as unknown as ConstructorParameters<typeof ITradeBusinessAccessService>[0],
    auth as unknown as ConstructorParameters<typeof ITradeBusinessAccessService>[1],
    workspaces as unknown as ConstructorParameters<typeof ITradeBusinessAccessService>[2],
    plugins as unknown as ConstructorParameters<typeof ITradeBusinessAccessService>[3]);
  return { service, state, request, tx, row };
}

for (const role of ["admin", "operator", "user"] as const) {
  for (const action of ["view", "operate", "export"] as const) {
    for (const enterprise of ["A", "B"] as const) {
      test(`${role}/${action}/${enterprise}: explicit enterprise and action grants`, async () => {
        const h = harness(role), permitted = (enterprise === "A" || role === "admin") && (role !== "user" || action === "view");
        const run = h.service.run(h.request, action, selection(action, enterprise, "own-" + enterprise), async scope => {
          assert.equal(scope.tx, h.tx); assert.equal(scope.enterpriseId, enterprise); return { id: "own-" + enterprise };
        });
        if (permitted) { assert.deepEqual(await run, { id: "own-" + enterprise }); assert.equal(h.state.commits, 1); }
        else { await assert.rejects(run, status(403)); assert.equal(h.state.commits, 0); }
      });
    }
  }
}

test("user collection admission is an own-or-assigned SQL contract, without loading a record snapshot", async () => {
  const h = harness("user");
  const result = await h.service.run(h.request, "view", selection("view"), async scope => {
    assert.equal(scope.recordVisibility, "own-or-assigned"); assert.equal(scope.role, "user");
    assert.equal(Object.isFrozen(scope), true); return { items: [] };
  });
  assert.deepEqual(result, { items: [] });
  assert.equal(h.state.queries.some(q => q.text.includes("public.ai_itrade_scoped_record")), false);
  assert.equal(h.state.queries.some(q => /LIMIT\s+100[01]/i.test(q.text)), false);
});

for (const action of ["view", "operate", "export"] as const) {
  for (const record of ["own-A", "assigned-A", "other-A"]) {
    test(`user ${action}: ${record} obeys ownership/assignment even with explicit action grant`, async () => {
      const h = harness("user"); h.state.grants.get("workspace-A")!.add(OPERATE).add(EXPORT);
      const run = h.service.run(h.request, action, selection(action, "A", record), async () => "result");
      if (record === "other-A") await assert.rejects(run, status(403));
      else assert.equal(await run, "result");
    });
  }
}

for (const record of ["missing", "own-B", "trade-A", "inactive-A", "foreign-A"]) {
  test(`forged/foreign/inactive record ${record} gives the same safe 403`, async () => {
    const h = harness();
    await assert.rejects(h.service.run(h.request, "view", selection("view", "A", record), async () => "no"), error => {
      assert.equal(status(403)(error), true); assert.equal((error as Error).message, "Enterprise access denied"); return true;
    });
  });
}

for (const mutation of ["unknown-enterprise", "inactive-enterprise", "no-home", "no-membership", "disabled-role", "unknown-role", "revoked-grant"] as const) {
  test(`denies ${mutation} without invoking business work`, async () => {
    const h = harness(); let selected = selection("view");
    if (mutation === "unknown-enterprise") selected = selection("view", "forged");
    if (mutation === "inactive-enterprise") h.state.inactive.add("A");
    if (mutation === "no-home") h.state.home = null;
    if (mutation === "no-membership") h.state.memberships.delete("workspace-A");
    if (mutation === "disabled-role") h.state.disabledRoles.add("workspace-A");
    if (mutation === "unknown-role") h.state.role = "owner" as Role;
    if (mutation === "revoked-grant") h.state.grants.get("workspace-A")!.delete(VIEW);
    await assert.rejects(h.service.run(h.request, "view", selected, async () => assert.fail("must not run")), status(403));
  });
}

test("admin has no automatic cross-enterprise grant", async () => {
  const h = harness(); h.state.grants.delete("workspace-B");
  await assert.rejects(h.service.run(h.request, "view", selection("view", "B"), async () => "no"), status(403));
});

for (const [action, missing] of [["view", VIEW], ["operate", OPERATE], ["export", EXPORT]] as const) {
  test(`${action} requires its own explicit grant even for admin`, async () => {
    const h = harness(); h.state.grants.get("workspace-A")!.delete(missing);
    await assert.rejects(h.service.run(h.request, action, selection(action, "A", "own-A"), async () => "no"), status(403));
  });
}

for (const mutation of ["anonymous", "principal-mismatch", "revoked", "expired", "revoked-without-home", "token-version", "forged-session", "disabled-member"] as const) {
  test(`${mutation} returns 401 and no operation result`, async () => {
    const h = harness();
    if (mutation === "anonymous") delete h.request.client;
    if (mutation === "principal-mismatch") h.request.client = { ...h.request.client!, id: "other" };
    if (mutation === "revoked" || mutation === "revoked-without-home") h.state.session = false;
    if (mutation === "revoked-without-home") h.state.home = null;
    if (mutation === "expired") h.state.expiresAt = new Date(0);
    if (mutation === "token-version") h.request.clientClaims = { ...h.request.clientClaims!, tokenVersion: 8 };
    if (mutation === "forged-session") h.request.clientClaims = { ...h.request.clientClaims!, sessionId: "forged-session" };
    if (mutation === "disabled-member") h.state.memberActive = false;
    await assert.rejects(h.service.run(h.request, "view", selection("view"), async () => assert.fail("must not run")), status(401));
  });
}

for (const mutation of ["session", "expiry", "membership", "role", "grant", "enterprise", "assignment", "owner", "role-downgrade"] as const) {
  test(`post-operation ${mutation} recheck rolls back real callback work`, async () => {
    const h = harness(mutation === "assignment" || mutation === "owner" ? "user" : "admin");
    const id = mutation === "assignment" ? "assigned-A" : "own-A";
    const run = h.service.run(h.request, "view", selection("view", "A", id), async () => {
      h.state.writes.push("business-change");
      if (mutation === "session") h.state.session = false;
      if (mutation === "expiry") h.state.expiresAt = new Date(0);
      if (mutation === "membership") h.state.memberships.delete("workspace-A");
      if (mutation === "role") h.state.disabledRoles.add("workspace-A");
      if (mutation === "grant") h.state.grants.get("workspace-A")!.delete(VIEW);
      if (mutation === "enterprise") h.state.inactive.add("A");
      if (mutation === "assignment") h.state.assignments.delete(id);
      if (mutation === "owner") h.state.rows.get(id)!.owner_member_id = "other";
      if (mutation === "role-downgrade") h.state.role = "user";
      return Buffer.from("secret export bytes");
    });
    await assert.rejects(run, status(mutation === "session" || mutation === "expiry" ? 401 : 403));
    assert.equal(h.state.commits, 0); assert.deepEqual(h.state.writes, []);
    assert.deepEqual(h.state.audits.map(a => a.status), ["failed"]);
  });
}

for (const role of ["admin", "operator", "user"] as const) {
  for (const owner of ["member", "forged-owner"]) {
    test(`${role} create requires actual self-owned ScopedRecord (${owner})`, async () => {
      const h = harness(role); h.state.grants.get("workspace-A")!.add(OPERATE);
      const run = h.service.run(h.request, "operate", { enterpriseId: "A", kind: "marketing-task", create: true, event: "marketing-task.create" }, async scope => {
        assert.equal(scope.memberId, "member"); h.row("created-A", "A", owner); return { id: "created-A" };
      });
      if (owner === "member") { await run; assert.equal(h.state.audits[0].resourceId, "created-A"); }
      else { await assert.rejects(run, status(403)); assert.equal(h.state.rows.has("created-A"), false); }
    });
  }
}

test("user create without explicit operate grant never invokes callback", async () => {
  const h = harness("user");
  await assert.rejects(h.service.run(h.request, "operate", { enterpriseId: "A", kind: "marketing-task", create: true, event: "marketing-task.create" },
    async () => assert.fail("must not run")), status(403));
});

test("create cannot succeed with a DTO-only fake id", async () => {
  const h = harness();
  await assert.rejects(h.service.run(h.request, "operate", { enterpriseId: "A", kind: "marketing-task", create: true, event: "marketing-task.create" },
    async () => ({ id: "fake" })), status(403));
});

test("success audit is inside the sole transaction; audit failure rolls back writes and withholds bytes", async () => {
  const h = harness(); h.state.successAuditFails = true;
  await assert.rejects(h.service.run(h.request, "export", selection("export", "A", "own-A"), async scope => {
    assert.equal(scope.tx, h.tx); h.state.writes.push("export-counter"); return Buffer.from("SECRET BODY credential");
  }), status(503));
  assert.deepEqual(h.state.writes, []); assert.deepEqual(h.state.audits.map(a => a.status), ["failed"]);
  assert.equal(h.state.trace.indexOf("rollback") < h.state.trace.indexOf("failure-audit"), true);
  assert.equal(JSON.stringify(h.state.audits).includes("SECRET"), false);
});

test("failure audit outage never changes a denial into success", async () => {
  const h = harness(); h.state.failureAuditFails = true;
  await assert.rejects(h.service.run(h.request, "view", selection("view", "A", "other-missing"), async () => "no"), status(503));
  assert.equal(h.state.commits, 0);
});

test("recognition failed operation and early route rejection retain original document association without leaking body", async () => {
  const h = harness();
  await assert.rejects(h.service.run(h.request, "operate", { enterpriseId: "A", kind: "trade-document", recordId: "trade-A",
    event: "trade-document.recognition-review" }, async () => { throw new ForbiddenException("SECRET"); }), status(403));
  assert.equal(h.state.audits.length, 1); assert.equal(h.state.audits[0].resourceId, "trade-A");
  assert.equal(h.state.audits[0].method, "POST"); assert.equal(JSON.stringify(h.state.audits).includes("SECRET"), false);
  const early = harness();
  const requestWithParams = Object.assign(early.request, { params: { id: "trade-A" }, query: { enterpriseId: "A" }, method: "POST" });
  await early.service.auditEntryRejection(requestWithParams, { kind: "trade-document", action: "operate", event: "trade-document.recognition-request" });
  assert.equal(early.state.audits[0].resourceId, "trade-A"); assert.equal(early.state.audits[0].action, "trade-document.recognition-request");
});

test("recognition refresh rechecks original execute/read grants before work and before commit", async () => {
  const chosen: BusinessSelection = { enterpriseId: "A", kind: "trade-document", recordId: "trade-A", event: "trade-document.recognition-refresh" };
  for (const missing of ["workspace.ai.execute", "workspace.ai.read"]) {
    const h = harness();
    h.state.grants.get("workspace-A")!.add("workspace.ai.execute");
    h.state.grants.get("workspace-A")!.add("workspace.ai.read");
    h.state.grants.get("workspace-A")!.delete(missing);
    await assert.rejects(h.service.run(h.request, "operate", chosen, async () => assert.fail("no model refresh")), status(403));
    assert.equal(h.state.commits, 0); assert.equal(h.state.audits[0].status, "failed");
  }
  const h = harness();
  h.state.grants.get("workspace-A")!.add("workspace.ai.execute"); h.state.grants.get("workspace-A")!.add("workspace.ai.read");
  await assert.rejects(h.service.run(h.request, "operate", chosen, async () => {
    h.state.writes.push("pending-result"); h.state.grants.get("workspace-A")!.delete("workspace.ai.execute"); return "late result";
  }), status(403));
  assert.deepEqual(h.state.writes, []); assert.equal(h.state.commits, 0);
});

test("campaign child resolves only trusted project/enterprise parent and uses the original record locks and audit", async () => {
  const h = harness();
  const chosen: BusinessSelection = { enterpriseId: 'A', kind: 'marketing-task', event: 'marketing-task.campaign-update', campaignId: 'campaign-own' };
  await h.service.run(h.request, 'operate', chosen, async scope => {
    assert.equal(scope.recordId, 'own-A'); assert.equal(scope.tx, h.tx); return 'updated';
  });
  const parentReads = h.state.queries.filter(q => q.text.includes('public.ai_itrade_campaign'));
  assert.equal(parentReads.length, 2); assert.ok(parentReads.every(q => !q.text.includes('source_text') && !q.text.includes('template')));
  assert.ok(h.state.queries.filter(q => q.text.includes('public.ai_itrade_scoped_record')).every(q => q.text.includes('FOR UPDATE')));
  assert.equal(h.state.audits[0].resourceId, 'own-A'); assert.equal(h.state.audits[0].method, 'PATCH');
});

test("campaign collection admits SQL-scoped ordinary users, while child ACL and foreign bindings fail closed", async () => {
  const h = harness('user');
  await h.service.run(h.request, 'view', { enterpriseId: 'A', kind: 'marketing-task', event: 'marketing-task.campaign-list' }, async () => 'SQL scoped list');
  for (const [campaignId, code] of [['campaign-other', 403], ['campaign-foreign', 404], ['missing', 404]] as const) {
    await assert.rejects(h.service.run(h.request, 'view', { enterpriseId: 'A', kind: 'marketing-task', event: 'marketing-task.campaign-read', campaignId },
      async () => assert.fail('no child body before ACL')), status(code));
  }
  assert.equal(h.state.audits.find(a => a.action === 'marketing-task.campaign-read' && a.status === 'failed')!.resourceId, 'other-A');
});

test("campaign mutation rechecks parent and records its association on post-operation authorization failure", async () => {
  const h = harness();
  await assert.rejects(h.service.run(h.request, 'operate', { enterpriseId: 'A', kind: 'marketing-task', event: 'marketing-task.campaign-update', campaignId: 'campaign-own' }, async () => {
    h.state.writes.push('pending child'); h.state.grants.get('workspace-A')!.delete(OPERATE); return 'late';
  }), status(403));
  assert.deepEqual(h.state.writes, []); assert.equal(h.state.audits[0].resourceId, 'own-A'); assert.equal(h.state.audits[0].method, 'PATCH');
});

test("campaign create denied before parent authorization does not claim a trusted parent in audit", async () => {
  const h = harness(); h.state.grants.get('workspace-A')!.delete(OPERATE);
  await assert.rejects(h.service.run(h.request, 'operate', { enterpriseId: 'A', kind: 'marketing-task', event: 'marketing-task.campaign-create', recordId: 'own-A' },
    async () => assert.fail('no create before permission')), status(403));
  assert.equal(h.state.audits[0].resourceId, undefined); assert.equal(h.state.audits[0].method, 'POST');
  const unassigned = harness('user'); unassigned.state.grants.get('workspace-A')!.add(OPERATE);
  await assert.rejects(unassigned.service.run(unassigned.request, 'operate', { enterpriseId: 'A', kind: 'marketing-task', event: 'marketing-task.campaign-create', recordId: 'other-A' },
    async () => assert.fail('no unassigned create')), status(403));
  assert.equal(unassigned.state.audits[0].resourceId, 'other-A');
});

test("campaign selectors cannot change the vocabulary of another event or smuggle both parent and child", async () => {
  for (const chosen of [
    { ...selection('view', 'A', 'own-A'), campaignId: 'campaign-own' },
    { enterpriseId: 'A', kind: 'marketing-task', event: 'marketing-task.campaign-read', recordId: 'own-A', campaignId: 'campaign-own' },
    { enterpriseId: 'A', kind: 'marketing-task', event: 'marketing-task.campaign-list', campaignId: 'campaign-own' },
    { enterpriseId: 'A', kind: 'trade-document', event: 'trade-document.recognition-read', campaignId: 'campaign-own' },
  ]) {
    const h = harness(); await assert.rejects(h.service.run(h.request, 'view', chosen as BusinessSelection, async () => assert.fail('invalid selector')), status(400));
    assert.equal(h.state.queries.length, 0);
  }
});

test("session expiry while writing success audit rolls back the audit and withholds export bytes", async () => {
  const h = harness(); h.state.afterSuccessAudit = () => { h.state.expiresAt = new Date(0); };
  await assert.rejects(h.service.run(h.request, "export", selection("export", "A", "own-A"), async () => Buffer.from("private bytes")), status(401));
  assert.equal(h.state.commits, 0); assert.deepEqual(h.state.audits.map(a => a.status), ["failed"]);
});

test("unknown business failure keeps body and credentials out of both safe error and failure audit", async () => {
  const h = harness();
  await assert.rejects(h.service.run(h.request, "operate", selection("operate", "A", "own-A"), async () => {
    h.state.writes.push("uncommitted"); throw new Error("SECRET BODY credential");
  }), error => {
    assert.equal(status(503)(error), true); assert.equal((error as Error).message.includes("SECRET"), false); return true;
  });
  assert.deepEqual(h.state.writes, []); assert.equal(JSON.stringify(h.state.audits).includes("SECRET"), false);
});

test("missing authorized file preserves a safe 404 after rollback without leaking storage details", async () => {
  const h = harness();
  await assert.rejects(h.service.run(h.request, "export", { enterpriseId: "A", kind: "trade-document", recordId: "trade-A", event: "trade-document.download" }, async () => {
    throw new NotFoundException("SECRET private storage path");
  }), error => {
    assert.ok(error instanceof HttpException); assert.equal(error.getStatus(), 404);
    assert.deepEqual(error.getResponse(), { code: "FILE_UNAVAILABLE" }); return true;
  });
  assert.equal(h.state.commits, 0); assert.equal(JSON.stringify(h.state.audits).includes("SECRET"), false);
});

test("claims are snapshotted; client-supplied actor/workspace and body are excluded from audit", async () => {
  const h = harness();
  const input = { ...selection("view"), actor: "forged", workspaceId: "forged", body: "SECRET BODY credential" };
  await h.service.run(h.request, "view", input, async scope => {
    h.request.clientClaims = { sub: "other", sessionId: "other", tokenVersion: 1 };
    input.enterpriseId = "B"; assert.equal(scope.memberId, "member"); return "ok";
  });
  assert.equal(h.state.audits[0].userId, "member");
  assert.equal(JSON.stringify(h.state.audits).includes("forged"), false);
  assert.equal(JSON.stringify(h.state.audits).includes("SECRET"), false);
});

for (const input of [
  { enterpriseId: "../forged" }, { kind: "wrong" }, { event: "client.injected" }, { event: "trade-document.list" },
  { event: "marketing-task.export" }, { event: "marketing-task.create", create: true }, { recordId: "own-A" }, { create: true },
]) {
  test(`malformed/mismatched DTO ${JSON.stringify(input)} returns 400`, async () => {
    const h = harness();
    await assert.rejects(h.service.run(h.request, "view", { ...selection("view"), ...input } as BusinessSelection, async () => "no"), status(400));
  });
}

test("trade event uses the same record-kind fence and export transaction", async () => {
  const h = harness();
  const bytes = await h.service.run(h.request, "export", { enterpriseId: "A", kind: "trade-document", recordId: "trade-A", event: "trade-document.download" },
    async () => Buffer.from("document"));
  assert.equal(bytes.toString(), "document"); assert.equal(h.state.audits[0].resourceId, "trade-A");
  assert.equal(h.state.trace.at(-1), "commit");
  assert.equal(h.state.trace.at(-2), "verified-email"); assert.equal(h.state.trace.at(-3), "session");
  const recordQueries = h.state.queries.filter(q => q.text.includes("public.ai_itrade_scoped_record"));
  assert.equal(recordQueries.every(q => q.text.includes("FOR SHARE") && q.values[3] === "trade-document"), true);
});

test("operate locks record for update; lifecycle precedes membership, and session is rechecked after audit", async () => {
  const h = harness();
  await h.service.run(h.request, "operate", selection("operate", "A", "own-A"), async () => "ok");
  assert.equal(h.state.queries.filter(q => q.text.includes("public.ai_itrade_scoped_record")).every(q => q.text.includes("FOR UPDATE")), true);
  assert.equal(h.state.trace[0], "lifecycle"); assert.equal(h.state.sessionChecks, 3);
});

for (const condition of ["project", "enabled"] as const) {
  test(`missing runtime ${condition} fails closed with 503`, async () => {
    const h = harness(); h.state[condition] = false;
    await assert.rejects(h.service.run(h.request, "view", selection("view"), async () => "no"), status(503));
  });
}

test("unverified original member email is denied before any business callback", async () => {
  const h = harness(); h.state.emailVerified = false;
  await assert.rejects(h.service.run(h.request, "view", selection("view"), async () => assert.fail("must not run")), status(403));
});

test("email verification removal in the callback rolls back business work", async () => {
  const h = harness();
  await assert.rejects(h.service.run(h.request, "operate", selection("operate", "A", "own-A"), async () => {
    h.state.writes.push("business-change"); h.state.emailVerified = false; return "no";
  }), status(403));
  assert.deepEqual(h.state.writes, []); assert.equal(h.state.commits, 0);
});

test("email verification removal while writing audit also withholds result and rolls back success audit", async () => {
  const h = harness(); h.state.afterSuccessAudit = () => { h.state.emailVerified = false; };
  await assert.rejects(h.service.run(h.request, "export", selection("export", "A", "own-A"), async () => Buffer.from("private bytes")), status(403));
  assert.deepEqual(h.state.audits.map(a => a.status), ["failed"]); assert.equal(h.state.commits, 0);
});

for (const [kind, event] of [["marketing-task", "marketing-task.download"], ["trade-document", "trade-document.export"],
  ["marketing-task", "marketing.list"], ["trade-document", "trade.read"]] as const) {
  test(`rejects unfrozen event ${event}`, async () => {
    const h = harness();
    await assert.rejects(h.service.run(h.request, "export", { enterpriseId: "A", kind, recordId: "own-A", event }, async () => "no"), status(400));
  });
}

for (const event of ["marketing-task.versions", "trade-document.list", "trade-document.read", "trade-document.versions", "trade-document.create", "trade-document.update"]) {
  test(`frozen B/C event ${event} enters the correct transaction`, async () => {
    const h = harness(), kind = event.startsWith("marketing-task.") ? "marketing-task" : "trade-document";
    const suffix = event.slice(kind.length + 1), create = suffix === "create";
    const recordId = kind === "marketing-task" ? "own-A" : "trade-A";
    const action = suffix === "create" || suffix === "update" ? "operate" : "view";
    const input: BusinessSelection = { enterpriseId: "A", kind, event,
      ...(create ? { create: true } : suffix === "list" ? {} : { recordId }) };
    await h.service.run(h.request, action, input, async () => {
      if (create) h.row("new-trade", "A", "member", kind);
      return { id: create ? "new-trade" : recordId };
    });
    assert.equal(h.state.commits, 1); assert.equal(h.state.audits[0].action, event);
  });
}
test("trade deletion rechecks archived parent only after original active operate admission", async () => {
  const fixture = harness();
  const chosen: BusinessSelection = { enterpriseId: "A", kind: "trade-document", recordId: "trade-A", event: "trade-document.delete" };
  await fixture.service.run(fixture.request, "operate", chosen, async () => {
    fixture.state.rows.get("trade-A")!.status = "archived";
    return { id: "trade-A", status: "archived" };
  });
  assert.equal(fixture.state.commits, 1);
  assert.equal(fixture.state.audits[0].method, "DELETE");
  await assert.rejects(fixture.service.run(fixture.request, "view", { ...chosen, event: "trade-document.read" }, async () => "hidden"), status(403));
  await assert.rejects(fixture.service.run(fixture.request, "operate", chosen, async () => "no repeated archive"), status(403));
  const unchanged = harness();
  await assert.rejects(unchanged.service.run(unchanged.request, "operate", chosen, async () => ({ status: "archived" })), status(403));
  const revoked = harness();
  await assert.rejects(revoked.service.run(revoked.request, "operate", chosen, async () => {
    revoked.state.rows.get("trade-A")!.status = "archived";
    revoked.state.writes.push("archive");
    revoked.state.grants.get("workspace-A")!.delete(OPERATE);
  }), status(403));
  assert.equal(revoked.state.commits, 0);
  assert.deepEqual(revoked.state.writes, []);
  const auditFailure = harness();
  auditFailure.state.successAuditFails = true;
  await assert.rejects(auditFailure.service.run(auditFailure.request, "operate", chosen, async () => {
    auditFailure.state.rows.get("trade-A")!.status = "archived";
    auditFailure.state.writes.push("archive");
  }), status(503));
  assert.equal(auditFailure.state.commits, 0);
  assert.deepEqual(auditFailure.state.writes, []);
});
