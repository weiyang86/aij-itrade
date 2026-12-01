import { Inject, Injectable } from "@nestjs/common";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import type { BusinessAccessPort } from "../business-access/types";
import { parseBusinessSearchQuery } from "./input";
import { queryBusinessSearchTitles } from "./query";
import { ITRADE_BUSINESS_SEARCH_OWNERS, type BusinessSearchKind, type BusinessSearchOwners, type BusinessSearchPage } from "./types";

@Injectable()
export class BusinessSearchService {
  constructor(@Inject("ITRADE_BUSINESS_ACCESS") private readonly access: BusinessAccessPort,
    @Inject(ITRADE_BUSINESS_SEARCH_OWNERS) private readonly owners: BusinessSearchOwners) {}

  search(request: ClientRequest, input: unknown): Promise<BusinessSearchPage> {
    const fields = input && typeof input === "object" && !Array.isArray(input) ? input as Record<string, unknown> : {};
    // Invalid selectors are rejected AND failure-audited by the original run implementation.
    // Remaining validation runs inside that same transaction, so there is no unaudited DTO fallback.
    const kind = fields.kind as BusinessSearchKind;
    return this.access.run(request, "view", { enterpriseId: fields.enterpriseId as string, kind,
      event: typeof kind === "string" ? `${kind}.list` : "business-search.invalid" }, async scope => {
      const query = parseBusinessSearchQuery(input);
      return queryBusinessSearchTitles(scope, query, this.owners.visibility(scope, query.kind));
    });
  }
}
