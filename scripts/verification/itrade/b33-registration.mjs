import { fileURLToPath } from "node:url";

const effects = { writes: [".artifacts/"], services: [], testDatabase: false, uniqueWriter: false };
const testFiles = [
  "apps/web/app/components/client-account-auth.test.mjs",
  "apps/web/app/ai-itrade/_components/login-form/login-form.test.mjs",
  "apps/web/app/ai-itrade/_components/email-login/email-login.test.mjs",
  "apps/web/app/ai-itrade/_components/account-entry/account-entry.test.mjs",
];
const sourceFiles = [
  "apps/web/app/components/client-workspaces.tsx",
  "apps/web/app/ai-itrade/_components/login-form/login-form.tsx",
];
export const b33Registration = {
  "IT-055-A": {
    title: "IT-B33-A 客户注册与账号流程界面统一",
    prerequisites: [{
      id: "pinned-environment", kind: "check",
      command: [process.execPath, "scripts/verification/itrade/baseline-check.mjs", "environment"],
      files: ["package.json", "pnpm-lock.yaml"], verification: ["Original Node24 and independent pinned pnpm dependencies"], effects,
    }],
    steps: [
      {
        id: "account-surfaces-and-login-regression", kind: "node-test", testFiles,
        command: [process.execPath, "--test", "--test-reporter=" + fileURLToPath(new URL("../reporter.mjs", import.meta.url)), ...testFiles],
        files: sourceFiles, verification: ["Actual account page SSR, shared Brain layout, return navigation, original identity fields and fail-closed recovery; original login and account-entry regressions"], effects,
      },
      {
        id: "web-types", kind: "check", command: ["pnpm", "--filter", "@aij/web", "typecheck"],
        files: ["apps/web/tsconfig.json"], verification: ["Complete composed Web types"], effects,
      },
      {
        id: "target-lint", kind: "check",
        command: ["pnpm", "exec", "eslint", "--max-warnings=0", ...sourceFiles, testFiles[0], "scripts/verification/itrade/b33-registration.mjs", "scripts/verification/itrade/registration.mjs"],
        files: sourceFiles, verification: ["Exact changed Web, test and registration JavaScript/TypeScript"], effects,
      },
    ],
  },
};
