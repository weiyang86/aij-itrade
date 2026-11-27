import assert from "node:assert/strict";
import test from "node:test";
import { evaluateEnterpriseScope } from "./enterprise-scope";
import type {
  EnterpriseAction, EnterpriseRole, EnterpriseScopeDenial, EnterpriseScopeRequest,
  ServerVerifiedEnterpriseContext,
} from "./types";

type Mutable<T> = T extends readonly (infer U)[] ? Mutable<U>[]
  : T extends object ? { -readonly [K in keyof T]: Mutable<T[K]> } : T;
type Facts = Mutable<ServerVerifiedEnterpriseContext>;

const NOW = 1_800_000_000_000;
const actions: EnterpriseAction[] = ["view", "operate", "export"];
const roles: EnterpriseRole[] = ["admin", "operator", "user"];
const lifetime = () => ({ active: true, validFrom: NOW - 1000, expiresAt: NOW + 1000 });

function facts(role: EnterpriseRole = "admin", rights: EnterpriseAction[] = actions): Facts {
  return {
    projectId: "itrade-project",
    session: { ...lifetime(), subjectId: "person-1", projectId: "itrade-project", role },
    membership: { ...lifetime(), subjectId: "person-1", projectId: "itrade-project", enterpriseId: "enterprise-A" },
    enterprises: ["enterprise-A", "enterprise-B", "enterprise-C"].map(enterpriseId => ({
      ...lifetime(), projectId: "itrade-project", enterpriseId,
    })),
    grants: ["enterprise-A", "enterprise-B"].map(enterpriseId => ({
      ...lifetime(), subjectId: "person-1", projectId: "itrade-project", enterpriseId, actions: [...rights],
    })),
  };
}

function selection(action: EnterpriseAction = "view", enterpriseId = "enterprise-A"): Mutable<EnterpriseScopeRequest> {
  return { projectId: "itrade-project", enterpriseId, action };
}

function recordScope(input: Facts, relation: "owner" | "assignee" | "other" | "missing", enterpriseId = "enterprise-A") {
  if (relation !== "missing") input.record = {
    projectId: "itrade-project", enterpriseId, recordId: "record-1",
    ownerSubjectId: relation === "owner" ? "person-1" : "person-2",
    assigneeSubjectIds: relation === "assignee" ? ["person-1"] : [],
  };
  return input;
}

// Deliberately exercise malformed runtime adapter/JSON values as well as the TS contract.
function evaluate(input: unknown, request: unknown, now = NOW) {
  return evaluateEnterpriseScope(input as ServerVerifiedEnterpriseContext, request as EnterpriseScopeRequest, now);
}

function denied(input: unknown, request: unknown, reason?: EnterpriseScopeDenial, now = NOW) {
  const result = evaluate(input, request, now);
  assert.equal(result.allowed, false);
  if (!result.allowed) {
    assert.deepEqual(Object.keys(result).sort(), ["allowed", "reason"]);
    if (reason) assert.equal(result.reason, reason);
  }
}

// Requirement matrix: enterprise-wide admin/operator, record-limited ordinary users.
const recordMatrix = [
  { role: "admin", owner: true, assignee: true, other: true, missing: true },
  { role: "operator", owner: true, assignee: true, other: true, missing: true },
  { role: "user", owner: true, assignee: true, other: false, missing: false },
] as const;
for (const row of recordMatrix) for (const relation of ["owner", "assignee", "other", "missing"] as const) {
  for (const action of actions) test(`${row.role}: ${action}, ${relation} record requirement`, () => {
    const input = recordScope(facts(row.role), relation);
    const request = { ...selection(action), ...(relation === "missing" ? {} : { recordId: "record-1" }) };
    const result = evaluate(input, request);
    assert.equal(result.allowed, row[relation]);
    if (result.allowed) assert.deepEqual(result.scope, request);
  });
}

