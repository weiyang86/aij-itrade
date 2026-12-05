const effects = { writes: [".artifacts/"], services: [], testDatabase: false, uniqueWriter: false };
const step = (id, command, verification) => ({ id, kind: "check", command, files: [], verification: [verification], effects });
const check = mode => [process.execPath, "scripts/verification/itrade/b42-checks.mjs", mode];
const prerequisites = [step("pinned-environment", [process.execPath, "scripts/verification/itrade/baseline-check.mjs", "environment"], "Original isolated environment")];
export const b42Registration = {
  "IT-064-A": { title: "IT-B42 贸易文档分析报告衔接与操作简化", prerequisites,
    steps: [step("trade-api", check("trade-api"), "Original analysis/report owner and exact source validation"),
      step("trade-web", check("trade-web"), "Equivalent JSON keys, bounded analysis history, unchanged source fences and simpler flow"),
      step("real-trade-evidence", check("trade-evidence"), "Actual existing result saves report and Word, original source/review/budget preserved, actual desktop/mobile")],
  },
  "IT-064-B": { title: "IT-B42 授权知识库连续对话", prerequisites,
    steps: [step("knowledge-api", check("knowledge-api"), "Authorized grounding, multi-turn scope, citations and old general compatibility"),
      step("knowledge-web", check("knowledge-web"), "Continuous chat, explicit submission, identity fence and late-result rejection"),
      step("real-knowledge-evidence", check("knowledge-evidence"), "Original model owner with two bounded real questions and actual responsive UI")],
  },
  "IT-064-M": { title: "IT-B42 文档与知识对话集成验收", prerequisites,
    steps: [step("api-types", ["pnpm", "--filter", "@aij/api", "typecheck"], "Complete API and test types"),
      step("web-types", ["pnpm", "--filter", "@aij/web", "typecheck"], "Composed Web types"),
      step("changed-lint", check("lint"), "All exact batch scripts and source lint, whitespace"),
      step("integration-evidence", check("integration-evidence"), "Sealed build inputs, both real flows, preserved original owner/accounting and hidden duplicate navigation")],
  },
};
