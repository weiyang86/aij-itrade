import { fileURLToPath } from "node:url";

export const repositoryRoot = fileURLToPath(new URL("../../", import.meta.url));
export const reporterPath = fileURLToPath(new URL("./reporter.mjs", import.meta.url));
export const artifactOnly = { writes: [".artifacts/"], services: [], testDatabase: false, uniqueWriter: false };

// This is a trusted code registry. CLI arguments cannot supply commands or another registry.
// Each future database-writing entry needs an actual test-database-target prerequisite;
// source probes need uniqueWriter=true and AIJ_VERIFY_WRITER=<task ID>.
export const taskRegistry = {
  "AF-004": {
    title: "数据库目标保护与安全检查命令",
    prerequisites: [{
      id: "node-24-and-isolated-fixture-destination",
      command: [process.execPath, "--eval", "const a=require('node:assert/strict');const c=require('node:child_process');a.equal(process.versions.node.split('.')[0],'24');c.execFileSync('git',['--no-optional-locks','check-ignore','--quiet','.artifacts/af-004/fixture.env']);"],
      files: ["package.json", "docs/execution/AF-003.md", "scripts/runtime-environment.cjs", ".gitignore"],
      verification: ["Node24、AF-003实际配置实现；合成环境文件目标已被Git忽略，不读取原库环境"],
      effects: artifactOnly
    }],
    steps: [{
      id: "database-configuration-and-runtime-regression", kind: "node-test",
      command: [process.execPath, "--test", "--test-reporter=" + reporterPath, "scripts/test/database-target.test.mjs", "scripts/test/runtime-environment.test.mjs", "scripts/test/project-configuration.test.mjs"],
      testFiles: ["scripts/test/database-target.test.mjs", "scripts/test/runtime-environment.test.mjs", "scripts/test/project-configuration.test.mjs"],
      files: ["scripts/db-check.mjs", "scripts/runtime-environment.cjs", "scripts/runtime-environment.d.cts", ".env.example"],
      verification: ["dev/test精确白名单、无fallback；真实CLI/忽略环境文件读回与退出码；原端口/外部主机/错库/空值/模板/URL覆盖参数拒绝；网络调用探针为0与密码不入输出；3655/3656及生成项目配置回归"],
      effects: artifactOnly
    }]
  },
  "AF-003": {
    title: "参数化项目命名空间与隔离配置",
    prerequisites: [{
      id: "node-24-and-owned-ports",
      command: [process.execPath, "--input-type=module", "--eval", "import a from 'node:assert/strict';import {assertPortAvailable} from './scripts/port-availability.mjs';a.equal(process.versions.node.split('.')[0],'24');for(const p of [3655,3656,4656,4756])await assertPortAvailable(p);"],
      files: ["package.json", "apps/api/package.json", "apps/web/package.json", "scripts/verification/runner.mjs", "docs/execution/AF-002.md", "scripts/port-availability.mjs"],
      verification: ["Node24、AF-002真实文件；3655/3656/4656/4756空闲，拒绝替换既有监听"],
      effects: { ...artifactOnly, services: ["temporary loopback availability probes:3655,3656,4656,4756"] }
    }],
    steps: [{
      id: "configuration-tests", kind: "node-test",
      command: [process.execPath, "--test", "--test-reporter=" + reporterPath, "scripts/test/runtime-environment.test.mjs", "scripts/test/project-configuration.test.mjs"],
      testFiles: ["scripts/test/runtime-environment.test.mjs", "scripts/test/project-configuration.test.mjs"],
      files: ["scripts/runtime-environment.cjs", "scripts/runtime-environment.d.cts", ".env.example"],
      verification: ["两项目身份/存储文件隔离、默认宿主回归、非法URL/端口/重复命名空间/模板和跨环境密钥拒绝、未启用插件无凭据要求"],
      effects: artifactOnly
    }, {
      id: "api-build", kind: "check", command: ["pnpm", "--filter", "@aij/api", "build"],
      files: ["apps/api/package.json", "apps/api/src/health.controller.ts"],
      verification: ["实际Nest构建，消费唯一运行配置与health公开身份"],
      effects: { ...artifactOnly, writes: ["apps/api/dist/"] }
    }, {
      id: "web-build", kind: "check", command: ["pnpm", "--filter", "@aij/web", "build"],
      files: ["apps/web/package.json", "apps/web/next.config.mjs", "apps/web/app/page.tsx"],
      verification: ["实际Next webpack构建，API地址与预期service来自项目配置"],
      effects: { ...artifactOnly, writes: ["apps/web/.next/"] }
    }, {
      id: "host-and-project-http", kind: "node-test",
      command: [process.execPath, "--test", "--test-reporter=" + reporterPath, "scripts/verification/host-runtime.test.mjs"],
      testFiles: ["scripts/verification/host-runtime.test.mjs"],
      files: ["scripts/run-app.mjs", "apps/api/src/main.ts", "apps/web/next.config.mjs"],
      verification: ["真实3655/3656宿主Web/API与CORS；alpha:4656/beta:4756两个API；核对PID/PPID/CWD/命令后仅停止自有进程，端口释放"],
      effects: { ...artifactOnly, services: ["host API:127.0.0.1:3656", "host Web:127.0.0.1:3655", "alpha API:127.0.0.1:4656", "beta API:127.0.0.1:4756"] }
    }]
  },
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
