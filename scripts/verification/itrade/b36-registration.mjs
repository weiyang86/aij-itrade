const effects = { writes: [".artifacts/"], services: [], testDatabase: false, uniqueWriter: false };
const step = (id, command, verification) => ({ id, kind: "check", command, files: [], verification: [verification], effects });
const check = (...args) => [process.execPath, "scripts/verification/itrade/b36-checks.mjs", ...args];
const prerequisites = [step("pinned-environment", [process.execPath, "scripts/verification/itrade/baseline-check.mjs", "environment"], "Original pinned independent Node/pnpm environment")];
const candidate = (title, card, verification) => ({ title, prerequisites, steps: [
  step(card + "-target-contracts", check("targets", card), verification),
  step(card + "-real-application", check("evidence", card), "Current compiled original HTTP/UI success, permission denial and safe original-result reuse"),
] });
export const b36Registration = {
  "IT-058-A": candidate("IT-B36-A 渠道成果与预览界面优化", "marketing", "Interactive channel assets, result-first UI, authorized export and current source/lifecycle protection"),
  "IT-058-B": candidate("IT-B36-B PDF解析与识别恢复优化", "recognition", "Real CJK PDF extraction, truthful idle/admission/error states and same-request recovery"),
  "IT-058-M": { title: "IT-B36-M 成果与识别集成验收", prerequisites, steps: [
    step("shared-contracts", check("targets", "shared"), "Original compiler/budget/fixed-agent safe errors and download identity fences"),
    step("api-types", ["pnpm", "--filter", "@aij/api", "typecheck"], "Complete API and test types"),
    step("web-types", ["pnpm", "--filter", "@aij/web", "typecheck"], "Complete composed Web types"),
    step("changed-lint", check("lint"), "Exact batch TS/TSX/MJS and baseline whitespace"),
    step("final-evidence", check("evidence", "final"), "Real production build, original HTTP/UI, configuration and unchanged costs/history"),
  ] },
};