// Independently specified outcomes for every explicit rights subset; no inferred rights.
const rightsMatrix: { label: string; rights: EnterpriseAction[]; expected: [boolean, boolean, boolean] }[] = [
  { label: "none", rights: [], expected: [false, false, false] },
  { label: "view", rights: ["view"], expected: [true, false, false] },
  { label: "operate", rights: ["operate"], expected: [false, true, false] },
  { label: "export", rights: ["export"], expected: [false, false, true] },
  { label: "view+operate", rights: ["view", "operate"], expected: [true, true, false] },
  { label: "view+export", rights: ["view", "export"], expected: [true, false, true] },
  { label: "operate+export", rights: ["operate", "export"], expected: [false, true, true] },
  { label: "all", rights: ["view", "operate", "export"], expected: [true, true, true] },
];
for (const role of roles) for (const row of rightsMatrix) actions.forEach((action, index) => {
  test(`${role}: explicit ${row.label} grant, request ${action}`, () => {
    const input = recordScope(facts(role, row.rights), "owner");
    const request = { ...selection(action), recordId: "record-1" };
    assert.equal(evaluate(input, request).allowed, row.expected[index]);
  });
});

for (const action of actions) {
  test(`admin may cross to explicitly granted enterprise B for ${action}`, () => {
    assert.equal(evaluate(facts(), selection(action, "enterprise-B")).allowed, true);
  });
  test(`admin cannot cross to ungranted enterprise C for ${action}`, () => {
    denied(facts(), selection(action, "enterprise-C"), "ENTERPRISE_NOT_GRANTED");
  });
  for (const role of ["operator", "user"] as const) test(`${role} cannot cross membership even with ${action} grant and own record`, () => {
    const input = recordScope(facts(role), "owner", "enterprise-B");
    denied(input, { ...selection(action, "enterprise-B"), recordId: "record-1" }, "MEMBERSHIP_SCOPE_MISMATCH");
  });
}

test("operator in B uses verified B membership, rather than the first enterprise", () => {
  const input = facts("operator");
  input.membership.enterpriseId = "enterprise-B";
  assert.equal(evaluate(input, selection("operate", "enterprise-B")).allowed, true);
  denied(input, selection(), "MEMBERSHIP_SCOPE_MISMATCH");
});

for (const role of roles) test(`${role} does not receive authorization from client role/allEnterprises/owner/Workspace claims`, () => {
  const input = recordScope(facts(role), "other");
  input.grants = [];
  const request = {
    ...selection("export"), recordId: "record-1", role: "admin", allEnterprises: true,
    enterpriseAccess: [{ enterpriseId: "enterprise-A", view: true, operate: true, export: true }],
    workspaceId: "enterprise-A", ownerSubjectId: "person-1", assigneeSubjectIds: ["person-1"],
  };
  denied(input, request, "ENTERPRISE_NOT_GRANTED");
});

test("client owner/assignment/role cannot widen an ordinary user's valid enterprise grant", () => {
  const input = recordScope(facts("user"), "other");
  denied(input, { ...selection(), recordId: "record-1", role: "admin", ownerSubjectId: "person-1", assigneeSubjectIds: ["person-1"] }, "RECORD_NOT_ASSIGNED");
});

test("Workspace selection cannot stand in for an enterprise", () => {
  denied(facts(), { projectId: "itrade-project", workspaceId: "enterprise-A", action: "view" }, "SCOPE_REQUIRED");
  denied(facts(), selection("view", "workspace-1"), "ENTERPRISE_UNAVAILABLE");
});

for (const role of roles) test(`${role}: no current enterprise / empty grant has an explanatory denial and no fallback`, () => {
  denied(facts(role), { ...selection(), enterpriseId: "" }, "SCOPE_REQUIRED");
  denied(facts(role), { projectId: "itrade-project", action: "view" }, "SCOPE_REQUIRED");
  const input = facts(role);
  input.grants = [];
  denied(input, selection(), "ENTERPRISE_NOT_GRANTED");
  input.enterprises = [];
  denied(input, selection(), "ENTERPRISE_UNAVAILABLE");
});

