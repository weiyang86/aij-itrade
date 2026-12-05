import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { createB16RootHttp } from "./b16-root-http.mjs";
const require = createRequire(import.meta.url);
require("ts-node").register({ project: "apps/api/tsconfig.json", transpileOnly: true });
const { metadataQuestion } = require("../../apps/api/src/plugins/ai-itrade/system-knowledge/intent.ts");
const scoped = await createB16RootHttp();
const queries = ["请列出知识资料文件名", "我刚才上传的 B42-DOES-NOT-EXIST-unique.pdf 是什么文档？"];
const count = async () => Number((await scoped.sql("SELECT count(*) AS n FROM ai_agent_run WHERE agent_code=$1", ["itrade-system-knowledge-chat"])).rows[0].n);
const before = await count(), cases = [];
for (const [i, query] of queries.entries()) {
  assert.equal(metadataQuestion(query), true, "This verification never invokes AI");
  const response = await scoped.http({ actor: "clients.author", name: "b42_metadata_" + i, method: "POST",
    path: "/client/plugins/ai-itrade/system-knowledge/queries", body: {
      enterpriseId: scoped.fixture.enterprises.a.id, query, requestKey: "b42-metadata-" + i + "-fixed",
    } });
  assert.equal(response.status, 201);
  const answer = response.envelope.data; assert.equal(answer.chat, undefined);
  if (i === 0) assert.ok(answer.citations.some(c => c.domain === "knowledge"));
  else { assert.equal(answer.citations.length, 0); assert.match(answer.answer, /没有找到|暂未找到/); }
  cases.push({ status: response.status, systemStatus: answer.systemStatus,
    citationDomains: [...new Set(answer.citations.map(c => c.domain))], answer: answer.answer, coverage: answer.coverage });
}
assert.equal(await count(), before);
const receipt = { status: "PASS", realKnowledgeOwnerQueried: true, missingFileNaturallyReported: true,
  newModelRequests: 0, cases, calls: scoped.calls };
writeFileSync(".artifacts/itrade-test/B42/knowledge-metadata.json", JSON.stringify(receipt, null, 2), { mode: 0o600 });
console.log(JSON.stringify({ status: "PASS", newModelRequests: 0, realKnowledgeOwnerQueried: true, missingFileNaturallyReported: true }));
