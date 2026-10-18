import { fileURLToPath } from "node:url";

export const repositoryRoot = fileURLToPath(new URL("../../", import.meta.url));
export const reporterPath = fileURLToPath(new URL("./reporter.mjs", import.meta.url));
export const artifactOnly = { writes: [".artifacts/"], services: [], testDatabase: false, uniqueWriter: false };

// This is a trusted code registry. CLI arguments cannot supply commands or another registry.
// Each future database-writing entry needs an actual test-database-target prerequisite;
// source probes need uniqueWriter=true and AIJ_VERIFY_WRITER=<task ID>.
export const taskRegistry = {
  "AF-002": {
    title: "真实任务校验入口与证据记录",
    prerequisites: [{
      id: "node-24-and-baseline",
      command: [process.execPath, "--eval", "const a=require('node:assert/strict');a.equal(process.versions.node.split('.')[0],'24');"],
      files: ["package.json", "docs/current/RELEASE_PROFILES.md", "docs/execution/AF-001.md"],
      verification: ["Node major=24；AF-001 的实际交付文件可读；接收依据仍为负责人指派"],
      effects: artifactOnly
    }],
    steps: [{
      id: "runner-tests",
      kind: "node-test",
      command: [process.execPath, "--test", "--test-reporter=" + reporterPath, "scripts/verification/runner.test.mjs"],
      testFiles: ["scripts/verification/runner.test.mjs"],
      files: ["scripts/verification/runner.mjs", "scripts/verification/registry.mjs", "scripts/verification/reporter.mjs"],
      verification: ["真实子进程退出码、前置拒绝、有效测试计数、参数数组、去敏证据与显式安全准备"],
      effects: artifactOnly
    }],
    prepareManual: {
      id: "review-instructions",
      safe: true,
      files: [],
      verification: ["仅写本机 Review 指引；无产品账号、源码修改、服务或数据库操作"],
      effects: artifactOnly,
      run: async ({ writeNote }) => {
        writeNote({
          task: "AF-002",
          account: "none: Auth/Seed 尚未迁入，本任务无产品账号",
          steps: ["审查 registry 的真实命令与 runner.test.mjs 的断言", "执行 pnpm run verify:task -- AF-002", "核对 report.json 与每条命令日志、退出码"]
        });
      }
    }
  }
};
