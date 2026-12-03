import { Prisma } from "@prisma/client";
export const NEWS_CLASSIFICATION_VERSION = "news-headline-terms/v1";
export const NEWS_CATEGORIES = [
  { id: "policy", label: "政策与规则", pattern: "tariff|customs|regulat|policy|agreement|negotiat|ministerial|licen[cs]|ldc|政策|关税|海关|规则|协定|许可" },
  { id: "industry", label: "行业与供应链", pattern: "agricultur|plastic|manufactur|supply.chain|logistic|shipping|industrial|standard|food.safety|纺织|农业|供应链|物流|工业|产品|产业" },
  { id: "market", label: "市场动态", pattern: null },
] as const;
/** A display classification from source title/summary terms, never an AI claim or policy conclusion. */
export function newsCategoryExpression() {
  return Prisma.sql`CASE WHEN (title || ' ' || summary) ~* ${NEWS_CATEGORIES[0].pattern} THEN 'policy'
    WHEN (title || ' ' || summary) ~* ${NEWS_CATEGORIES[1].pattern} THEN 'industry' ELSE 'market' END`;
}
