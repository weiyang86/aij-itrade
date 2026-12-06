const effects = { writes: [".artifacts/"], services: [], testDatabase: false, uniqueWriter: false };
const step = (id, command, verification) => ({ id, kind: "check", command, files: [], verification: [verification], effects });
const check = mode => [process.execPath, "scripts/verification/itrade/b43-checks.mjs", mode];
const prerequisites = [step("pinned-environment", [process.execPath, "scripts/verification/itrade/baseline-check.mjs", "environment"], "Original isolated environment")];
export const b43Registration = {
  "IT-065-A": { title: "IT-B43 营销方案内容等价复用", prerequisites,
    steps: [step("api-contracts", check("api"), "Original task, source, Run, CAS and generation binding compatibility"),
      step("real-http", check("http-evidence"), "Original plan12 remains unchanged and serves current14; original identity/stale refusal")],
  },
  "IT-065-B": { title: "IT-B43 营销任务连续操作与明确指引", prerequisites,
    steps: [step("web-contracts", check("web"), "No-op save, original source fences and clear next action"),
      step("real-ui", check("ui-evidence"), "Native original page navigation, zero task PATCH, actual responsive result")],
  },
  "IT-065-M": { title: "IT-B43 营销版本衔接集成验收", prerequisites,
    steps: [step("api-types", ["pnpm", "--filter", "@aij/api", "typecheck"], "Complete API types"),
      step("web-types", ["pnpm", "--filter", "@aij/web", "typecheck"], "Composed Web types"),
      step("changed-lint", check("lint"), "Exact batch scripts and source lint and whitespace"),
      step("real-result", check("integration-evidence"), "Sealed original build, preserved sources/accounting, at most one real copy and no plan inference")],
  },
};
