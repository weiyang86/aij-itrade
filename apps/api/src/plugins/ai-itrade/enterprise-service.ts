import { HttpException, Injectable, Optional } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { ITradeEnterpriseContext, ITradeEnterpriseDirectory } from "@aij/contracts";
import type { ClientRequest } from "../../client-auth/client-auth.security";
import { resolveEnterpriseContext, resolveEnterpriseDirectory } from "./enterprise-context/enterprise-context";
import { ITradeEnterpriseRepository } from "./enterprise-repository";
import { portalWorkspaceNavigation } from "./portal-workspace-navigation";

@Injectable()
export class ITradeEnterpriseService {
  constructor(private readonly repository: ITradeEnterpriseRepository, @Optional() private readonly config?: ConfigService) {}

  private async read<T>(request: ClientRequest, action: "directory.read" | "context.read", build: (snapshot: Awaited<ReturnType<ITradeEnterpriseRepository["snapshot"]>>) => T, enterpriseId?: string): Promise<T> {
    let result: T;
    try { result = build(await this.repository.snapshot(request)); }
    catch (error) {
      if (error instanceof HttpException && [400, 401, 403].includes(error.getStatus())) await this.repository.audit(request, action, "failed", enterpriseId);
      throw error;
    }
    await this.repository.audit(request, action, "success", enterpriseId);
    return result;
  }

  directory(request: ClientRequest): Promise<ITradeEnterpriseDirectory> {
    return this.read(request, "directory.read", snapshot => resolveEnterpriseDirectory(snapshot, Date.now(), request.correlationId ?? null));
  }

