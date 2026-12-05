const effects = { writes: [".artifacts/"], services: [], testDatabase: false, uniqueWriter: false };
const step = (id, command, verification) => ({ id, kind: "check", command, files: [], verification: [verification], effects });
const check = (...args) => [process.execPath, "scripts/verification/itrade/b37-checks.mjs", ...args];
const prerequisites = [step("pinned-environment", [process.execPath, "scripts/verification/itrade/baseline-check.mjs", "environment"], "Original independent pinned Node/pnpm environment")];
export const b37Registration = {
  "IT-059-A": { title: "IT-B37-A 营销任务纵向流程与按钮优化", prerequisites, steps: [
    step("marketing-targets", check("targets", "marketing"), "Original navigation, dirty state, saved source and explicit action regressions"),
    step("marketing-real-ui", check("evidence", "marketing"), "Real current vertical marketing workflow and responsive buttons"),
  ] },
  "IT-059-B": { title: "IT-B37-B 贸易资料导入百分比进度优化", prerequisites, steps: [
    step("upload-targets", check("targets", "upload"), "Truthful upload/confirmation/success/failure, unknown totals and late cancellation"),
    step("upload-real-ui", check("evidence", "upload"), "Real original upload and authorization, visible byte progress and pending association"),
  ] },
  "IT-059-M": { title: "IT-B37-M 操作流程与导入进度集成验收", prerequisites, steps: [
    step("web-types", ["pnpm", "--filter", "@aij/web", "typecheck"], "Complete composed Web types"),
    step("batch-lint", check("lint"), "Exact changed source and baseline whitespace"),
    step("final-evidence", check("evidence", "final"), "Real current Web build/HTTP/UI and zero additional paid calls"),
  ] },
};
