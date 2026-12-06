const effects = { writes: [".artifacts/"], services: [], testDatabase: false, uniqueWriter: false };
const step = (id, command, description) => ({ id, kind: "check", command, files: [], verification: [description], effects });
const check = mode => [process.execPath, "scripts/verification/itrade/b45-checks.mjs", mode];
const prerequisites = [step("pinned-environment", [process.execPath, "scripts/verification/itrade/baseline-check.mjs", "environment"], "Original independent pinned environment")];
export const b45Registration = {
  "IT-067-A": { title: "IT-B45 三行业新版样例资料", prerequisites, steps: [step("industry-and-corrections", check("a"), "Original import/version/permission owners, nine samples, five languages and draft-only loading")] },
  "IT-067-B": { title: "IT-B45 经营分析与知识页面五语", prerequisites, steps: [step("business-page-locales", check("b"), "All owned page targets, fixed titles, exact facts and original business content")] },
  "IT-067-C": { title: "IT-B45 营销贸易流程五语", prerequisites, steps: [step("marketing-trade-locales", check("c"), "Original workflow/outputs/permissions and five-language UI, unchanged business bodies")] },
  "IT-067-M": { title: "IT-B45 行业样例与五语集成验收", prerequisites, steps: [
    step("shared-host-boundaries", check("shared"), "Original Shell provider, preferences, citations and campaign source selection"),
    step("api-types", ["pnpm", "--filter", "@aij/api", "typecheck"], "Applicable complete API types"),
    step("web-types", ["pnpm", "--filter", "@aij/web", "typecheck"], "Final composed Web types"),
    step("changed-lint", check("lint"), "Exact batch product/tooling lint and whitespace"),
    step("actual-evidence", check("evidence"), "Actual nine original HTTP imports, five-language application, preservation and responsive screenshots"),
  ] },
};
