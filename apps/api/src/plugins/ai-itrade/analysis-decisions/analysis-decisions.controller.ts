import { Body, Controller, Get, Param, Post, Query, Req, Res, SetMetadata, Type, UseFilters, UseGuards, Header } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { ServerResponse } from "node:http";
import { requireBrowserOrigin } from "../../../auth/browser-session";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import { PluginEnabledGuard, PLUGIN_ROUTE_CODE } from "../../../plugin-runtime/plugin-enabled.guard";
import { ITradeExceptionFilter } from "../ai-itrade-exception.filter";
import { ITradeEnterpriseClientGuard, ITradePrivateGuard } from "../ai-itrade.guards";
import { ITRADE_ENTRY_AUDIT } from "../entry-audit";
import { QuestionEnterpriseDto, QuestionListDto, questionInput } from "../business-questions/business-questions.dto";
import { BusinessQuestionsService } from "../business-questions/business-questions.service";
import { CreateDecisionDto, decisionInput } from "./analysis-decisions.dto";
import { DECISION_WORD_MIME } from "./word-renderer";

// Validate raw keys before class-transformer can discard reserved prototype-shaped properties.
export const decisionRequestPipe = (expectedType: Type<QuestionEnterpriseDto>) => ({ transform(value: unknown) {
  return expectedType === CreateDecisionDto ? decisionInput(value) : questionInput(expectedType, value);
} });
/** Composition root registers this route; original question Gate and entry events retain their owner. */
@Controller("client/plugins/ai-itrade/analysis-decisions")
@UseFilters(ITradeExceptionFilter)
@UseGuards(ITradePrivateGuard, ITradeEnterpriseClientGuard, PluginEnabledGuard)
@SetMetadata(PLUGIN_ROUTE_CODE, "ai-itrade")
export class AnalysisDecisionsController {
  constructor(private readonly questions: BusinessQuestionsService, private readonly config: ConfigService) {}

  @Post() @Header("Cache-Control", "private, no-store")
  @SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "business-question", action: "operate", event: "business-question.create" })
  create(@Req() request: ClientRequest, @Body(decisionRequestPipe(CreateDecisionDto)) body: object) {
    requireBrowserOrigin(request, this.config.getOrThrow<string>("webUrl"));
    return this.questions.createDecision(request, body);
  }
  @Get() @Header("Cache-Control", "private, no-store")
  @SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "business-question", action: "view", event: "business-question.list" })
  list(@Req() request: ClientRequest, @Query(decisionRequestPipe(QuestionListDto)) query: object) { return this.questions.listDecisions(request, query); }

  @Get(":id") @Header("Cache-Control", "private, no-store")
  @SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "business-question", action: "view", event: "business-question.read" })
  detail(@Req() request: ClientRequest, @Param("id") id: string, @Query(decisionRequestPipe(QuestionEnterpriseDto)) query: object) {
    return this.questions.decisionDetail(request, id, query);
  }
  @Post(":id/refresh") @Header("Cache-Control", "private, no-store")
  @SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "business-question", action: "operate", event: "business-question.refresh" })
  refresh(@Req() request: ClientRequest, @Param("id") id: string, @Body(decisionRequestPipe(QuestionEnterpriseDto)) body: object) {
    requireBrowserOrigin(request, this.config.getOrThrow<string>("webUrl"));
    return this.questions.refreshDecision(request, id, body);
  }
  @Get(":id/word")
  @SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "business-question", action: "export", event: "business-question.export" })
  async word(@Req() request: ClientRequest, @Param("id") id: string, @Query(decisionRequestPipe(QuestionEnterpriseDto)) query: object, @Res() response: ServerResponse) {
    const file = await this.questions.wordDecision(request, id, query);
    // Headers/bytes become observable only AFTER the original Gate's export audit commits.
    response.setHeader("Cache-Control", "private, no-store");
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.setHeader("Content-Type", DECISION_WORD_MIME);
    response.setHeader("Content-Disposition", `attachment; filename="${file.originalName}"`);
    response.setHeader("Content-Length", file.bytes.length);
    response.end(file.bytes);
  }
}