for (const role of roles) test(`${role}: fabricated enterprise ID is denied`, () => {
  denied(facts(role), selection("view", "enterprise-secret"), "ENTERPRISE_UNAVAILABLE");
});

type Change = { label: string; edit: (input: Facts) => void; reason: EnterpriseScopeDenial };
const invalidIdentity: Change[] = [
  { label: "server project differs", edit: input => { input.projectId = "other-project"; }, reason: "PROJECT_MISMATCH" },
  { label: "session project differs", edit: input => { input.session.projectId = "other-project"; }, reason: "PROJECT_MISMATCH" },
  { label: "member project differs", edit: input => { input.membership.projectId = "other-project"; }, reason: "PROJECT_MISMATCH" },
  { label: "enterprise project differs", edit: input => { input.enterprises[0].projectId = "other-project"; }, reason: "PROJECT_MISMATCH" },
  { label: "grant project differs", edit: input => { input.grants[0].projectId = "other-project"; }, reason: "PROJECT_MISMATCH" },
  { label: "unselected grant project differs", edit: input => { input.grants[1].projectId = "other-project"; }, reason: "PROJECT_MISMATCH" },
  { label: "membership subject differs", edit: input => { input.membership.subjectId = "other-person"; }, reason: "IDENTITY_MISMATCH" },
  { label: "grant subject differs", edit: input => { input.grants[0].subjectId = "other-person"; }, reason: "IDENTITY_MISMATCH" },
  { label: "unselected grant subject differs", edit: input => { input.grants[1].subjectId = "other-person"; }, reason: "IDENTITY_MISMATCH" },
  { label: "home member enterprise unknown", edit: input => { input.membership.enterpriseId = "unknown"; }, reason: "ENTERPRISE_UNAVAILABLE" },
  { label: "grant references unknown enterprise", edit: input => { input.grants[1].enterpriseId = "unknown"; }, reason: "INVALID_INPUT" },
];
for (const row of invalidIdentity) test(row.label, () => {
  const input = facts(); row.edit(input); denied(input, selection(), row.reason);
});
test("request for another project is denied", () => denied(facts(), { ...selection(), projectId: "other-project" }, "PROJECT_MISMATCH"));

const temporalFacts = [
  { label: "session", get: (input: Facts) => input.session, reason: "SESSION_INACTIVE" },
  { label: "membership", get: (input: Facts) => input.membership, reason: "MEMBERSHIP_INACTIVE" },
  { label: "enterprise", get: (input: Facts) => input.enterprises[0], reason: "ENTERPRISE_UNAVAILABLE" },
  { label: "grant", get: (input: Facts) => input.grants[0], reason: "GRANT_INACTIVE" },
] as const;
for (const row of temporalFacts) {
  for (const state of ["disabled", "future", "expired", "expires-now"] as const) {
    for (const role of roles) test(`${role}: ${row.label} ${state} denies`, () => {
      const input = facts(role);
      const item = row.get(input);
      if (state === "disabled") item.active = false;
      if (state === "future") { item.validFrom = NOW + 1; item.expiresAt = NOW + 1000; }
      if (state === "expired") { item.validFrom = NOW - 1000; item.expiresAt = NOW - 1; }
      if (state === "expires-now") item.expiresAt = NOW;
      denied(input, selection(), row.reason);
    });
  }
  test(`${row.label} accepts exact start and last millisecond, rejects exact expiry using supplied now`, () => {
    const input = facts();
    const item = row.get(input);
    item.validFrom = NOW; item.expiresAt = NOW + 5;
    assert.equal(evaluate(input, selection(), NOW).allowed, true);
    assert.equal(evaluate(input, selection(), NOW + 4).allowed, true);
    denied(input, selection(), row.reason, NOW + 5);
  });
}

test("admin cross-enterprise access rejects inactive target even with a current home membership", () => {
  const input = facts(); input.enterprises[1].active = false;
  denied(input, selection("view", "enterprise-B"), "ENTERPRISE_UNAVAILABLE");
});
test("admin cross-enterprise access rejects inactive home enterprise", () => {
  const input = facts(); input.enterprises[0].active = false;
  denied(input, selection("view", "enterprise-B"), "ENTERPRISE_UNAVAILABLE");
});

