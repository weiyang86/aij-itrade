const effects = { writes: [".artifacts/"], services: [], testDatabase: false, uniqueWriter: false };
const step = (id, command, verification) => ({ id, kind: "check", command, files: [], verification: [verification], effects });
const command = (...argumentsList) => [process.execPath, "scripts/verification/itrade/b35-checks.mjs", ...argumentsList];
const prerequisites = [step("pinned-environment", [process.execPath, "scripts/verification/itrade/baseline-check.mjs", "environment"], "Original Node24 and independent pinned dependencies")];
const candidate = (title, card, verification) => ({ title, prerequisites, steps: [
  step(card + "-target-contracts", command("targets", card), verification),
  step(card + "-actual-application", command("evidence", card), "Current compiled source with actual authenticated HTTP and rendered customer pages"),
] });

export const b35Registration = {
  "IT-057-A": candidate("IT-B35-A 对话式营销与内容落地页预览", "marketing",
    "Conversation and saved output mode, copy/poster/safe landing preview, original request and source protection"),
  "IT-057-B": candidate("IT-B35-B 活动线索与任务交接", "activities",
    "Direct and historical publication, activity materialization, manual/public lead source, tenant and responsibility transfer"),
  "IT-057-C": candidate("IT-B35-C 文档识别分析与Word成果", "trade",
    "Actual upload and completed-stage progress, five document types, v1/v2 provenance, business/risk analysis, canonical Word representation"),
  "IT-057-M": { title: "IT-B35-M 客户流程集成与真实验收", prerequisites, steps: [
    step("shared-target-contracts", command("targets", "shared"), "Original authentication/permissions, typed routing, download session fence and locale navigation"),
    step("api-types", ["pnpm", "--filter", "@aij/api", "typecheck"], "Complete API and test types"),
    step("web-types", ["pnpm", "--filter", "@aij/web", "typecheck"], "Complete composed customer Web types"),
    step("target-lint", command("lint"), "Exact changed/new code, scripts, tests and whitespace"),
    step("final-evidence", command("evidence", "final"), "Final real build, HTTP/UI, Word pages and original model budget/history"),
  ] },
};
