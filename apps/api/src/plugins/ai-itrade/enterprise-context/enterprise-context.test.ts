import assert from "node:assert/strict";
import { test } from "node:test";
import { HttpException } from "@nestjs/common";
import type { EnterpriseRole } from "../enterprise-scope/types";
import { resolveEnterpriseContext, resolveEnterpriseDirectory } from "./enterprise-context";
import type { EnterpriseSnapshot } from "./types";

const now = 1_000;
const read = "workspace.context.read";
const operate = "plugin.ai-itrade.enterprise.operate";
const exportPermission = "plugin.ai-itrade.enterprise.export";
const correlationId = "request-128";

type Mutable<T> = { -readonly [Key in keyof T]: Mutable<T[Key]> };

function snapshot(role: EnterpriseRole = "admin"): Mutable<EnterpriseSnapshot> {
  return {
    project: { id: "project-1", name: "Test project" },
    identity: { id: "member-1", displayName: "Current member" },
    session: { active: true, validFrom: 100, expiresAt: 2_000 },
    homeEnterpriseId: "enterprise-A" as string | null,
    enterprises: [
      { id: "enterprise-A", projectId: "project-1", workspaceId: "workspace-A", workspaceName: "Real workspace A",
        code: "A", name: "Enterprise A", active: true, synthetic: true },
      { id: "enterprise-B", projectId: "project-1", workspaceId: "workspace-B", workspaceName: "Real workspace B",
        code: "B", name: "SECRET enterprise B", active: true, synthetic: false },
    ],
    memberships: [
      { enterpriseId: "enterprise-A", workspaceId: "workspace-A", memberId: "member-1",
        roleCode: `ai-itrade-${role}`, permissions: [read], active: true },
      { enterpriseId: "enterprise-B", workspaceId: "workspace-B", memberId: "member-1",
        roleCode: "ai-itrade-user", permissions: [read], active: true },
    ],
    records: [
      { id: "own", projectId: "project-1", enterpriseId: "enterprise-A", kind: "sample", title: "Own example",
        sourceRef: "synthetic:own", synthetic: true, active: true, ownerSubjectId: "member-1", assigneeSubjectIds: [] as string[] },
      { id: "assigned", projectId: "project-1", enterpriseId: "enterprise-A", kind: "sample", title: "Assigned example",
        sourceRef: "synthetic:assigned", synthetic: true, active: true, ownerSubjectId: "operator-1", assigneeSubjectIds: ["member-1"] },
      { id: "private", projectId: "project-1", enterpriseId: "enterprise-A", kind: "sample", title: "SECRET private record",
        sourceRef: "synthetic:private", synthetic: true, active: true, ownerSubjectId: "operator-1", assigneeSubjectIds: [] as string[] },
      { id: "other-enterprise", projectId: "project-1", enterpriseId: "enterprise-B", kind: "sample", title: "SECRET B record",
        sourceRef: "synthetic:B", synthetic: false, active: true, ownerSubjectId: "member-1", assigneeSubjectIds: [] as string[] },
    ],
  } satisfies EnterpriseSnapshot;
}
type Input = ReturnType<typeof snapshot>;

function directory(input: unknown, time = now) {
  return resolveEnterpriseDirectory(input as EnterpriseSnapshot, time, correlationId);
}
function context(input: unknown, enterpriseId: unknown = "enterprise-A", time = now) {
  return resolveEnterpriseContext(input as EnterpriseSnapshot, enterpriseId as string, time, correlationId);
}
function denied(run: () => unknown, status = 403) {
  assert.throws(run, (error: unknown) => {
    assert.ok(error instanceof HttpException);
    assert.equal(error.getStatus(), status);
    const response = JSON.stringify(error.getResponse());
    for (const secret of ["SECRET", "project-1", "member-1", "enterprise-A", "enterprise-B", "workspace-A", "operator-1", "sourceRef"]) {
      assert.ok(!response.includes(secret), response);
    }
    return true;
  });
}
function bothDenied(input: unknown, time = now) {
  denied(() => directory(input, time));
  denied(() => context(input, "enterprise-A", time));
}

