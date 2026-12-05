const effects = { writes: [".artifacts/"], services: [], testDatabase: false, uniqueWriter: false };
const step = (id, command, verification) => ({ id, kind: "check", command, files: [], verification: [verification], effects });
export const b39Registration = {
  "IT-061": { title: "IT-B39 营销任务进度与下一步指引优化",
    prerequisites: [step("pinned-environment", [process.execPath, "scripts/verification/itrade/baseline-check.mjs", "environment"], "Original pinned isolated environment")],
    steps: [
      step("marketing-targets", [process.execPath, "scripts/verification/itrade/b39-checks.mjs", "targets"], "Truthful progress, precise next step, original controller and refusal guards"),
      step("web-types", ["pnpm", "--filter", "@aij/web", "typecheck"], "Composed Web types"),
      step("changed-lint", [process.execPath, "scripts/verification/itrade/b39-checks.mjs", "lint"], "Exact changed source and whitespace"),
      step("original-app-evidence", [process.execPath, "scripts/verification/itrade/b39-checks.mjs", "evidence"], "Current production Web, original saved records, desktop/mobile and zero paid calls"),
    ] },
};
