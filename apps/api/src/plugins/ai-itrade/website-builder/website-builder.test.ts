import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import { BadRequestException, ForbiddenException, NotFoundException } from "@nestjs/common";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import type { BusinessAccessPort, BusinessScope } from "../business-access/types";
import type { FixedAgentInput } from "../model-execution/fixed-agent-model.service";
import type { MarketingModelResult } from "../model-execution/types";
import { WEBSITE_AGENT_CODE, WEBSITE_SPECIFICATION } from "./prompt";
import { WebsiteBuilderService } from "./service";

const request = {} as ClientRequest;
const draft = { name: "合成纺织贸易", headline: "", intro: "", about: "", products: [], news: [] };
const payload = { enterpriseId: "company-a", requestKey: "website-request-a", message: "拟一个官网首页标题", draft, history: [] };
const run = { runId: "run-a", status: "succeeded" as const, promptVersion: WEBSITE_SPECIFICATION.promptVersion,
  text: JSON.stringify({ reply: "标题已拟好。", draft: { ...draft, headline: "面向海外经销商的家居纺织品" } }) };
function fixture() {
  const admitted: FixedAgentInput[] = [];
  const reads: string[] = [];
  let key = "", answer: MarketingModelResult = run;
  const access: BusinessAccessPort = { async run(_request, action, selection, work) {
    if (selection.enterpriseId === "private") throw new ForbiddenException();
    assert.equal(selection.kind, "marketing-task");
    assert.equal(selection.event, action === "operate" ? "marketing-task.website-submit" : "marketing-task.website-run");
    const scope = {
      projectId: "project", enterpriseId: selection.enterpriseId, workspaceId: "workspace", memberId: "member",
      tx: { aiAgentRun: { findFirst({ where }: { where: { id: string; agentCode: string; idempotencyKey: { startsWith: string } } }) {
        assert.equal(where.agentCode, WEBSITE_AGENT_CODE);
        return where.id === run.runId && key.startsWith(where.idempotencyKey.startsWith) ? { id: where.id } : null;
      } } },
    } as unknown as BusinessScope;
    return work(scope);
  } };
  const service = new WebsiteBuilderService(access, { async submit(_context, value) {
    admitted.push(value); key = value.idempotencyKey; return answer;
  }, async read(_context, id) { reads.push(id); return answer; } });
  return { service, admitted, reads, output: (text: string) => { answer = { ...run, text }; } };
}

test("website chat binds the original idempotent AI owner to member and enterprise, and reads only its own runs", async () => {
  const f = fixture();
  const reply = await f.service.submit(request, payload);
  assert.equal(reply.status, "succeeded");
  assert.equal(reply.status === "succeeded" && reply.suggestion.draft?.headline, "面向海外经销商的家居纺织品");
  assert.deepEqual(Object.keys(f.admitted[0].input), ["message", "draftJson", "historyJson"]);
  assert.notEqual(f.admitted[0].idempotencyKey, payload.requestKey);
  await f.service.submit(request, payload);
  assert.equal(f.admitted[0].idempotencyKey, f.admitted[1].idempotencyKey);
  await assert.rejects(f.service.read(request, run.runId, { enterpriseId: "company-b" }), NotFoundException);
  await assert.rejects(f.service.read(request, "unrelated-run", { enterpriseId: "company-a" }), NotFoundException);
  await assert.rejects(f.service.submit(request, { ...payload, enterpriseId: "private" }), ForbiddenException);
  assert.deepEqual(f.reads, []);
  assert.deepEqual(await f.service.read(request, run.runId, { enterpriseId: "company-a" }), reply);
  assert.deepEqual(f.reads, [run.runId]);
});

test("private selectors and raw markup cannot become successful editable model output", async () => {
  const f = fixture();
  await assert.rejects(f.service.submit(request, { ...payload, draft: { ...draft, contact: "contact@example.test" } }), BadRequestException);
  await assert.rejects(f.service.submit(request, { ...payload, workspaceId: "other" }), BadRequestException);
  assert.equal(f.admitted.length, 0);
  f.output("<html><script>doSomething()</script></html>");
  assert.deepEqual(await f.service.submit(request, payload), { runId: run.runId, status: "failed", code: "WEBSITE_OUTPUT_INVALID" });
  f.output("```json\n{\"reply\":\"请提供产品功能。\",\"draft\":null}\n```");
  assert.deepEqual(await f.service.submit(request, payload), { runId: run.runId, status: "succeeded", suggestion: { reply: "请提供产品功能。", draft: null } });
});
