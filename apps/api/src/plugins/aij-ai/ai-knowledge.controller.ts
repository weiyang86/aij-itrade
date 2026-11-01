import { Body, Controller, ForbiddenException, Get, Header, HttpCode, Post, Query, Req, UseGuards, ValidationPipe } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { ClientRequest } from "../../client-auth/client-auth.security";
import { RequireClientWorkspacePermissions } from "../../client-workspaces/client-workspace-permission.decorator";
import { CLIENT_WORKSPACE_PERMISSION } from "../../client-workspaces/client-workspace-permissions";
import { WorkspaceContextGuard } from "../../client-workspaces/workspace-context.guard";
import { AiKnowledgeDocumentPageDto, CreateAiKnowledgeDocumentDto, QueryAiKnowledgeDto } from "./ai-knowledge.dto";
import { AiKnowledgeService } from "./ai-knowledge.service";

@Controller("client/ai/knowledge")
export class AiKnowledgeController {
  constructor(private readonly knowledge: AiKnowledgeService, private readonly config: ConfigService) {}

  private context(request: ClientRequest) {
    if (!request.client?.id || !request.workspaceContext?.workspaceId) throw new ForbiddenException("Workspace access denied");
    return { memberId: request.client.id, workspaceId: request.workspaceContext.workspaceId };
  }

  private assertSameOrigin(request: ClientRequest) {
    if (request.headers.origin !== this.config.getOrThrow("webUrl") || request.headers["sec-fetch-site"] === "cross-site") {
      throw new ForbiddenException("Invalid request origin");
    }
  }

  @Post("documents")
  @RequireClientWorkspacePermissions(CLIENT_WORKSPACE_PERMISSION.knowledgeManage)
  @UseGuards(WorkspaceContextGuard)
  create(
    @Body(new ValidationPipe({ expectedType: CreateAiKnowledgeDocumentDto, whitelist: true, forbidNonWhitelisted: true, transform: true })) body: CreateAiKnowledgeDocumentDto,
    @Req() request: ClientRequest
  ) {
    this.assertSameOrigin(request);
    const context = this.context(request);
    return this.knowledge.createDocument(context.memberId, context.workspaceId, body, request.correlationId);
  }

  @Get("documents")
  @RequireClientWorkspacePermissions(CLIENT_WORKSPACE_PERMISSION.knowledgeManage)
  @UseGuards(WorkspaceContextGuard)
  @Header("Cache-Control", "private, no-store")
  list(
    @Query(new ValidationPipe({ expectedType: AiKnowledgeDocumentPageDto, whitelist: true, forbidNonWhitelisted: true, transform: true })) query: AiKnowledgeDocumentPageDto,
    @Req() request: ClientRequest
  ) {
    const context = this.context(request);
    return this.knowledge.listDocuments(context.memberId, context.workspaceId, query);
  }

  @Post("query")
  @HttpCode(200)
  @RequireClientWorkspacePermissions(CLIENT_WORKSPACE_PERMISSION.knowledgeQuery)
  @UseGuards(WorkspaceContextGuard)
  @Header("Cache-Control", "private, no-store")
  query(
    @Body(new ValidationPipe({ expectedType: QueryAiKnowledgeDto, whitelist: true, forbidNonWhitelisted: true, transform: true })) body: QueryAiKnowledgeDto,
    @Req() request: ClientRequest
  ) {
    this.assertSameOrigin(request);
    const context = this.context(request);
    return this.knowledge.queryDocuments(context.memberId, context.workspaceId, body);
  }
}
