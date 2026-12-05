import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createB16RootHttp } from "./b16-root-http.mjs";
import { withTestDatabase } from "./test-database.mjs";

export async function b35Live() {
  const build = JSON.parse(readFileSync(".artifacts/itrade-test/B35/build.json", "utf8"));
  assert.equal(build.status, "PASS");
  const scoped = await createB16RootHttp();
  const path = ".artifacts/itrade-test/B35/live-state.json";
  const state = existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : { namespace: "b35_" + randomUUID().replaceAll("-", ""),
    instanceId: scoped.binding.instanceId, sourceDigest: build.sourceDigest, database: "127.0.0.1:55440/ai_itrade_test", customerFilesUsed: false,
    startedAt: new Date().toISOString(), calls: [], checks: [], requestKeys: {}, trade: {}, marketing: {}, activities: {} };
  assert.equal(state.instanceId, scoped.binding.instanceId);
  if (state.sourceDigest !== build.sourceDigest) {
    state.buildTransitions = [...(state.buildTransitions ?? []), { previous: state.sourceDigest, current: build.sourceDigest, at: new Date().toISOString() }];
    state.sourceDigest = build.sourceDigest;
    state.checks = [];
  }
  const save = () => {
    state.calls = [...state.calls, ...scoped.calls.filter(call => !state.calls.some(original => original.correlationId === call.correlationId))];
    writeFileSync(path, JSON.stringify(state, null, 2) + "\n", { mode: 0o600 });
  };
  let sequence = 0;
  const json = async (name, path, expected = 200, options = {}) => {
    const { actor = "clients.author", ...request } = options;
    const response = await scoped.http({ actor, name: "b35_" + (++sequence) + "_" + name, path, ...request });
    save();
    assert.equal(response.status, expected, name + ": " + response.status + " " + (response.envelope.error?.code ?? ""));
    return response.envelope.data;
  };
  const key = name => {
    if (!state.requestKeys[name]) { state.requestKeys[name] = randomUUID().replaceAll("-", ""); save(); }
    return state.requestKeys[name];
  };
  async function paidAdmission() {
    const original = JSON.parse(execFileSync(process.execPath, ["scripts/ai-itrade/b22-model-configuration.mjs", "accounting"], { encoding: "utf8", maxBuffer: 2 ** 22 }));
    assert.equal(original.status, "PASS");
    assert.equal(original.nextRequestFits, true, "Original slot and fee policy must admit the next real call");
    const opening = JSON.parse(readFileSync(".artifacts/itrade-test/B35/model-opening.json", "utf8"));
    assert.ok(original.cumulativeSlots - opening.budget.slots < 6, "At most six root paid acceptance calls, preserving original fee and request ceilings");
    await withTestDatabase(async database => {
      const { rows } = await database.query("SELECT id FROM ai_agent_run WHERE project_id=$1 AND status IN ('queued','running')", [opening.budget.projectId]);
      assert.equal(rows.length, 0, "Serialize original model work");
    });
    state.lastPaidAdmission = { cumulativeSlots: original.cumulativeSlots, nextRequestFits: true, originalBudgetNanos: original.budget.hardLimitNanos };
    save();
  }
  async function settle(name, read, status) {
    let result;
    for (let attempt = 0; attempt < 30; attempt++) {
      result = await read(attempt);
      const current = status(result);
      if (current === "succeeded") return result;
      assert.ok(["queued", "running", null].includes(current), name + " terminal outcome: " + current);
      if (attempt % 5 === 0) console.log(JSON.stringify({ stage: name, status: current, sameRequest: true }));
      await new Promise(resolve => setTimeout(resolve, 2000));
    }
    throw new Error(name + " remains pending; original request preserved");
  }
  async function finish(card) {
    const opening = JSON.parse(readFileSync(".artifacts/itrade-test/B35/model-opening.json", "utf8"));
    const slots = await withTestDatabase(async database => (await database.query("SELECT count(*)::int AS count FROM ai_evaluation_budget_reservation WHERE run_id=$1", [opening.budget.id])).rows[0].count);
    const evidence = { status: "PASS", at: new Date().toISOString(), sourceDigest: build.sourceDigest, database: state.database,
      customerFilesUsed: false, newModelRequests: slots - opening.budget.slots, checks: state.checks.filter(check => check.card === card),
      calls: state.calls, result: state[card] };
    assert.ok(evidence.checks.length > 0);
    writeFileSync(".artifacts/itrade-test/B35/http-" + card + ".json", JSON.stringify(evidence, null, 2) + "\n", { mode: 0o600 });
    save();
    return evidence;
  }
  save();
  return { state, scoped, save, json, key, paidAdmission, settle, finish, enterpriseId: scoped.fixture.enterprises.a.id,
    query: "?" + new URLSearchParams({ enterpriseId: scoped.fixture.enterprises.a.id }) };
}
