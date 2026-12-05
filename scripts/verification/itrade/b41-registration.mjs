const effects = { writes: [".artifacts/"], services: [], testDatabase: false, uniqueWriter: false };
const step = (id, command, verification) => ({ id, kind: "check", command, files: [], verification: [verification], effects });
const check = mode => [process.execPath, "scripts/verification/itrade/b41-checks.mjs", mode];
export const b41Registration = {
  "IT-063": { title: "IT-B41 贸易分析PDF引文与终止状态修复",
    prerequisites: [step("pinned-environment", [process.execPath, "scripts/verification/itrade/baseline-check.mjs", "environment"], "Original isolated environment")],
    steps: [step("api-targets", check("api"), "Exact PDF quote mapping, immutable saved evidence, original analysis/report owners"),
      step("web-targets", check("web"), "Terminal errors stop progress; explicit paid retry and original same-request/confirmation guards"),
      step("api-types", ["pnpm", "--filter", "@aij/api", "typecheck"], "Complete API and test types"),
      step("web-types", ["pnpm", "--filter", "@aij/web", "typecheck"], "Composed Web types"),
      step("changed-lint", check("lint"), "Exact source lint and whitespace"),
      step("real-evidence", check("evidence"), "Preserved failure history and original source; one real successful analysis; actual desktop/mobile")],
  },
};
