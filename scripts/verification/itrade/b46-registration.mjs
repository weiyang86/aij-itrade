const effects = { writes: [".artifacts/"], services: [], testDatabase: false, uniqueWriter: false };
const step = (id, mode, description) => ({ id, kind: "check", command: [process.execPath, "scripts/verification/itrade/b46-checks.mjs", mode], files: [], verification: [description], effects });
export const b46Registration = {
  "IT-068": { title: "IT-B46 AI分析决策视觉与阅读体验优化", prerequisites: [
    { id: "pinned-environment", kind: "check", command: [process.execPath, "scripts/verification/itrade/baseline-check.mjs", "environment"], files: [], verification: ["Original pinned environment"], effects },
  ], steps: [step("scoped-css-and-original-markup", "source", "Three original stylesheet modules only; original SSR and Shell targets"),
    step("tooling-lint", "lint", "Exact new tooling lint and whitespace"),
    step("real-responsive-reading", "evidence", "Production CSS, original saved report and responsive reading/contrast; zero model calls")],
  },
};