for (const role of roles) for (const kind of ["grant", "enterprise"] as const) {
  for (const conflict of [false, true]) for (const reverse of [false, true]) {
    test(`${role}: duplicate ${kind}, conflict=${conflict}, reversed=${reverse} never broadens rights`, () => {
      const input = facts(role);
      if (kind === "grant") {
        const copy = { ...input.grants[0], actions: conflict ? [] : [...actions], active: !conflict };
        input.grants.push(copy);
        if (reverse) input.grants.reverse();
      } else {
        input.enterprises.push({ ...input.enterprises[0], active: !conflict });
        if (reverse) input.enterprises.reverse();
      }
      denied(input, selection(), "INVALID_INPUT");
    });
  }
}

const malformed: { label: string; make: () => unknown }[] = [
  { label: "null context", make: () => null },
  { label: "missing context", make: () => undefined },
  { label: "empty context", make: () => ({}) },
  { label: "missing session", make: () => ({ ...facts(), session: undefined }) },
  { label: "missing member", make: () => ({ ...facts(), membership: undefined }) },
  { label: "member array instead of resolved membership", make: () => ({ ...facts(), membership: [facts().membership] }) },
  { label: "unknown role", make: () => ({ ...facts(), session: { ...facts().session, role: "superadmin" } }) },
  { label: "blank subject", make: () => ({ ...facts(), session: { ...facts().session, subjectId: "" } }) },
  { label: "padded subject", make: () => ({ ...facts(), session: { ...facts().session, subjectId: " person-1" } }) },
  { label: "empty project", make: () => ({ ...facts(), projectId: "" }) },
  { label: "null enterprise list", make: () => ({ ...facts(), enterprises: null }) },
  { label: "sparse enterprise list", make: () => ({ ...facts(), enterprises: Array(1) }) },
  { label: "null enterprise", make: () => ({ ...facts(), enterprises: [null] }) },
  { label: "blank enterprise", make: () => ({ ...facts(), enterprises: [{ ...facts().enterprises[0], enterpriseId: "" }] }) },
  { label: "null grant list", make: () => ({ ...facts(), grants: null }) },
  { label: "sparse grant list", make: () => ({ ...facts(), grants: Array(1) }) },
  { label: "null grant", make: () => ({ ...facts(), grants: [null] }) },
  { label: "unknown grant action", make: () => ({ ...facts(), grants: [{ ...facts().grants[0], actions: ["*"] }] }) },
  { label: "duplicate grant actions", make: () => ({ ...facts(), grants: [{ ...facts().grants[0], actions: ["view", "view"] }] }) },
  { label: "sparse grant actions", make: () => ({ ...facts(), grants: [{ ...facts().grants[0], actions: Array(1) }] }) },
  { label: "string grant actions", make: () => ({ ...facts(), grants: [{ ...facts().grants[0], actions: "view" }] }) },
  { label: "null record", make: () => ({ ...facts(), record: null }) },
];
for (const row of malformed) test(row.label, () => denied(row.make(), selection(), "INVALID_INPUT"));

for (const row of temporalFacts) for (const field of ["active", "validFrom", "expiresAt"] as const) {
  test(`${row.label}: malformed ${field} rejected`, () => {
    const input = facts(); Object.assign(row.get(input), { [field]: field === "active" ? "true" : NaN });
    denied(input, selection(), "INVALID_INPUT");
  });
}
for (const row of temporalFacts) test(`${row.label}: empty/reversed interval rejected`, () => {
  for (const end of [NOW - 1000, NOW - 1001]) {
    const input = facts(); row.get(input).expiresAt = end;
    denied(input, selection(), "INVALID_INPUT");
  }
});

