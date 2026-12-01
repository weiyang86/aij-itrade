import type { Prisma } from "@prisma/client";
import type { BusinessScope } from "../business-access/types";

export type BusinessSearchKind = "marketing-task" | "trade-document";
export type BusinessSearchQuery = { enterpriseId: string; kind: BusinessSearchKind; q: string; page: number; pageSize: number };
export type BusinessSearchItem = {
  id: string; enterpriseId: string; kind: BusinessSearchKind; title: string;
  revision: number; updatedAt: string; synthetic: boolean;
};
export type BusinessSearchPage = { items: BusinessSearchItem[]; total: number; page: number; pageSize: number };
export type BusinessSearchRow = Omit<BusinessSearchItem, "updatedAt"> & { updatedAt: Date | string };
export type BusinessSearchRawPage = { items: BusinessSearchRow[]; total: number };

export const ITRADE_BUSINESS_SEARCH_OWNERS = "ITRADE_BUSINESS_SEARCH_OWNERS";
/** Root extracts each original owner's r-alias predicate without changing its truth.
 * Required; there is deliberately no local visibility/authentication fallback. */
export interface BusinessSearchOwners {
  visibility(scope: BusinessScope, kind: BusinessSearchKind): Prisma.Sql;
}
