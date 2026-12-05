// Verify the TWO explicit native UI questions. This helper never submits inference.
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { createRequire } from "node:module";
import { createB16RootHttp } from "./b16-root-http.mjs";
import { directory } from "./test-config.mjs";
const scoped = await createB16RootHttp(), enterpriseId = scoped.fixture.enterprises.a.id;
const opening = JSON.parse(readFileSync(resolve(directory, "B42-opening.json"), "utf8"));
assert.equal(opening.instanceId, scoped.binding.instanceId);
const base = "/client/plugins/ai-itrade/system-knowledge", query = "?enterpriseId=" + enterpriseId;
const { rows: runs } = await scoped.sql("SELECT id,input,agent_code,member_id,workspace_id,project_id FROM ai_agent_run WHERE project_id=$1 AND agent_code=$2 ORDER BY created_at,id", [scoped.binding.projectId, "itrade-system-knowledge-chat"]);
assert.equal(runs.length, 2, "Only the two explicit UI questions");
let sequence = 0;
async function get(id, actor = "clients.author", status = 200, selectedEnterprise = enterpriseId) {
  const r = await scoped.http({ actor, name: "b42_knowledge_" + (++sequence), path: base + "/runs/" + id + "?enterpriseId=" + selectedEnterprise });
  assert.equal(r.status, status, JSON.stringify({ status: r.status, code: r.envelope.error?.code }));
  return r.envelope.data;
}
const answers = [];
for (const run of runs) {
  assert.equal(run.member_id, scoped.fixture.clients.author.id); assert.equal(run.agent_code, "itrade-system-knowledge-chat");
  const answer = await get(run.id);
  assert.equal(answer.chat.status, "succeeded"); assert.equal(answer.chat.basis, "sources");
  assert.ok(answer.chat.citationIds.length && answer.answer.length > 50);
  for (const id of answer.chat.citationIds) assert.ok(answer.citations.some(c => c.citationId === id));
  assert.ok(answer.citations.some(c => c.domain === "trade-documents" && (c.title.includes("甘孜") || c.excerpt.includes("甘孜"))));
  assert.equal(Object.hasOwn(answer, "references"), false); answers.push(answer);
  await get(run.id, "anonymous", 401); await get(run.id, "clients.outsider", 403);
}
const require = createRequire(resolve("apps/api/package.json"));
require("ts-node").register({ project: resolve("apps/api/tsconfig.json"), transpileOnly: true });
const { persistedContext } = require(resolve("apps/api/src/plugins/ai-itrade/system-knowledge/chat-context.ts"));
const first = persistedContext(runs[0].input.contextJson, enterpriseId), second = persistedContext(runs[1].input.contextJson, enterpriseId);
const history = JSON.parse(runs[1].input.historyJson);
assert.deepEqual(JSON.parse(runs[0].input.historyJson), []);
assert.ok(second.ancestors.includes(runs[0].id));
assert.ok(history.some(m => m.role === "user" && m.content === runs[0].input.question));
assert.ok(history.some(m => m.role === "assistant" && m.content === answers[0].answer.slice(0, 1500)));
assert.equal(first.version, 1); assert.equal(second.version, 2);
assert.ok(answers[1].citations.some(c => answers[0].citations.some(p => p.citationId === c.citationId)));
const { rows: reservations } = await scoped.sql("SELECT id,status,reserved_nanos::text AS reserved,charged_nanos::text AS charged FROM ai_evaluation_budget_reservation WHERE run_id=$1 ORDER BY id", [opening.account.budget.id]);
for (const row of opening.account.reservations) assert.deepEqual(reservations.find(r => r.id === row.id), row);
const { rows: snapshots } = await scoped.sql("SELECT id,md5(snapshot::text) AS hash,expires_at,content_purged_at FROM ai_agent_run WHERE project_id=$1 ORDER BY id", [scoped.binding.projectId]);
const ownerRetentionPurges = [];
for (const row of opening.account.snapshots) {
  const after = snapshots.find(r => r.id === row.id); assert.ok(after);
  if (after.hash === row.hash) continue;
  assert.ok(row.hash && after.hash === null && after.content_purged_at && new Date(after.expires_at) <= new Date(after.content_purged_at));
  ownerRetentionPurges.push({ id: row.id, expiresAt: after.expires_at, purgedAt: after.content_purged_at });
}
const receipt = { status: "PASS", newModelRequests: runs.length, followupGrounded: true, originalReservationsPreserved: true,
  originalSnapshotsUnchangedOrExpiredByOwner: true, ownerRetentionPurges, queries: runs.map((r, i) => ({ id: r.id, question: r.input.question, answer: answers[i],
    sourceIds: answers[i].chat.citationIds, previousRunBound: i === 1 })),
  originalRequests: opening.account.reservations.length, currentRequests: reservations.length, calls: scoped.calls,
  noInferenceSubmittedByVerifier: true, query };
writeFileSync(".artifacts/itrade-test/B42/knowledge.json", JSON.stringify(receipt, null, 2), { mode: 0o600 });
console.log(JSON.stringify({ status: "PASS", newModelRequests: 2, followupGrounded: true, currentRequests: reservations.length, nativeQuestionRuns: runs.map(r => r.id) }));