for (const role of ["admin", "operator", "user"] as const) {
  test(`${role}: home role mapping, real identity and independent read-only rights`, () => {
    const output = directory(snapshot(role));
    assert.deepEqual(output.project, { id: "project-1", name: "Test project" });
    assert.deepEqual(output.identity, { id: "member-1", displayName: "Current member" });
    assert.equal(output.homeEnterpriseId, "enterprise-A");
    assert.equal(output.correlationId, correlationId);
    assert.deepEqual(output.enterprises.map(item => item.id), role === "admin" ? ["enterprise-A", "enterprise-B"] : ["enterprise-A"]);
    assert.equal(output.enterprises[0].role, role);
    assert.deepEqual(output.enterprises[0].rights, { view: true, operate: false, export: false });
    if (role !== "admin") assert.ok(!JSON.stringify(output).includes("SECRET"));
  });
  test(`${role}: metadata works with no records, with only overview navigation`, () => {
    const input = snapshot(role); input.records = [];
    const output = context(input);
    assert.deepEqual(output.records, []);
    assert.deepEqual(output.host.currentScope, { kind: "workspace", id: "workspace-A", name: "Real workspace A",
      role: `ai-itrade-${role}`, permissions: [read] });
    assert.deepEqual(output.host.navigationItems, [{ id: "overview", label: "工作区概览", href: "/ai-itrade", permission: read }]);
    assert.deepEqual(output.host.plugin, { code: "ai-itrade", configured: true, enabled: true, installation: "enabled" });
    assert.deepEqual(output.host.identity, { id: "member-1", displayName: "Current member" });
    assert.equal(output.host.audience, "client");
    assert.equal(output.host.correlationId, correlationId);
    assert.equal(output.correlationId, correlationId);
    assert.deepEqual(output.host.permissions, [read]);
  });
  test(`${role}: record visibility is scoped by actual enterprise and owner/assignment policy`, () => {
    const output = context(snapshot(role));
    assert.deepEqual(output.records.map(item => [item.id, item.access]), role === "user"
      ? [["own", "own"], ["assigned", "assigned"]]
      : [["own", "own"], ["assigned", "assigned"], ["private", "enterprise"]]);
    assert.ok(output.records.every(item => item.enterpriseId === "enterprise-A"));
    assert.ok(!JSON.stringify(output).includes("SECRET B"));
    if (role === "user") assert.ok(!JSON.stringify(output).includes("SECRET private"));
    assert.deepEqual(output.records[0], { id: "own", enterpriseId: "enterprise-A", kind: "sample", title: "Own example",
      sourceRef: "synthetic:own", synthetic: true, access: "own" });
    assert.ok(!JSON.stringify(output).includes("ownerSubjectId"));
    assert.ok(!JSON.stringify(output).includes("assigneeSubjectIds"));
  });
  for (let mask = 0; mask < 8; mask++) {
    test(`${role}: independent explicit action permissions ${mask}`, () => {
      const input = snapshot(role);
      input.memberships[0].permissions = [read, operate, exportPermission].filter((_, bit) => (mask & (1 << bit)) !== 0);
      const output = directory(input);
      const company = output.enterprises.find(item => item.id === "enterprise-A");
      if ((mask & 1) === 0) {
        assert.equal(company, undefined); denied(() => context(input));
      } else {
        assert.deepEqual(company?.rights, { view: true, operate: (mask & 2) !== 0, export: (mask & 4) !== 0 });
        assert.deepEqual(context(input).host.permissions, input.memberships[0].permissions);
      }
    });
  }
}

