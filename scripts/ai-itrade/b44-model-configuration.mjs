// Root-only addition to the original AI owner. Never resets quotas, prices, periods or old pins.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { isDeepStrictEqual, parseEnv } from "node:util";
import { root, directory, paths, loadTestState, privateJson } from "./test-config.mjs";
import { createB16RootHttp } from "./b16-root-http.mjs";
const [action] = process.argv.slice(2); assert.ok(["plan", "prepare", "publish", "verify"].includes(action));
const { owner, values } = loadTestState(), opening = JSON.parse(readFileSync(resolve(directory, "B44-opening.json"), "utf8"));
assert.equal(owner.instanceId, opening.instanceId);
const planPath = resolve(directory, "B44-model-plan.json"), s = await createB16RootHttp();
let count = 0;
async function configuration(method = "GET", body) {
  const r = await s.http({ actor: "admins.baseSupervisor", name: "b44_config_" + (++count), path: "/admin/ai/center/configuration", method, body });
  assert.equal(r.status, 200); return r.envelope.data;
}
const require = createRequire(resolve(root, "apps/api/package.json"));
require("ts-node").register({ project: resolve(root, "apps/api/tsconfig.json"), transpileOnly: true });
const { ANALYSIS_DECISION_AGENT_SPEC: spec } = require(resolve(root, "apps/api/src/plugins/ai-itrade/model-execution/analysis-decision-model.service.ts"));
const { privateAiSnapshotDigest } = require(resolve(root, "apps/api/src/plugins/aij-ai/ai-center-private-agents.ts"));
if (action === "plan") {
  assert.equal(existsSync(planPath), false);
  const current = await configuration(); assert.deepEqual(current.catalog, opening.configuration.catalog, "Never overwrite concurrent Admin changes");
  const catalog = structuredClone(current.catalog), model = catalog.models.find(m => m.code === "itrade-trade-document-text");
  assert.ok(model?.enabled && model.capability === "text" && model.maxOutputTokens >= 4000);
  const provider = catalog.providers.find(p => p.code === model.providerCode); assert.ok(provider?.enabled);
  assert.equal(catalog.agents.some(a => a.code === spec.agentCode), false);
  const agent = { code: spec.agentCode, name: "AI-iTrade 经营决策报告", modelCode: model.code, skillCodes: [],
    instructions: spec.instructions, inputFields: [...spec.inputFields], outputFormat: "text", outputFields: [], enabled: true, published: true, revision: 1 };
  catalog.agents.push(agent);
  const hashes = { ...opening.privateHashes, [agent.code]: privateAiSnapshotDigest({ agent, model, provider, skills: [] }) };
  privateJson(planPath, { instanceId: owner.instanceId, expectedVersion: current.version, originalCatalog: current.catalog, catalog,
    codes: [...opening.privateCodes, agent.code], hashes, agentCode: agent.code, modelCode: model.code, at: new Date().toISOString() }, true);
} else {
  const plan = JSON.parse(readFileSync(planPath, "utf8")); assert.equal(plan.instanceId, owner.instanceId);
  if (action === "prepare") {
    const patch = { AI_CENTER_PRIVATE_AGENT_CODES: JSON.stringify(plan.codes), AI_CENTER_PRIVATE_SNAPSHOT_HASHES: JSON.stringify(plan.hashes) };
    const changed = Object.keys(patch).filter(k => values[k] !== patch[k]);
    const after = readFileSync(paths.env, "utf8").trimEnd() + "\n" + changed.map(k => k + "='" + patch[k] + "'").join("\n") + "\n";
    const parsed = parseEnv(after);
    for (const [k, v] of Object.entries(values)) if (!Object.hasOwn(patch, k)) assert.equal(parsed[k], v);
    if (changed.length) writeFileSync(paths.env, after, { mode: 0o600 }); loadTestState();
  } else {
    assert.deepEqual(JSON.parse(values.AI_CENTER_PRIVATE_SNAPSHOT_HASHES), plan.hashes);
    let current = await configuration();
    if (!isDeepStrictEqual(current.catalog, plan.catalog)) {
      assert.equal(action, "publish"); assert.equal(current.version, plan.expectedVersion); assert.deepEqual(current.catalog, plan.originalCatalog);
      await configuration("PUT", { expectedVersion: current.version, catalog: plan.catalog });
      current = await configuration();
    }
    assert.deepEqual(current.catalog, plan.catalog);
    for (const k of ["monthlyBudgetNanos", "workspaceMonthlyBudgetNanos", "evaluationRequestLimit"]) assert.equal(current.catalog[k], opening.configuration.catalog[k]);
    assert.equal(current.runtimeLimits.requestLimit, 1168); assert.equal(current.runtimeLimits.effectiveBudgetNanos, "10000000000");
    writeFileSync(".artifacts/itrade-test/B44/model-configuration.json", JSON.stringify({ status: "PASS", agentCode: plan.agentCode,
      modelCode: plan.modelCode, originalCatalogPreserved: true, originalPinsPreserved: true, budgetNanos: "10000000000", requestLimit: 1168,
      newModelRequests: 0, newTables: 0 }, null, 2), { mode: 0o600 });
  }
}
console.log(JSON.stringify({ status: "PASS", action, newModelRequests: 0 }));
