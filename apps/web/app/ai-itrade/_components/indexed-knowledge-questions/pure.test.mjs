/** Dependency-free unit tests only. Full producer/React/SDK/browser tests are separate.
 * TYPE_TOOL_ROOT may point at read-only TypeScript tooling; no application dependency is loaded there.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const here = dirname(fileURLToPath(import.meta.url)), repository = resolve(here, "../../../../../..");
const local = createRequire(import.meta.url), compiler = createRequire(resolve(process.env.TYPE_TOOL_ROOT ?? repository, "package.json"));
const ts = compiler("typescript"), Module = local("node:module");
Module._extensions[".ts"] = (module, filename) => {
  assert.ok(filename.startsWith(repository + "/"), "Unit loader reads only current checkout application source");
  module._compile(ts.transpileModule(readFileSync(filename, "utf8"), { fileName: filename,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, filename);
};
const model = local("./model.ts"), { createIndexedKnowledgeQuestionsController } = local("./state.ts"), { createIndexedKnowledgeQuestionsApi } = local("./api.ts");
const { SideEffectFence } = local("../../_host/side-effect-fence.ts");
const data = local("../../../../../api/src/plugins/ai-itrade/indexed-knowledge-questions/contract-data.ts");
const value = () => structuredClone(data.sampleQuestion()), index = () => structuredClone(data.sampleIndex());
const page = items => ({ items, total: items.length, page: 1, pageSize: 20 });
const rights = { view: true, operate: true, query: true, modelExecute: true };
function fixture(patch = {}, permissions = rights) {
  let keys = 0;
  const api = { indexes: async () => page([index()]), list: async () => page([value()]), read: async () => value(), submit: async () => value(),
    citation: async () => ({ mode: "chunk-lexical/v1", questionId: data.sampleQuestionId, index: index(), chunk: data.sampleChunk() }), ...patch };
  return createIndexedKnowledgeQuestionsController({ api, enterpriseId: data.sampleEnterpriseId, permissions, requestKey: () => `key-${++keys}` });
}
async function prepare(patch, permissions) { const c = fixture(patch, permissions); await c.start(); c.selectIndex(index().id); c.setQuery(data.sampleQuestion().query); return c; }
test("exact UTF16/page citation subset and immutable index survive adapter validation", () => {
  const q = value(); assert.equal(model.question(q).inputChunks[0].content.length, data.sampleContent.length);
  q.index.active = false; assert.equal(model.question(q).index.active, false); assert.throws(() => model.index(q.index, true));
  q.question.citations[0].locations[0].text = "forged"; assert.throws(() => model.question(q));
});
test("unknown retry keeps same normalized request key and new content changes it", async () => {
  const calls = [], c = await prepare({ submit: async input => { calls.push(input); throw { status: 503 }; } });
  c.setQuery("　Ａ？　"); await c.submit(); c.setQuery(" A? "); await c.submit();
  assert.equal(calls[0].query, "A?"); assert.equal(calls[0].requestKey, calls[1].requestKey); assert.equal(c.getSnapshot().query, " A? ");
  c.setQuery("new question"); await c.submit(); assert.notEqual(calls[2].requestKey, calls[1].requestKey);
});
test("409 clears evidence, retains input and blocks submission until reloading plus reselecting", async () => {
  let calls = 0; const c = await prepare({ submit: async () => { calls++; throw { status: 409 }; } });
  await c.submit(); assert.equal(c.getSnapshot().query, data.sampleQuestion().query); assert.equal(c.getSnapshot().selected, null);
  assert.equal(c.getSnapshot().history, null); await c.submit(); assert.equal(calls, 1);
  await c.loadIndexes(); await c.submit(); assert.equal(calls, 1); c.selectIndex(index().id); await c.submit(); assert.equal(calls, 2);
});
test("rejected citation purges result, selection, history and chunks for all denial classes", async () => {
  for (const status of [401, 403, 404, 409, 410]) {
    const c = await prepare({ citation: async () => { throw { status }; } }); await c.submit(); await c.openCitation(data.sampleChunk().id);
    assert.equal(c.getSnapshot().result, null); assert.equal(c.getSnapshot().history, null); assert.equal(c.getSnapshot().citation, null);
    assert.equal(c.getSnapshot().denied, [401, 403].includes(status));
  }
});
test("late submit after identity clearing never restores old private data", async () => {
  let release, signal; const c = await prepare({ submit: async (_input, s) => { signal = s; return new Promise(r => { release = r; }); } });
  const pending = c.submit(); c.clearPrivate(); assert.equal(signal.aborted, true); release(value()); await pending;
  assert.equal(c.getSnapshot().result, null); assert.equal(c.getSnapshot().query, "");
});
test("query/model/operate rights independently gate submit without any manage permission", async () => {
  for (const key of ["view", "query", "operate", "modelExecute"]) {
    let calls = 0; const c = await prepare({ submit: async () => { calls++; return value(); } }, { ...rights, [key]: false }); await c.submit(); assert.equal(calls, 0);
  }
  const c = await prepare(); await c.submit(); assert.equal(c.getSnapshot().result.question.id, data.sampleQuestionId);
});
test("original fence cancels late success and old denial before onDenied affects fresh identity", async () => {
  const fence = new SideEffectFence(); fence.activate(); let release, denied = 0;
  const api = createIndexedKnowledgeQuestionsApi(() => new Promise(r => { release = r; }), fence, () => denied++);
  const pending = api.read("enterprise-A", data.sampleQuestionId); fence.invalidate(); fence.activate(); release(Promise.reject({ status: 403 }));
  await assert.rejects(pending, error => error.code === "UI_RESPONSE_STALE"); assert.equal(denied, 0); assert.doesNotThrow(() => fence.begin());
});
test("adapter sends only narrow trusted selectors with original SDK path and abort signal", async () => {
  const fence = new SideEffectFence(); fence.activate(); const calls = [], signal = new AbortController().signal;
  const api = createIndexedKnowledgeQuestionsApi(async (...args) => { calls.push(args); return value(); }, fence);
  await api.submit({ ...data.sampleSubmit(), forged: "hidden" }, signal);
  assert.deepEqual(Object.keys(JSON.parse(calls[0][1].body)).sort(), ["enterpriseId", "indexId", "query", "requestKey"]);
  assert.equal(calls[0][1].signal, signal); assert.equal(calls[0][1].cache, "no-store");
});
