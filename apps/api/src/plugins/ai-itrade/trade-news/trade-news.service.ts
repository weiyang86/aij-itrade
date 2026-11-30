import { Inject, Injectable, Optional, ServiceUnavailableException, UnauthorizedException } from "@nestjs/common";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import { ITRADE_TRADE_NEWS_OWNER, type TradeNewsOwner, type TradeNewsOwnerContext } from "./owner.port";
import { projectExport, projectOriginal, projectPage, projectQuestion, projectSource, projectSummary } from "./projection";
import { TradeNewsEnterpriseDto, TradeNewsPageDto, TradeNewsSourcesDto, TradeNewsSubmitDto, tradeNewsId, tradeNewsInput } from "./trade-news.dto";

@Injectable()
export class TradeNewsService {
  constructor(@Optional() @Inject(ITRADE_TRADE_NEWS_OWNER) private readonly owner?: TradeNewsOwner) {
    if (!owner || ["listSources", "submit", "listQuestions", "readQuestion", "source", "exportQuestion"].some(k => typeof owner[k as keyof TradeNewsOwner] !== "function")) {
      throw new Error("ITRADE_TRADE_NEWS_OWNER_NOT_CONFIGURED: register the original knowledge owner adapter before starting trade-news");
    }
  }
  private async run<T>(request: ClientRequest, enterpriseId: string, operation: (context: TradeNewsOwnerContext) => Promise<T>): Promise<T> {
    const c = request.clientClaims;
    if (!c || c.sub !== request.client?.id || !/^[A-Za-z0-9_-]{1,128}$(?![\s\S])/.test(c.sub) || !/^[A-Za-z0-9_-]{1,128}$(?![\s\S])/.test(c.sessionId)
      || !Number.isSafeInteger(c.tokenVersion) || c.tokenVersion < 0) throw new UnauthorizedException({ code: "TRADE_NEWS_SESSION_REQUIRED" });
    const claims = Object.freeze({ sub: c.sub, sessionId: c.sessionId, tokenVersion: c.tokenVersion });
    const value = await operation(Object.freeze({ request, claims, enterpriseId, visibility: "own", correlationId: request.correlationId }));
    const live = request.clientClaims;
    if (request.client?.id !== claims.sub || live?.sub !== claims.sub || live?.sessionId !== claims.sessionId || live?.tokenVersion !== claims.tokenVersion) {
      throw new UnauthorizedException({ code: "TRADE_NEWS_SESSION_CHANGED" });
    }
    return value;
  }
  async sources(r: ClientRequest, raw: unknown) {
    const d = tradeNewsInput(TradeNewsSourcesDto, raw), input = { ...(d.category ? { category: d.category } : {}), page: d.page, pageSize: d.pageSize };
    const result = await this.run(r, d.enterpriseId, c => this.owner!.listSources(c, input));
    return projectPage(result, input, row => {
      const source = projectSource(row);
      if (d.category && source.category !== d.category) throw new ServiceUnavailableException({ code: "TRADE_NEWS_OWNER_CATEGORY_MISMATCH" });
      return source;
    }, row => `${row.sourceDocumentId}:${row.sourceRevision}`);
  }
  async submit(r: ClientRequest, raw: unknown) {
    const d = tradeNewsInput(TradeNewsSubmitDto, raw);
    const value = projectQuestion(await this.run(r, d.enterpriseId, c => this.owner!.submit(c, {
      sourceDocumentId: d.sourceDocumentId, sourceRevision: d.sourceRevision, question: d.question, idempotencyKey: d.idempotencyKey,
    })));
    if (value.source.sourceDocumentId !== d.sourceDocumentId || value.source.sourceRevision !== d.sourceRevision || value.query !== d.question.trim().normalize("NFKC")) {
      throw new ServiceUnavailableException({ code: "TRADE_NEWS_OWNER_SUBMISSION_MISMATCH" });
    }
    return value;
  }
  async list(r: ClientRequest, raw: unknown) {
    const d = tradeNewsInput(TradeNewsPageDto, raw), input = { page: d.page, pageSize: d.pageSize };
    return projectPage(await this.run(r, d.enterpriseId, c => this.owner!.listQuestions(c, input)), input, projectSummary, row => row.question.id);
  }
  async read(r: ClientRequest, rawId: string, raw: unknown) {
    const d = tradeNewsInput(TradeNewsEnterpriseDto, raw), id = tradeNewsId(rawId);
    return projectQuestion(await this.run(r, d.enterpriseId, c => this.owner!.readQuestion(c, id)), id);
  }
  async source(r: ClientRequest, rawId: string, raw: unknown) {
    const d = tradeNewsInput(TradeNewsEnterpriseDto, raw), id = tradeNewsId(rawId);
    return projectOriginal(await this.run(r, d.enterpriseId, c => this.owner!.source(c, id)), id);
  }
  async export(r: ClientRequest, rawId: string, raw: unknown) {
    const d = tradeNewsInput(TradeNewsEnterpriseDto, raw), id = tradeNewsId(rawId);
    return projectExport(await this.run(r, d.enterpriseId, c => this.owner!.exportQuestion(c, id)), d.enterpriseId, id);
  }
}