  context(request: ClientRequest, enterpriseId: string): Promise<ITradeEnterpriseContext> {
    return this.read(request, "context.read", snapshot => {
      const context = resolveEnterpriseContext(snapshot, enterpriseId, Date.now(), request.correlationId ?? null);
      // Root opens each catalog entry only after its real module acceptance. This
      // is navigation metadata over the original verified membership, never a write grant.
      if (snapshot.businessSessionKey && context.enterprise.rights.view) {
        context.host.sessionKey = snapshot.businessSessionKey;
        if (this.config?.get<string>("AI_ITRADE_BUSINESS_SEARCH_ENABLED") === "true") {
          context.host.navigationItems.push({ id: "business-search", label: "业务记录搜索", href: "/ai-itrade/search", permission: "workspace.context.read" });
        }
        context.host.navigationItems.push({ id: "business-overview", label: "业务处理概览", href: "/ai-itrade/business-overview", permission: "workspace.context.read" });
        context.host.navigationItems.push({ id: "business-questions", label: "预设业务问数", href: "/ai-itrade/business-questions", permission: "workspace.context.read" });
        context.host.navigationItems.push({ id: "marketing", label: "营销任务", href: "/ai-itrade/marketing", permission: "workspace.context.read" });
        if (context.enterprise.rights.operate) {
          context.host.navigationItems.push({ id: "website-builder", label: "AI建站", href: "/ai-itrade/website-builder", permission: "workspace.context.read" });
        }
        if (this.config?.get<string>("AI_ITRADE_MARKETING_COLLABORATION_ENABLED") === "true" && context.enterprise.rights.operate) {
          context.host.navigationItems.push({ id: "marketing-collaboration", label: "营销任务交接", href: "/ai-itrade/marketing-collaboration", permission: "workspace.context.read" });
        }
        context.host.navigationItems.push({ id: "trade", label: "贸易文档", href: "/ai-itrade/trade-documents", permission: "workspace.context.read" });
        if (this.config?.get<string>("AI_ITRADE_TRADE_PDF_ENABLED") === "true") {
          context.host.navigationItems.push({ id: "trade-pdf", label: "贸易文字PDF", href: "/ai-itrade/trade-pdf", permission: "workspace.context.read" });
        }
        if (this.config?.get<string>("AI_ITRADE_TRADE_COLLABORATION_ENABLED") === "true" && context.enterprise.rights.operate
          && context.enterprise.role !== "user" && context.host.permissions.includes("plugin.ai-itrade.trade-document.assign")) {
          context.host.navigationItems.push({ id: "trade-collaboration", label: "贸易文档协作", href: "/ai-itrade/trade-collaboration", permission: "plugin.ai-itrade.trade-document.assign" });
        }
        context.host.navigationItems.push({ id: "campaigns", label: "活动与线索", href: "/ai-itrade/campaigns", permission: "workspace.context.read" });
        if (this.config?.get<string>("AI_ITRADE_BUSINESS_REVIEWS_ENABLED") === "true") {
          // Original marketing list admits viewers; knowledge review queue additionally
          // requires operate + query + explicit review. Detail/decision owners recheck.
          context.host.navigationItems.push({ id: "reviews", label: "业务审核中心", href: "/ai-itrade/reviews", permission: "workspace.context.read" });
        }
        // Root enables this isolated-test rollout only after original-owner
        // CRUD/source/three real model runs pass. It never grants knowledge access.
        if (this.config?.get<string>("AI_ITRADE_KNOWLEDGE_QUESTIONS_ENABLED") === "true"
          && context.host.permissions.some(p => ["workspace.knowledge.manage", "workspace.knowledge.query"].includes(p))) {
          context.host.navigationItems.push({ id: "knowledge", label: "知识资料", href: "/ai-itrade/enterprise-knowledge",
            permission: context.host.permissions.includes("workspace.knowledge.query") ? "workspace.knowledge.query" : "workspace.knowledge.manage" });
        }
        if (this.config?.get<string>("AI_ITRADE_TRADE_NEWS_ENABLED") === "true" && context.host.permissions.includes("workspace.knowledge.query")) {
          context.host.navigationItems.push({ id: "trade-news", label: "贸易资讯与咨询", href: "/ai-itrade/trade-news", permission: "workspace.knowledge.query" });
        }
        if (this.config?.get<string>("AI_ITRADE_KNOWLEDGE_SHARING_ENABLED") === "true" &&
          context.host.permissions.some(p => ["workspace.knowledge.manage", "workspace.knowledge.query"].includes(p))) {
          context.host.navigationItems.push({ id: "knowledge-sharing", label: "企业知识共享", href: "/ai-itrade/knowledge-sharing",
            permission: context.host.permissions.includes("workspace.knowledge.manage") ? "workspace.knowledge.manage" : "workspace.knowledge.query" });
        }
        if (this.config?.get<string>("AI_ITRADE_SHARED_KNOWLEDGE_QUESTIONS_ENABLED") === "true" && context.host.permissions.includes("workspace.knowledge.query")) {
          context.host.navigationItems.push({ id: "shared-knowledge-questions", label: "共享知识问答", href: "/ai-itrade/shared-knowledge-questions", permission: "workspace.knowledge.query" });
        }
        if (this.config?.get<string>("AI_ITRADE_PDF_KNOWLEDGE_ENABLED") === "true" && context.host.permissions.includes("workspace.knowledge.manage")) {
          context.host.navigationItems.push({ id: "pdf-knowledge", label: "文字PDF资料", href: "/ai-itrade/pdf-knowledge", permission: "workspace.knowledge.manage" });
        }
        if (!context.host.navigationItems.some(item => item.id === "knowledge")) {
          const library = context.host.navigationItems.find(item => ["knowledge-sharing", "shared-knowledge-questions", "pdf-knowledge"].includes(item.id));
          if (library) context.host.navigationItems.push({ id: "knowledge", label: "知识资料", href: "/ai-itrade/enterprise-knowledge", permission: library.permission });
        }
        if (this.config?.get<string>("AI_ITRADE_INDUSTRY_CATALOG_ENABLED") === "true" && context.host.permissions.includes("workspace.knowledge.manage")) {
          context.host.navigationItems.push({ id: "industry-catalog", label: "行业主题资料", href: "/ai-itrade/industry-catalog", permission: "workspace.knowledge.manage" });
        }
        if (snapshot.inAppNavigationEnabled) context.host.navigationItems.push({ id: "inbox", label: "站内消息", href: "/ai-itrade/notifications", permission: "workspace.context.read" });
        if (this.config?.get<string>("AI_ITRADE_PERSONAL_PREFERENCES_ENABLED") === "true") {
          context.host.navigationItems.push({ id: "settings", label: "个人设置", href: "/ai-itrade/settings", permission: "workspace.context.read" });
        }
      }
      return this.config?.get<string>("AI_ITRADE_PORTAL_WORKSPACES_ENABLED") === "true" ? portalWorkspaceNavigation(context) : context;
    }, enterpriseId);
  }
}
