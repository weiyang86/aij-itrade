const effects = { writes: [".artifacts/"], services: [], testDatabase: false, uniqueWriter: false };
const step = (id, command, verification) => ({ id, kind: "check", command, files: [], verification: [verification], effects });
const check = (...args) => [process.execPath, "scripts/verification/itrade/b38-checks.mjs", ...args];
const prerequisites = [step("pinned-environment", [process.execPath, "scripts/verification/itrade/baseline-check.mjs", "environment"], "Original isolated pinned Node/pnpm environment")];
const candidate = (title, card, verification) => ({ title, prerequisites, steps: [
  step(card + "-targets", check("targets", card), verification),
  step(card + "-real-application", check("evidence", card), "Current compiled original application, authorized real records and refusal paths"),
] });
export const b38Registration = {
  "IT-060-A": candidate("IT-B38-A 营销方案分步Tab与生成指引优化", "marketing", "Retained Tab state and explicit actions; actionable generation prerequisites"),
  "IT-060-B": candidate("IT-B38-B 贸易文件简介与识别梗概优化", "recognition", "Truthful metadata, complete saved AI summary, old-source and pre-AI distinctions"),
  "IT-060-C": candidate("IT-B38-C 系统记录优先检索与知识问答优化", "system", "Original record scope, recent personal files, honest coverage and model separation"),
  "IT-060-M": { title: "IT-B38-M 预算生效与系统问答集成验收", prerequisites, steps: [
    step("shared-targets", check("targets", "shared"), "Original ledger preservation, finite caps, safe typed refusals and same-request recovery"),
    step("api-types", ["pnpm", "--filter", "@aij/api", "typecheck"], "Complete API and test types"),
    step("web-types", ["pnpm", "--filter", "@aij/web", "typecheck"], "Complete composed Web types"),
    step("changed-lint", check("lint"), "Exact batch source and whitespace"),
    step("final-evidence", check("evidence", "final"), "Current production build, real HTTP/UI and original budget/history preservation"),
  ] },
};
