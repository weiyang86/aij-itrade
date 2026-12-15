import { BadRequestException, Inject, Injectable, NotFoundException, ServiceUnavailableException } from "@nestjs/common";
import { createHash } from "node:crypto";
import { readWebsiteCopy, readWebsiteSuggestion, websiteObject, websiteText, WEBSITE_DRAFT_LIMITS, type WebsiteRun } from "@aij/contracts";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import type { BusinessAccessPort, BusinessScope } from "../business-access/types";
import type { ITradeFixedAgentModelService, FixedAgentInput } from "../model-execution/fixed-agent-model.service";
import type { MarketingModelResult } from "../model-execution/types";
import { WEBSITE_AGENT_CODE } from "./prompt";

export const ITRADE_WEBSITE_MODEL = Symbol("ITRADE_WEBSITE_MODEL");
export const WEBSITE_SUBMIT_EVENT = "marketing-task.website-submit";
export const WEBSITE_RUN_EVENT = "marketing-task.website-run";
const id = /^[A-Za-z0-9_-]{1,128}$/;
const keyPattern = /^[A-Za-z0-9_-]{8,128}$/;
const hash = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const prefix = (scope: BusinessScope) => "website_" + hash([scope.projectId, scope.workspaceId, scope.enterpriseId, scope.memberId]).slice(0, 32) + "_";
const modelContext = (scope: BusinessScope, request: ClientRequest) => ({
  projectId: scope.projectId, workspaceId: scope.workspaceId, memberId: scope.memberId, correlationId: request.correlationId,
});
function selector(value: unknown): string {
  if (typeof value !== "string" || !id.test(value)) throw new Error("Invalid website selector");
  return value;
}
function input(body: unknown) {
  const { enterpriseId, requestKey, message, draft, history } = websiteObject(body, ["enterpriseId", "requestKey", "message", "draft", "history"]);
  if (typeof requestKey !== "string" || !keyPattern.test(requestKey) || !Array.isArray(history) || history.length > WEBSITE_DRAFT_LIMITS.history) {
    throw new Error("Invalid website request");
  }
  const turns = history.map(value => {
    const { role, text } = websiteObject(value, ["role", "text"]);
    if (role !== "user" && role !== "assistant") throw new Error("Invalid website turn");
    return { role, text: websiteText(text, WEBSITE_DRAFT_LIMITS.message, true) };
  });
  return { enterpriseId: selector(enterpriseId), requestKey, message: websiteText(message, WEBSITE_DRAFT_LIMITS.message, true),
    draftJson: JSON.stringify(readWebsiteCopy(draft)), historyJson: JSON.stringify(turns) };
}
function validated<T>(read: () => T): T {
  try { return read(); } catch { throw new BadRequestException({ code: "WEBSITE_INPUT_INVALID" }); }
}
function present(result: MarketingModelResult): WebsiteRun {
  const { runId, status } = result;
  if (status === "queued" || status === "running") return { runId, status };
  if (status === "failed") return { runId, status, code: result.errorCode ?? "MODEL_EXECUTION_FAILED" };
  try {
    const text = result.text?.trim();
    if (!text) throw new Error("Missing website suggestion");
    const json = text.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i)?.[1] ?? text;
    return { runId, status, suggestion: readWebsiteSuggestion(JSON.parse(json)) };
  } catch { return { runId, status: "failed", code: "WEBSITE_OUTPUT_INVALID" }; }
}

@Injectable()
export class WebsiteBuilderService {
  constructor(@Inject("ITRADE_BUSINESS_ACCESS") private readonly access: BusinessAccessPort,
    @Inject(ITRADE_WEBSITE_MODEL) private readonly model: Pick<ITradeFixedAgentModelService<FixedAgentInput>, "submit" | "read">) {}

  async submit(request: ClientRequest, body: unknown): Promise<WebsiteRun> {
    const parsed = validated(() => input(body));
    const selection = { kind: "marketing-task" as const, enterpriseId: parsed.enterpriseId, event: WEBSITE_SUBMIT_EVENT };
    const binding = await this.access.run(request, "operate", selection, async scope => ({
      model: modelContext(scope, request), key: prefix(scope) + hash(parsed.requestKey),
    }));
    const run = await this.model.submit(binding.model, { idempotencyKey: binding.key,
      input: { message: parsed.message, draftJson: parsed.draftJson, historyJson: parsed.historyJson } });
    await this.access.run(request, "operate", selection, async scope => {
      if (binding.key !== prefix(scope) + hash(parsed.requestKey)) throw new ServiceUnavailableException();
    });
    return present(run);
  }

  async read(request: ClientRequest, runId: string, query: unknown): Promise<WebsiteRun> {
    const enterpriseId = validated(() => selector(websiteObject(query, ["enterpriseId"]).enterpriseId));
    if (!id.test(runId)) throw new NotFoundException();
    const selection = { kind: "marketing-task" as const, enterpriseId, event: WEBSITE_RUN_EVENT };
    const locate = () => this.access.run(request, "view", selection, async scope => {
      const row = await scope.tx.aiAgentRun.findFirst({ where: { id: runId, agentCode: WEBSITE_AGENT_CODE,
        projectId: scope.projectId, workspaceId: scope.workspaceId, memberId: scope.memberId, idempotencyKey: { startsWith: prefix(scope) } },
        select: { id: true } });
      if (!row) throw new NotFoundException();
      return modelContext(scope, request);
    });
    const binding = await locate();
    const run = await this.model.read(binding, runId);
    const current = await locate();
    if (current.projectId !== binding.projectId || current.workspaceId !== binding.workspaceId || current.memberId !== binding.memberId) {
      throw new NotFoundException();
    }
    return present(run);
  }
}
