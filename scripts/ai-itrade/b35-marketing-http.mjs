import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { b35Live } from "./b35-live-tools.mjs";

const [action, ...extra] = process.argv.slice(2);
assert.equal(extra.length, 0);
assert.ok(["--execute", "--retry-invalid-plan-once"].includes(action));
const live = await b35Live();
const { state, enterpriseId, query, json, key, save } = live;
const marketing = state.marketing;
const base = "/client/plugins/ai-itrade/marketing-tasks";
try {
  if (!marketing.knowledge) {
    marketing.knowledge = await json("marketing_source_create", "/client/plugins/ai-itrade/enterprise-knowledge/documents", 201, { method: "POST", body: {
      enterpriseId, documentCode: state.namespace, title: "B35 合成工业设备营销资料", content: "本资料是合成软件验收样例，不包含客户信息。示例产品为模块化工业设备，可用于经销商样品展示。支持按需求确认规格与交期，实际价格、认证和售后条款均需双方确认。目标客户为德国工业设备经销商，希望通过产品咨询表单收集合作意向。不得编造性能参数、认证、价格或已达成的合作。" } });
    save();
  }
  if (!marketing.task) {
    const brief = { version: "marketing-brief/v1", audience: "德国工业设备经销商", sellingPoints: "模块化设备展示；根据需求确认规格与交期，不作未经证实的性能承诺。",
      channels: ["wechat", "x", "youtube", "bilibili"], conversation: [
        { field: "audience", text: "德国工业设备经销商" }, { field: "sellingPoints", text: "模块化设备展示，规格与交期协商确认" },
        { field: "channels", text: "朋友圈、X、YouTube、B站" }, { field: "outputMode", text: "生成营销落地页" }] };
    marketing.task = await json("marketing_task_create", base, 201, { method: "POST", body: { enterpriseId, step: 2,
      draft: { enterpriseId, product: "B35 模块化工业设备（合成验收）", markets: ["欧洲"], countries: ["德国"], languages: ["中文"],
        goal: "获取经销合作线索", outputMode: "landing-page", brief } } });
    const saved = await json("marketing_brief_reload", base + "/" + marketing.task.id + query);
    assert.deepEqual(saved.draft.brief, brief);
    assert.equal(saved.draft.outputMode, "landing-page");
    save();
  }
  const taskPath = base + "/" + marketing.task.id;
  if (action === "--retry-invalid-plan-once") {
    assert.ok(marketing.planId && !marketing.planRetryUsed && !marketing.generationId);
    const failed = await json("marketing_invalid_plan_preserved", taskPath + "/plans/" + marketing.planId + query);
    assert.equal(failed.plan.status, "failed");
    assert.equal(failed.plan.failure, "MODEL_OUTPUT_INVALID");
    assert.equal(failed.plan.outcomeUncertain, false);
    marketing.failedPlans = [...(marketing.failedPlans ?? []), failed.plan];
    marketing.planRetryUsed = true;
    marketing.planId = null;
    save();
  }
  if (!marketing.planId) {
    const candidates = await json("marketing_source_candidates", taskPath + "/plans/sources" + query + "&page=1&pageSize=20");
    const source = candidates.items.find(item => item.documentId === marketing.knowledge.id && item.kind === "private");
    assert.ok(source, "Use the actual newly-created synthetic source and original source version");
    await live.paidAdmission();
    const plan = await json("marketing_plan_submit", taskPath + "/plans", 201, { method: "POST", body: { enterpriseId,
      expectedSourceRevision: marketing.task.revision, requestKey: key(marketing.planRetryUsed ? "marketing-plan-retry" : "marketing-plan"),
      sources: [{ kind: "private", documentId: source.documentId, sourceRevision: source.sourceRevision }] } });
    marketing.planId = plan.plan.planId;
    save();
  }
  marketing.plan = await live.settle("marketing-plan", attempt => json("marketing_plan_refresh_" + attempt, taskPath + "/plans/" + marketing.planId + "/refresh", 201,
    { method: "POST", body: { enterpriseId } }), result => result.plan.status);
  assert.ok(marketing.plan.versions.length > 0 && marketing.plan.plan.resultRevision > 0);
  save();
  if (!marketing.generationId) {
    await live.paidAdmission();
    const detail = await json("marketing_copy_submit", taskPath + "/plan-generations", 201, { method: "POST", body: { enterpriseId,
      expectedSourceRevision: marketing.task.revision, requestKey: key("marketing-copy"), language: "中文",
      planId: marketing.planId, planRevision: marketing.plan.plan.resultRevision } });
    marketing.generationId = detail.generation.id;
    save();
  }
  marketing.generation = await live.settle("marketing-copy", attempt => json("marketing_copy_refresh_" + attempt,
    taskPath + "/plan-generations/" + marketing.generationId + "/refresh", 201, { method: "POST", body: { enterpriseId } }), result => result.generation.status);
  assert.ok(marketing.generation.versions[0].text.length > 0);
  save();
  const campaigns = await json("marketing_automatic_activity", "/client/plugins/ai-itrade/campaigns" + query + "&page=1&pageSize=20");
  const matches = campaigns.items.filter(item => item.generationId === marketing.generationId && item.resultRevision === marketing.generation.generation.resultRevision);
  assert.equal(matches.length, 1, "Successful result settlement materializes one original activity");
  marketing.campaign = matches[0];
  const ensureBody = { enterpriseId, taskId: marketing.task.id, generationId: marketing.generationId, resultRevision: marketing.generation.generation.resultRevision };
  const first = await json("marketing_ensure_replay", "/client/plugins/ai-itrade/campaigns/for-generation", 201, { method: "POST", body: ensureBody });
  const second = await json("marketing_ensure_replay_again", "/client/plugins/ai-itrade/campaigns/for-generation", 201, { method: "POST", body: ensureBody });
  assert.equal(first.campaign.id, marketing.campaign.id);
  assert.equal(second.campaign.id, marketing.campaign.id);
  assert.equal(second.campaign.revision, first.campaign.revision);
  const exported = await json("marketing_export_saved_result", taskPath + "/plan-generations/" + marketing.generationId + "/versions/1/export" + query);
  const require = createRequire(resolve("apps/web/package.json"));
  require("ts-node").register({ project: resolve("apps/web/app/ai-itrade/_components/marketing-workbench/tsconfig.json"), transpileOnly: true });
  const { marketingOutputFile } = require(resolve("apps/web/app/ai-itrade/_components/marketing-output/render.ts"));
  const html = marketingOutputFile(exported, "html");
  const poster = marketingOutputFile(exported, "poster");
  assert.equal(html.mime, "text/html;charset=utf-8");
  assert.equal(poster.mime, "image/svg+xml;charset=utf-8");
  assert.ok(html.body.includes("Content-Security-Policy"));
  assert.equal(/<script|<foreignObject|onload=/i.test(html.body + poster.body), false);
  writeFileSync(".artifacts/itrade-test/B35/actual-marketing-landing.html", html.body, { mode: 0o600 });
  writeFileSync(".artifacts/itrade-test/B35/actual-marketing-poster.svg", poster.body, { mode: 0o600 });
  for (const [actor, expected] of [["anonymous", 401], ["clients.outsider", 403]]) await json("marketing_denied_" + expected,
    taskPath + "/plan-generations/" + marketing.generationId + query, expected, { actor });
  state.checks.push({ card: "marketing", name: "Saved conversation/mode survives actual reload; new synthetic original knowledge source produces real fixed plan and bound copy" },
    { card: "marketing", name: "Same successful generation creates one activity; repeated ensure preserves original activity and revision; authorized SVG/HTML from saved result export" },
    { card: "marketing", name: "Anonymous401/cross-enterprise403, exact saved source and original Run/plan bindings" });
  save();
  const evidence = await live.finish("marketing");
  console.log(JSON.stringify({ status: evidence.status, sourceDigest: evidence.sourceDigest, newModelRequests: evidence.newModelRequests,
    taskId: marketing.task.id, planId: marketing.planId, generationId: marketing.generationId, campaignId: marketing.campaign.id }));
} catch (error) {
  state.marketingFailure = { at: new Date().toISOString(), message: error.message };
  save();
  throw error;
}
