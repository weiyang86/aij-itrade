import assert from "node:assert/strict";
import test from "node:test";
import { leadCsv, leadCsvCell } from "../leads/leads-csv";
import { GovernanceError } from "./errors";
import { governanceExportDto, governanceMutationDto, governanceRuleId, governanceViewDto } from "./lakehouse-governance.dto";
import { assessGovernance, assessGovernanceRule, GOVERNANCE_RULES, initialGovernanceState, isCanonicalGovernanceState, repairGovernance } from "./rules";
import { exerciseScope, governanceFixture, governanceProducerSample, mutationInput } from "./test-fixture";

const status = (expected: number) => (error: unknown) => error instanceof GovernanceError && error.status === expected;
test("initial frozen twelve synthetic rows: 9/12, three issues, 75%; GET is read only", async () => {
  const f = governanceFixture(), c = exerciseScope(), view = await f.domain.view(c);
  assert.deepEqual(view.assessment, { tested: 12, passed: 9, failed: 3, isolated: 0, score: 75, openRules: 3, high: 1, impact: 3 });
  assert.deepEqual(view.rules.map(r => [r.rule.code, r.failedRowIds]), [["DQ-001", ["K-016"]], ["DQ-002", ["L-186"]], ["DQ-003", ["E-042"]]]);
  assert.equal(view.scope, "own"); assert.equal(view.mode, "synthetic-governance/v1"); assert.match(view.scopeStatement, /本人/);
  assert.ok(view.rules.every(r => r.rows.every(row => row.synthetic && row.raw.synthetic)));
  assert.equal(f.state(c), undefined); assert.equal(f.runs(c).length, 0); assert.equal(f.audits().length, 0);
  assert.deepEqual(f.calls.map(c => c.method), ["lock", "read", "history"]);
});
test("check persists an immutable scan/revision without falsely fixing any row", async () => {
  const f = governanceFixture(), c = exerciseScope();
  const result = await f.transaction(() => f.domain.mutate(c, governanceMutationDto(mutationInput()), "check", null));
  assert.deepEqual(f.state(c)?.rows, initialGovernanceState().rows);
  assert.equal(result.revision, 1); assert.equal(result.assessment.failed, 3); assert.deepEqual(result.run.before, result.run.after);
  assert.equal(result.run.rowsChanged.length, 0); assert.equal(f.runs(c).length, 1); assert.equal(f.audits().length, 1);
  assert.ok(f.calls.every(call => call.tx === c.tx));
});
test("all canonical repairs preserve raw duplicates; event quarantine reduces tested to 11", async () => {
  const sample = await governanceProducerSample();
  assert.equal(sample.sourceRepaired.rules[0].rows[0].source_ref, "IND-equipment-1@V1");
  assert.equal(sample.countryRepaired.rules[1].rows[0].country, "ID");
  const eventRows = sample.eventRepaired.rules[2].rows;
  assert.equal(eventRows[0].quarantined, false); assert.equal(eventRows[1].quarantined, true);
  assert.deepEqual(eventRows[1].raw, sample.before.rules[2].rows[1].raw);
  assert.equal(eventRows[1].event_id, "WA-826"); assert.equal(eventRows[1].platform, "WhatsApp");
  assert.deepEqual(sample.eventRepaired.run.rowsChanged[0], { ruleId: "event", rowId: "E-042", field: "quarantined", before: false, after: true, raw: eventRows[1].raw, synthetic: true });
  assert.equal(sample.eventRepaired.assessment.tested, 11); assert.equal(sample.eventRepaired.assessment.passed, 11);
  assert.equal(sample.eventRepaired.assessment.score, 100); assert.equal(sample.eventRepaired.assessment.isolated, 1);
});
test("DQ-001 rejects missing and mismatched refs; event uniqueness includes platform", () => {
  const state = initialGovernanceState(), rows = state.rows.source.map(r => ({ ...r, source_ref: r.id === "K-017" ? "wrong" : r.source_ref }));
  assert.deepEqual(assessGovernanceRule(GOVERNANCE_RULES[0], rows).failedRowIds, ["K-016", "K-017"]);
  const events = state.rows.event.map(r => ({ ...r, platform: r.id === "E-042" ? "Other" : r.platform }));
  assert.equal(assessGovernanceRule(GOVERNANCE_RULES[2], events).failed, 0);
  const result = repairGovernance(state, "event").state;
  assert.equal(assessGovernance(result).assessment.tested, 11);
  assert.equal(assessGovernance(result).assessment.failed, 2);
});
test("CAS and request-key input/operation identity are exact; replay never writes/restores old state", async () => {
  const f = governanceFixture(), c = exerciseScope(), input = governanceMutationDto(mutationInput());
  await assert.rejects(f.transaction(() => f.domain.mutate(c, { ...input, expectedRevision: 1 }, "check", null)), status(409));
  assert.equal(f.state(c), undefined);
  const first = await f.transaction(() => f.domain.mutate(c, input, "check", null));
  await assert.rejects(f.transaction(() => f.domain.mutate(c, { ...input, expectedRevision: 1 }, "check", null)), status(409));
  await assert.rejects(f.transaction(() => f.domain.mutate(c, input, "repair", "source")), status(409));
  await f.transaction(() => f.domain.mutate(c, governanceMutationDto(mutationInput(1, "repair-source")), "repair", "source"));
  const calls = f.calls.length, replay = await f.transaction(() => f.domain.mutate(c, input, "check", null));
  assert.equal(replay.idempotentReplay, true); assert.equal(replay.revision, 2); assert.deepEqual(replay.run, first.run);
  assert.equal(replay.rules[0].rows[0].source_ref, "IND-equipment-1@V1");
  assert.equal(f.runs(c).length, 2); assert.equal(f.audits().length, 2);
  assert.ok(f.calls.slice(calls).every(call => !["write", "appendRun", "audit"].includes(call.method)));
  await assert.rejects(f.transaction(() => f.domain.mutate(c, governanceMutationDto(mutationInput(2, "repair-again")), "repair", "source")), status(409));
  await assert.rejects(f.transaction(() => f.domain.mutate(c, governanceMutationDto(mutationInput(2, "repair-source")), "repair", "country")), status(409));
});
test("state/history/request keys are isolated by project, enterprise, workspace AND member", async () => {
  const f = governanceFixture(), c = exerciseScope();
  await f.transaction(() => f.domain.mutate(c, governanceMutationDto(mutationInput()), "repair", "source"));
  for (const patch of [{ projectId: "project-B" }, { enterpriseId: "enterprise-B" }, { workspaceId: "workspace-B" }, { memberId: "member-B" }]) {
    const other = exerciseScope(patch), view = await f.domain.view(other);
    assert.equal(view.revision, 0); assert.equal(view.history.total, 0); assert.equal(view.assessment.failed, 3);
    const input = { ...mutationInput(), enterpriseId: other.enterpriseId };
    const result = await f.transaction(() => f.domain.mutate(other, governanceMutationDto(input), "check", null));
    assert.equal(result.idempotentReplay, false); assert.equal(result.run.actorMemberId, other.memberId);
  }
  assert.equal((await f.domain.view(c)).history.total, 1);
});
test("strict DTO boundaries reject extra keys, caller rows/author/roles, coercions and unsafe numbers", () => {
  assert.deepEqual(governanceViewDto({ enterpriseId: "enterprise-A" }), { enterpriseId: "enterprise-A", page: 1, pageSize: 20 });
  assert.equal(governanceViewDto({ enterpriseId: "enterprise-A", page: "500", pageSize: "100" }).page, 500);
  for (const raw of [null, [], {}, { ...mutationInput(), rows: [] }, { ...mutationInput(), author: "someone" }, { ...mutationInput(), role: "admin" },
    ...[NaN, Infinity, -1, 0.5, "0", 501, Number.MAX_SAFE_INTEGER + 1].map(expectedRevision => ({ ...mutationInput(), expectedRevision })),
    ...["", "bad\n", "x".repeat(129), [], null].map(requestKey => ({ ...mutationInput(), requestKey }))]) assert.throws(() => governanceMutationDto(raw), status(400));
  for (const field of ["page", "pageSize"]) for (const value of [null, [], true, " 1", "1\n", "01", 0, 1.5, NaN, Infinity, 501]) assert.throws(() => governanceViewDto({ enterpriseId: "enterprise-A", [field]: value }), status(400));
  for (const enterpriseId of ["x\n", "", [], "x".repeat(129)]) assert.throws(() => governanceExportDto({ enterpriseId }), status(400));
  assert.throws(() => governanceExportDto({ enterpriseId: "enterprise-A", page: 1 }), status(400));
  for (const id of ["DQ-001", "SOURCE", "source\n", "", null]) assert.throws(() => governanceRuleId(id), status(400));
});
test("repository/audit failures must roll back state AND run in the transaction double, not PG", async () => {
  for (const failure of ["failAudit", "failAppend"] as const) {
    const f = governanceFixture(), c = exerciseScope(); f[failure]();
    await assert.rejects(f.transaction(() => f.domain.mutate(c, governanceMutationDto(mutationInput()), "repair", "event")));
    assert.equal(f.state(c), undefined); assert.equal(f.runs(c).length, 0); assert.equal(f.audits().length, 0);
  }
});
test("persisted JSON rejects arbitrary rows/raw mutations/extra keys and impossible repaired revision0", async () => {
  const initial = initialGovernanceState(); assert.equal(isCanonicalGovernanceState(initial, 500), true);
  assert.equal(isCanonicalGovernanceState({ ...initial, arbitrary: "x" }, 500), false);
  const changed = structuredClone(initial) as unknown as { rows: { event: { raw: { event_id: string } }[] } };
  changed.rows.event[1].raw.event_id = "real-event"; assert.equal(isCanonicalGovernanceState(changed, 500), false);
  assert.equal(isCanonicalGovernanceState(repairGovernance(initial, "source").state, 500), false);
  const f = governanceFixture(), c = exerciseScope(); f.seedState(c, { ...initial, revision: 501 });
  await assert.rejects(f.domain.view(c), status(503));
});
test("pagination is exact; CSV uses original encoder and is audited before returning", async () => {
  const f = governanceFixture(), c = exerciseScope();
  for (let i = 0; i < 3; i++) await f.transaction(() => f.domain.mutate(c, governanceMutationDto(mutationInput(i, `check-${i}`)), "check", null));
  const page = await f.domain.view(c, 2, 1);
  assert.equal(page.history.total, 3); assert.equal(page.history.items.length, 1); assert.equal(page.history.items[0].revisionAfter, 2);
  assert.equal((await f.domain.view(c, 5, 1)).history.items.length, 0);
  const csv = await f.transaction(() => f.domain.export(c));
  assert.equal(csv.contentType, "text/csv;charset=utf-8"); assert.equal(csv.total, 3); assert.match(csv.csv, /synthetic-governance\/v1/);
  assert.equal(f.audits().at(-1)?.event.event, "export");
  assert.equal(leadCsvCell(' =HYPERLINK("x")\r\nnext'), '"\' =HYPERLINK(""x"")\nnext"');
  assert.equal(leadCsvCell("\tvalue"), '"\'\tvalue"'); assert.ok(leadCsv([["a,b", 'c"d', "line\n2"]]).startsWith('\ufeff"a,b","c""d","line\n2"'));
  f.failAudit(); await assert.rejects(f.transaction(() => f.domain.export(c)));
});
test("500-row limits fail explicitly; neither export nor view silently truncates", async () => {
  const f = governanceFixture(), c = exerciseScope(); f.overrideTotal(501);
  await assert.rejects(f.domain.export(c), status(422)); await assert.rejects(f.domain.view(c), status(422));
  assert.equal(f.audits().length, 0);
  const g = governanceFixture(); g.seedState(c, { ...initialGovernanceState(), revision: 500 });
  await assert.rejects(g.transaction(() => g.domain.mutate(c, governanceMutationDto(mutationInput(500, "limit")), "check", null)), status(409));
});
