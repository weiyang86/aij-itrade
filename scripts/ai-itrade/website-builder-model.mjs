// Extends only the isolated local AI catalog through its original, versioned Admin API.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { isDeepStrictEqual, parseEnv } from "node:util";
import { adminApi } from "./b8-model-configuration.mjs";
import { loadTestState, paths, root } from "./test-config.mjs";
import { withTestDatabase } from "./test-database.mjs";

const [action, ...extra] = process.argv.slice(2);
assert.equal(extra.length, 0);
assert.ok(["prepare", "install", "verify"].includes(action), "Use prepare, install or verify");
const require = createRequire(resolve(root, "apps/api/package.json"));
require("ts-node").register({ project: resolve(root, "apps/api/tsconfig.json"), transpileOnly: true });
const { WEBSITE_SPECIFICATION: spec } = require(resolve(root, "apps/api/src/plugins/ai-itrade/website-builder/prompt.ts"));
const { privateAiSnapshotDigest } = require(resolve(root, "apps/api/src/plugins/aij-ai/ai-center-private-agents.ts"));
const { values } = loadTestState();
const api = await adminApi();
const route = "/admin/ai/center/configuration";
const current = await api(route);
await withTestDatabase(async db => {
  const { rows } = await db.query(`SELECT config_value FROM scoped_config WHERE scope='project' AND scope_id=(
    SELECT id FROM project_profile WHERE code='ai-itrade-test' AND status='active' AND deleted_at IS NULL)
    AND plugin_code='aij-ai' AND config_key='ai.center.catalog' AND status='active' AND deleted_at IS NULL`);
  assert.equal(rows.length, 1);
  assert.ok(isDeepStrictEqual(JSON.parse(rows[0].config_value), current.catalog), "Catalog does not match the local isolated project");
});
const catalog = current.catalog;
const model = catalog.models.find(row => row.code === "itrade-trade-document-text" && row.enabled && row.capability === "text");
assert.ok(model, "The approved project text model is unavailable");
const provider = catalog.providers.find(row => row.code === model.providerCode && row.enabled);
assert.ok(provider, "The approved provider is unavailable");
const agent = { code: spec.agentCode, name: "AI-iTrade 官网编辑", modelCode: model.code, skillCodes: [], instructions: spec.instructions,
  inputFields: [...spec.inputFields], outputFormat: "text", outputFields: [], enabled: true, published: true, revision: 1 };
const present = catalog.agents.find(row => row.code === agent.code);
assert.ok(!present || isDeepStrictEqual(present, agent), "Existing website Agent differs. Preserve its configuration.");
const codes = JSON.parse(values.AI_CENTER_PRIVATE_AGENT_CODES);
const hashes = JSON.parse(values.AI_CENTER_PRIVATE_SNAPSHOT_HASHES);
const hash = privateAiSnapshotDigest({ agent, model, provider, skills: [] });
assert.ok(!hashes[agent.code] || hashes[agent.code] === hash, "Existing website Agent pin differs. Preserve its configuration.");
const pinned = codes.includes(agent.code) && hashes[agent.code] === hash;

if (action === "prepare" && !pinned) {
  const updated = {
    AI_CENTER_PRIVATE_AGENT_CODES: JSON.stringify([...new Set([...codes, agent.code])]),
    AI_CENTER_PRIVATE_SNAPSHOT_HASHES: JSON.stringify({ ...hashes, [agent.code]: hash }),
  };
  const before = readFileSync(paths.env, "utf8");
  assert.ok(isDeepStrictEqual(parseEnv(before), values), "Local environment changed during preparation");
  const after = before.trimEnd() + "\n" + Object.entries(updated).map(([key, value]) => `${key}='${value}'`).join("\n") + "\n";
  assert.ok(isDeepStrictEqual(parseEnv(after), { ...values, ...updated }), "Unrelated local configuration would change");
  writeFileSync(paths.env, after, { mode: 0o600 });
} else if (action !== "prepare") {
  assert.ok(pinned, "Prepare and reload the local model pin first");
  if (action === "install" && !present) {
    await api(route, "PUT", { expectedVersion: current.version, catalog: { ...catalog, agents: [...catalog.agents, agent] } });
  }
  const after = await api(route);
  assert.ok(isDeepStrictEqual(after.catalog, { ...catalog, agents: present ? catalog.agents : [...catalog.agents, agent] }),
    "Website Agent or unrelated catalog settings changed");
}
console.log(JSON.stringify({ action, agent: agent.code, pinChanged: action === "prepare" && !pinned }));
