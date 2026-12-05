import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { createB16RootHttp } from "./b16-root-http.mjs";
import { directory, privateJson } from "./test-config.mjs";
import { resolve } from "node:path";
const [action] = process.argv.slice(2); assert.ok(["opening", "verify"].includes(action));
const scoped = await createB16RootHttp(), enterpriseId = scoped.fixture.enterprises.a.id;
const taskId = "516db87f-ea7f-489a-9073-0ef86cb49e92", generationId = "8d369e6f-2cfc-4cee-8fd6-6e0ff7679fae";
const query = "?" + new URLSearchParams({ enterpriseId }), root = ".artifacts/itrade-test/B39/";
const hash = value => createHash("sha256").update(JSON.stringify(value)).digest("hex");
let sequence = 0;
const get = async (path, actor = "clients.author", status = 200) => {
  const result = await scoped.http({ name: "b39_" + (++sequence), actor, path }); assert.equal(result.status, status); return result.envelope.data;
};
const task = await get("/client/plugins/ai-itrade/marketing-tasks/" + taskId + query);
const result = await get("/client/plugins/ai-itrade/marketing-generation/" + taskId + "/requests/" + generationId + query);
assert.equal(task.revision, 1); assert.equal(result.generation.status, "succeeded"); assert.ok(result.versions[0].text.length);
for (const [actor, status] of [["anonymous", 401], ["clients.outsider", 403]]) await get("/client/plugins/ai-itrade/marketing-tasks/" + taskId + query, actor, status);
const account = await scoped.sql("SELECT r.id,r.status,r.reserved_nanos::text,r.charged_nanos::text,b.limit_nanos::text,b.used_nanos::text,b.run_key FROM ai_evaluation_budget_reservation r JOIN ai_evaluation_budget_run b ON b.id=r.run_id WHERE b.project_id=$1 AND b.kind='application' ORDER BY r.id", [scoped.binding.projectId]);
const state = { instanceId: scoped.binding.instanceId, taskId, generationId, taskHash: hash(task), resultHash: hash(result), accountHash: hash(account.rows), requests: account.rows.length };
const openingPath = resolve(directory, "B39-opening.json");
if (action === "opening") privateJson(openingPath, state);
else assert.deepEqual(state, JSON.parse(readFileSync(openingPath, "utf8")), "Original saved task, result, quota and all reservations unchanged");
writeFileSync(root + "http-" + action + ".json", JSON.stringify({ status: "PASS", ...state, savedDataUnchanged: action === "verify",
  database: "127.0.0.1:55440/ai_itrade_test", newModelRequests: 0, customerFilesUsedForAcceptance: false, calls: scoped.calls }, null, 2), { mode: 0o600 });
console.log(JSON.stringify({ status: "PASS", action, taskId, requests: state.requests, newModelRequests: 0 }));
