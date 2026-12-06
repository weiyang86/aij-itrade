const effects = { writes: [".artifacts/"], services: [], testDatabase: false, uniqueWriter: false };
const step = (id, command, description) => ({ id, kind: "check", command, files: [], verification: [description], effects });
const check = mode => [process.execPath, "scripts/verification/itrade/b44-checks.mjs", mode];
const prerequisites = [step("pinned-environment", [process.execPath, "scripts/verification/itrade/baseline-check.mjs", "environment"], "Original pinned isolated environment")];
export const b44Registration = {
  "IT-066-A": { title: "IT-B44 授权业务综合分析与决策报告", prerequisites, steps: [
    step("api-targets", check("api"), "Original fact, question and fixed model owners; old/new types and exact eight observations"),
    step("real-report", check("api-evidence"), "Actual saved report, precise manual leads, empty no inference, refusals and rendered Word")],
  },
  "IT-066-B": { title: "IT-B44 AI分析决策成果优先界面", prerequisites, steps: [
    step("web-targets", check("web"), "Saved snapshot, period/session/late-result/download fences and original operating compatibility"),
    step("real-ui", check("ui-evidence"), "Actual native generation and same-result responsive report preview/download")],
  },
  "IT-066-M": { title: "IT-B44 分析决策集成验收", prerequisites, steps: [
    step("api-types", ["pnpm", "--filter", "@aij/api", "typecheck"], "Complete API and tests types"),
    step("web-types", ["pnpm", "--filter", "@aij/web", "typecheck"], "Composed Web types"),
    step("changed-lint", check("lint"), "All exact batch source and tooling plus whitespace"),
    step("integration-evidence", check("integration-evidence"), "Original configuration, source rows, Run snapshots and accounting; one real inference")],
  },
};
