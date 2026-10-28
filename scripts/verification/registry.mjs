import { fileURLToPath } from "node:url";

export const repositoryRoot = fileURLToPath(new URL("../../", import.meta.url));
export const reporterPath = fileURLToPath(new URL("./reporter.mjs", import.meta.url));
export const artifactOnly = { writes: [".artifacts/"], services: [], testDatabase: false, uniqueWriter: false };
const databaseEffects = {
  writes: [".artifacts/", ".local-data/postgres/"],
  services: ["owned PostgreSQL:aij-foundation-dev:127.0.0.1:55432", "owned PostgreSQL:aij-foundation-test:127.0.0.1:55433"],
  testDatabase: true, uniqueWriter: false
};

// This is a trusted code registry. CLI arguments cannot supply commands or another registry.
// Each future database-writing entry needs an actual test-database-target prerequisite;
// source probes need uniqueWriter=true and AIJ_VERIFY_WRITER=<task ID>.
export const taskRegistry = {
  "AF-013": {
    title: "管理员登录与隔离JWT认证",
    prerequisites: [{
      id: "node-prisma-and-port",
      command: [process.execPath, "--input-type=module", "--eval", "import a from 'node:assert/strict';import {execFileSync} from 'node:child_process';import {schemaInvocation} from './scripts/prisma-schema.mjs';import {assertPortAvailable} from './scripts/port-availability.mjs';a.equal(process.versions.node.split('.')[0],'24');schemaInvocation(['validate']);for(const p of ['.local-data/seed/test/probe','.local-data/auth/test/probe'])execFileSync('git',['--no-optional-locks','check-ignore','--quiet',p]);await assertPortAvailable(3656);"],
      files: ["apps/api/package.json", "pnpm-lock.yaml", "apps/api/prisma/schema.prisma", "apps/api/prisma/migrations/20261019000000_initial/migration.sql", "docs/execution/AF-012.md"],
      verification: ["Node24/Prisma6.19、已接收Seed/initial真实存在；3656空闲，初始凭据及JWT本机文件Git忽略，不替换已有监听"],
      effects: { ...artifactOnly, services: ["temporary loopback availability probe:3656"] }
    }, {
      id: "test-database-target", command: [process.execPath, "--input-type=module", "--eval", "import {preflight} from './scripts/database/managed.mjs';console.log(JSON.stringify(await preflight(['test'])));"],
      files: ["scripts/database/managed.mjs", "scripts/database/connection.mjs", "scripts/database/migration.mjs", "ops/compose.test.yml"],
      verification: ["真实本库test实例/凭据/卷/目标；仅新AF-013合成验收库，原dev/test不deploy或seed，不启停PostgreSQL"],
      effects: { ...artifactOnly, writes: [".artifacts/", ".local-data/postgres/"] }
    }],
    steps: [{
      id: "prisma-validate", kind: "check", command: ["pnpm", "--filter", "@aij/api", "prisma:validate"], files: ["scripts/prisma-schema.mjs", "apps/api/prisma/schema.prisma"], verification: ["实际validate，目标Schema/initial保持"], effects: artifactOnly
    }, {
      id: "prisma-generate", kind: "check", command: ["pnpm", "--filter", "@aij/api", "prisma:generate"], files: ["scripts/prisma-schema.mjs", "apps/api/prisma/schema.prisma"], verification: ["实际生成本库6.19唯一客户端"], effects: { ...artifactOnly, writes: [".artifacts/", "node_modules/.prisma/", "node_modules/@prisma/client/"] }
    }, {
      id: "target-runtime-seed-regression", kind: "node-test",
      command: [process.execPath, "--test", "--test-reporter=" + reporterPath, "scripts/test/runtime-environment.test.mjs", "scripts/test/project-configuration.test.mjs", "scripts/test/database-target.test.mjs", "scripts/verification/migration-cli.test.mjs", "scripts/verification/seed-cli.test.mjs"],
      testFiles: ["scripts/test/runtime-environment.test.mjs", "scripts/test/project-configuration.test.mjs", "scripts/test/database-target.test.mjs", "scripts/verification/migration-cli.test.mjs", "scripts/verification/seed-cli.test.mjs"],
      files: ["scripts/runtime-environment.cjs", "scripts/database/migration.mjs", "scripts/database/seed.mjs"], verification: ["104项：3655/3656宿主、项目隔离、DB目标/迁移/Seed CLI；只允许显式登记验收任务，未登记目标拒绝"], effects: artifactOnly
    }, {
      id: "runner-and-auth-configuration", kind: "node-test",
      command: [process.execPath, "--test", "--test-reporter=" + reporterPath, "scripts/verification/runner.test.mjs", "scripts/verification/auth-configuration.test.mjs"],
      testFiles: ["scripts/verification/runner.test.mjs", "scripts/verification/auth-configuration.test.mjs"],
      files: ["scripts/verification/runner.mjs", "scripts/runtime-environment.cjs"], verification: ["执行器退出码/零用例/准备范围回归；AF-013显式seed/auth凭据目录；auth依赖真实DB，无JWT默认/模板/跨环境，未启用客户凭据不强索取"], effects: artifactOnly
    }, {
      id: "api-build", kind: "check", command: ["pnpm", "--filter", "@aij/api", "build"],
      files: ["apps/api/src/auth/auth.module.ts", "apps/api/src/auth/auth.service.ts", "apps/api/src/common/guards/jwt-auth.guard.ts", "apps/api/src/bootstrap.ts"],
      verification: ["真实Nest构建；Controller/Service/DTO/Guard和唯一Prisma组合，无镜像实现"], effects: { ...artifactOnly, writes: [".artifacts/", "apps/api/dist/"] }
    }, {
      id: "disabled-host-assembly", kind: "check", command: ["pnpm", "--filter", "@aij/api", "test"], files: ["apps/api/test/assembly.test.ts"],
      verification: ["2项现有真实HTTP/插件白名单回归；默认Auth disabled的404仅描述该配置，CORS不作为管理员认证"], effects: { ...artifactOnly, services: ["owned ephemeral loopback API:port0"] }
    }, ...["auth-http", "auth-manual"].map(name => ({
      id: name, kind: "node-test", command: [process.execPath, "--test", "--test-reporter=" + reporterPath, "scripts/verification/" + name + ".test.mjs"], testFiles: ["scripts/verification/" + name + ".test.mjs"],
      files: ["scripts/verification/auth-support.mjs", "scripts/verification/auth-manual.mjs", "scripts/verification/readiness-support.mjs", "scripts/verification/readiness-manual.mjs", "apps/api/src/auth/auth.service.ts", "apps/api/src/common/guards/jwt-auth.guard.ts"],
      verification: [name === "auth-http" ? "13项含父用例：真实新库/Seed/bcrypt登录与me；DTO/坏密码/篡改及跨产品环境JWT401；停用/软删即时拒绝、DB当前身份不信任JWT角色；Seed保留；真实断库503/live200/恢复、缺迁移拒绝；关联审计去敏，关闭零池" : "4项含父用例：真实main与合成账号登录/me；准备幂等/密码及JWT文件不覆盖；核对PID/PPID/CWD/命令/birth后SIGTERM，真实零池"],
      effects: { writes: [".artifacts/", ".local-data/postgres/", ".local-data/seed/", ".local-data/auth/"], services: ["owned AF-013 API:127.0.0.1:3656", "owned AF-013 logical test databases on 127.0.0.1:55433"], testDatabase: true, uniqueWriter: false }
    }))],
    prepareManual: {
      id: "prepare-administrator-observation", kind: "check", safe: true, scope: "owned-local-database", command: [process.execPath, "scripts/verification/auth-manual.mjs", "prepare"],
      files: ["scripts/verification/auth-manual.mjs", "scripts/verification/auth-support.mjs", "scripts/database/seed.mjs", "apps/api/dist/main.js", "apps/api/dist/auth/auth.service.js"],
      verification: ["仅AF-013自有合成库/账号/API3656；输出URL/用户名/忽略初始密码文件及核验后停止命令，已有账号/凭据不重置；PREPARED不替人工验收，Trea不运行准备"],
      effects: { writes: [".artifacts/", ".local-data/postgres/", ".local-data/seed/", ".local-data/auth/"], services: ["owned AF-013 API:127.0.0.1:3656", "owned AF-013 logical test databases on 127.0.0.1:55433"], testDatabase: true, uniqueWriter: false }
    }
  },
  "AF-012": {
    title: "受保护幂等最小Seed与初始管理员凭据",
    prerequisites: [{
      id: "node-prisma-and-ignored-credentials",
      command: [process.execPath, "--input-type=module", "--eval", "import a from 'node:assert/strict';import {execFileSync} from 'node:child_process';import {schemaInvocation} from './scripts/prisma-schema.mjs';a.equal(process.versions.node.split('.')[0],'24');schemaInvocation(['validate']);execFileSync('git',['--no-optional-locks','check-ignore','--quiet','.local-data/seed/test/probe']);"],
      files: ["package.json", "apps/api/package.json", "pnpm-lock.yaml", "apps/api/src/prisma/prisma.service.ts", "apps/api/prisma/migrations/20261019000000_initial/migration.sql", "docs/execution/AF-011.md"],
      verification: ["Node24/Prisma6.19、AF-011唯一服务及本库initial真实存在；初始凭据目标Git忽略，不读取源环境"], effects: artifactOnly
    }, {
      id: "test-database-target",
      command: [process.execPath, "--input-type=module", "--eval", "import {preflight} from './scripts/database/managed.mjs';console.log(JSON.stringify(await preflight(['test'])));"],
      files: ["scripts/runtime-environment.cjs", "scripts/database/managed.mjs", "scripts/database/migration.mjs", "scripts/database/connection.mjs", "ops/compose.test.yml"],
      verification: ["仅本库已运行test实例/卷/凭据/真实目标；后续只写新AF-012验收库，不deploy或seed原dev/test，不启停服务"],
      effects: { ...artifactOnly, writes: [".artifacts/", ".local-data/postgres/"] }
    }],
    steps: [{
      id: "prisma-validate", kind: "check", command: ["pnpm", "--filter", "@aij/api", "prisma:validate"],
      files: ["scripts/prisma-schema.mjs", "apps/api/prisma/schema.prisma"], verification: ["实际validate；Schema与initial保持"], effects: artifactOnly
    }, {
      id: "prisma-generate", kind: "check", command: ["pnpm", "--filter", "@aij/api", "prisma:generate"],
      files: ["scripts/prisma-schema.mjs", "apps/api/prisma/schema.prisma"], verification: ["实际生成本库6.19客户端，类型/迁移工具使用同一Schema"],
      effects: { ...artifactOnly, writes: [".artifacts/", "node_modules/.prisma/", "node_modules/@prisma/client/"] }
    }, {
      id: "target-runtime-migration-regression", kind: "node-test",
      command: [process.execPath, "--test", "--test-reporter=" + reporterPath, "scripts/test/runtime-environment.test.mjs", "scripts/test/project-configuration.test.mjs", "scripts/test/database-target.test.mjs", "scripts/verification/migration-cli.test.mjs"],
      testFiles: ["scripts/test/runtime-environment.test.mjs", "scripts/test/project-configuration.test.mjs", "scripts/test/database-target.test.mjs", "scripts/verification/migration-cli.test.mjs"],
      files: ["scripts/runtime-environment.cjs", "scripts/database/migration.mjs"], verification: ["91项配置/宿主3655/3656/项目隔离/DB目标/迁移CLI回归，AF-012仅扩展已记录验收任务，不开放未知编号"], effects: artifactOnly
    }, {
      id: "seed-cli-and-rejection", kind: "node-test",
      command: [process.execPath, "--test", "--test-reporter=" + reporterPath, "scripts/verification/seed-cli.test.mjs"],
      testFiles: ["scripts/verification/seed-cli.test.mjs"], files: ["scripts/db-seed.mjs", "scripts/database/seed.mjs", ".env.example"],
      verification: ["13项实际CLI/参数/初始凭据/字节长度/模板拒绝，pg.connect探针确认旧库/错环境/错项目/空值在连接前拒绝；无默认密码或hash输出"], effects: artifactOnly
    }, {
      id: "api-build", kind: "check", command: ["pnpm", "--filter", "@aij/api", "build"],
      files: ["apps/api/package.json", "pnpm-lock.yaml", "apps/api/src/prisma/prisma.service.ts"], verification: ["bcryptjs固定来源3.0.3后真实Nest构建；唯一Prisma服务保持，无包/应用镜像实现"],
      effects: { ...artifactOnly, writes: [".artifacts/", "apps/api/dist/"] }
    }, {
      id: "real-seed-persistence", kind: "node-test",
      command: [process.execPath, "--test", "--test-reporter=" + reporterPath, "scripts/verification/seed.test.mjs"], testFiles: ["scripts/verification/seed.test.mjs"],
      files: ["scripts/database/seed.mjs", "scripts/db-seed.mjs", "scripts/database/migration.mjs", "apps/api/prisma/schema.prisma"],
      verification: ["10项含父用例：真实新空库/迁移status/缺凭据和模板拒绝；生成与专用变量两路径+bcrypt12验证；两次全表/ID/时间/hash/文件稳定；改密/停用/角色及撤销授权不覆盖；命名冲突事务回滚、凭据归属篡改拒绝；无菜单/业务数据、原库表哨兵/凭据/源码保持、零遗留池"],
      effects: { writes: [".artifacts/", ".local-data/postgres/", ".local-data/seed/"], services: [], testDatabase: true, uniqueWriter: false }
    }]
  },
  "AF-011": {
    title: "唯一Prisma服务与真实数据库readiness",
    prerequisites: [{
      id: "node-24-prisma-and-port",
      command: [process.execPath,"--input-type=module","--eval","import a from 'node:assert/strict';import {schemaInvocation} from './scripts/prisma-schema.mjs';import {assertPortAvailable} from './scripts/port-availability.mjs';a.equal(process.versions.node.split('.')[0],'24');schemaInvocation(['validate']);await assertPortAvailable(3656);"],
      files: ["apps/api/package.json","apps/api/prisma/schema.prisma","apps/api/prisma/migrations/20261019000000_initial/migration.sql","docs/execution/AF-010.md"],
      verification: ["Node24/Prisma6.19、AF-010实际迁移/Schema；3656可用，不替换已有监听"], effects: {...artifactOnly,services:["temporary loopback availability probe:3656"]}
    }, {
      id: "test-database-target",
      command: [process.execPath,"--input-type=module","--eval","import {preflight} from './scripts/database/managed.mjs';console.log(JSON.stringify(await preflight(['test'])));"],
      files: ["scripts/runtime-environment.cjs","scripts/database/connection.mjs","scripts/database/managed.mjs","scripts/database/migration.mjs","ops/compose.test.yml"],
      verification: ["只核对本库test实例/凭据/卷和目标，不切换dev；AF-011新验收库独立归属，断库不停止共享实例"],effects:{...artifactOnly,writes:[".artifacts/",".local-data/postgres/"]}
    }],
    steps: [{
      id: "prisma-validate",kind:"check",command:["pnpm","--filter","@aij/api","prisma:validate"],files:["scripts/prisma-schema.mjs","apps/api/prisma/schema.prisma"],verification:["实际validate，目标Schema不变"],effects:artifactOnly
    }, {
      id: "prisma-generate",kind:"check",command:["pnpm","--filter","@aij/api","prisma:generate"],files:["scripts/prisma-schema.mjs","apps/api/prisma/schema.prisma"],verification:["实际生成本库6.19客户端"],effects:{...artifactOnly,writes:[".artifacts/","node_modules/.prisma/","node_modules/@prisma/client/"]}
    }, {
      id: "runtime-target-migration-regression",kind:"node-test",
      command:[process.execPath,"--test","--test-reporter="+reporterPath,"scripts/test/runtime-environment.test.mjs","scripts/test/project-configuration.test.mjs","scripts/test/database-target.test.mjs","scripts/verification/migration-cli.test.mjs"],
      testFiles:["scripts/test/runtime-environment.test.mjs","scripts/test/project-configuration.test.mjs","scripts/test/database-target.test.mjs","scripts/verification/migration-cli.test.mjs"],files:["scripts/runtime-environment.cjs","scripts/run-app.mjs","scripts/db-check.mjs","scripts/db-migrate.mjs"],verification:["原81配置/隔离/目标及10迁移CLI真实断言回归；共享策略重定位后无跨环境fallback或旧库连接；Auth/storage仍未启用"],effects:artifactOnly
    }, {
      id:"api-build",kind:"check",command:["pnpm","--filter","@aij/api","build"],files:["apps/api/src/prisma/prisma.service.ts","apps/api/src/prisma/prisma.module.ts","apps/api/src/ready.controller.ts","apps/api/src/app.module.ts"],verification:["真实Nest构建，唯一Prisma模块导出/宿主消费，关闭hook复用现有bootstrap"],effects:{...artifactOnly,writes:[".artifacts/","apps/api/dist/"]}
    }, ...["readiness","readiness-manual"].map((name)=>({
      id:name+"-http",kind:"node-test",command:[process.execPath,"--test","--test-reporter="+reporterPath,"scripts/verification/"+name+".test.mjs"],testFiles:["scripts/verification/"+name+".test.mjs"],
      files:["scripts/verification/readiness-support.mjs","scripts/verification/readiness-manual.mjs","apps/api/src/bootstrap.ts","apps/api/src/prisma/prisma.service.ts"],verification:[name==="readiness"?"真实HTTP/DB：缺迁移503→应用迁移200、真实role身份错误503、关闭自身pool并禁用仅AF-011逻辑库连接ready503/live200、恢复200、app.close零pool、错密码去敏503、disabled503；不改源码":"实际main/准备幂等/角色与忽略密码文件路径、健康/就绪200；PID/PPID/CWD/命令/birth核验后SIGTERM，关闭hooks和pg_stat_activity零残留；顺序占用3656"],
      effects:{...artifactOnly,writes:[".artifacts/",".local-data/postgres/"],services:["owned AF-011 API:127.0.0.1:3656","owned AF-011 logical test databases on 127.0.0.1:55433"],testDatabase:true}
    }))],
    prepareManual:{
      id:"prepare-readiness-observation",kind:"check",safe:true,scope:"owned-local-database",command:[process.execPath,"scripts/verification/readiness-manual.mjs","prepare"],
      files:["scripts/verification/readiness-manual.mjs","scripts/verification/readiness-support.mjs","apps/api/dist/main.js","apps/api/dist/prisma/prisma.service.js"],verification:["仅AF-011自有合成验收库与API3656；重复准备不重置角色/密码/数据，输出实际URL、DB角色、忽略密码文件与核验后停止命令；PREPARED不替人工验收"],
      effects:{...artifactOnly,writes:[".artifacts/",".local-data/postgres/"],services:["owned AF-011 API:127.0.0.1:3656","owned AF-011 logical test databases on 127.0.0.1:55433"],testDatabase:true}
    }
  },
  "AF-010": {
    title: "独立Initial Migration及真实空库验收",
    prerequisites: [{
      id: "node-24-and-prisma-6",
      command: [process.execPath, "--input-type=module", "--eval", "import a from 'node:assert/strict';import {schemaInvocation} from './scripts/prisma-schema.mjs';a.equal(process.versions.node.split('.')[0],'24');schemaInvocation(['validate']);"],
      files: ["package.json", "pnpm-lock.yaml", "apps/api/package.json", "apps/api/prisma/schema.prisma", "apps/api/prisma.config.mjs", "docs/execution/AF-009.md", "apps/api/prisma/migrations/migration_lock.toml", "apps/api/prisma/migrations/20261019000000_initial/migration.sql"],
      verification: ["Node24/Prisma6.19.0、已接收AF-009、独立目标Schema与新initial文件实际存在"], effects: artifactOnly
    }, {
      id: "test-database-target", command: [process.execPath, "scripts/database/cli.mjs", "preflight"],
      files: ["scripts/database/connection.mjs", "scripts/database/managed.mjs", "scripts/database/migration.mjs", "scripts/runtime-environment.cjs", "ops/compose.dev.yml", "ops/compose.test.yml"],
      verification: ["真实本机Docker/实例/卷/凭据归属及精确dev/test目标前置；不得启动缺失服务或连接原库；随后只新建AF-010空验收库"],
      effects: { ...artifactOnly, writes: [".artifacts/", ".local-data/postgres/"] }
    }],
    steps: [{
      id: "prisma-validate", kind: "check", command: ["pnpm", "--filter", "@aij/api", "prisma:validate"],
      files: ["scripts/prisma-schema.mjs", "apps/api/prisma/schema.prisma"], verification: ["目标Schema真实validate，21模型/4枚举不变"], effects: artifactOnly
    }, {
      id: "prisma-generate", kind: "check", command: ["pnpm", "--filter", "@aij/api", "prisma:generate"],
      files: ["scripts/prisma-schema.mjs", "apps/api/prisma/schema.prisma"], verification: ["真实generate，独立6.19.0客户端，无DB操作"],
      effects: { ...artifactOnly, writes: [".artifacts/", "node_modules/.prisma/", "node_modules/@prisma/client/"] }
    }, {
      id: "migration-cli-and-target-regression", kind: "node-test",
      command: [process.execPath, "--test", "--test-reporter=" + reporterPath, "scripts/verification/migration-cli.test.mjs", "scripts/test/database-target.test.mjs"],
      testFiles: ["scripts/verification/migration-cli.test.mjs", "scripts/test/database-target.test.mjs"],
      files: ["scripts/db-migrate.mjs", "scripts/db-check.mjs", "scripts/database/migration.mjs", "scripts/database/connection.mjs"],
      verification: ["只允许deploy/status；旧库/空值/模板/外部主机/跨dev-test/缺归属连接前拒绝，密码不入输出；initial表/枚举/FK及无数据导入；原目标策略回归"], effects: artifactOnly
    }, ...["dev", "test"].map((mode) => ({
      id: "real-initial-" + mode, kind: "node-test",
      command: [process.execPath, "--test", "--test-reporter=" + reporterPath, "scripts/verification/migration-" + mode + ".test.mjs"],
      testFiles: ["scripts/verification/migration-" + mode + ".test.mjs"],
      files: ["scripts/verification/migration-acceptance.support.mjs", "scripts/database/migration.mjs", "apps/api/prisma/migrations/20261019000000_initial/migration.sql"],
      verification: ["在自有" + mode + "实例新建随机空验收库；空库status=1；deploy两次/status，独立ledger/校验和不变；真实21表/列/空值/4枚举/索引/13FK与零漂移；唯一/enum/FK/Restrict SQL拒绝并仅回滚本次合成事务；跨环境拒绝；原库表/哨兵/凭据/源码保持"],
      effects: { ...artifactOnly, writes: [".artifacts/", ".local-data/postgres/", "owned AF-010 acceptance database on " + mode], services: [], testDatabase: true }
    }))]
  },
  "AF-009": {
    title: "文件与插件状态最小Schema",
    prerequisites: [{
      id: "node-24-and-prisma-6",
      command: [process.execPath, "--input-type=module", "--eval", "import a from 'node:assert/strict';import {schemaInvocation} from './scripts/prisma-schema.mjs';a.equal(process.versions.node.split('.')[0],'24');schemaInvocation(['validate']);"],
      files: ["package.json", "pnpm-lock.yaml", "apps/api/package.json", "apps/api/prisma.config.mjs", "apps/api/prisma/schema.prisma", "scripts/prisma-schema.mjs", "docs/execution/AF-008.md", "docs/generated/PRISMA_MODEL_OWNERSHIP.csv"],
      verification: ["Node24、独立Prisma/client6.19.0、已接收AF-008及F00 owner文件；不读取真实环境或连接数据库"], effects: artifactOnly
    }],
    steps: [{
      id: "prisma-validate", kind: "check", command: ["pnpm", "--filter", "@aij/api", "prisma:validate"],
      files: ["apps/api/prisma.config.mjs", "apps/api/prisma/schema.prisma", "scripts/prisma-schema.mjs"],
      verification: ["真实validate：21模型/4枚举、文件元数据及插件状态/唯一键/历史关系；无建表/迁移"], effects: artifactOnly
    }, {
      id: "prisma-generate", kind: "check", command: ["pnpm", "--filter", "@aij/api", "prisma:generate"],
      files: ["apps/api/prisma.config.mjs", "apps/api/prisma/schema.prisma", "scripts/prisma-schema.mjs"],
      verification: ["真实生成6.19.0客户端，仅写本库忽略产物；不使用真实数据库URL"],
      effects: { ...artifactOnly, writes: [".artifacts/", "node_modules/.prisma/", "node_modules/@prisma/client/"] }
    }, {
      id: "file-plugin-and-schema-regression", kind: "node-test",
      command: [process.execPath, "--test", "--test-reporter=" + reporterPath, "scripts/verification/file-plugin-schema.test.mjs", "scripts/verification/configuration-schema.test.mjs", "scripts/verification/client-identity-schema.test.mjs", "scripts/verification/rbac-schema.test.mjs"],
      testFiles: ["scripts/verification/file-plugin-schema.test.mjs", "scripts/verification/configuration-schema.test.mjs", "scripts/verification/client-identity-schema.test.mjs", "scripts/verification/rbac-schema.test.mjs"],
      files: ["apps/api/prisma/schema.prisma", "scripts/prisma-schema.mjs", "docs/generated/PRISMA_MODEL_OWNERSHIP.csv"],
      verification: ["完整21模型/4枚举；FileAsset/Plugin/PluginInstallLog来源owner映射、20文件标量无业务FK/旧路径、项目插件唯一、版本/owner/失败原因、默认未安装/操作pending、历史FK Restrict；四种真实P1012拒绝；原68项按owner回归，全局业务禁入保留"], effects: artifactOnly
    }, {
      id: "generated-client-typecheck", kind: "check", command: ["pnpm", "--filter", "@aij/api", "typecheck"],
      files: ["apps/api/tsconfig.test.json", "apps/api/test/types/file-plugin-schema.ts", "apps/api/test/types/configuration-schema.ts", "apps/api/test/types/client-identity-schema.ts", "apps/api/test/types/rbac-schema.ts"],
      verification: ["真实公开生成类型消费文件/安装/操作与项目唯一键；六条反向编译断言；不实例化客户端、创建记录或装配服务"], effects: artifactOnly
    }]
  },
  "AF-008": {
    title: "配置与审计Schema",
    prerequisites: [{
      id: "node-24-and-prisma-6",
      command: [process.execPath, "--input-type=module", "--eval", "import a from 'node:assert/strict';import {schemaInvocation} from './scripts/prisma-schema.mjs';a.equal(process.versions.node.split('.')[0],'24');schemaInvocation(['validate']);"],
      files: ["package.json", "pnpm-lock.yaml", "apps/api/package.json", "apps/api/prisma.config.mjs", "apps/api/prisma/schema.prisma", "scripts/prisma-schema.mjs", "docs/execution/AF-007.md", "docs/generated/PRISMA_MODEL_OWNERSHIP.csv"],
      verification: ["Node24、本库Prisma/client6.19.0及AF-007实际前置/owner文件；无真实环境或数据库连接"], effects: artifactOnly
    }],
    steps: [{
      id: "prisma-validate", kind: "check", command: ["pnpm", "--filter", "@aij/api", "prisma:validate"],
      files: ["apps/api/prisma.config.mjs", "apps/api/prisma/schema.prisma", "scripts/prisma-schema.mjs"],
      verification: ["真实validate，六新模型及原十二模型、层级唯一/版本/审计关系闭合；无迁移/建表"], effects: artifactOnly
    }, {
      id: "prisma-generate", kind: "check", command: ["pnpm", "--filter", "@aij/api", "prisma:generate"],
      files: ["apps/api/prisma.config.mjs", "apps/api/prisma/schema.prisma", "scripts/prisma-schema.mjs"],
      verification: ["真实生成6.19.0客户端，只写本库忽略产物，不使用数据库凭据"],
      effects: { ...artifactOnly, writes: [".artifacts/", "node_modules/.prisma/", "node_modules/@prisma/client/"] }
    }, {
      id: "configuration-identity-core-tests", kind: "node-test",
      command: [process.execPath, "--test", "--test-reporter=" + reporterPath, "scripts/verification/configuration-schema.test.mjs", "scripts/verification/client-identity-schema.test.mjs", "scripts/verification/rbac-schema.test.mjs"],
      testFiles: ["scripts/verification/configuration-schema.test.mjs", "scripts/verification/client-identity-schema.test.mjs", "scripts/verification/rbac-schema.test.mjs"],
      files: ["apps/api/prisma/schema.prisma", "scripts/prisma-schema.mjs", "docs/generated/PRISMA_MODEL_OWNERSHIP.csv"],
      verification: ["18模型及原2枚举owner子集、六配置模型owner；全局业务禁入；层级唯一/版本/审计链接/删除策略，无真密钥列/品牌默认或客户权限关系；四种真实P1012拒绝；原44身份/核心断言回归；完整当前集合由最新已注册Schema任务约束"], effects: artifactOnly
    }, {
      id: "generated-client-typecheck", kind: "check", command: ["pnpm", "--filter", "@aij/api", "typecheck"],
      files: ["apps/api/tsconfig.test.json", "apps/api/test/types/configuration-schema.ts", "apps/api/test/types/client-identity-schema.ts", "apps/api/test/types/rbac-schema.ts"],
      verification: ["公开类型实际消费配置/版本/审计FK；workspace/权限/密钥值/错误版本/缺组织为编译错误；无账号/连接或写入"], effects: artifactOnly
    }]
  },
  "AF-007": {
    title: "通用客户身份Schema",
    prerequisites: [{
      id: "node-24-and-prisma-6",
      command: [process.execPath, "--input-type=module", "--eval", "import a from 'node:assert/strict';import {schemaInvocation} from './scripts/prisma-schema.mjs';a.equal(process.versions.node.split('.')[0],'24');schemaInvocation(['validate']);"],
      files: ["package.json", "pnpm-lock.yaml", "apps/api/package.json", "apps/api/prisma.config.mjs", "apps/api/prisma/schema.prisma", "scripts/prisma-schema.mjs", "docs/execution/AF-006.md", "docs/generated/PRISMA_MODEL_OWNERSHIP.csv"],
      verification: ["Node24、本库Prisma/client精确6.19.0、AF-006实际文件及F00 owner；本项不加载数据库凭据或连接数据库"], effects: artifactOnly
    }],
    steps: [{
      id: "prisma-validate", kind: "check", command: ["pnpm", "--filter", "@aij/api", "prisma:validate"],
      files: ["apps/api/prisma.config.mjs", "apps/api/prisma/schema.prisma", "scripts/prisma-schema.mjs"],
      verification: ["实际Prisma validate验证新增5模型及原7模型关系闭合，无迁移/建表"], effects: artifactOnly
    }, {
      id: "prisma-generate", kind: "check", command: ["pnpm", "--filter", "@aij/api", "prisma:generate"],
      files: ["apps/api/prisma.config.mjs", "apps/api/prisma/schema.prisma", "scripts/prisma-schema.mjs"],
      verification: ["实际生成6.19.0客户端，仅写本库忽略产物，不使用真实数据库URL"],
      effects: { ...artifactOnly, writes: [".artifacts/", "node_modules/.prisma/", "node_modules/@prisma/client/"] }
    }, {
      id: "identity-and-core-schema-tests", kind: "node-test",
      command: [process.execPath, "--test", "--test-reporter=" + reporterPath, "scripts/verification/client-identity-schema.test.mjs", "scripts/verification/rbac-schema.test.mjs"],
      testFiles: ["scripts/verification/client-identity-schema.test.mjs", "scripts/verification/rbac-schema.test.mjs"],
      files: ["apps/api/prisma/schema.prisma", "scripts/prisma-schema.mjs", "docs/generated/PRISMA_MODEL_OWNERSHIP.csv"],
      verification: ["12管理/身份模型子集及5身份owner/管理员客户隔离；全部模型业务禁入；令牌消费与失效字段、会话撤销、同意版本及哈希、限流复合唯一和索引；三种真实P1012拒绝；原23核心断言回归，定义不冒充业务服务"], effects: artifactOnly
    }, {
      id: "generated-client-typecheck", kind: "check", command: ["pnpm", "--filter", "@aij/api", "typecheck"],
      files: ["apps/api/tsconfig.test.json", "apps/api/test/types/client-identity-schema.ts", "apps/api/test/types/rbac-schema.ts"],
      verification: ["生成客户身份公开类型及原核心类型可编译；workspace/管理员关联/账号导出注销模型/缺同意值/缺令牌过期字段为编译错误；无运行时账号或连接"], effects: artifactOnly
    }]
  },
  "AF-006": {
    title: "管理员与RBAC核心Schema",
    prerequisites: [{
      id: "node-24-and-prisma-6",
      command: [process.execPath, "--input-type=module", "--eval", "import a from 'node:assert/strict';import {schemaInvocation} from './scripts/prisma-schema.mjs';a.equal(process.versions.node.split('.')[0],'24');schemaInvocation(['validate']);"],
      files: ["package.json", "pnpm-lock.yaml", "apps/api/package.json", "apps/api/prisma.config.mjs", "apps/api/prisma/schema.prisma", "scripts/prisma-schema.mjs", "docs/execution/AF-005.md", "docs/generated/PRISMA_MODEL_OWNERSHIP.csv"],
      verification: ["Node24；独立安装的prisma/@prisma/client均精确6.19.0；AF-005接收文件及F00 owner实际可读；本项不连接数据库"], effects: artifactOnly
    }],
    steps: [{
      id: "prisma-validate", kind: "check",
      command: ["pnpm", "--filter", "@aij/api", "prisma:validate"],
      files: ["apps/api/prisma.config.mjs", "apps/api/prisma/schema.prisma", "scripts/prisma-schema.mjs"],
      verification: ["实际Prisma6.19 validate；离线编译URL，无真实env/数据库连接/迁移"], effects: artifactOnly
    }, {
      id: "prisma-generate", kind: "check",
      command: ["pnpm", "--filter", "@aij/api", "prisma:generate"],
      files: ["apps/api/prisma.config.mjs", "apps/api/prisma/schema.prisma", "scripts/prisma-schema.mjs"],
      verification: ["实际Prisma6.19 generate；客户端只写本库忽略的node_modules，不连接数据库"],
      effects: { ...artifactOnly, writes: [".artifacts/", "node_modules/.prisma/", "node_modules/@prisma/client/"] }
    }, {
      id: "rbac-schema-tests", kind: "node-test",
      command: [process.execPath, "--test", "--test-reporter=" + reporterPath, "scripts/verification/rbac-schema.test.mjs"],
      testFiles: ["scripts/verification/rbac-schema.test.mjs"],
      files: ["apps/api/prisma/schema.prisma", "scripts/prisma-schema.mjs", "docs/generated/PRISMA_MODEL_OWNERSHIP.csv"],
      verification: ["生成DMMF与当前Schema一致；7核心模型子集/2枚举/本地core owner闭合，全部模型无业务关系；4唯一键/3复合唯一/6 Restrict-Cascade外键；真实CLI三种P1012拒绝；旧URL不继承、迁移参数拒绝且源码不变"], effects: artifactOnly
    }, {
      id: "generated-client-typecheck", kind: "check",
      command: ["pnpm", "--filter", "@aij/api", "typecheck"],
      files: ["apps/api/tsconfig.json", "apps/api/tsconfig.test.json", "apps/api/test/types/rbac-schema.ts"],
      verification: ["公开生成类型在本库编译；业务关系/缺hash/越界enum为编译错误，不实例化或连接PrismaClient"], effects: artifactOnly
    }, {
      id: "api-build", kind: "check", command: ["pnpm", "--filter", "@aij/api", "build"],
      files: ["apps/api/package.json", "apps/api/src/app.module.ts"],
      verification: ["依赖增加后真实Nest构建；不装配数据库Service或启动服务"],
      effects: { ...artifactOnly, writes: [".artifacts/", "apps/api/dist/"] }
    }]
  },
  "AF-005": {
    title: "独立开发与测试PostgreSQL实例",
    prerequisites: [{
      id: "node-24",
      command: [process.execPath, "--eval", "require('node:assert/strict').equal(process.versions.node.split('.')[0],'24')"],
      files: ["package.json", "pnpm-lock.yaml", "docs/execution/AF-004.md"],
      verification: ["Node24与已接收AF-004实际文件"], effects: artifactOnly
    }, {
      id: "test-database-target",
      command: [process.execPath, "scripts/database/cli.mjs", "preflight"],
      files: ["scripts/database/connection.mjs", "scripts/database/managed.mjs", "scripts/database/cli.mjs", "scripts/runtime-environment.cjs", "ops/compose.dev.yml", "ops/compose.test.yml"],
      verification: ["本地Unix Docker context；双环境实际目标白名单/独立随机凭据与Git忽略；占用/资源归属/Compose loopback与独立卷核对；不启动服务不写SQL"],
      effects: { ...artifactOnly, writes: [".artifacts/", ".local-data/postgres/"] }
    }],
    steps: [{
      id: "configuration-and-runner-regression", kind: "node-test",
      command: [process.execPath, "--test", "--test-reporter=" + reporterPath, "scripts/test/database-target.test.mjs", "scripts/verification/runner.test.mjs"],
      testFiles: ["scripts/test/database-target.test.mjs", "scripts/verification/runner.test.mjs"],
      files: ["scripts/db-check.mjs", "scripts/verification/runner.mjs"],
      verification: ["显式config-only保留AF-004无连接拒绝路径；真实退出码/准备门禁/服务声明/去敏回归"],
      effects: artifactOnly
    }, {
      id: "real-postgresql-isolation-and-persistence", kind: "node-test",
      command: [process.execPath, "--test", "--test-reporter=" + reporterPath, "scripts/verification/database-instances.test.mjs"],
      testFiles: ["scripts/verification/database-instances.test.mjs"],
      files: ["scripts/database/managed.mjs", "scripts/database/connection.mjs", "ops/compose.dev.yml", "ops/compose.test.yml"],
      verification: ["双实例真实TCP/身份与cluster隔离；错误密码/旧目标拒绝；55432占用实际PID归属且不停止listener；核对PID/PPID/CWD/命令后重启自有实例；合成哨兵持久化、无重置、源码/凭据不变"],
      effects: databaseEffects
    }],
    prepareManual: {
      id: "prepare-owned-postgresql", kind: "check", safe: true, scope: "owned-local-database",
      command: [process.execPath, "scripts/database/cli.mjs", "prepare-manual"],
      files: ["scripts/database/cli.mjs", "scripts/database/managed.mjs", "scripts/database/connection.mjs", "ops/compose.dev.yml", "ops/compose.test.yml"],
      verification: ["只启动并核对本库两套独立实例；只准备af005_verification合成哨兵；已有凭据/记录不静默重置；输出无密码URL/角色/忽略密码文件路径与仅停止自有服务命令"],
      effects: databaseEffects
    }
  },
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

// AF-014 reuses the actual accepted auth checks; no empty/global fallback registration.
const acceptedAuthChecks = taskRegistry["AF-013"];
taskRegistry["AF-014"] = {
  title: "当前数据库RBAC权限守卫与只读消费",
  prerequisites: acceptedAuthChecks.prerequisites.map(entry => ({ ...entry,
    files: [...entry.files, "docs/execution/AF-013.md"],
    verification: [entry.id === "test-database-target" ? "真实本库test实例/凭据/卷/目标；AF-013回归及AF-014只写各自新验收库，原dev/test不deploy或seed，不启停PostgreSQL" : "Node24/Prisma6.19、AF-013 JWT/Seed/initial前置存在；3656空闲，忽略凭据路径真实检查，不替换监听"]
  })),
  steps: [...acceptedAuthChecks.steps.map(entry => entry.id === "api-build" ? { ...entry,
    files: [...entry.files, "apps/api/src/rbac/rbac.module.ts", "apps/api/src/rbac/rbac.controller.ts", "apps/api/src/rbac/permissions.service.ts", "apps/api/src/common/guards/permissions.guard.ts"],
    verification: ["真实Nest构建；唯一Prisma/JWT复用，RBAC模块导出与宿主消费、只读权限接口实际装配"]
  } : entry.id === "target-runtime-seed-regression" ? { ...entry,
    verification: ["104项宿主/项目隔离/DB目标/迁移/Seed CLI回归；仅显式扩展已记录AF-014验收库，普通dev/test白名单保持，未知AF-015拒绝"]
  } : entry), {
    id: "rbac-metadata", kind: "node-test", command: [process.execPath, "--test", "--test-reporter=" + reporterPath, "scripts/verification/rbac-metadata.test.mjs"], testFiles: ["scripts/verification/rbac-metadata.test.mjs"],
    files: ["apps/api/src/common/decorators/permissions.decorator.ts", "apps/api/src/common/guards/permissions.guard.ts"],
    verification: ["5项真实Reflector/Guard元数据：类与方法合并AND、无空声明/通配/损坏元数据放行、先有JWT身份、完整委派和403/503传播；此项不是DB集成证据"], effects: artifactOnly
  }, ...["rbac-http", "rbac-manual"].map(name => ({
    id: name, kind: "node-test", command: [process.execPath, "--test", "--test-reporter=" + reporterPath, "scripts/verification/" + name + ".test.mjs"], testFiles: ["scripts/verification/" + name + ".test.mjs"],
    files: ["scripts/verification/rbac-fixture.mjs", "scripts/verification/rbac-manual.mjs", "scripts/verification/auth-manual.mjs", "scripts/verification/auth-support.mjs", "apps/api/src/rbac/permissions.service.ts", "apps/api/src/common/guards/permissions.guard.ts"],
    verification: [name === "rbac-http" ? "15项含父用例：真实新库/Seed/登录+JWT/RBAC HTTP；普通授权200/无权403/无身份401，撤销关联/停用角色权限即时生效，超级管理员只能来自DB标志且不能绕过停用/缺定义，AND真实跨角色事务，伪造声明不提权，重复不重置/断库503恢复/拒绝审计去敏/零池" : "5项含父用例：真实main与super/reader/no-access三组合成账号200/200/403；重复准备不重置文件/服务，错任务归属在复用前拒绝且不停止现有API；PID/PPID/CWD/完整命令/birth核验后SIGTERM零池，不清库"],
    effects: { writes: [".artifacts/", ".local-data/postgres/", ".local-data/seed/", ".local-data/auth/"], services: ["owned AF-014 API:127.0.0.1:3656", "owned AF-014 logical test databases on 127.0.0.1:55433"], testDatabase: true, uniqueWriter: false }
  }))],
  prepareManual: {
    id: "prepare-rbac-observation", kind: "check", safe: true, scope: "owned-local-database", command: [process.execPath, "scripts/verification/rbac-manual.mjs", "prepare"],
    files: ["scripts/verification/rbac-manual.mjs", "scripts/verification/rbac-fixture.mjs", "scripts/verification/auth-manual.mjs", "scripts/verification/auth-support.mjs", "apps/api/dist/main.js", "apps/api/dist/rbac/permissions.service.js"],
    verification: ["仅AF-014新合成库/三账号/API3656；复用唯一已核验生命周期，已有账号/密码/角色不重置；输出实际URL/用户名/忽略密码路径/核验后停止命令；PREPARED不替人工，Trea不运行准备"],
    effects: { writes: [".artifacts/", ".local-data/postgres/", ".local-data/seed/", ".local-data/auth/"], services: ["owned AF-014 API:127.0.0.1:3656", "owned AF-014 logical test databases on 127.0.0.1:55433"], testDatabase: true, uniqueWriter: false }
  }
};

// AF-015 extends the accepted JWT/RBAC checks; future tasks still have no registration.
const acceptedRbacChecks = taskRegistry["AF-014"];
const adminEffects = { writes: [".artifacts/", ".local-data/postgres/", ".local-data/seed/", ".local-data/auth/"], services: ["owned AF-015 API:127.0.0.1:3656", "owned AF-015 logical test databases on 127.0.0.1:55433"], testDatabase: true, uniqueWriter: false };
taskRegistry["AF-015"] = {
  title: "管理员基础管理真实CRUD与权限拒绝",
  prerequisites: acceptedRbacChecks.prerequisites.map(entry => ({ ...entry,
    files: [...entry.files, "docs/execution/AF-014.md", "scripts/admin-policy.cjs"],
    verification: [entry.id === "test-database-target" ? "真实本库test实例/凭据/卷/目标；保留AF-013/014回归，各任务只写自己新建合成验收库；原dev/test不deploy或seed、不启停PostgreSQL" : "Node24/Prisma6.19、已接收JWT/RBAC/Seed/initial存在；3656空闲及凭据Git忽略，不替换监听"]
  })),
  steps: [...acceptedRbacChecks.steps.map(entry => entry.id === "api-build" ? { ...entry,
    files: [...entry.files, "apps/api/src/admin/admin-users.module.ts", "apps/api/src/admin/admin-users.controller.ts", "apps/api/src/admin/admin-users.service.ts", "apps/api/src/admin/dto.ts", "scripts/admin-policy.cjs"],
    verification: ["实际构建唯一管理员Controller/Service/DTO；复用JWT/权限守卫/Prisma，共享Seed密码策略，不复制混合AdminService"]
  } : entry.id === "target-runtime-seed-regression" ? { ...entry, verification: ["104项宿主/项目/DB/迁移/Seed CLI回归；AF-015有记录归属，未知AF-016拒绝；显式--admin-users不更改默认Seed或修复授权"] } : entry), {
    id: "accepted-seed-persistence", kind: "node-test", command: [process.execPath, "--test", "--test-reporter=" + reporterPath, "scripts/verification/seed.test.mjs"], testFiles: ["scripts/verification/seed.test.mjs"],
    files: ["scripts/database/seed.mjs", "scripts/admin-policy.cjs"], verification: ["10项真实已验收Seed回归；共享密码策略保持bcrypt12、随机凭据/归属/幂等、改密和撤权不覆盖；原目标哨兵保留"],
    effects: { ...adminEffects, services: ["owned AF-012 logical test databases on 127.0.0.1:55433"] }
  }, ...["admin-users", "admin-users-manual"].map(name => ({
    id: name, kind: "node-test", command: [process.execPath, "--test", "--test-reporter=" + reporterPath, "scripts/verification/" + name + ".test.mjs"], testFiles: ["scripts/verification/" + name + ".test.mjs"],
    files: ["scripts/verification/admin-users-manual.mjs", "scripts/verification/rbac-fixture.mjs", "scripts/verification/auth-manual.mjs", "apps/api/src/admin/admin-users.service.ts", "apps/api/src/admin/dto.ts"],
    verification: [name === "admin-users" ? "22项含父用例：7路由401/403、真实创建/分页/详情/修改/启停/改密/软删；DTO超字段与弱密码拒绝、重复409、角色绑定即时生效且仅DB超级管理员可分配；自删/停/重置409，并发保留超级管理员、事务审计无凭据；显式权限Seed不修复撤权/冲突全回滚、断自身库503/live200/恢复、零池。既有JWT改密后仍至15分钟到期" : "5项含父用例：实际main三账号管理员列表200/200/403；重复准备不改PID/凭据，错任务拒绝不动服务；PID/PPID/CWD/命令/birth核验后停止并实查零池"], effects: adminEffects
  }))],
  prepareManual: {
    id: "prepare-admin-users-observation", kind: "check", safe: true, scope: "owned-local-database", command: [process.execPath, "scripts/verification/admin-users-manual.mjs", "prepare"],
    files: ["scripts/verification/admin-users-manual.mjs", "scripts/verification/rbac-fixture.mjs", "scripts/verification/auth-manual.mjs", "apps/api/dist/main.js", "apps/api/dist/admin/admin-users.service.js"],
    verification: ["仅AF-015自有合成库/三账号/API3656；显式管理权限、未挂菜单，不重置已有账号/密码/角色；输出实际URL/用户名/忽略密码文件/核验后停止命令；PREPARED不替人工，Trea不运行准备"], effects: adminEffects
  }
};

const acceptedAdminChecks = taskRegistry["AF-015"];
const rbacManagementEffects = { writes: [".artifacts/", ".local-data/postgres/", ".local-data/seed/", ".local-data/auth/"], services: ["owned AF-016 API:127.0.0.1:3656", "owned AF-016 logical test databases on 127.0.0.1:55433"], testDatabase: true, uniqueWriter: false };
taskRegistry["AF-016"] = {
  title: "角色与权限管理API、原子授权及拒绝边界",
  prerequisites: acceptedAdminChecks.prerequisites.map(entry => ({ ...entry, files: [...entry.files, "docs/execution/AF-015.md", "scripts/rbac-policy.cjs"],
    verification: [entry.id === "test-database-target" ? "真实本库test实例/凭据/卷/身份；仅已声明任务各自合成验收库，原dev/test不deploy或seed，不启停PostgreSQL" : "Node24/Prisma6.19、AF-015与唯一Prisma/JWT/RBAC前置存在；3656空闲及密码目录Git忽略，不替换已有监听"]
  })),
  steps: [...acceptedAdminChecks.steps.map(entry => entry.id === "api-build" ? { ...entry,
    files: [...entry.files, "apps/api/src/rbac/management.controller.ts", "apps/api/src/rbac/management.dto.ts", "apps/api/src/rbac/management.service.ts", "apps/api/src/rbac/management-access.service.ts"],
    verification: ["真实API构建；唯一RBAC管理实现公开导出与宿主消费，AF-015事务/错误/审计抽到共享owner，JWT/判权/Prisma复用"]
  } : entry.id === "target-runtime-seed-regression" ? { ...entry, verification: ["104项宿主/隔离/目标/迁移/Seed CLI；显式任务归属，--rbac-management只注册定义不修复授权，未注册后续编号拒绝"] } : entry), ...["rbac-management", "rbac-management-manual"].map(name => ({
    id: name, kind: "node-test", command: [process.execPath, "--test", "--test-reporter=" + reporterPath, "scripts/verification/" + name + ".test.mjs"], testFiles: ["scripts/verification/" + name + ".test.mjs"],
    files: ["scripts/verification/rbac-management-manual.mjs", "scripts/verification/rbac-fixture.mjs", "scripts/verification/auth-manual.mjs", "apps/api/src/rbac/management.service.ts", "apps/api/src/rbac/management-access.service.ts", "scripts/database/seed.mjs"],
    verification: [name === "rbac-management" ? "真实HTTP/DB：13入口401/403，角色与custom权限CRUD/状态/分页/DTO；只有DB超级可替换权限，非法集合不部分写入，同JWT授权/撤销/停用即时生效；代码owner不可改/普通不可改分配角色，引用删除409/软删清权限保留用户关联，并发重复唯一/审计原子；显式Seed不恢复撤权与第二定义冲突全回滚、真实断自身库503/live200/恢复、零池。菜单仅本库合成引用探针并精确清除，不宣称菜单API" : "真实main三账号角色/权限列表200/200/403；重复PID/凭据保持、错任务拒绝不停止服务、核验PID/PPID/CWD/命令/birth后SIGTERM和实际零池"], effects: rbacManagementEffects
  }))],
  prepareManual: {
    id: "prepare-role-permission-observation", kind: "check", safe: true, scope: "owned-local-database", command: [process.execPath, "scripts/verification/rbac-management-manual.mjs", "prepare"],
    files: ["scripts/verification/rbac-management-manual.mjs", "scripts/verification/rbac-fixture.mjs", "scripts/verification/auth-manual.mjs", "apps/api/dist/main.js", "apps/api/dist/rbac/management.service.js"],
    verification: ["仅AF-016新合成库/三账号/API3656；显式权限Seed、既有密码/角色不重置，输出实际URL/用户名/忽略初始密码文件/核验后停止；PREPARED不替人工，Trea不运行准备"], effects: rbacManagementEffects
  }
};

const enforcementEffects = { writes: [".artifacts/", ".local-data/postgres/", ".local-data/seed/", ".local-data/auth/"], services: ["owned AF-017 API:127.0.0.1:3656", "owned AF-017 logical test databases on 127.0.0.1:55433"], testDatabase: true, uniqueWriter: false };
taskRegistry["AF-017"] = {
  title: "RBAC解析与后端强制授权",
  prerequisites: taskRegistry["AF-016"].prerequisites.map(entry => ({ ...entry, files: [...entry.files, "docs/execution/AF-016.md"],
    verification: [entry.id === "test-database-target" ? "真实本库test实例/身份/卷/凭据；各已声明任务仅写自己记录的合成库，原dev/test不deploy/seed，原15435不连接" : "Node24、已接收AF-016/唯一Prisma/JWT/RBAC存在；3656必须空闲，不替换监听"]
  })),
  steps: [...taskRegistry["AF-016"].steps.map(entry => entry.id === "api-build" ? { ...entry,
    files: [...entry.files, "apps/api/src/common/guards/admin-authorization.guard.ts", "apps/api/src/common/decorators/authenticated-admin.decorator.ts"],
    verification: ["实际API构建：RbacModule APP_GUARD唯一装配、复用JWT/权限Service/Guard，管理Controller不再重复判权"]
  } : entry), {
    id: "rbac-enforcement", kind: "node-test", command: [process.execPath, "--test", "--test-reporter=" + reporterPath, "scripts/verification/rbac-enforcement.test.mjs"],
    testFiles: ["scripts/verification/rbac-enforcement.test.mjs"], files: ["scripts/verification/rbac-fixture.mjs", "apps/api/src/common/guards/admin-authorization.guard.ts", "apps/api/src/rbac/permissions.service.ts", "apps/api/src/rbac/rbac.module.ts"],
    verification: ["真实生产host与实际APP_GUARD测试组合：401/403/200、本人权限结果、伪造permission/workspace拒绝且无写入、同JWT撤权/停用即时生效、DB超级边界/断库503恢复；未挂局部Guard和缺权限声明默认拒绝、类方法AND跨角色、损坏/未知/冲突声明不运行回调；测试组合不写源码/不向生产添加探针，实际关闭零池"], effects: enforcementEffects
  }],
  prepareManual: {
    id: "prepare-rbac-enforcement-observation", kind: "check", safe: true, scope: "owned-local-database", command: [process.execPath, "scripts/verification/rbac-enforcement-manual.mjs", "prepare"],
    files: ["scripts/verification/rbac-enforcement-manual.mjs", "scripts/verification/rbac-fixture.mjs", "scripts/verification/auth-manual.mjs", "apps/api/dist/main.js", "apps/api/dist/common/guards/admin-authorization.guard.js"],
    verification: ["仅AF-017合成三账号/库/API3656，复用已验收生命周期；密码仅忽略文件，已有账号不重置；输出URL/角色/凭据位置及核验后停止命令，PREPARED非人工通过"], effects: enforcementEffects
  }
};

const administratorEffects = { writes: [".artifacts/", ".local-data/postgres/", ".local-data/seed/", ".local-data/auth/"], services: ["owned AF-018 API:127.0.0.1:3656", "owned AF-018 logical test databases on 127.0.0.1:55433"], testDatabase: true, uniqueWriter: false };
taskRegistry["AF-018"] = {
  title: "管理员用户管理API（复用唯一已验收实现）",
  prerequisites: taskRegistry["AF-017"].prerequisites.map(entry => ({ ...entry,
    files: [...entry.files, "docs/execution/AF-017.md", "apps/api/src/admin/admin-users.module.ts", "apps/api/src/admin/admin-users.controller.ts", "apps/api/src/admin/admin-users.service.ts", "apps/api/src/admin/dto.ts"],
    verification: [entry.id === "test-database-target" ? "真实本库test实例/身份/卷；前序各自验收库及新AF-018合成库，原dev/test不deploy/seed，原15435不连接" : "已接收AF-017和已导出/宿主消费的唯一管理员Controller/Service/DTO、Prisma/JWT/统一RBAC存在；3656空闲，不替换监听"]
  })),
  steps: [...taskRegistry["AF-017"].steps, {
    id: "administrator-integrity", kind: "node-test", command: [process.execPath, "--test", "--test-reporter=" + reporterPath, "scripts/verification/admin-users-integrity.test.mjs"],
    testFiles: ["scripts/verification/admin-users-integrity.test.mjs"], files: ["apps/api/src/admin/admin-users.service.ts", "apps/api/src/admin/admin-users.controller.ts", "apps/api/src/admin/dto.ts", "apps/api/src/rbac/management-access.service.ts", "scripts/verification/rbac-fixture.mjs"],
    verification: ["8项含父用例；复用AF-015真实22项CRUD/DTO/并发最后管理员/审计和AF-017强制授权回归，新增AF-018隔离库真实分页、全部写入口401/403、实际bcrypt重置/停用旧JWT401、自我误停用保护；仅新库安装并移除合成审计失败trigger/function，5种写操作503全回滚；观察真实advisory锁等待后撤权，事务内重查403且零写；最小审计去敏/不加载AI/关闭零池，无源码探针，不启停DB容器"], effects: administratorEffects
  }],
  prepareManual: {
    id: "prepare-administrator-observation", kind: "check", safe: true, scope: "owned-local-database", command: [process.execPath, "scripts/verification/admin-users-manual.mjs", "prepare", "--task", "AF-018"],
    files: ["scripts/verification/admin-users-manual.mjs", "scripts/verification/auth-manual.mjs", "scripts/verification/rbac-fixture.mjs", "apps/api/dist/main.js", "apps/api/dist/admin/admin-users.service.js"],
    verification: ["复用唯一生命周期/fixture，明确AF-018新合成库/管理员+已授权管理者+只读账号；显式注册admin.user.manage，已有密码/角色不重置；输出实际地址/用户名/忽略密码文件与核验后停止命令，PREPARED不等于人工验收；Trea不运行准备"], effects: administratorEffects
  }
};

const assignmentEffects = { writes: [".artifacts/", ".local-data/postgres/", ".local-data/seed/", ".local-data/auth/"], services: ["owned AF-019 API:127.0.0.1:3656", "owned AF-019 logical test databases on 127.0.0.1:55433"], testDatabase: true, uniqueWriter: false };
taskRegistry["AF-019"] = {
  title: "角色与权限分配API",
  prerequisites: taskRegistry["AF-018"].prerequisites.map(entry => ({ ...entry, files: [...entry.files, "docs/execution/AF-018.md", "apps/api/src/rbac/rbac.module.ts", "apps/api/src/rbac/management.controller.ts", "apps/api/src/rbac/management.service.ts", "apps/api/src/rbac/management.dto.ts"],
    verification: [entry.id === "test-database-target" ? "真实test目标/实例/身份，已声明前序验收库及新AF-019合成库；原dev/test不deploy/seed，原库不连接" : "已接收AF-018和唯一角色Controller/Service/DTO、Prisma/JWT/RBAC/事务审计owner存在；3656空闲，不替换监听"]
  })),
  steps: [...taskRegistry["AF-018"].steps, {
    id: "role-assignment", kind: "node-test", command: [process.execPath, "--test", "--test-reporter=" + reporterPath, "scripts/verification/role-assignment.test.mjs"],
    testFiles: ["scripts/verification/role-assignment.test.mjs"], files: ["apps/api/src/rbac/management.service.ts", "apps/api/src/rbac/management-access.service.ts", "apps/api/src/rbac/management.dto.ts", "scripts/verification/rbac-fixture.mjs"],
    verification: ["10项含父用例；真实后端权限目录ID/status、角色分页/编辑；401/403/伪造超级和自赋权拒绝；同JWT授撤权200/403、审计真实before/after ID集合；非法权限码/ID/停用定义400不部分替换，停用角色分配/清空409及绑定400；观察实际锁等待后停用角色，事务内拒绝；仅新库安装并移除合成audit失败trigger/function，权限和审计全回滚；软删清grant保留用户/用户关联且Guard403，实际关闭零池，无源码探针或未声明服务"], effects: assignmentEffects
  }],
  prepareManual: {
    id: "prepare-role-assignment-observation", kind: "check", safe: true, scope: "owned-local-database", command: [process.execPath, "scripts/verification/rbac-management-manual.mjs", "prepare", "--task", "AF-019"],
    files: ["scripts/verification/rbac-management-manual.mjs", "scripts/verification/auth-manual.mjs", "scripts/verification/rbac-fixture.mjs", "apps/api/dist/main.js", "apps/api/dist/rbac/management.service.js"],
    verification: ["仅AF-019合成库/三账号/API3656，复用唯一生命周期和fixture，显式后台权限目录与角色权限定义；已有密码/角色不重置，输出实际URL/用户名/忽略密码文件与核验后停止命令，PREPARED非人工验收，Trea不运行准备"], effects: assignmentEffects
  }
};

const menuEffects = { writes: [".artifacts/", ".local-data/postgres/", ".local-data/seed/", ".local-data/auth/"], services: ["owned AF-020 API:127.0.0.1:3656", "owned AF-020 logical test databases on 127.0.0.1:55433"], testDatabase: true, uniqueWriter: false };
taskRegistry["AF-020"] = {
  title: "菜单树与权限过滤API",
  prerequisites: taskRegistry["AF-019"].prerequisites.map(entry => ({ ...entry, files: [...entry.files, "docs/execution/AF-019.md", "apps/api/src/menus/menus.module.ts", "apps/web/app/page.tsx"],
    verification: [entry.id === "test-database-target" ? "真实test实例/身份/卷；已声明前序回归库及新AF-020合成库；原dev/test不deploy/seed，原15435不连接，不启停DB容器" : "AF-019已接收，唯一JWT/RBAC/Prisma/事务审计存在；3656空闲；只有实际Web根页注册可用，不提前挂后台或插件页面"]
  })),
  steps: [...taskRegistry["AF-019"].steps.map(entry => entry.id === "api-build" ? { ...entry, files: [...entry.files, "apps/api/src/menus/menus.module.ts", "apps/api/src/menus/menus.service.ts", "apps/api/src/menus/menus.controller.ts", "apps/api/src/menus/menu.dto.ts", "apps/api/src/menus/menu-availability.service.ts", "scripts/menu-policy.cjs"], verification: ["实际构建唯一MenusModule公开实现与宿主消费；复用JWT/RBAC/Prisma和写锁审计，不复制混合AdminService"] } : entry), ...["menus", "menus-manual"].map(name => ({
    id: name, kind: "node-test", command: [process.execPath, "--test", "--test-reporter=" + reporterPath, "scripts/verification/" + name + ".test.mjs"],
    testFiles: ["scripts/verification/" + name + ".test.mjs"], files: ["apps/api/src/menus/menus.service.ts", "apps/api/src/menus/menus.controller.ts", "apps/api/src/menus/menu.dto.ts", "apps/api/src/menus/menu-availability.service.ts", "scripts/menu-policy.cjs", "scripts/verification/menus-manual.mjs", "scripts/verification/rbac-fixture.mjs"],
    verification: [name === "menus" ? "真实HTTP/DB：显式Seed只注册定义不修复状态/授权；层级/排序/软删/DTO，401/403及本人树空权限默认空；同JWT授撤权/角色停用即时生效、菜单不授API权限；非法/外部路由/未知权限和不存在的启用页面拒绝，停用草稿保留；父子循环及并发循环拒绝；父级隐藏/停用阻断后代；插件未启用/未注册页面失败闭合（无安装模拟）；真实写锁等待撤权拒绝，合成audit失败写回滚并移除自身trigger/function，用户/历史关联保留，审计去敏及关闭零池，无源码探针" : "真实main菜单管理200/200/403、本人树空数组；重复准备PID/凭据保持，错误任务归属拒绝且保留API；精确PID/PPID/CWD/命令/birth核验停止及零池"], effects: menuEffects
  }))],
  prepareManual: {
    id: "prepare-menu-observation", kind: "check", safe: true, scope: "owned-local-database", command: [process.execPath, "scripts/verification/menus-manual.mjs", "prepare"],
    files: ["scripts/verification/menus-manual.mjs", "scripts/verification/auth-manual.mjs", "scripts/verification/rbac-fixture.mjs", "apps/api/dist/main.js", "apps/api/dist/menus/menus.service.js"],
    verification: ["仅AF-020合成库/三账号/API3656，复用唯一生命周期；菜单初始为空，未挂不存在页面；既有密码/角色不重置，输出实际URL/用户名/忽略凭据文件和核验停止命令；PREPARED非人工通过，Trea不运行准备"], effects: menuEffects
  }
};

const dictionaryEffects = { writes: [".artifacts/", ".local-data/postgres/", ".local-data/seed/", ".local-data/auth/"], services: ["owned AF-021 API:127.0.0.1:3656", "owned AF-021 logical test databases on 127.0.0.1:55433"], testDatabase: true, uniqueWriter: false };
// Schema version changed: old acceptance snapshots must not be silently adopted/migrated.
// Reuse non-persistent checks; exercise current identity/RBAC/readiness/management in the new AF-021 database.
const dictionaryRegression = new Set(["prisma-validate", "prisma-generate", "target-runtime-seed-regression", "runner-and-auth-configuration", "api-build", "disabled-host-assembly", "rbac-metadata"]);
taskRegistry["AF-021"] = {
  title: "字典分类与条目管理API",
  prerequisites: taskRegistry["AF-020"].prerequisites.map(entry => ({ ...entry, files: [...entry.files, "docs/execution/AF-020.md", "apps/api/src/dictionaries/dictionaries.module.ts", "apps/api/prisma/migrations/20261019010000_dictionaries/migration.sql"],
    verification: [entry.id === "test-database-target" ? "真实test实例/身份/卷；仅新AF-021合成库，原dev/test及旧Schema快照验收库不deploy/seed，不启停DB容器，不连接原15435" : "AF-020已接收、字典core owner已核定；3656空闲；唯一Prisma/JWT/RBAC/事务审计存在；保留initial并新增字典迁移"]
  })),
  steps: [...taskRegistry["AF-020"].steps.filter(entry => dictionaryRegression.has(entry.id)).map(entry => entry.id === "api-build" ? { ...entry, files: [...entry.files, "apps/api/src/dictionaries/dictionaries.module.ts", "apps/api/src/dictionaries/dictionaries.controller.ts", "apps/api/src/dictionaries/dictionaries.service.ts", "apps/api/src/dictionaries/dto.ts", "scripts/dictionary-policy.cjs"], verification: ["实际构建唯一DictionariesModule公开导出和宿主消费，复用JWT/RBAC/Prisma/事务审计，无业务依赖"] } : entry.id === "target-runtime-seed-regression" ? { ...entry, verification: ["104项配置/目标/迁移/Seed CLI回归；initial21表/4枚举保持；新增字典迁移只由新任务库应用，未知AF-022拒绝"] } : entry), ...["dictionaries", "dictionaries-manual"].map(name => ({
    id: name, kind: "node-test", command: [process.execPath, "--test", "--test-reporter=" + reporterPath, "scripts/verification/" + name + ".test.mjs"], testFiles: ["scripts/verification/" + name + ".test.mjs"],
    files: ["apps/api/src/dictionaries/dictionaries.service.ts", "apps/api/src/dictionaries/dictionaries.controller.ts", "apps/api/src/dictionaries/dto.ts", "apps/api/prisma/migrations/20261019010000_dictionaries/migration.sql", "scripts/verification/dictionaries-manual.mjs", "scripts/verification/rbac-fixture.mjs"],
    verification: [name === "dictionaries" ? "真实HTTP/数据库：新库两次deploy/status账本一致，显式Seed权限不修复状态/grant且无字典默认项；分类/条目CRUD、独立/复合唯一键、并发重复409、分页边界与稳定排序；8管理入口401/403、DTO/immutable code拒绝；匿名公开仅isPublic+active分类/条目安全投影，父级停用不返回；同JWT授权撤销/既有API强制授权；插件owner不可被core接管、未启用不公开，无安装声称；专用af021_verification合成外键引用保留并验证RESTRICT/软删稳定ID/value；6类审计失败事务回滚、移除自身trigger/function；实际锁等待撤权重查403；断自身逻辑库503/live200/恢复，零池，不修改源码，不清库" : "真实main三账号字典列表200/200/403、公开未知分类空分页；重复prepare不改PID/凭据，错误task归属拒绝且服务保持；核验PID/PPID/CWD/命令/birth后精确停止及零池"], effects: dictionaryEffects
  }))],
  prepareManual: {
    id: "prepare-dictionary-observation", kind: "check", safe: true, scope: "owned-local-database", command: [process.execPath, "scripts/verification/dictionaries-manual.mjs", "prepare"],
    files: ["scripts/verification/dictionaries-manual.mjs", "scripts/verification/auth-manual.mjs", "scripts/verification/rbac-fixture.mjs", "apps/api/dist/main.js", "apps/api/dist/dictionaries/dictionaries.service.js"],
    verification: ["仅AF-021自有新Schema合成库/三账号/API3656；初始字典为空，不迁业务分类；已有密码/角色不重置，输出实际URL/角色/忽略密码文件和核验停止命令；PREPARED不替人工，Trea不运行准备"], effects: dictionaryEffects
  }
};

const configurationEffects = { writes: [".artifacts/", ".local-data/postgres/", ".local-data/seed/", ".local-data/auth/"], services: ["owned AF-022 API:127.0.0.1:3656", "owned AF-022 logical test databases on 127.0.0.1:55433"], testDatabase: true, uniqueWriter: false };
taskRegistry["AF-022"] = {
  title: "项目分层配置与公开上下文API",
  prerequisites: taskRegistry["AF-021"].prerequisites.map(entry => ({ ...entry, files: [...entry.files, "docs/execution/AF-021.md", "apps/api/src/configuration/configuration.module.ts"], verification: [entry.id === "test-database-target" ? "真实test实例/身份/卷；AF-021已声明回归库与AF-022新合成库，原dev/test不deploy/seed、不连接原15435，不启停DB容器" : "AF-021已接收，已有配置Schema/版本关联/唯一Prisma/JWT/RBAC/审计owner；3656空闲，复用包内实现，不替换监听"] })),
  steps: [...taskRegistry["AF-021"].steps.map(entry => entry.id === "api-build" ? { ...entry, files: [...entry.files, "apps/api/src/configuration/configuration.module.ts", "apps/api/src/configuration/configuration.service.ts", "apps/api/src/configuration/configuration.controller.ts", "apps/api/src/configuration/configuration-policy.ts", "apps/api/src/configuration/dto.ts", "scripts/configuration-policy.cjs"], verification: ["真实构建唯一配置Module/Service/DTO/公开宿主消费；复用Prisma/JWT/RBAC/共享审计返回ID，Schema/两历史迁移保持"] } : entry), ...["configuration", "configuration-manual"].map(name => ({
    id: name, kind: "node-test", command: [process.execPath, "--test", "--test-reporter=" + reporterPath, "scripts/verification/" + name + ".test.mjs"], testFiles: ["scripts/verification/" + name + ".test.mjs"], files: ["apps/api/src/configuration/configuration.service.ts", "apps/api/src/configuration/configuration-policy.ts", "apps/api/src/configuration/configuration.controller.ts", "apps/api/src/configuration/dto.ts", "apps/api/src/rbac/management-access.service.ts", "scripts/verification/configuration-manual.mjs", "scripts/verification/rbac-fixture.mjs"],
    verification: [name === "configuration" ? "真实HTTP/DB：显式Seed定义不修复grant/状态；runtime选定合成项目，project>organization>global和disabled回退；六管理入口401/403/非超级全局403/伪造scope拒绝；固定schema拒绝错误类型/值/环境脚本；私有/敏感高scope不泄露低scope公开值，未知key/档案meta/敏感引用不公开，ref只校验已登记元数据不读env；乐观创建/更新并发200/409、历史版本唯一；停用项目/组织403及profile时间戳受控恢复；context能力开关只影响该端点，不安装插件/改env/运行脚本；真实audit与change双失败写回滚、移除自身trigger/function；观察实际锁等待后撤权403；断自身逻辑库503/live200恢复/零池；安全审计/版本关联，无源码探针" : "真实main三账号配置列表200/200/403及公开安全默认上下文；重复准备PID/凭据保持，错task拒绝不动API；PID/PPID/CWD/命令/birth核验后精确停止及零池"], effects: configurationEffects
  }))],
  prepareManual: {
    id: "prepare-configuration-observation", kind: "check", safe: true, scope: "owned-local-database", command: [process.execPath, "scripts/verification/configuration-manual.mjs", "prepare"],
    files: ["scripts/verification/configuration-manual.mjs", "scripts/verification/auth-manual.mjs", "scripts/verification/rbac-fixture.mjs", "apps/api/dist/main.js", "apps/api/dist/configuration/configuration.service.js"], verification: ["仅AF-022新合成库/三账号/API3656，无业务品牌/客户资料；不重置已有密码/角色，输出实际URL/角色/本机忽略密码文件和核验停止命令；PREPARED不替人工，Trea不运行准备"], effects: configurationEffects
  }
};

const secretEffects = { writes: [".artifacts/", ".local-data/postgres/", ".local-data/seed/", ".local-data/auth/", ".local-data/secrets/"], services: ["owned AF-023 synthetic loopback HTTP protocol fixture:ephemeral", "owned AF-023 API:127.0.0.1:3656", "owned AF-023 logical test databases on 127.0.0.1:55433"], testDatabase: true, uniqueWriter: false };
const secretFiles = ["apps/api/src/secret-center/secret-center.module.ts", "apps/api/src/secret-center/secret-center.controller.ts", "apps/api/src/secret-center/secret-center.service.ts", "apps/api/src/secret-center/secret-ref.ts", "apps/api/src/secret-center/secret-adapter.ts", "apps/api/src/secret-center/dto.ts", "scripts/secret-policy.cjs", "scripts/verification/secret-store-fixture.mjs"];
taskRegistry["AF-023"] = {
  title: "密钥引用解析与受控后台配置",
  prerequisites: taskRegistry["AF-022"].prerequisites.map(entry => ({ ...entry, files: [...entry.files, "docs/execution/AF-022.md", ...secretFiles], verification: [entry.id === "test-database-target" ? "真实test实例/身份/卷，已声明AF-021/022回归库与AF-023新合成库；原dev/test不deploy/seed，不连接15435，不启停DB容器" : "AF-022已接收，唯一Prisma/JWT/RBAC/分层配置/审计存在，3656空闲；密钥值只在本机忽略文件/服务端环境，未声明服务不启动"] })),
  steps: [...taskRegistry["AF-022"].steps.map(entry => entry.id === "api-build" ? { ...entry, files: [...entry.files, ...secretFiles], verification: ["真实构建唯一SecretCenterModule/SecretRefPort/env和受保护本地文件适配器，ConfigurationModule公开消费；无Schema/依赖/Web变更"] } : entry.id === "target-runtime-seed-regression" ? { ...entry, verification: ["104项配置/目标/迁移/Seed CLI回归；未知AF-024仍拒绝，历史两迁移和目标保护不放宽"] } : entry), ...["secrets", "secrets-manual"].map(name => ({
    id: name, kind: "node-test", command: [process.execPath, "--test", "--test-reporter=" + reporterPath, "scripts/verification/" + name + ".test.mjs"], testFiles: ["scripts/verification/" + name + ".test.mjs"], files: [...secretFiles, "apps/api/src/configuration/configuration.service.ts", "scripts/verification/secrets-manual.mjs", "scripts/verification/rbac-fixture.mjs"],
    verification: [name === "secrets" ? "真实HTTP/DB/文件：Seed不重置grant或状态；六入口401/403、自报permission/workspace不授予权限；DTO/非法ref/跨项目环境/任意env与文件拒绝，密码与值不回显；env/local实际解析、缺失/模板/加密密钥缺失或错误/篡改/损坏/错误namespace/越界文件失败闭合；分页和重复409；唯一端口由真实配置消费者使用，轮换下一请求新值、配置引用/version/audit同事务；清除不删除源值但立即拒绝；并发/旧版本409；全局与外scope重绑拒绝；同JWT停用/撤权和真实写锁等待后重查403；自身新库audit/change故障四类写回滚并移除自身trigger/function；断自身逻辑库503/live200恢复、零池、无源码探针" : "真实main三账号密钥列表200/200/403，真实本机合成SecretStore与凭据不回显；重复准备PID/账号/本机值文件保持，错误task归属拒绝；精确PID/PPID/CWD/命令/birth核验停止、零池"], effects: secretEffects
  }))],
  prepareManual: {
    id: "prepare-secret-observation", kind: "check", safe: true, scope: "owned-local-database", command: [process.execPath, "scripts/verification/secrets-manual.mjs", "prepare"], files: [...secretFiles, "scripts/verification/secrets-manual.mjs", "scripts/verification/auth-manual.mjs", "apps/api/dist/main.js", "apps/api/dist/secret-center/secret-center.service.js"], verification: ["仅AF-023合成库/三账号和本次自有API3656；生成或保持本机忽略SecretStore合成值，API不接收/显示真值；已存在账号/密码/角色/SecretStore不重置，输出实际URL/角色/本机文件及安全停止命令；PREPARED不替人工，Trea不运行准备"], effects: secretEffects
  }
};

const auditEffects = { writes: [".artifacts/", ".local-data/postgres/", ".local-data/seed/", ".local-data/auth/"], services: ["owned AF-024 API:127.0.0.1:3656", "owned AF-024 logical test databases on 127.0.0.1:55433"], testDatabase: true, uniqueWriter: false };
const auditFiles = ["apps/api/src/audit-log/audit-query.module.ts", "apps/api/src/audit-log/audit-query.controller.ts", "apps/api/src/audit-log/audit-query.service.ts", "apps/api/src/audit-log/audit-redaction.ts", "apps/api/src/audit-log/dto.ts", "scripts/audit-policy.cjs", "scripts/verification/audit-log-fixture.mjs"];
taskRegistry["AF-024"] = {
  title: "审计日志查询与脱敏API",
  prerequisites: taskRegistry["AF-023"].prerequisites.map(entry => ({ ...entry, files: [...entry.files, "docs/execution/AF-023.md", ...auditFiles], verification: [entry.id === "test-database-target" ? "真实test实例/身份/卷；已声明AF-021/022/023回归合成库及AF-024新库；原dev/test不deploy/seed、不连接15435，不启停DB容器" : "AF-023已接收，唯一Prisma/JWT/RBAC/AuditLog写入owner已核验，3656空闲；只接入查询和响应脱敏，不装全局重复审计拦截器，不修改历史记录"] })),
  steps: [...taskRegistry["AF-023"].steps.map(entry => entry.id === "api-build" ? { ...entry, files: [...entry.files, ...auditFiles], verification: ["真实构建唯一AuditQueryModule公开Service/Controller/DTO/投影策略和宿主消费；复用Prisma/JWT/RBAC/已有审计记录，不变Schema/迁移/依赖/Web或写入owner"] } : entry.id === "target-runtime-seed-regression" ? { ...entry, verification: ["104项配置/目标/迁移/Seed CLI回归；未知AF-025拒绝，既有目标保护/两迁移不放宽"] } : entry), ...["audit-logs", "audit-logs-manual"].map(name => ({
    id: name, kind: "node-test", command: [process.execPath, "--test", "--test-reporter=" + reporterPath, "scripts/verification/" + name + ".test.mjs"], testFiles: ["scripts/verification/" + name + ".test.mjs"], files: [...auditFiles, "scripts/verification/audit-logs-manual.mjs", "scripts/verification/rbac-fixture.mjs"],
    verification: [name === "audit-logs" ? "真实HTTP/DB：Seed显式定义不修复状态/grant，审计员只有读权限；两入口401/403、跨issuer/伪造JWT/自报permission/workspace拒绝；实际登录失败/用户创建修改写入被查询；真实恶意历史JSON/数组/未知字段与值/错误/路径/身份脱敏、原始快照不出API；分页/time+id排序/总数/边界/精确module/action/status/user/resource/correlation组合过滤，时区和闭区间/非法DTO拒绝；外workspace记录404且不返回，不能raw/export/写日志；成功GET不重复审计/改历史，RBAC拒绝沿用现有审计；同JWT撤权/停用/禁定义即时403，公开Service同事务重查；断自身逻辑库503/live200恢复/关闭零池；无源码探针、无需AI" : "真实main：三账号日志读取200/200/403，合成原始敏感样例详情200且脱敏；重复准备同PID/库/账号/JWT且不改既有样例；错task归属拒绝且API保持；精确PID/PPID/CWD/命令/birth核验停止及零池"], effects: auditEffects
  }))],
  prepareManual: {
    id: "prepare-audit-query-observation", kind: "check", safe: true, scope: "owned-local-database", command: [process.execPath, "scripts/verification/audit-logs-manual.mjs", "prepare"], files: [...auditFiles, "scripts/verification/audit-logs-manual.mjs", "scripts/verification/auth-manual.mjs", "apps/api/dist/main.js", "apps/api/dist/audit-log/audit-query.service.js"], verification: ["仅AF-024合成库/三账号和本次自有API3656；幂等保留一条明确合成审计样例，非真实凭据；原账号/密码/角色/审计样例不重置，输出实际URL/角色/本机忽略密码文件/样例ID和核验停止命令；PREPARED不是人工验收，Trea不运行准备"], effects: auditEffects
  }
};

// AF-025 remains blocked: only the explicitly assigned AF-025-A prerequisite is registered.
const clientAuthFiles = ["apps/api/src/client-auth/client-auth.module.ts", "apps/api/src/client-auth/client-auth.controller.ts", "apps/api/src/client-auth/client-auth.service.ts", "apps/api/src/client-auth/client-auth.guard.ts", "apps/api/src/client-auth/client-auth.security.ts", "apps/api/src/client-auth/dto.ts", "apps/api/src/auth/auth-errors.module.ts", "apps/api/src/auth/auth-exception.filter.ts", "apps/api/src/app.module.ts"];
const clientAuthEffects = { writes: [".artifacts/", ".local-data/postgres/", ".local-data/seed/", ".local-data/auth/"], services: ["owned AF-025-A API:127.0.0.1:3656", "owned AF-025-A logical test databases on 127.0.0.1:55433"], testDatabase: true, uniqueWriter: false };
taskRegistry["AF-025-A"] = {
  title: "客户登录与会话认证前置（不含AF-025-B生命周期）",
  prerequisites: acceptedAuthChecks.prerequisites.map(entry => ({ ...entry, files: [...entry.files, "docs/execution/AF-024.md", "docs/execution/AF-025.md", ...clientAuthFiles], verification: [entry.id === "test-database-target" ? "实际本库test实例/卷/身份；仅显式AF-013/014/024回归和AF-025-A新合成库；原dev/test不迁移/Seed，原库不连接，DB容器不启停" : "Node24/Prisma6.19/前序已接收；3656空闲；只有客户登录/会话认证前置获授权，Cookie/Key/合成密码只在Git忽略目录"] })),
  steps: [...acceptedAuthChecks.steps.filter(entry => entry.id !== "auth-manual").map(entry => entry.id === "api-build" ? { ...entry, files: [...entry.files, ...clientAuthFiles], verification: ["真实构建唯一ClientAuthModule及公开Service/Guard和宿主装配；独立CLIENT_JWT_SERVICE，复用唯一Prisma与共享安全错误owner，不改Schema/迁移/依赖/Web"] } : entry.id === "target-runtime-seed-regression" ? { ...entry, verification: ["实际宿主/配置/DB目标/迁移/Seed回归；仅显式允许AF-025-A，父AF-025和未来任务仍拒绝，不放宽原库或dev/test白名单"] } : entry), {
    id: "rbac-http", kind: "node-test", command: [process.execPath, "--test", "--test-reporter=" + reporterPath, "scripts/verification/rbac-http.test.mjs"], testFiles: ["scripts/verification/rbac-http.test.mjs"],
    files: ["scripts/verification/rbac-fixture.mjs", "apps/api/src/common/guards/admin-authorization.guard.ts", "apps/api/src/auth/auth-errors.module.ts"], verification: ["15项真实已接收RBAC HTTP/DB回归，共享错误module不破坏管理员401/403/当前数据库授权/断库恢复与关闭"],
    effects: { ...clientAuthEffects, services: ["owned AF-014 API:127.0.0.1:3656", "owned AF-014 logical test databases on 127.0.0.1:55433"] }
  }, {
    ...taskRegistry["AF-024"].steps.find(entry => entry.id === "audit-logs"),
    verification: ["14项真实AF-024审计查询/拒绝/恶意载荷/未知字段隐藏/历史不变及断库回归；仅新增已知客户登录安全元数据，不放开自由文本、邮箱或原快照"]
  }, {
    id: "client-auth-configuration", kind: "node-test", command: [process.execPath, "--test", "--test-reporter=" + reporterPath, "scripts/verification/client-auth-configuration.test.mjs"], testFiles: ["scripts/verification/client-auth-configuration.test.mjs"],
    files: ["scripts/runtime-environment.cjs", "scripts/verification/runner.mjs"], verification: ["3项实际配置/执行器：独立opt-in与DB要求、缺失/模板/共享key拒绝、关闭不索取凭据；子卡CLI支持，父/未来未知任务真实非零"], effects: artifactOnly
  }, ...["client-auth-http", "client-auth-manual"].map(name => ({
    id: name, kind: "node-test", command: [process.execPath, "--test", "--test-reporter=" + reporterPath, "scripts/verification/" + name + ".test.mjs"], testFiles: ["scripts/verification/" + name + ".test.mjs"],
    files: [...clientAuthFiles, "scripts/verification/client-auth-fixture.mjs", "scripts/verification/client-auth-manual.mjs", "scripts/verification/auth-manual.mjs", "scripts/verification/readiness-support.mjs"],
    verification: [name === "client-auth-http" ? "真实HTTP/DB：登录/会话/安全Cookie、坏凭据/DTO/Origin、跨Cookie/issuer/audience/身份/项目/算法/时效、必填会话与当前DB状态/version/归属；并发停用后无会话、持久限流并发边界、去敏审计；仅自有随机库添加并finally移除af025a_reject_login约束证明原子回滚；断自身逻辑库503/live200/恢复、缺迁移及独立启停/生产Secure头、关闭零池。无源码探针，无B接口" : "真实main/PID/CWD/命令/birth与池；合成客户HTTP登录/me和匿名401；重复准备PID/凭据保持；额外任务参数拒绝；核对PPID/归属后精确停止与零池，不清库或重置密码"], effects: clientAuthEffects
  }))],
  prepareManual: {
    id: "prepare-client-auth-observation", kind: "check", safe: true, scope: "owned-local-database", command: [process.execPath, "scripts/verification/client-auth-manual.mjs", "prepare"],
    files: [...clientAuthFiles, "scripts/verification/client-auth-fixture.mjs", "scripts/verification/client-auth-manual.mjs", "scripts/verification/auth-manual.mjs", "apps/api/dist/main.js", "apps/api/dist/client-auth/client-auth.service.js"],
    verification: ["仅AF-025-A自有合成库/两客户与管理员控制账号/API3656；输出实际URL/客户邮箱/Origin/忽略初始密码与key文件路径及核验后停止命令；既有账号/文件不静默重置，PREPARED不是人工通过，Trea不运行prepare"], effects: clientAuthEffects
  }
};

// UI-1: owner-approved finite batch; AF-025-A remains pending acceptance.
const adminSessionFiles = ["apps/api/src/auth/auth.service.ts", "apps/api/src/auth/auth.controller.ts", "apps/api/src/auth/dto/change-password.dto.ts", "apps/api/src/common/guards/jwt-auth.guard.ts", "apps/api/src/admin/admin-users.service.ts", "apps/api/prisma/migrations/20261027000000_admin_sessions/migration.sql"];
const ui1DatabaseEffects = { writes: [".artifacts/", ".local-data/postgres/", ".local-data/seed/", ".local-data/auth/"], services: ["owned acceptance API:127.0.0.1:3656", "owned fresh logical test databases:127.0.0.1:55433"], testDatabase: true, uniqueWriter: false };
taskRegistry["AF-026"] = {
  title: "UI1-01 管理员持久会话、退出/改密/停用失效",
  prerequisites: acceptedAuthChecks.prerequisites.map(e => ({ ...e, files: [...e.files, ...adminSessionFiles], verification: [e.id === "test-database-target" ? "本库独立test实例/身份/卷与目标保护；只新建本任务和声明回归验收库，原dev/test不迁移，不连接原库" : "Node24/Prisma6.19/已批准UI-1/唯一Writer；3656空闲，AF-025-A仅继承待验"] })),
  steps: [
    ...acceptedAuthChecks.steps.filter(e => !["auth-http", "auth-manual"].includes(e.id)).map(e => ["prisma-validate", "api-build"].includes(e.id) ? { ...e, files: [...e.files, ...adminSessionFiles], verification: ["实际编译本库管理员持久会话增量；保持客户身份独立和历史迁移"] } : e),
    ...["auth-http", "rbac-http", "client-auth-http"].map(name => ({ id: name, kind: "node-test", command: [process.execPath, "--test", "--test-reporter=" + reporterPath, "scripts/verification/" + name + ".test.mjs"], testFiles: ["scripts/verification/" + name + ".test.mjs"], files: adminSessionFiles, verification: ["真实已存在管理员认证/RBAC/独立客户认证回归；合成JWT引用真实登录会话，保持拒绝断言；新建回归任务库，不接管旧快照库"], effects: ui1DatabaseEffects })),
    { id: "admin-sessions", kind: "node-test", command: [process.execPath, "--test", "--test-reporter=" + reporterPath, "scripts/verification/admin-sessions.test.mjs"], testFiles: ["scripts/verification/admin-sessions.test.mjs"], files: adminSessionFiles,
      verification: ["真实HTTP/DB登录/数据库会话/退出/改密/重置/停用复用保护；坏凭据/跨域身份/过期/普通角色拒绝；本任务新库审计CHECK约束故障及finally移除证明全事务回滚；断自身逻辑库503/live200/恢复、关闭零池"], effects: ui1DatabaseEffects }
  ]
};

const browserAuthFiles = ["apps/api/src/auth/browser-session.ts", "apps/api/src/common/session-cookie.ts", "apps/api/src/client-auth/client-auth.security.ts", ...adminSessionFiles];
taskRegistry["AF-027"] = {
  title: "UI1-02 管理员浏览器Cookie与CSRF",
  prerequisites: taskRegistry["AF-026"].prerequisites,
  steps: [...taskRegistry["AF-026"].steps, {
    id: "admin-browser-auth", kind: "node-test", command: [process.execPath, "--test", "--test-reporter=" + reporterPath, "scripts/verification/admin-browser-auth.test.mjs"], testFiles: ["scripts/verification/admin-browser-auth.test.mjs"], files: browserAuthFiles,
    verification: ["真实HTTP/DB浏览器登录/独立host-only HttpOnly/Strict Cookie/生产Secure策略；Origin+会话绑定CSRF全写路由拒绝、混合凭据/跨产品Cookie/传输用途拒绝、合法写入与注销清除、日志去敏和零池；不声称TLS部署或浏览器页面已交付"], effects: ui1DatabaseEffects
  }]
};

const ui1WebFiles = ["apps/web/app/components/admin-auth.tsx", "apps/web/app/login/page.tsx", "apps/web/app/admin/page.tsx", "scripts/verification/ui1-manual.mjs", "scripts/verification/ui1-web-host.mjs"];
const ui1WebEffects = { ...ui1DatabaseEffects, services: [...ui1DatabaseEffects.services, "owned production Next Web:127.0.0.1:3655"] };
taskRegistry["AF-028"] = {
  title: "UI1-03 Web登录与服务端会话消费",
  prerequisites: [...taskRegistry["AF-027"].prerequisites, {
    id: "web-port", command: [process.execPath, "--input-type=module", "--eval", "import {assertPortAvailable} from './scripts/port-availability.mjs';await assertPortAvailable(3655);"], files: ui1WebFiles,
    verification: ["3655空闲；不停止未知进程或复用其他任务监听"], effects: { ...artifactOnly, services: ["temporary loopback availability probe:3655"] }
  }],
  steps: [...taskRegistry["AF-027"].steps, {
    id: "web-build", kind: "check", command: ["pnpm", "--filter", "@aij/web", "build"], files: [...ui1WebFiles, "apps/web/package.json", "pnpm-lock.yaml"],
    verification: ["实际Next生产构建/login及/admin，复用原Antd6.3.7表单组件，无浏览器Token存储"], effects: { ...artifactOnly, writes: [".artifacts/", "apps/web/.next/", "apps/web/tsconfig.tsbuildinfo"] }
  }, {
    id: "client-configuration-regression", kind: "node-test", command: [process.execPath, "--test", "--test-reporter=" + reporterPath, "scripts/verification/client-auth-configuration.test.mjs"], testFiles: ["scripts/verification/client-auth-configuration.test.mjs"], files: ["scripts/runtime-environment.cjs"],
    verification: ["客户独立opt-in及secret隔离、未知AF-034拒绝，未接续AF-025-B"], effects: artifactOnly
  }, {
    id: "ui1-web", kind: "node-test", command: [process.execPath, "--test", "--test-reporter=" + reporterPath, "scripts/verification/ui1-web.test.mjs"], testFiles: ["scripts/verification/ui1-web.test.mjs"], files: ui1WebFiles,
    verification: ["真实生产Next HTML/JS及API/DB readiness；重复准备保持PID与密码文件，精确停止Web/API且零池；本命令不冒充浏览器操作，Chrome交互另存CUA观察证据"], effects: ui1WebEffects
  }],
  prepareManual: {
    id: "prepare-ui1-browser", kind: "check", safe: true, scope: "owned-local-database", command: [process.execPath, "scripts/verification/ui1-manual.mjs", "prepare", "--task", "AF-028"], files: [...ui1WebFiles, "apps/api/dist/main.js", "apps/web/.next/BUILD_ID"],
    verification: ["只准备AF-028自有合成库、管理员及3655/3656服务；保持已有凭据，输出实际URL、用户名、忽略密码文件和核验停止命令；PREPARED不代表负责人验收"], effects: ui1WebEffects
  }
};

taskRegistry["AF-029"] = {
  title: "UI1-04 首条登录链集成与交付",
  prerequisites: taskRegistry["AF-028"].prerequisites,
  steps: [...taskRegistry["AF-028"].steps.filter(entry => entry.id !== "ui1-web"), {
    id: "administrator-crud-session-regression", kind: "node-test", command: [process.execPath, "--test", "--test-reporter=" + reporterPath, "scripts/verification/admin-users.test.mjs"], testFiles: ["scripts/verification/admin-users.test.mjs"], files: adminSessionFiles,
    verification: ["22项已存在真实CRUD回归，按新契约断言停用/重置永久撤销旧会话、并发最后管理员保护后重新认证，不删除旧权限/DTO/审计/事务断言"], effects: ui1DatabaseEffects
  }, {
    id: "ui1-handoff", kind: "node-test", command: [process.execPath, "--test", "--test-reporter=" + reporterPath, "scripts/verification/ui1-handoff.test.mjs"], testFiles: ["scripts/verification/ui1-handoff.test.mjs"], files: ui1WebFiles,
    verification: ["真实端口冲突拒绝且不动原监听；生产Web/API/DB登录/会话/CSRF拒绝/退出审计/过期；核验归属后重启自身API保持Web和数据库会话/凭据；重复准备不重置，精确关闭零池。Chrome观察另附，不将HTTP当浏览器"], effects: ui1WebEffects
  }],
  prepareManual: { ...taskRegistry["AF-028"].prepareManual, command: [process.execPath, "scripts/verification/ui1-manual.mjs", "prepare", "--task", "AF-029"],
    verification: ["仅AF-029合成验收库及本任务3655/3656；保持既有账号与凭据，输出真实URL/用户名/忽略密码文件/核验停止命令；只准备不代勾人工，Trea不运行prepare"] }
};

// UI-2 finite batch: targeted checks, no implied registration of future cards.
const ui2Files = ["apps/web/app/components/admin-shell.tsx", "apps/web/app/components/admin-api.ts", "apps/api/src/rbac/permissions.service.ts", "apps/api/src/menus/menu-availability.service.ts", "scripts/verification/ui2-fixture.mjs", "scripts/verification/ui2-support.mjs", "scripts/verification/ui1-manual.mjs"];
taskRegistry["AF-030"] = {
  title: "UI2-01 后台壳、动态菜单与有效权限消费",
  prerequisites: taskRegistry["AF-028"].prerequisites.map(e => ({ ...e, verification: [e.id === "test-database-target" ? "真实独立测试库目标/实例保护，仅AF030合成库" : "Node24/Prisma真实依赖及固定端口空闲；不接管未知进程"] })),
  steps: [
    ...taskRegistry["AF-028"].steps.filter(e => ["prisma-validate", "prisma-generate", "api-build", "web-build", "target-runtime-seed-regression", "runner-and-auth-configuration", "client-configuration-regression"].includes(e.id)).map(e => ({ ...e, verification: ["实际执行 " + e.id + "；新增显式UI2目标保持未知任务拒绝，构建当前服务端和Web路由"] })),
    ...["rbac-http", "ui2-shell"].map(name => ({ id: name, kind: "node-test", command: [process.execPath, "--test", "--test-reporter=" + reporterPath, "scripts/verification/" + name + ".test.mjs"], testFiles: ["scripts/verification/" + name + ".test.mjs"], files: ui2Files, verification: ["真实HTTP/数据库权限与菜单/撤权拒绝/普通空权限/超级受停用定义约束；生产Next资产与自有服务关闭；Chrome操作另附"], effects: ui1WebEffects }))
  ],
  prepareManual: { ...taskRegistry["AF-028"].prepareManual, command: [process.execPath, "scripts/verification/ui1-manual.mjs", "prepare", "--task", "AF-030"], files: [...ui2Files, "apps/api/dist/main.js", "apps/web/.next/BUILD_ID"], verification: ["仅AF030合成账号/本任务Web与API；忽略文件初始密码不回显，重复准备不重置；不替负责人验收"] }
};

taskRegistry["AF-031"] = {
  title: "UI2-02 管理员用户页与真实CRUD/凭据保护",
  prerequisites: taskRegistry["AF-030"].prerequisites,
  steps: [
    ...taskRegistry["AF-030"].steps.filter(e => ["api-build", "web-build"].includes(e.id)),
    ...["admin-users", "ui2-users"].map(name => ({ id: name, kind: "node-test", command: [process.execPath, "--test", "--test-reporter=" + reporterPath, "scripts/verification/" + name + ".test.mjs"], testFiles: ["scripts/verification/" + name + ".test.mjs"], files: [...ui2Files, "apps/web/app/components/admin-users.tsx", "apps/web/app/auth/admin-users/page.tsx"], verification: ["真实HTTP/DB分页CRUD、角色替换/受控重置、停用永久失效、401/403/CSRF拒绝、最后管理员/自我保护、审计落库与回滚；Chrome交互另附"], effects: ui1WebEffects }))
  ],
  prepareManual: { ...taskRegistry["AF-030"].prepareManual, command: [process.execPath, "scripts/verification/ui1-manual.mjs", "prepare", "--task", "AF-031"], verification: ["仅AF031合成账号及已实现用户页菜单；不重置账号、密码仅忽略文件、精确自有服务生命周期"] }
};

const ui2RoleFiles = [...ui2Files, "apps/web/app/components/admin-roles.tsx", "apps/web/app/auth/roles/page.tsx", "apps/api/src/rbac/management.controller.ts", "apps/api/src/rbac/management.service.ts", "apps/api/src/menus/menu-availability.service.ts", "scripts/verification/ui2-roles.test.mjs"];
taskRegistry["AF-032"] = {
  title: "UI2-03 角色与权限管理页及授权闭环",
  prerequisites: taskRegistry["AF-030"].prerequisites,
  steps: [
    ...taskRegistry["AF-030"].steps.filter(e => ["api-build", "web-build"].includes(e.id)).map(e => ({ ...e, files: [...new Set([...e.files, ...ui2RoleFiles])], verification: ["构建当前服务端/Web实际角色页及API路由"] })),
    { id: "ui2-roles", kind: "node-test", command: [process.execPath, "--test", "--test-reporter=" + reporterPath, "scripts/verification/ui2-roles.test.mjs"], testFiles: ["scripts/verification/ui2-roles.test.mjs"], files: ui2RoleFiles, verification: ["真实隔离PostgreSQL/HTTP角色与权限CRUD、原子授权/撤权、同会话Guard即时变化、401/403、非法选择、状态、审计和用户关联保留；没有角色权限时页面失败闭合"], effects: ui1WebEffects }
  ],
  prepareManual: { ...taskRegistry["AF-030"].prepareManual, command: [process.execPath, "scripts/verification/ui1-manual.mjs", "prepare", "--task", "AF-032"], files: [...ui2RoleFiles, "apps/api/dist/main.js", "apps/web/.next/BUILD_ID"], verification: ["仅AF032合成角色/权限、账户与已实现页面；忽略文件初始凭据不回显，重复准备不重置；人工授权动作由负责人执行"] }
};

const ui2ClosureFiles = [...ui2RoleFiles, "apps/web/app/admin/page.tsx", "apps/web/app/components/admin-shell.tsx", "apps/web/app/globals.css", "scripts/verification/ui2-closure.test.mjs"];
taskRegistry["AF-033"] = {
  title: "UI2-04 后台最小授权闭环与交接总览",
  prerequisites: taskRegistry["AF-030"].prerequisites,
  steps: [
    ...taskRegistry["AF-030"].steps.filter(e => ["api-build", "web-build"].includes(e.id)).map(e => ({ ...e, files: [...new Set([...e.files, ...ui2ClosureFiles])], verification: ["构建UI-2实际后台壳、用户/角色页、受权限保护的工作台总览"] })),
    { id: "ui2-closure", kind: "node-test", command: [process.execPath, "--test", "--test-reporter=" + reporterPath, "scripts/verification/ui2-closure.test.mjs"], testFiles: ["scripts/verification/ui2-closure.test.mjs"], files: ui2ClosureFiles, verification: ["真实独立PostgreSQL/HTTP/production Web：ready、匿名401、错误登录不设Cookie；root、用户管理员、角色管理员、只读及空权限菜单与API 200/403一致；所有已交付页面HTTP可达；应用关闭自有API连接池"], effects: ui1WebEffects }
  ],
  prepareManual: { ...taskRegistry["AF-030"].prepareManual, command: [process.execPath, "scripts/verification/ui1-manual.mjs", "prepare", "--task", "AF-033"], files: [...ui2ClosureFiles, "apps/api/dist/main.js", "apps/web/.next/BUILD_ID"], verification: ["仅AF033合成验收库/账号与本任务构建Web/API；重复准备不重置凭据，初始密码只写本机忽略文件；报告地址、角色用户名及停止方式，不输出秘密"] }
};

const dictionaryPageFiles = [...new Set([...ui2ClosureFiles, "apps/web/app/components/admin-dictionaries.tsx", "apps/web/app/auth/dictionaries/page.tsx", "apps/web/next.config.mjs", "apps/api/src/menus/menu-availability.service.ts", "scripts/runtime-environment.cjs", "scripts/database/migration.mjs", "scripts/database/seed.mjs", "scripts/verification/auth-support.mjs", "scripts/verification/readiness-support.mjs", "scripts/verification/ui2-fixture.mjs", "scripts/verification/ui2-dictionaries.test.mjs", "scripts/verification/auth-manual.mjs", "scripts/verification/ui1-manual.mjs", "scripts/verification/web-build-isolated.mjs", "scripts/verification/runner.mjs", "eslint.config.mjs", ".gitignore", "docs/development/DICTIONARY_API.md"])];
taskRegistry["AF-035"] = {
  title: "G6-01 字典分类与条目管理页面",
  prerequisites: [
    { id: "test-database-target", command: [process.execPath, "--input-type=module", "--eval", "import assert from 'node:assert/strict';import {checkDatabase} from './scripts/database/connection.mjs';const r=await checkDatabase('test');assert.equal(r.identity.database,'aij_foundation_test');assert.equal(r.identity.user,'aij_foundation_test');assert.equal(r.identity.serverPort,5432);console.log(JSON.stringify({status:r.status,target:{host:r.target.host,port:r.target.port,database:r.target.database,user:r.target.user},identity:{database:r.identity.database,user:r.identity.user,serverPort:r.identity.serverPort}}));"], files: ["scripts/database/connection.mjs", "scripts/runtime-environment.cjs", "ops/compose.test.yml"], verification: ["SELECT-only real DB identity check against the isolated loopback test target; no DDL, seed, container lifecycle or password output"], effects: { ...artifactOnly, services: ["read-only local PostgreSQL target:127.0.0.1:55433"] } },
    ...taskRegistry["AF-033"].prerequisites.filter(entry => entry.id !== "test-database-target").map(entry => ({ ...entry, files: [...new Set([...entry.files, ...dictionaryPageFiles])], verification: ["AF-035 only; validate Node/Prisma and require 3655/3656 to be free before starting this card's Web/API; never stop AF-033 PREPARED services or touch its acceptance DB"] }))
  ],
  steps: [
    { ...taskRegistry["AF-033"].steps.find(entry => entry.id === "api-build"), files: [...new Set([...dictionaryPageFiles, "apps/api/src/menus/menu-availability.service.ts"])], verification: ["真实构建Nest API及菜单页面可用目录；只增加已交付/auth/dictionaries路由，复用现有Dictionaries/Prisma/RBAC/audit owner"] },
    { id: "web-build-isolated", kind: "check", command: [process.execPath, "scripts/verification/web-build-isolated.mjs"], files: [...dictionaryPageFiles, "apps/web/package.json", "pnpm-lock.yaml"], verification: ["真实Next生产构建到apps/web/.next-af035，避免覆盖AF-033正在使用的apps/web/.next；构建脚本透传pnpm退出码"], effects: { ...artifactOnly, writes: [".artifacts/", "apps/web/.next-af035/", "apps/web/tsconfig.tsbuildinfo"] } },
    { id: "dictionary-management-page", kind: "node-test", command: [process.execPath, "--test", "--test-reporter=" + reporterPath, "scripts/verification/ui2-dictionaries.test.mjs"], testFiles: ["scripts/verification/ui2-dictionaries.test.mjs"], files: dictionaryPageFiles, verification: ["真实独立PostgreSQL/HTTP/production Next路由：菜单仅授予admin.dict.manage；匿名401、无权直调403；有权角色分页分类/条目、重复编码409、排序、停用公开过滤、被引用删除拒绝、6类审计落库；仅AF-035新逻辑库，结束只停本任务精确记录的Web/API并保留数据"] , effects: ui1WebEffects }
  ],
  prepareManual: { ...taskRegistry["AF-033"].prepareManual, command: [process.execPath, "scripts/verification/ui1-manual.mjs", "prepare", "--task", "AF-035"], files: [...dictionaryPageFiles, "apps/api/dist/main.js", "apps/web/.next-af035/BUILD_ID"], verification: ["仅AF-035新合成库/字典管理员及此卡隔离Next build；地址3655/auth/dictionaries，账号ui2-dictionary-manager，密码只在忽略文件；现有账号不重置；停止时核验本卡记录PID/PPID/CWD/命令/birth，仅停止本卡拥有服务"] }
};

const configurationPageFiles = [...new Set([...ui2ClosureFiles, "apps/web/app/components/admin-configuration.tsx", "apps/web/app/auth/configuration/page.tsx", "apps/web/app/globals.css", "apps/web/next.config.mjs", "apps/api/src/menus/menu-availability.service.ts", "apps/api/src/configuration/configuration.controller.ts", "apps/api/src/configuration/configuration.service.ts", "apps/api/src/configuration/configuration-policy.ts", "apps/api/src/configuration/dto.ts", "scripts/configuration-policy.cjs", "scripts/database/migration.mjs", "scripts/database/seed.mjs", "scripts/runtime-environment.cjs", "scripts/verification/auth-manual.mjs", "scripts/verification/auth-support.mjs", "scripts/verification/readiness-support.mjs", "scripts/verification/runner.mjs", "scripts/verification/ui1-manual.mjs", "scripts/verification/ui2-fixture.mjs", "scripts/verification/ui2-support.mjs", "scripts/verification/ui2-configuration.test.mjs", "scripts/verification/web-build-isolated.mjs", "eslint.config.mjs", ".gitignore", "docs/development/CONFIGURATION_API.md"] )];
taskRegistry["AF-036"] = {
  title: "G6-02 项目/组织配置页面与安全公开上下文",
  prerequisites: [
    { id: "node-prisma-and-ports", command: [process.execPath, "--input-type=module", "--eval", "import assert from 'node:assert/strict';import {execFileSync} from 'node:child_process';import {schemaInvocation} from './scripts/prisma-schema.mjs';import {assertPortAvailable} from './scripts/port-availability.mjs';assert.equal(process.versions.node.split('.')[0],'24');schemaInvocation(['validate']);for(const p of ['.local-data/seed/test/probe','.local-data/auth/test/probe'])execFileSync('git',['--no-optional-locks','check-ignore','--quiet',p]);await assertPortAvailable(3655);await assertPortAvailable(3656);"], files: [...new Set([...configurationPageFiles, "apps/api/package.json", "pnpm-lock.yaml", "apps/api/prisma/schema.prisma", "scripts/prisma-schema.mjs", "scripts/port-availability.mjs"])], verification: ["Node24/Prisma validate and ignore-path checks; require both host Web/API ports free before this card starts its own processes; do not stop AF-033 or another owner's service"], effects: { ...artifactOnly, services: ["temporary loopback availability probes:3655,3656"] } },
    { id: "test-database-target", command: [process.execPath, "--input-type=module", "--eval", "import assert from 'node:assert/strict';import {checkDatabase} from './scripts/database/connection.mjs';const r=await checkDatabase('test');assert.equal(r.identity.database,'aij_foundation_test');assert.equal(r.identity.user,'aij_foundation_test');assert.equal(r.identity.serverPort,5432);console.log(JSON.stringify({status:r.status,target:{host:r.target.host,port:r.target.port,database:r.target.database,user:r.target.user},identity:{database:r.identity.database,user:r.identity.user,serverPort:r.identity.serverPort}}));"], files: ["scripts/database/connection.mjs", "scripts/runtime-environment.cjs", "ops/compose.test.yml"], verification: ["SELECT-only identity check to this repository's isolated loopback test instance; no DDL, seed, password output or container lifecycle"], effects: { ...artifactOnly, services: ["read-only PostgreSQL identity target:127.0.0.1:55433"] } }
  ],
  steps: [
    { ...taskRegistry["AF-033"].steps.find(entry => entry.id === "api-build"), files: [...new Set([...configurationPageFiles, "apps/api/src/menus/menu-availability.service.ts"])], verification: ["Build current Nest host and actual configuration page menu directory; reuse existing ConfigurationService/DTO/Prisma/RBAC/audit owners, no new API or schema"] },
    { id: "web-build-isolated", kind: "check", command: [process.execPath, "scripts/verification/web-build-isolated.mjs", "AF-036"], files: [...configurationPageFiles, "apps/web/package.json", "pnpm-lock.yaml"], verification: ["Real Next production build to apps/web/.next-af036, preserving AF-033 apps/web/.next; build helper propagates pnpm exit code"], effects: { ...artifactOnly, writes: [".artifacts/", "apps/web/.next-af036/", "apps/web/tsconfig.tsbuildinfo"] } },
    { id: "configuration-management-page", kind: "node-test", command: [process.execPath, "--test", "--test-reporter=" + reporterPath, "scripts/verification/ui2-configuration.test.mjs"], testFiles: ["scripts/verification/ui2-configuration.test.mjs"], files: configurationPageFiles, verification: ["Real isolated PostgreSQL/HTTP/production Next: config menu only with admin.config.manage; anonymous401/reader403; project>organization>global source, row versions, stale/concurrent409, actual public context whitelist against synthetic private profile fields, config disable 403/re-enable200, auditVersion/AuditLog links; isolated AF-036 acceptance database only, stop only this task recorded Web/API, retain data"], effects: ui1WebEffects }
  ],
  prepareManual: { ...taskRegistry["AF-035"].prepareManual, command: [process.execPath, "scripts/verification/ui1-manual.mjs", "prepare", "--task", "AF-036"], files: [...configurationPageFiles, "apps/api/dist/main.js", "apps/web/.next-af036/BUILD_ID"], verification: ["Only AF-036 synthetic configuration manager and isolated Next build; page http://localhost:3655/auth/configuration, manager ui2-configuration-manager, password only in ignored ui2-accounts.json; never reset existing account; stop only exact AF-036 PID/PPID/CWD/command/birth"] }
};

const secretPageFiles = [...new Set([...ui2ClosureFiles, "apps/web/app/components/admin-secrets.tsx", "apps/web/app/auth/secrets/page.tsx", "apps/web/app/components/admin-list.tsx", "apps/web/next.config.mjs", "apps/api/src/menus/menu-availability.service.ts", "apps/api/src/secret-center/secret-center.controller.ts", "apps/api/src/secret-center/secret-center.service.ts", "apps/api/src/secret-center/secret-ref.ts", "apps/api/src/secret-center/secret-adapter.ts", "apps/api/src/secret-center/dto.ts", "apps/api/src/secret-center/secret-center.module.ts", "apps/api/prisma/schema.prisma", "scripts/secret-policy.cjs", "scripts/database/migration.mjs", "scripts/database/seed.mjs", "scripts/runtime-environment.cjs", "scripts/verification/auth-manual.mjs", "scripts/verification/auth-support.mjs", "scripts/verification/readiness-support.mjs", "scripts/verification/runner.mjs", "scripts/verification/ui1-manual.mjs", "scripts/verification/ui2-fixture.mjs", "scripts/verification/ui2-support.mjs", "scripts/verification/ui2-secrets.test.mjs", "scripts/verification/web-build-isolated.mjs", "eslint.config.mjs", ".gitignore", "docs/development/SECRET_CENTER_API.md"] )];
taskRegistry["AF-037"] = {
  title: "G6-03 SecretRef 管理页面与密钥值保护",
  prerequisites: taskRegistry["AF-036"].prerequisites.map(entry => ({ ...entry, files: [...new Set([...entry.files, ...secretPageFiles])], verification: [entry.id === "test-database-target" ? "SELECT-only identity check to the isolated test PostgreSQL target; AF-037 writes only its own accepted synthetic DB after this guard; no dev/old source DB or service lifecycle" : "AF-023 SecretCenter API/RBAC/audit owner and AF-036 AdminShell/configured page pattern exist; require 3655/3656 free before task-owned services; do not stop inherited listeners"] })),
  steps: [
    { ...taskRegistry["AF-036"].steps.find(entry => entry.id === "api-build"), files: [...new Set([...secretPageFiles, "apps/api/src/menus/menu-availability.service.ts"])], verification: ["Build existing SecretCenter API host and actual menu catalog; no duplicate Secret controller/service/DTO/schema owner"] },
    { id: "web-build-isolated", kind: "check", command: [process.execPath, "scripts/verification/web-build-isolated.mjs", "AF-037"], files: [...secretPageFiles, "apps/web/package.json", "pnpm-lock.yaml"], verification: ["Real Next production build to apps/web/.next-af037; preserve AF-033 .next and earlier isolated builds; helper propagates pnpm exit code"], effects: { ...artifactOnly, writes: [".artifacts/", "apps/web/.next-af037/", "apps/web/tsconfig.tsbuildinfo"] } },
    { id: "secret-reference-management-page", kind: "node-test", command: [process.execPath, "--test", "--test-reporter=" + reporterPath, "scripts/verification/ui2-secrets.test.mjs"], testFiles: ["scripts/verification/ui2-secrets.test.mjs"], files: secretPageFiles, verification: ["Real isolated PostgreSQL/HTTP/production Next: /auth/secrets route and admin.secret.manage menu, anonymous401/reader403, safe list/detail fields, create/duplicate409/check/stale409/rotate/clear with actual updatedAt, configured=false fail-closed state, attempted secretValue field rejected400 without response or log echo, persistent safe audit rows; only AF-037 acceptance DB; stop only exact recorded AF-037 Web/API and retain data"], effects: ui1WebEffects }
  ],
  prepareManual: { ...taskRegistry["AF-036"].prepareManual, command: [process.execPath, "scripts/verification/ui1-manual.mjs", "prepare", "--task", "AF-037"], files: [...secretPageFiles, "apps/api/dist/main.js", "apps/web/.next-af037/BUILD_ID"], verification: ["Only AF-037 synthetic secret-reference manager; page http://localhost:3655/auth/secrets, API http://localhost:3656/api/admin/secret-references, username ui2-secret-manager, password only in ignored .local-data/seed/test/<AF-037 database>/ui2-accounts.json; no secret value is created or printed; existing credentials never reset; stop only exact recorded AF-037 PID/PPID/CWD/command/birth"] }
};

const auditPageFiles = [...new Set([...ui2ClosureFiles, "apps/web/app/components/admin-audit-logs.tsx", "apps/web/app/auth/audit-logs/page.tsx", "apps/web/app/components/admin-list.tsx", "apps/web/next.config.mjs", "apps/api/src/menus/menu-availability.service.ts", "apps/api/src/audit-log/audit-query.controller.ts", "apps/api/src/audit-log/audit-query.service.ts", "apps/api/src/audit-log/audit-redaction.ts", "apps/api/src/audit-log/dto.ts", "apps/api/src/audit-log/audit-query.module.ts", "scripts/audit-policy.cjs", "scripts/database/migration.mjs", "scripts/database/seed.mjs", "scripts/runtime-environment.cjs", "scripts/verification/auth-manual.mjs", "scripts/verification/auth-support.mjs", "scripts/verification/readiness-support.mjs", "scripts/verification/runner.mjs", "scripts/verification/runner.test.mjs", "scripts/verification/ui1-manual.mjs", "scripts/verification/ui2-fixture.mjs", "scripts/verification/ui2-support.mjs", "scripts/verification/ui2-audit-logs.test.mjs", "scripts/verification/web-build-isolated.mjs", "eslint.config.mjs", ".gitignore", "docs/development/AUDIT_LOG_API.md"] )];
taskRegistry["AF-038"] = {
  title: "G6-04 审计日志管理页面与安全投影",
  prerequisites: taskRegistry["AF-036"].prerequisites.map(entry => ({ ...entry, files: [...new Set([...entry.files, ...auditPageFiles])], verification: [entry.id === "test-database-target" ? "SELECT-only identity check to the isolated test PostgreSQL target; AF-038 writes only its own accepted synthetic database after this guard; no dev/old source DB or container lifecycle" : "AF-024 AuditQuery API/RBAC/redaction owner and AF-036 AdminShell page pattern exist; require fixed ports 3655/3656 free before this task starts services; never stop inherited listeners"] })),
  steps: [
    { ...taskRegistry["AF-036"].steps.find(entry => entry.id === "api-build"), files: [...new Set([...auditPageFiles, "apps/api/src/menus/menu-availability.service.ts"])], verification: ["Build existing AuditQuery API host and actual menu route catalog; no duplicate AuditQuery/Prisma/RBAC/audit writer or schema owner"] },
    { id: "web-build-isolated", kind: "check", command: [process.execPath, "scripts/verification/web-build-isolated.mjs", "AF-038"], files: [...auditPageFiles, "apps/web/package.json", "pnpm-lock.yaml"], verification: ["Real Next production build to apps/web/.next-af038; preserve base and earlier task builds; helper propagates pnpm exit code"], effects: { ...artifactOnly, writes: [".artifacts/", "apps/web/.next-af038/", "apps/web/tsconfig.tsbuildinfo"] } },
    { id: "audit-log-management-page", kind: "node-test", command: [process.execPath, "--test", "--test-reporter=" + reporterPath, "scripts/verification/ui2-audit-logs.test.mjs"], testFiles: ["scripts/verification/ui2-audit-logs.test.mjs"], files: auditPageFiles, verification: ["Real isolated PostgreSQL/HTTP/production Next: /auth/audit-logs served; menu only for admin.log.read; anonymous401/reader403 on list and detail; two synthetic failed-login records written through real Auth HTTP then DB SELECT confirms persistence; API filtered pagination returns both; list/detail expose exact AF-024 safe projection and hide synthetic password, correlation raw value, identity/network/raw snapshots; unknown workspaceId returns400; retain only AF-038 acceptance data and stop only exact recorded owned Web/API"], effects: ui1WebEffects }
  ],
  prepareManual: { ...taskRegistry["AF-036"].prepareManual, command: [process.execPath, "scripts/verification/ui1-manual.mjs", "prepare", "--task", "AF-038"], files: [...auditPageFiles, "apps/api/dist/main.js", "apps/web/.next-af038/BUILD_ID"], verification: ["Only AF-038 synthetic core audit observer; page http://localhost:3655/auth/audit-logs, API http://localhost:3656/api/admin/logs; account ui2-audit-manager has only admin.log.read; password only in ignored AF-038 test database ui2-accounts.json; no secret sample copied or raw audit output exposed; existing credentials never reset; stop only exact PID/PPID/CWD/command/birth recorded by AF-038"] }
};
