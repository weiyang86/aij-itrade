// Root-only configuration; this helper NEVER submits inference or resets accounting.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { isDeepStrictEqual, parseEnv } from "node:util";
import { root, directory, paths, loadTestState, privateJson } from "./test-config.mjs";
import { withTestDatabase } from "./test-database.mjs";
import { adminApi } from "./b8-model-configuration.mjs";
const [action, ...extra] = process.argv.slice(2);
assert.equal(extra.length, 0); assert.ok(["opening", "plan", "prepare", "publish", "verify"].includes(action));
const openingPath = resolve(directory, "B38-model-opening.json"), planPath = resolve(directory, "B38-model-plan.json");
const artifact = name => ".artifacts/itrade-test/B38/" + name + ".json";
const { owner, values } = loadTestState();
async function accounting() {
  return withTestDatabase(async db => {
    const { rows: [project] } = await db.query("SELECT id FROM project_profile WHERE code='ai-itrade-test' AND status='active' AND deleted_at IS NULL");
    assert.ok(project);
    const { rows: budgets } = await db.query("SELECT id,project_id AS \"projectId\",run_key AS \"runKey\",used_nanos::text AS used,limit_nanos::text AS limit FROM ai_evaluation_budget_run WHERE project_id=$1 AND kind='application'", [project.id]);
    assert.equal(budgets.length, 1);
    const { rows: reservations } = await db.query("SELECT id,status,reserved_nanos::text AS reserved,charged_nanos::text AS charged FROM ai_evaluation_budget_reservation WHERE run_id=$1 ORDER BY id", [budgets[0].id]);
    const { rows: snapshots } = await db.query("SELECT id,md5(snapshot::text) AS hash FROM ai_agent_run WHERE project_id=$1 ORDER BY id", [project.id]);
    const { rowCount: active } = await db.query("SELECT id FROM ai_agent_run WHERE project_id=$1 AND status IN ('queued','running')", [project.id]);
    assert.equal(active, 0, "No concurrent paid work during configuration");
    return { projectId: project.id, budget: budgets[0], reservations, snapshots };
  });
}
if (action === "opening") {
  assert.equal(existsSync(openingPath), false, "Never overwrite the original B38 opening");
  const api = await adminApi(), configuration = await api("/admin/ai/center/configuration"), account = await accounting();
  assert.equal(values.AI_CENTER_MAX_REQUESTS, "68"); assert.equal(account.reservations.length, 68);
  assert.equal(configuration.catalog.monthlyBudgetNanos, "10000000000"); assert.equal(configuration.catalog.workspaceMonthlyBudgetNanos, "10000000000");
  privateJson(openingPath, { instanceId: owner.instanceId, configuration, account,
    originalPrivateCodes: JSON.parse(values.AI_CENTER_PRIVATE_AGENT_CODES), originalHashes: JSON.parse(values.AI_CENTER_PRIVATE_SNAPSHOT_HASHES), observedAt: new Date().toISOString() }, true);
  console.log(JSON.stringify({ status: "PASS", action, configurationVersion: configuration.version, usedRequests: 68,
    configuredBudgetNanos: configuration.catalog.monthlyBudgetNanos, effectiveLedgerNanos: account.budget.limit, newModelRequests: 0 }));
} else {
  const opening = JSON.parse(readFileSync(openingPath, "utf8")); assert.equal(opening.instanceId, owner.instanceId);
  const account = await accounting();
  for (const reservation of opening.account.reservations) assert.deepEqual(account.reservations.find(row => row.id === reservation.id), reservation, "Original reservation unchanged");
  for (const snapshot of opening.account.snapshots) assert.deepEqual(account.snapshots.find(row => row.id === snapshot.id), snapshot, "Original saved AI snapshot unchanged");
  assert.equal(account.budget.id, opening.account.budget.id); assert.equal(account.budget.runKey, opening.account.budget.runKey);
  let authorization;
  if (existsSync(artifact("model-authorization"))) {
    authorization = JSON.parse(readFileSync(artifact("model-authorization"), "utf8"));
    assert.equal(authorization.explicitNumericQuotaReceived, true); assert.ok(Number.isInteger(authorization.requestLimit) && authorization.requestLimit > 68 && authorization.requestLimit <= 9999);
  }
  const additional = account.reservations.length - opening.account.reservations.length;
  assert.ok(additional >= 0 && additional <= (authorization ? 2 : 0));
  if (action === "plan") {
    assert.equal(existsSync(planPath), false);
    const require = createRequire(resolve(root, "apps/api/package.json"));
    require("ts-node").register({ project: resolve(root, "apps/api/tsconfig.json"), transpileOnly: true });
    const { SYSTEM_KNOWLEDGE_SPECIFICATION: spec } = require(resolve(root, "apps/api/src/plugins/ai-itrade/system-knowledge/prompt.ts"));
    const { privateAiSnapshotDigest: hash } = require(resolve(root, "apps/api/src/plugins/aij-ai/ai-center-private-agents.ts"));
    const api = await adminApi(), current = await api("/admin/ai/center/configuration");
    assert.deepEqual(current.catalog, opening.configuration.catalog, "Preserve any concurrent Admin changes");
    const catalog = structuredClone(current.catalog), model = catalog.models.find(row => row.code === "itrade-marketing-text");
    assert.ok(model?.enabled && model.capability === "text");
    const provider = catalog.providers.find(row => row.code === model.providerCode); assert.ok(provider?.enabled);
    assert.ok(!catalog.agents.some(row => row.code === spec.agentCode));
    const agent = { code: spec.agentCode, name: "AI-iTrade 一般知识补充", modelCode: model.code, skillCodes: [], instructions: spec.instructions,
      inputFields: [...spec.inputFields], outputFormat: "text", outputFields: [], enabled: true, published: true, revision: 1 };
    catalog.agents.push(agent);
    if (authorization) catalog.evaluationRequestLimit = authorization.requestLimit;
    const hashes = { ...opening.originalHashes, [agent.code]: hash({ agent, model, provider, skills: [] }) };
    privateJson(planPath, { instanceId: owner.instanceId, expectedVersion: current.version, originalCatalog: current.catalog, catalog, hashes,
      codes: [...opening.originalPrivateCodes, agent.code], agentCode: agent.code, preparedAt: new Date().toISOString() }, true);
  }
  const plan = JSON.parse(readFileSync(planPath, "utf8")); assert.equal(plan.instanceId, owner.instanceId);
  assert.equal(plan.catalog.monthlyBudgetNanos, opening.configuration.catalog.monthlyBudgetNanos);
  assert.equal(plan.catalog.workspaceMonthlyBudgetNanos, opening.configuration.catalog.workspaceMonthlyBudgetNanos);
  assert.equal(plan.catalog.evaluationRequestLimit, authorization?.requestLimit);
  if (action === "prepare") {
    const patch = { AI_CENTER_MANAGED_EVALUATION_LIMITS: "true", AI_CENTER_PRIVATE_AGENT_CODES: JSON.stringify(plan.codes), AI_CENTER_PRIVATE_SNAPSHOT_HASHES: JSON.stringify(plan.hashes) };
    const changed = Object.keys(patch).filter(key => values[key] !== patch[key]);
    const after = readFileSync(paths.env, "utf8").trimEnd() + "\n" + changed.map(key => key + "='" + patch[key] + "'").join("\n") + "\n";
    const parsed = parseEnv(after);
    for (const [key, value] of Object.entries(values)) if (!Object.hasOwn(patch, key)) assert.equal(parsed[key], value);
    assert.equal(parsed.AI_CENTER_MAX_REQUESTS, "68", "Keep server fallback unchanged");
    if (changed.length) writeFileSync(paths.env, after, { mode: 0o600 });
    loadTestState();
  }
  if (["publish", "verify"].includes(action)) {
    assert.equal(values.AI_CENTER_MANAGED_EVALUATION_LIMITS, "true");
    assert.deepEqual(JSON.parse(values.AI_CENTER_PRIVATE_SNAPSHOT_HASHES), plan.hashes);
    const api = await adminApi(), current = await api("/admin/ai/center/configuration");
    if (!isDeepStrictEqual(current.catalog, plan.catalog)) {
      assert.equal(action, "publish"); assert.equal(current.version, plan.expectedVersion); assert.deepEqual(current.catalog, plan.originalCatalog);
      await api("/admin/ai/center/configuration", "PUT", { expectedVersion: current.version, catalog: plan.catalog });
    }
    const verified = await api("/admin/ai/center/configuration"); assert.deepEqual(verified.catalog, plan.catalog);
    assert.equal(verified.runtimeLimits.managementEnabled, true); assert.equal(verified.runtimeLimits.effectiveBudgetNanos, "10000000000");
    assert.equal(verified.runtimeLimits.requestLimit, authorization?.requestLimit ?? 68);
    assert.equal(verified.runtimeLimits.usedRequests, account.reservations.length);
  }
  const after = await accounting();
  if (!authorization) { assert.equal(after.budget.used, opening.account.budget.used); assert.deepEqual(after.reservations, opening.account.reservations); }
  const receipt = { status: "PASS", action, newModelRequests: additional, requestLimit: authorization?.requestLimit ?? 68,
    budgetNanos: plan.catalog.monthlyBudgetNanos, originalReservationsPreserved: true, originalSnapshotsPreserved: true,
    explicitNumericQuotaReceived: !!authorization, originalLedgerIdPreserved: after.budget.id === opening.account.budget.id,
    effectiveLedgerNanos: after.budget.limit, oldLimitWas: opening.account.budget.limit };
  writeFileSync(artifact("model-configuration-" + action), JSON.stringify(receipt, null, 2), { mode: 0o600 });
  console.log(JSON.stringify(receipt));
}
