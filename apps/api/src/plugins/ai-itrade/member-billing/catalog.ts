export const billingTiers = ["free", "plus", "pro"] as const;
export type BillingTier = typeof billingTiers[number];
export const pointExchange = { cnyMinorPerPoint: 100, tokensPerPoint: 10_000 } as const;

export const billingOffers = {
  plus: { kind: "subscription", priceMinor: 9900, days: 30 },
  pro: { kind: "subscription", priceMinor: 29900, days: 30 },
  website: { kind: "application", priceMinor: 6900, days: 30, href: "/ai-itrade/website-builder" },
  knowledge: { kind: "application", priceMinor: 5900, days: 30, href: "/ai-itrade/rag" },
  reports: { kind: "application", priceMinor: 8900, days: 30, href: "/ai-itrade/analysis" },
  "points-100": { kind: "recharge", priceMinor: 100 * pointExchange.cnyMinorPerPoint, points: 100 },
  "points-300": { kind: "recharge", priceMinor: 300 * pointExchange.cnyMinorPerPoint, points: 300 },
  "points-1000": { kind: "recharge", priceMinor: 1_000 * pointExchange.cnyMinorPerPoint, points: 1_000 },
} as const;

export type BillingOffer = keyof typeof billingOffers;
export const billingApplications = ["website", "knowledge", "reports"] as const;
export type BillingApplication = typeof billingApplications[number];
export const includedApplications: Readonly<Record<BillingTier, readonly BillingApplication[]>> = {
  free: [], plus: [], pro: ["knowledge", "reports"],
};
export const billingSupportUrl = "https://www.cqfangzhen.cn/";

export type BillingAccount = { points: number; tier: BillingTier; tierUntil: string | null; applications: Partial<Record<BillingApplication, string>> };
export type BillingRequest = { id: string; offer: BillingOffer; priceMinor: number; creditPoints: number; durationDays: number;
  status: "pending" | "completed"; settlement: "offline" | "points" | null; createdAt: string; handledAt: string | null };
export type BillingState = { account: BillingAccount; requests: BillingRequest[] };
export type BillingAdminRequest = BillingRequest & { memberName: string };
