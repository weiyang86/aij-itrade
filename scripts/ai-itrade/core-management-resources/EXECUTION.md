# 865-170 B4/B 候选执行记录

日期：2026-11-28 Asia/Shanghai。状态：CANDIDATE_TARGET_CHECKS_PASS，候选提交/交接后 Writer STOP；批次出口仍由总控决定 OWNER_CHECK_PENDING，不是 CODE_VERIFIED 或 Linear Done。

## 身份与范围

- 任务名：`[IT-B4/B] 装配底座核心管理菜单与可用能力`。
- Run `run_ea85fb033593`；Task `task_bb52f1a08d54`；Dispatch `ctx_30896d73a7bd`；terminal `term_ff65ee63-b2b0-41b9-b8dd-b1165f693a67`。
- Orca 实际 Worktree：`440b3301-71fb-42cf-a741-5b151f50a11b::/Users/lei/orca/workspaces/aij-itrade/ITRADE-B4-CORE-MENUS`，instance `dc436c99-15a6-4ea9-996b-030c77f1fb85`。
- 分支 `weiyang86/ITRADE-B4-CORE-MENUS`；起始 HEAD `260e8f3d137af3ecb134a70e81b67e3ee507bb82`，与业务起点一致；origin 为 `https://github.com/weiyang86/aij-itrade.git`，Foundation remote 只读推送地址 disabled。
- 起始工作区干净，无继承修改；唯一 Writer 自己完成，无 helper/subagent。先读主仓绝对路径 B4 CONTRACT 与 AGENTS，执行只限本新目录。已向总控发送快速复用清单（`msg_987f7a293749`）。

## 实际差异

全部为 `scripts/ai-itrade/core-management-resources/` 新增：

| 文件 | 内容 |
| --- | --- |
| resources.mjs | 10 个原有固定权限投影、1 目录/6 menu 声明、起点 provenance |
| plan.mjs | 声明范围/path allowlist 和完整快照冲突拒绝；只产出 create 计划 |
| runner.mjs | 默认 read-only plan、显式 apply；Prisma 同事务身份复核、锁、全验后写与清理 |
| main.mjs | 既有 withTestDatabase 保护的 CLI，参数拒绝和错误脱敏；导入无连接副作用 |
| plan.test.mjs / runner.test.mjs / source.test.mjs | 纯边界、真实入口实现的内存事务替身及源契约核对 |
| tsconfig.json | 4 个实现文件的局部 strict checkJs/noEmit，实际生成的 PrismaClient 类型 |
| README.md / EXECUTION.md | 六类复用清单、准确语义/条件、总控使用/验收和本记录 |

潜在数据库影响仅显式 apply 后插入缺失 SysPermission/SysMenu；空替身计划为 17 create、重复 0。Worker 未读取或复制凭据、未连接 PG、未执行 apply/seed/migrate、未启动服务；接口/页面实现和现有权限/授权解析保持原 owner，新增菜单仍经 MenusService.mine 过滤。脚本不写审计表；页面操作沿用原审计 owner。无 policy/API/路由/schema/registry/锁文件/正式 RUN 差异。没有可声称已运行的访问地址。

## 来源核对

以下证据均来自业务仓起点 `260e8f3d137af3ecb134a70e81b67e3ee507bb82`，未从轻企或 Foundation 另库复制环境/代码。历史来源/许可沿用仓库 SOURCE_PROVENANCE，不新增发布授权。

