const effects = { writes: [".artifacts/"], services: [], testDatabase: false, uniqueWriter: false };
const step = (id, command, verification) => ({ id, kind: "check", command, files: [], verification: [verification], effects });
const check = mode => [process.execPath, "scripts/verification/itrade/b40-checks.mjs", mode];
export const b40Registration = {
  "IT-062": { title: "IT-B40 营销方案排队状态与原请求恢复修复",
    prerequisites: [step("pinned-environment", [process.execPath, "scripts/verification/itrade/baseline-check.mjs", "environment"], "Original isolated environment")],
    steps: [step("api-targets", check("api"), "Original same-key recovery and safe typed admission errors"),
      step("web-targets", check("web"), "No unbound queue animation or automatic resubmission; explicit recovery"),
      step("api-types", ["pnpm", "--filter", "@aij/api", "typecheck"], "Complete API and test types"),
      step("web-types", ["pnpm", "--filter", "@aij/web", "typecheck"], "Composed Web types"),
      step("changed-lint", check("lint"), "Exact source lint and whitespace"),
      step("original-request-evidence", check("evidence"), "Original request succeeded, prior reservations retained, compiled original application screens")],
  },
};
