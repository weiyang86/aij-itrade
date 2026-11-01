import { BadRequestException, ConflictException, ForbiddenException, HttpException, Injectable, ServiceUnavailableException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { WorkspaceContextService } from "../../client-workspaces/workspace-context.service";
import { CLIENT_WORKSPACE_PERMISSION } from "../../client-workspaces/client-workspace-permissions";
import { AiKnowledgeDocumentPageDto, CreateAiKnowledgeDocumentDto, QueryAiKnowledgeDto } from "./ai-knowledge.dto";
import { AI_KNOWLEDGE_RETRIEVAL_POLICY, knowledgeTerms, retrieveKnowledgeEvidence } from "./ai-knowledge-retrieval";

@Injectable()
export class AiKnowledgeService {
  constructor(private readonly prisma: PrismaService, private readonly workspaceContext: WorkspaceContextService) {}

  private async assertMembership(memberId: string, workspaceId: string, permission: string) {
    await this.workspaceContext.resolve(memberId, workspaceId, [permission]);
  }

  async createDocument(memberId: string, workspaceId: string, dto: CreateAiKnowledgeDocumentDto, correlationId?: string) {
    await this.assertMembership(memberId, workspaceId, CLIENT_WORKSPACE_PERMISSION.knowledgeManage);
    if (!dto.documentCode.trim() || !dto.title.trim() || !dto.content.trim() || Buffer.byteLength(dto.content, "utf8") > 64 * 1024) {
      throw new BadRequestException("Knowledge document is invalid");
    }
    try {
      return await this.prisma.$transaction(async tx => {
        const workspace = await tx.clientWorkspace.findFirst({ where: { id: workspaceId, status: "active", deletedAt: null }, select: { id: true } });
        if (!workspace) throw new ForbiddenException("Workspace access denied");
        const document = await tx.aiKnowledgeDocument.create({
          data: {
            workspaceId,
            documentCode: dto.documentCode.trim(),
            title: dto.title.trim(),
            content: dto.content.trim(),
            createdByMemberId: memberId
          },
          select: { id: true, workspaceId: true, documentCode: true, title: true, status: true, createdAt: true, updatedAt: true }
        });
        await tx.auditLog.create({ data: {
          module: "aij-ai",
          action: "ai_knowledge_document_created",
          userId: memberId,
          method: "POST",
          path: "/api/client/ai/knowledge/documents",
          requestSummary: { correlationId: correlationId || "unavailable" },
          status: "success",
          resourceType: "ai_knowledge_document",
          resourceId: document.id,
          afterData: { documentId: document.id, status: document.status },
          workspaceId
        } });
        return document;
      }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted, maxWait: 2000, timeout: 5000 });
    } catch (error) {
      if (error instanceof HttpException) throw error;
      if ((error as { code?: unknown })?.code === "P2002") throw new ConflictException("Knowledge document code already exists in this workspace");
      throw new ServiceUnavailableException("Knowledge service unavailable");
    }
  }

  async listDocuments(memberId: string, workspaceId: string, query: AiKnowledgeDocumentPageDto) {
    await this.assertMembership(memberId, workspaceId, CLIENT_WORKSPACE_PERMISSION.knowledgeManage);
    try {
      const where = { workspaceId, status: "active", deletedAt: null } as const;
      const [total, items] = await this.prisma.$transaction([
        this.prisma.aiKnowledgeDocument.count({ where }),
        this.prisma.aiKnowledgeDocument.findMany({
          where,
          orderBy: [{ createdAt: "desc" }, { id: "asc" }],
          skip: (query.page - 1) * query.pageSize,
          take: query.pageSize,
          select: { id: true, workspaceId: true, documentCode: true, title: true, status: true, createdAt: true, updatedAt: true }
        })
      ]);
      return { page: query.page, pageSize: query.pageSize, total, items };
    } catch (error) {
      if (error instanceof HttpException) throw error;
      throw new ServiceUnavailableException("Knowledge service unavailable");
    }
  }

  async queryDocuments(memberId: string, workspaceId: string, query: QueryAiKnowledgeDto) {
    await this.assertMembership(memberId, workspaceId, CLIENT_WORKSPACE_PERMISSION.knowledgeQuery);
    const terms = knowledgeTerms(query.query);
    if (terms.length < AI_KNOWLEDGE_RETRIEVAL_POLICY.minimumMatchedTerms) {
      return retrieveKnowledgeEvidence(query.query, []);
    }
    if (terms.length > AI_KNOWLEDGE_RETRIEVAL_POLICY.maximumQueryTerms) {
      throw new BadRequestException("Knowledge query is too broad");
    }
    try {
      const candidates = await this.prisma.aiKnowledgeDocument.findMany({
        where: {
          workspaceId,
          status: "active",
          deletedAt: null,
          OR: terms.map(term => ({ content: { contains: term, mode: "insensitive" as const } }))
        },
        orderBy: [{ documentCode: "asc" }, { id: "asc" }],
        take: AI_KNOWLEDGE_RETRIEVAL_POLICY.maximumCandidates + 1,
        select: { id: true, documentCode: true, title: true, content: true }
      });
      if (candidates.length > AI_KNOWLEDGE_RETRIEVAL_POLICY.maximumCandidates) {
        return { result: "REFUSED" as const, refusalCode: "INSUFFICIENT_EVIDENCE" as const, evidenceCoverage: 0, citations: [] };
      }
      return retrieveKnowledgeEvidence(query.query, candidates);
    } catch (error) {
      if (error instanceof HttpException) throw error;
      throw new ServiceUnavailableException("Knowledge service unavailable");
    }
  }
}
