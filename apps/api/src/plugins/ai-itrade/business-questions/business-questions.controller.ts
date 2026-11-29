import { Body, Controller, Get, Header, Param, Post, Query, Req, Res, SetMetadata, Type, UseFilters, UseGuards, ValidationPipe } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { ServerResponse } from "node:http";
import { requireBrowserOrigin } from "../../../auth/browser-session";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import { PluginEnabledGuard, PLUGIN_ROUTE_CODE } from "../../../plugin-runtime/plugin-enabled.guard";
import { ITradeExceptionFilter } from "../ai-itrade-exception.filter";
import { ITradeEnterpriseClientGuard, ITradePrivateGuard } from "../ai-itrade.guards";
import { ITRADE_ENTRY_AUDIT } from "../entry-audit";
import { CreateQuestionDto, QuestionEnterpriseDto, QuestionListDto } from "./business-questions.dto";
import { BusinessQuestionsService } from "./business-questions.service";

const strict = (expectedType: Type<object>) => new ValidationPipe({ expectedType, whitelist: true, forbidNonWhitelisted: true, transform: true });

/** Root registers these providers/routes and extends original entry metadata/Gate vocabulary. */
@Controller("client/plugins/ai-itrade/business-questions")
@UseFilters(ITradeExceptionFilter)
@UseGuards(ITradePrivateGuard, ITradeEnterpriseClientGuard, PluginEnabledGuard)
@SetMetadata(PLUGIN_ROUTE_CODE, "ai-itrade")
export class BusinessQuestionsController {
  constructor(private readonly questions: BusinessQuestionsService, private readonly config: ConfigService) {}

  @Post() @Header("Cache-Control", "private, no-store")
  @SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "business-question", action: "operate", event: "business-question.create" })
  create(@Req() request: ClientRequest, @Body(strict(CreateQuestionDto)) body: object) {
    requireBrowserOrigin(request, this.config.getOrThrow<string>("webUrl"));
    return this.questions.create(request, body);
  }
  @Get() @Header("Cache-Control", "private, no-store")
  @SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "business-question", action: "view", event: "business-question.list" })
  list(@Req() request: ClientRequest, @Query(strict(QuestionListDto)) query: object) { return this.questions.list(request, query); }

  @Get(":id") @Header("Cache-Control", "private, no-store")
  @SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "business-question", action: "view", event: "business-question.read" })
  detail(@Req() request: ClientRequest, @Param("id") id: string, @Query(strict(QuestionEnterpriseDto)) query: object) {
    return this.questions.detail(request, id, query);
  }
  @Post(":id/refresh") @Header("Cache-Control", "private, no-store")
  @SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "business-question", action: "operate", event: "business-question.refresh" })
  refresh(@Req() request: ClientRequest, @Param("id") id: string, @Body(strict(QuestionEnterpriseDto)) body: object) {
    requireBrowserOrigin(request, this.config.getOrThrow<string>("webUrl"));
    return this.questions.refresh(request, id, body);
  }
  @Get(":id/export")
  @SetMetadata(ITRADE_ENTRY_AUDIT, { kind: "business-question", action: "export", event: "business-question.export" })
  async export(@Req() request: ClientRequest, @Param("id") id: string, @Query(strict(QuestionEnterpriseDto)) query: object, @Res() response: ServerResponse) {
    // Original Gate must commit its success audit before even download headers become observable.
    const file = await this.questions.export(request, id, query);
    response.setHeader("Cache-Control", "private, no-store");
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.setHeader("Content-Type", "application/json; charset=utf-8");
    response.setHeader("Content-Disposition", `attachment; filename="${file.originalName}"`);
    response.setHeader("Content-Length", file.bytes.length);
    response.end(file.bytes);
  }
}
