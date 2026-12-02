export * from "./types";
export const GOVERNANCE_BASE = "/client/plugins/ai-itrade/lakehouse-governance";
export const GOVERNANCE_ENDPOINTS = {
  view: "GET ?enterpriseId&page=1&pageSize=20",
  check: "POST /checks {enterpriseId,expectedRevision,requestKey}",
  repair: "POST /repairs/:ruleId {enterpriseId,expectedRevision,requestKey}",
  export: "GET /export?enterpriseId",
} as const;
// ruleId is source | country | event, matching prototype IDs; rule.code is DQ-001..003.
// Host response envelope is unchanged. Export returns CSV in JSON, not a binary body.
// Mutation responses use history page 1 / 20. An old replay returns CURRENT view plus ORIGINAL run.