- 六个 `apps/web/app/auth/{admin-users,roles,clients,dictionaries,configuration,audit-logs}/page.tsx`；`apps/web/app/components/admin-{users,roles,client-directory,dictionaries,configuration,audit-logs}.tsx`。
- `apps/api/src/admin/admin-users.{controller,service,module}.ts`；`apps/api/src/rbac/{management.controller,management.service,permissions.service,management-access.service,rbac.module}.ts`。
- `apps/api/src/admin-clients/admin-client-directory.{controller,service}.ts`；`apps/api/src/dictionaries/dictionaries.{controller,service}.ts`。
- `apps/api/src/configuration/{configuration.controller,configuration.service,configuration.module,external-services.controller}.ts`；`apps/api/src/audit-log/audit-query.{controller,service}.ts`。
- `apps/api/src/menus/{menus.service,menu-availability.service,menu.dto}.ts`；`apps/api/src/common/guards/{admin-authorization,permissions}.guard.ts`；`apps/api/src/app.module.ts`；`apps/api/src/prisma/prisma.service.ts`；`apps/api/prisma/schema.prisma`。
- `scripts/{admin,rbac,client-directory,dictionary,configuration,secret,audit,base}-policy.cjs`；`scripts/database/seed.mjs:143` 的 api/core 投影及 `:171` 的管理员完整 literal。
- `scripts/ai-itrade/{account-status-resources,test-database,test-config,test-seed}.mjs`；`scripts/runtime-environment.cjs`；`scripts/prisma-schema.mjs`；根 package.json 与 eslint.config.mjs。

## 实际验证

1. `pnpm install --frozen-lockfile`：PASS，工作区独立 node_modules，未改 manifest/锁文件。pnpm 提示若干依赖 build scripts 未执行，未为此更改全局策略。
2. `node scripts/prisma-schema.mjs generate`：PASS，现有 compilation-only wrapper，忽略真实环境、指向端口 1 占位 URL，不连接数据库；Prisma 6.19.3 Client 生成于本工作区 node_modules。
3. `node --test scripts/ai-itrade/core-management-resources/*.test.mjs`：PASS，17/17（纯声明与内存替身，不是 PostgreSQL）。
4. `pnpm exec tsc -p scripts/ai-itrade/core-management-resources/tsconfig.json`：PASS，strict/checkJs/noEmit，覆盖 resources/plan/runner/main。初次检查曾因假设 apps/api/node_modules 的导出路径而失败，已改为实际包解析 `@prisma/client`，复验通过。
5. `pnpm exec eslint scripts/ai-itrade/core-management-resources --max-warnings=0`：PASS，0 warnings。
6. 只读自查：事务中无 update/upsert/delete 或 role grants 操作；apply 在所有快照校验后才进入 create；同一事务 table locks 保护非唯一 parent/owner 谓词；READ COMMITTED 避免等待锁前身份 SELECT 固化旧资源快照。候选仅新增允许目录，`git diff --check` 在交接前执行。

Git 只读 status/rev-parse 出现既有外置仓 pack 的 `._pack-*.idx non-monotonic index` 告警，返回的 HEAD/分支和文件状态可读取；未改该外部索引文件。候选提交若被该问题阻止会如实交接，不作越界清理。

## 未测、条件与交接

没有执行真实 PG/SQL 锁或回滚、HTTP 成功/401/403、菜单 tree、浏览器页面、保存读回、审计、正式 verify:task IT-002-B 或重型 build。自查不是独立复核，所有这些均待总控串行验收；README 列出确切步骤和六类所需权限/flags/context/secretRef 条件。

旧核心菜单如占用六条路径但 id 不同，或停用/软删/归属冲突，会拒绝整个批次；这是需要总控决策的精确条件，不会自动移动/接管/恢复。普通角色未获 grant 时继续拒绝；本脚本不补授权。Foundation `224a2d3735ca20579b1fe2603bfb228b07a51c16` 的额外只读比对未使用，本次不依赖其未核验实现。

本地候选允许按正式标题提交，仅包含本目录；SHA 和精确 diff 由提交后的交接消息给出。不 push、不改 Linear Done、不写正式队列或 registry。接收依赖：总控接到本 Writer 明确 STOP 后审 SQL/权限/锁策略、精确集成、登记并通过新门禁 IT-002-B 后再给真实依赖 Task ID。Writer 在 worker_done 后停止写入。
