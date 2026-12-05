// Root-only, bounded configuration over the original AI owner. No inference or ledger resets.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { isDeepStrictEqual, parseEnv } from "node:util";
import { root, directory, paths, loadTestState, privateJson } from "./test-config.mjs";
import { withTestDatabase } from "./test-database.mjs";
import { adminApi } from "./b8-model-configuration.mjs";

const [action, ...extra] = process.argv.slice(2);
assert.equal(extra.length, 0); assert.ok(["opening", "plan", "context-plan", "prepare", "publish", "verify"].includes(action));
const openingPath = resolve(directory, "B42-opening.json"), planPath = resolve(directory, "B42-model-plan.json");
const contextPlanPath = resolve(directory, "B42-model-context-plan.json");
const artifact = name => ".artifacts/itrade-test/B42/" + name + ".json";
mkdirSync(".artifacts/itrade-test/B42", { recursive: true });
const { owner, values } = loadTestState();
async function accounting() {
  return withTestDatabase(async db => {
    const { rows: [project] } = await db.query("SELECT id FROM project_profile WHERE code='ai-itrade-test' AND status='active' AND deleted_at IS NULL");
    assert.ok(project);
    const { rows: budgets } = await db.query("SELECT id,project_id AS \"projectId\",run_key AS \"runKey\",used_nanos::text AS used,limit_nanos::text AS limit FROM ai_evaluation_budget_run WHERE project_id=$1 AND kind='application'", [project.id]);
    assert.equal(budgets.length, 1);
    const { rows: reservations } = await db.query("SELECT id,status,reserved_nanos::text AS reserved,charged_nanos::text AS charged FROM ai_evaluation_budget_reservation WHERE run_id=$1 ORDER BY id", [budgets[0].id]);
    const { rows: snapshots } = await db.query("SELECT id,md5(snapshot::text) AS hash FROM ai_agent_run WHERE project_id=$1 ORDER BY id", [project.id]);
    const { rows: agents } = await db.query("SELECT id,agent_code AS agent FROM ai_agent_run WHERE project_id=$1 ORDER BY id", [project.id]);
    const { rows: retention } = await db.query("SELECT id,expires_at,content_purged_at FROM ai_agent_run WHERE project_id=$1 AND content_purged_at IS NOT NULL AND snapshot IS NULL", [project.id]);
    const { rowCount: active } = await db.query("SELECT id FROM ai_agent_run WHERE project_id=$1 AND status IN ('queued','running')", [project.id]);
    assert.equal(active, 0, "No concurrent paid work during configuration");
    return { projectId: project.id, budget: budgets[0], reservations, snapshots, agents, retention };
  });
}
const account = await accounting();
if (action === "opening") {
  assert.equal(existsSync(openingPath), false, "Never overwrite B42 opening");
  const api = await adminApi(), configuration = await api("/admin/ai/center/configuration");
  assert.equal(configuration.runtimeLimits.managementEnabled, true);
  assert.equal(configuration.runtimeLimits.requestLimit, 1168);
  assert.equal(configuration.runtimeLimits.effectiveBudgetNanos, "10000000000");
  privateJson(openingPath, { instanceId: owner.instanceId, configuration, account,
    originalPrivateCodes: JSON.parse(values.AI_CENTER_PRIVATE_AGENT_CODES), originalHashes: JSON.parse(values.AI_CENTER_PRIVATE_SNAPSHOT_HASHES),
    observedAt: new Date().toISOString() }, true);
  console.log(JSON.stringify({ status: "PASS", action, usedRequests: account.reservations.length, newModelRequests: 0 }));
} else {
  const opening = JSON.parse(readFileSync(openingPath, "utf8")); assert.equal(opening.instanceId, owner.instanceId);
  for (const row of opening.account.reservations) assert.deepEqual(account.reservations.find(r => r.id === row.id), row, "Preserve original reservation");
  const ownerRetentionPurges = [];
  for (const row of opening.account.snapshots) {
    const after = account.snapshots.find(r => r.id === row.id);
    if (isDeepStrictEqual(after, row)) continue;
    const purge = account.retention.find(r => r.id === row.id);
    assert.ok(row.hash && after?.hash === null && purge && new Date(purge.expires_at) <= new Date(purge.content_purged_at),
      "Only original-owner expiry can remove an old snapshot; never restore or overwrite it");
    ownerRetentionPurges.push(purge);
  }
  assert.equal(account.budget.id, opening.account.budget.id); assert.equal(account.budget.runKey, opening.account.budget.runKey);
  assert.equal(account.budget.limit, opening.account.budget.limit);
  const additional = account.reservations.length - opening.account.reservations.length;
  const originalIds = new Set(opening.account.snapshots.map(row => row.id));
  const newRuns = account.agents.filter(row => !originalIds.has(row.id));
  const chatRuns = newRuns.filter(row => row.agent === "itrade-system-knowledge-chat");
  const otherRuns = newRuns.filter(row => row.agent !== "itrade-system-knowledge-chat");
  // The owner can continue using the running product during unattended development.
  // Account for those independent requests separately, without resetting or modifying them.
  assert.ok(chatRuns.length <= 2 && additional >= chatRuns.length && additional <= 2 + otherRuns.length,
    "B42 real conversation budget: at most two coordinator chat requests");
  if (action === "plan") {
    assert.equal(existsSync(planPath), false);
    const require = createRequire(resolve(root, "apps/api/package.json"));
    require("ts-node").register({ project: resolve(root, "apps/api/tsconfig.json"), transpileOnly: true });
    const { SYSTEM_KNOWLEDGE_CHAT_SPECIFICATION: spec } = require(resolve(root, "apps/api/src/plugins/ai-itrade/system-knowledge/chat-prompt.ts"));
    const { privateAiSnapshotDigest: hash } = require(resolve(root, "apps/api/src/plugins/aij-ai/ai-center-private-agents.ts"));
    const api = await adminApi(), current = await api("/admin/ai/center/configuration");
    assert.deepEqual(current.catalog, opening.configuration.catalog, "Do not overwrite concurrent Admin edits");
    const catalog = structuredClone(current.catalog), model = catalog.models.find(row => row.code === "itrade-marketing-text");
    assert.ok(model?.enabled && model.capability === "text");
    const provider = catalog.providers.find(row => row.code === model.providerCode); assert.ok(provider?.enabled);
    assert.ok(!catalog.agents.some(row => row.code === spec.agentCode));
    assert.deepEqual([...spec.inputFields], ["question", "contextJson", "historyJson"]);
    const agent = { code: spec.agentCode, name: "AI-iTrade 授权知识库对话", modelCode: model.code, skillCodes: [], instructions: spec.instructions,
      inputFields: [...spec.inputFields], outputFormat: "text", outputFields: [], enabled: true, published: true, revision: 1 };
    catalog.agents.push(agent);
    const hashes = { ...opening.originalHashes, [agent.code]: hash({ agent, model, provider, skills: [] }) };
    privateJson(planPath, { instanceId: owner.instanceId, expectedVersion: current.version, originalCatalog: current.catalog, catalog, hashes,
      codes: [...opening.originalPrivateCodes, agent.code], agentCode: agent.code, preparedAt: new Date().toISOString() }, true);
  }
  if (action === "context-plan") {
    assert.equal(existsSync(contextPlanPath), false); assert.equal(chatRuns.length, 0, "No chat Run exists under the short-context snapshot");
    const prior = JSON.parse(readFileSync(planPath, "utf8"));
    const api = await adminApi(), current = await api("/admin/ai/center/configuration"); assert.deepEqual(current.catalog, prior.catalog);
    const require = createRequire(resolve(root, "apps/api/package.json"));
    require("ts-node").register({ project: resolve(root, "apps/api/tsconfig.json"), transpileOnly: true });
    const { privateAiSnapshotDigest: hash } = require(resolve(root, "apps/api/src/plugins/aij-ai/ai-center-private-agents.ts"));
    const catalog = structuredClone(current.catalog), agent = catalog.agents.find(a => a.code === prior.agentCode);
    const model = catalog.models.find(m => m.code === "itrade-trade-document-text"); assert.ok(model?.enabled && model.capability === "text");
    assert.ok(model.contextTokens >= 200000, "Use the existing approved document model, never enlarge generic limits");
    const provider = catalog.providers.find(p => p.code === model.providerCode); assert.ok(provider?.enabled);
    agent.modelCode = model.code; agent.revision++;
    const hashes = { ...prior.hashes, [agent.code]: hash({ agent, model, provider, skills: [] }) };
    privateJson(contextPlanPath, { ...prior, expectedVersion: current.version, originalCatalog: current.catalog, catalog, hashes,
      reason: "The original compileAgent conservatively counts UTF-8 bytes; retrieved evidence needs the existing approved document context model.", preparedAt: new Date().toISOString() }, true);
  }
  const plan = JSON.parse(readFileSync(existsSync(contextPlanPath) ? contextPlanPath : planPath, "utf8")); assert.equal(plan.instanceId, owner.instanceId);
  assert.equal(plan.catalog.monthlyBudgetNanos, opening.configuration.catalog.monthlyBudgetNanos);
  assert.equal(plan.catalog.workspaceMonthlyBudgetNanos, opening.configuration.catalog.workspaceMonthlyBudgetNanos);
  assert.equal(plan.catalog.evaluationRequestLimit, opening.configuration.catalog.evaluationRequestLimit);
  if (action === "prepare") {
    const patch = { AI_CENTER_PRIVATE_AGENT_CODES: JSON.stringify(plan.codes), AI_CENTER_PRIVATE_SNAPSHOT_HASHES: JSON.stringify(plan.hashes) };
    const changed = Object.keys(patch).filter(key => values[key] !== patch[key]);
    const after = readFileSync(paths.env, "utf8").trimEnd() + "\n" + changed.map(key => key + "='" + patch[key] + "'").join("\n") + "\n";
    const parsed = parseEnv(after);
    for (const [key, value] of Object.entries(values)) if (!Object.hasOwn(patch, key)) assert.equal(parsed[key], value);
    if (changed.length) writeFileSync(paths.env, after, { mode: 0o600 });
    loadTestState();
  }
  if (["publish", "verify"].includes(action)) {
    assert.deepEqual(JSON.parse(values.AI_CENTER_PRIVATE_SNAPSHOT_HASHES), plan.hashes);
    const api = await adminApi(), current = await api("/admin/ai/center/configuration");
    if (!isDeepStrictEqual(current.catalog, plan.catalog)) {
      assert.equal(action, "publish"); assert.equal(current.version, plan.expectedVersion); assert.deepEqual(current.catalog, plan.originalCatalog);
      await api("/admin/ai/center/configuration", "PUT", { expectedVersion: current.version, catalog: plan.catalog });
    }
    const verified = await api("/admin/ai/center/configuration"); assert.deepEqual(verified.catalog, plan.catalog);
    assert.equal(verified.runtimeLimits.managementEnabled, true); assert.equal(verified.runtimeLimits.requestLimit, 1168);
    assert.equal(verified.runtimeLimits.effectiveBudgetNanos, "10000000000");
    assert.equal(verified.runtimeLimits.usedRequests, account.reservations.length);
  }
  const receipt = { status: "PASS", action, newModelRequests: chatRuns.length, independentOtherRuns: otherRuns,
    totalAdditionalReservations: additional, requestLimit: 1168, budgetNanos: "10000000000",
    originalReservationsPreserved: true, originalSnapshotsUnchangedOrExpiredByOwner: true, ownerRetentionPurges, originalLedgerPreserved: true,
    oldAgentPromptUnchanged: true, newAgentCode: plan.agentCode };
  writeFileSync(artifact("model-" + action), JSON.stringify(receipt, null, 2), { mode: 0o600 }); console.log(JSON.stringify(receipt));
}