test("admin explicitly granted target with a different real role uses home policy and target host facts", () => {
  const output = context(snapshot(), "enterprise-B");
  assert.equal(output.enterprise.role, "admin");
  assert.equal(output.enterprise.synthetic, false);
  assert.equal(output.host.currentScope.id, "workspace-B");
  assert.equal(output.host.currentScope.name, "Real workspace B");
  assert.equal(output.host.currentScope.role, "ai-itrade-user");
  assert.deepEqual(output.records.map(item => item.id), ["other-enterprise"]);
  assert.equal(output.records[0].synthetic, false);
});
for (const change of ["missing-member", "inactive-member", "no-read", "inactive-enterprise"] as const) {
  test(`admin cross-enterprise requires explicit current target: ${change}`, () => {
    const input = snapshot();
    if (change === "missing-member") input.memberships.splice(1, 1);
    if (change === "inactive-member") input.memberships[1].active = false;
    if (change === "no-read") input.memberships[1].permissions = [operate, exportPermission];
    if (change === "inactive-enterprise") input.enterprises[1].active = false;
    assert.deepEqual(directory(input).enterprises.map(item => item.id), ["enterprise-A"]);
    denied(() => context(input, "enterprise-B"));
  });
}
for (const role of ["operator", "user"] as const) {
  test(`${role}: target admin role/all permissions do not broaden home scope`, () => {
    const input = snapshot(role);
    input.memberships[1].roleCode = "ai-itrade-admin";
    input.memberships[1].permissions = [read, operate, exportPermission];
    assert.deepEqual(directory(input).enterprises.map(item => item.id), ["enterprise-A"]);
    denied(() => context(input, "enterprise-B"));
  });
}
for (const permission of ["*", "workspace.*", "workspace.context.read.extra", "plugin.ai-itrade.project.view", "view", "WORKSPACE.CONTEXT.READ"]) {
  test(`permission ${permission} does not imply view`, () => {
    const input = snapshot(); input.memberships[0].permissions = [permission];
    assert.ok(!directory(input).enterprises.some(item => item.id === "enterprise-A"));
    denied(() => context(input));
  });
}
test("admin home membership needs no inferred read grant to access an explicitly granted target", () => {
  const input = snapshot(); input.memberships[0].permissions = [];
  assert.deepEqual(directory(input).enterprises.map(item => item.id), ["enterprise-B"]);
  assert.equal(context(input, "enterprise-B").enterprise.id, "enterprise-B");
});
test("home=null returns empty directory without selecting any real or target membership", () => {
  const input = snapshot(); input.homeEnterpriseId = null;
  assert.deepEqual(directory(input), { project: input.project, identity: input.identity,
    homeEnterpriseId: null, enterprises: [], correlationId });
  denied(() => context(input)); denied(() => context(input, "enterprise-B"));
});
test("completely empty directory and no home are valid", () => {
  const input = snapshot(); input.homeEnterpriseId = null; input.enterprises = []; input.memberships = []; input.records = [];
  assert.deepEqual(directory(input).enterprises, []); denied(() => context(input));
});
test("valid home without view yields empty directory and no default enterprise", () => {
  const input = snapshot("user"); input.memberships[0].permissions = [];
  assert.deepEqual(directory(input).enterprises, []);
  assert.equal(directory(input).homeEnterpriseId, "enterprise-A");
  denied(() => context(input));
});
for (const value of [undefined, null, "", " ", " enterprise-A", "enterprise-A ", 12, {}, [], true]) {
  test(`missing/malformed selection ${JSON.stringify(value)} is 400`, () => {
    // Call directly because the convenience helper has a selection default.
    denied(() => resolveEnterpriseContext(snapshot(), value as string, now, correlationId), 400);
  });
}
for (const value of ["unknown", "workspace-A", "enterprise-C", "project-1"]) {
  test(`forged selection ${value} is 403 without snapshot data`, () => denied(() => context(snapshot(), value)));
}