for (const request of [null, undefined, {}, [], { ...selection(), action: "delete" }, { ...selection(), action: "VIEW" },
  { ...selection(), enterpriseId: " enterprise-A" }, { ...selection(), enterpriseId: 1 },
  { ...selection(), recordId: "" }, { ...selection(), projectId: "" }]) {
  test(`invalid request ${JSON.stringify(request)}`, () => denied(facts(), request, "INVALID_INPUT"));
}
for (const now of [NaN, Infinity, -1, NOW + 0.5, Number.MAX_SAFE_INTEGER + 1]) {
  test(`invalid now ${now}`, () => denied(facts(), selection(), "INVALID_INPUT", now));
}

test("ordinary assigned-only record succeeds without ownership", () => {
  const input = recordScope(facts("user"), "assignee"); delete input.record?.ownerSubjectId;
  assert.equal(evaluate(input, { ...selection("export"), recordId: "record-1" }).allowed, true);
});
test("ordinary record with no owner or assignment is explicitly missing scope", () => {
  const input = recordScope(facts("user"), "other"); delete input.record?.ownerSubjectId;
  denied(input, { ...selection(), recordId: "record-1" }, "RECORD_SCOPE_REQUIRED");
});
for (const role of roles) {
  test(`${role}: a requested record needs server-loaded scope`, () => {
    denied(facts(role), { ...selection(), recordId: "record-1" }, "RECORD_SCOPE_REQUIRED");
  });
  test(`${role}: server record must bind to requested ID and enterprise`, () => {
    const input = recordScope(facts(role), "owner");
    denied(input, selection(), "RECORD_SCOPE_REQUIRED");
    denied(input, { ...selection(), recordId: "other-record" }, "RECORD_SCOPE_MISMATCH");
    if (input.record) input.record.enterpriseId = "enterprise-B";
    denied(input, { ...selection(), recordId: "record-1" }, "RECORD_SCOPE_MISMATCH");
  });
}
test("even an owned record cannot cross projects", () => {
  const input = recordScope(facts("user"), "owner");
  if (input.record) input.record.projectId = "foreign-project";
  denied(input, { ...selection(), recordId: "record-1" }, "PROJECT_MISMATCH");
});
for (const assignees of [["person-1", "person-1"], [""], [" person-1"], Array(1), "person-1"]) {
  test(`malformed/duplicate assignments ${JSON.stringify(assignees)}`, () => {
    const input = recordScope(facts("user"), "owner"); Object.assign(input.record ?? {}, { assigneeSubjectIds: assignees });
    denied(input, { ...selection(), recordId: "record-1" }, "INVALID_INPUT");
  });
}

function freeze(value: unknown): void {
  if (typeof value !== "object" || value === null) return;
  for (const child of Object.values(value)) freeze(child);
  Object.freeze(value);
}
test("allow and deny are deterministic, do not mutate deeply frozen inputs, and never expose another enterprise", () => {
  const input = recordScope(facts("user"), "owner");
  const request = { ...selection(), recordId: "record-1" };
  const before = JSON.stringify({ input, request });
  freeze(input); freeze(request);
  const allowed = evaluate(input, request);
  assert.deepEqual(allowed, { allowed: true, scope: request });
  if (allowed.allowed) assert.notEqual(allowed.scope, request);
  for (let index = 0; index < 5; index++) assert.deepEqual(evaluate(input, request), allowed);
  const rejectedRequest = { ...request, enterpriseId: "enterprise-C" }; freeze(rejectedRequest);
  for (let index = 0; index < 5; index++) denied(input, rejectedRequest, "ENTERPRISE_NOT_GRANTED");
  assert.equal(JSON.stringify({ input, request }), before);
  const text = JSON.stringify(evaluate(input, rejectedRequest));
  assert.ok(!text.includes("enterprise-A") && !text.includes("enterprise-B") && !text.includes("record-1"));
});
test("input ordering never changes a valid decision or silently selects another enterprise", () => {
  const input = facts(); const expected = evaluate(input, selection("export", "enterprise-B"));
  input.enterprises.reverse(); input.grants.reverse(); input.grants[1].actions.reverse();
  assert.deepEqual(evaluate(input, selection("export", "enterprise-B")), expected);
});