const invalidChanges: [string, (input: Input) => void][] = [
  ["inactive session", input => { input.session.active = false; }],
  ["future session", input => { input.session.validFrom = now + 1; }],
  ["expired session", input => { input.session.expiresAt = now; }],
  ["invalid session window", input => { input.session.validFrom = input.session.expiresAt; }],
  ["fractional session time", input => { input.session.validFrom = 0.5; }],
  ["unknown home", input => { input.homeEnterpriseId = "enterprise-C"; }],
  ["home enterprise disabled", input => { input.enterprises[0].active = false; }],
  ["home membership revoked", input => { input.memberships[0].active = false; }],
  ["home membership absent", input => { input.memberships.splice(0, 1); }],
  ["foreign enterprise project", input => { input.enterprises[1].projectId = "foreign-project"; }],
  ["foreign record project", input => { input.records[3].projectId = "foreign-project"; }],
  ["membership different subject", input => { input.memberships[1].memberId = "foreign-member"; }],
  ["membership unknown enterprise", input => { input.memberships[1].enterpriseId = "enterprise-C"; }],
  ["membership mismatched workspace", input => { input.memberships[1].workspaceId = "workspace-A"; }],
  ["membership unknown workspace", input => { input.memberships[1].workspaceId = "workspace-C"; }],
  ["record unknown enterprise", input => { input.records[3].enterpriseId = "enterprise-C"; }],
  ["duplicate enterprise exact", input => { input.enterprises.push({ ...input.enterprises[0] }); }],
  ["duplicate enterprise contradictory", input => { input.enterprises[1].id = input.enterprises[0].id; }],
  ["duplicate workspace mapping", input => { input.enterprises[1].workspaceId = input.enterprises[0].workspaceId; }],
  ["duplicate enterprise code", input => { input.enterprises[1].code = input.enterprises[0].code; }],
  ["duplicate membership exact", input => { input.memberships.push({ ...input.memberships[0] }); }],
  ["duplicate membership contradictory", input => { input.memberships.push({ ...input.memberships[0], roleCode: "ai-itrade-admin" }); }],
  ["duplicate record exact", input => { input.records.push({ ...input.records[0] }); }],
  ["duplicate record across enterprise", input => { input.records[3].id = input.records[0].id; }],
  ["duplicate permission", input => { input.memberships[0].permissions = [read, read]; }],
  ["duplicate assignment", input => { input.records[1].assigneeSubjectIds = ["member-1", "member-1"]; }],
  ["empty owner", input => { input.records[0].ownerSubjectId = ""; }],
  ["invalid assignee", input => { input.records[1].assigneeSubjectIds = [""]; }],
  ["empty identity", input => { input.identity.id = ""; }],
  ["empty displayName", input => { input.identity.displayName = ""; }],
  ["empty project", input => { input.project.id = ""; }],
  ["empty enterprise name", input => { input.enterprises[0].name = ""; }],
  ["empty real workspace name", input => { input.enterprises[0].workspaceName = ""; }],
  ["empty source", input => { input.records[0].sourceRef = ""; }],
];
for (const [label, change] of invalidChanges) {
  test(`reject complete malformed/conflicting snapshot: ${label}`, () => {
    const input = snapshot(); change(input); bothDenied(input);
  });
}
for (const code of ["admin", "operator", "user", "test-role", "ai-itrade-admin ", "AI-ITRADE-ADMIN", "__proto__", "constructor", ""]) {
  for (const index of [0, 1]) {
    test(`unknown role code ${JSON.stringify(code)} at membership ${index} is denied`, () => {
      const input = snapshot(); input.memberships[index].roleCode = code; bothDenied(input);
    });
  }
}
for (const value of [undefined, null, true, 0, [], {}, "snapshot"]) {
  test(`invalid runtime snapshot ${JSON.stringify(value)}`, () => bothDenied(value));
}
for (const field of ["project", "identity", "session", "homeEnterpriseId", "enterprises", "memberships", "records"] as const) {
  test(`missing ${field}`, () => {
    const input: Record<string, unknown> = snapshot(); delete input[field]; bothDenied(input);
  });
}
for (const field of ["enterprises", "memberships", "records"] as const) {
  for (const value of [null, {}, "list", [null], Array(1)]) {
    test(`invalid ${field} list ${JSON.stringify(value)}`, () => {
      const input = { ...snapshot(), [field]: value }; bothDenied(input);
    });
  }
}
for (const [label, change] of [
  ["missing C1.1 name", (input: Input) => { delete (input.enterprises[0] as Partial<Input["enterprises"][0]>).workspaceName; }],
  ["nonboolean member active", (input: Input) => { Object.assign(input.memberships[0], { active: "true" }); }],
  ["nonboolean enterprise active", (input: Input) => { Object.assign(input.enterprises[0], { active: 1 }); }],
  ["nonboolean record active", (input: Input) => { Object.assign(input.records[0], { active: "true" }); }],
  ["nonboolean synthetic", (input: Input) => { Object.assign(input.records[0], { synthetic: "true" }); }],
  ["sparse permissions", (input: Input) => { input.memberships[0].permissions = Array(1); }],
  ["nonarray permissions", (input: Input) => { Object.assign(input.memberships[0], { permissions: read }); }],
  ["sparse assignees", (input: Input) => { input.records[0].assigneeSubjectIds = Array(1); }],
  ["nonarray assignees", (input: Input) => { Object.assign(input.records[0], { assigneeSubjectIds: "member-1" }); }],
] as const) {
  test(`invalid shape: ${label}`, () => { const input = snapshot(); change(input); bothDenied(input); });
}
for (const time of [-1, 0.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1, undefined, null, "1000"]) {
  test(`invalid now ${String(time)}`, () => {
    denied(() => resolveEnterpriseDirectory(snapshot(), time as number, correlationId));
    denied(() => resolveEnterpriseContext(snapshot(), "enterprise-A", time as number, correlationId));
  });
}
test("session interval includes validFrom and excludes expiresAt", () => {
  assert.equal(directory(snapshot(), 100).enterprises.length, 2);
  assert.equal(context(snapshot(), "enterprise-A", 1_999).enterprise.id, "enterprise-A");
  bothDenied(snapshot(), 99); bothDenied(snapshot(), 2_000);
});
test("null correlation ID is preserved and malformed IDs fail closed", () => {
  assert.equal(resolveEnterpriseDirectory(snapshot(), now, null).correlationId, null);
  const output = resolveEnterpriseContext(snapshot(), "enterprise-A", now, null);
  assert.equal(output.correlationId, null); assert.equal(output.host.correlationId, null);
  for (const value of [undefined, 1, {}, "", " unsafe "]) {
    denied(() => resolveEnterpriseDirectory(snapshot(), now, value as string));
    denied(() => resolveEnterpriseContext(snapshot(), "enterprise-A", now, value as string));
  }
});
test("new snapshots immediately remove revoked membership, view grants, home and session", () => {
  const input = snapshot(); assert.equal(context(input, "enterprise-B").enterprise.id, "enterprise-B");
  const revoked = structuredClone(input); revoked.memberships[1].active = false;
  denied(() => context(revoked, "enterprise-B"));
  const noRead = structuredClone(input); noRead.memberships[1].permissions = [];
  denied(() => context(noRead, "enterprise-B"));
  const noHome = structuredClone(input); noHome.homeEnterpriseId = null;
  assert.deepEqual(directory(noHome).enterprises, []); denied(() => context(noHome, "enterprise-B"));
  const expired = structuredClone(input); expired.session.active = false; bothDenied(expired);
  const homeRevoked = structuredClone(input); homeRevoked.memberships[0].active = false; bothDenied(homeRevoked);
});
test("fresh home role downgrade and changed home never retain prior cross-enterprise authorization", () => {
  const input = snapshot(); assert.equal(context(input, "enterprise-B").enterprise.id, "enterprise-B");
  const downgraded = structuredClone(input); downgraded.memberships[0].roleCode = "ai-itrade-user";
  assert.deepEqual(directory(downgraded).enterprises.map(item => item.id), ["enterprise-A"]);
  denied(() => context(downgraded, "enterprise-B"));
  const moved = structuredClone(input); moved.homeEnterpriseId = "enterprise-B";
  assert.deepEqual(directory(moved).enterprises.map(item => [item.id, item.role]), [["enterprise-B", "user"]]);
  assert.deepEqual(context(moved, "enterprise-B").records.map(item => item.id), ["other-enterprise"]);
  denied(() => context(moved, "enterprise-A"));
});
test("new snapshot owner/assignment changes remove old records, without actor or client overrides", () => {
  const input = snapshot("user"); assert.equal(context(input).records.length, 2);
  input.records[0].ownerSubjectId = "operator-1";
  input.records[1].assigneeSubjectIds = [];
  Object.assign(input.records[0], { actorId: "member-1", ownerId: "member-1" });
  Object.assign(input, { role: "admin", allEnterprises: true, workspaceId: "workspace-B", permissions: [read, operate, exportPermission] });
  assert.deepEqual(context(input).records, []); denied(() => context(input, "enterprise-B"));
});
test("inactive records are omitted even when owned/assigned; ownership wins an explicit assignment", () => {
  const input = snapshot("user"); input.records[1].active = false;
  input.records[0].assigneeSubjectIds = ["member-1"];
  assert.deepEqual(context(input).records.map(item => [item.id, item.access]), [["own", "own"]]);
});
test("changing identity/project with stale membership or records denies rather than returning old data", () => {
  const input = snapshot(); input.identity.id = "new-member"; bothDenied(input);
  const other = snapshot(); other.project.id = "new-project"; bothDenied(other);
});
test("extra adapter fields never leak into JSON output or change authorization", () => {
  const input = snapshot("user");
  Object.assign(input.project, { secret: "SECRET project internal" });
  Object.assign(input.identity, { passwordHash: "SECRET identity internal" });
  Object.assign(input.enterprises[0], { internal: "SECRET enterprise internal" });
  Object.assign(input.memberships[0], { role: "admin", allEnterprises: true });
  Object.assign(input.records[0], { internal: "SECRET record internal" });
  assert.ok(!JSON.stringify(directory(input)).includes("SECRET"));
  assert.ok(!JSON.stringify(context(input)).includes("SECRET"));
});
function freeze(value: unknown): void {
  if (typeof value !== "object" || value === null) return;
  for (const child of Object.values(value)) freeze(child);
  Object.freeze(value);
}
test("both entries are deterministic and never mutate deep-frozen input on allow or deny", () => {
  const input = snapshot("user"); const before = JSON.stringify(input); freeze(input);
  const expectedDirectory = directory(input), expectedContext = context(input);
  for (let index = 0; index < 4; index++) {
    assert.deepEqual(directory(input), expectedDirectory); assert.deepEqual(context(input), expectedContext);
    denied(() => context(input, "enterprise-B"));
  }
  assert.equal(JSON.stringify(input), before);
  const invalid = snapshot(); invalid.memberships[0].active = false; const invalidBefore = JSON.stringify(invalid); freeze(invalid);
  bothDenied(invalid); assert.equal(JSON.stringify(invalid), invalidBefore);
});
test("output objects/arrays are detached from the input and from one another", () => {
  const input = snapshot(); const before = JSON.stringify(input);
  const result = context(input), list = directory(input);
  result.host.permissions.push("modified"); result.host.currentScope.permissions.push("modified-scope");
  result.host.identity.displayName = "Modified"; result.host.project.name = "Modified";
  result.enterprise.rights.view = false; result.records[0].title = "Modified";
  list.identity.displayName = "Modified"; list.project.name = "Modified"; list.enterprises[0].name = "Modified";
  assert.equal(JSON.stringify(input), before);
  assert.deepEqual(context(input).host.permissions, [read]);
});
test("row ordering does not choose a home or change authorized contents", () => {
  const input = snapshot("user"); const expected = context(input);
  input.enterprises.reverse(); input.memberships.reverse(); input.records.reverse();
  assert.deepEqual(directory(input).enterprises.map(item => item.id), ["enterprise-A"]);
  const actual = context(input);
  assert.deepEqual(actual.enterprise, expected.enterprise);
  assert.deepEqual(actual.records.map(item => item.id).sort(), expected.records.map(item => item.id).sort());
});
