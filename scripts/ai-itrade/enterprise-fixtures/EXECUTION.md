# 865-163 / IT-005/S2 候选执行记录

- 唯一 Writer：本 Orca dispatched Codex；仅写 `scripts/ai-itrade/enterprise-fixtures/**`。
- Run `run_ea85fb033593`；Task `task_72b0e045911c`；Dispatch `ctx_90f65d29cb63`；terminal `term_1ddfc168-9467-4b55-84b1-a67b1b7ed937`。
- Worktree `440b3301-71fb-42cf-a741-5b151f50a11b::/Users/lei/orca/workspaces/aij-itrade/ITRADE-B3-FIXTURES`；instance `9d333191-1772-4e47-bdea-7acacd777843`；branch `weiyang86/ITRADE-B3-FIXTURES`。
- 起点 `924a78d16852847f8299ebbeaa18f2b7398326ad`，初始 clean；origin 为 `https://github.com/weiyang86/aij-itrade.git`。用户 B3/C1 明确授权此本地 dev 起点、隔离子 Worktree 和候选提交；Foundation remote 保持只读。
- 已读取 AGENTS、四份冻结基线（两 HTML 的相关企业/权限区域和两附件）、manifest、B2、现有 test-config/database/seed 与核心 schema/正式注册。未改正式队列、registry、schema、迁移、依赖 manifest/锁文件、dev 或 Linear。
- 按总控 mail `msg_3a5dcbe0b30f`，C1 四表已由总控部署；本模块 INSERT 显式填写 enterprise/scoped_record 的 updated_at。该 mail 是总控证据，非 Worker DB 验证。

## 实际差异及影响

新增纯 fixture/seed/ownership 计划器、固定参数化 SQL repository、复用 withTestDatabase 的 main/CLI、局部 TS 检查配置与目标测试。新增 SQL 行预期为 3 B 账号、6 专用角色及首次 read grants、4 新会员、2 显式企业、6 home、6 记录/2 分派，另有 base0～2 的 3 次已知 legacy 会员角色迁移；原四账号及 outsider 不改密码或状态。纯假 repository 首次计划是 35 insert、3 transition，重复为 0/0；此数字不冒充真实数据库结果。既有专用角色的缺失 grants 不补回，已建立的映射不能自动改派或补回撤权。

没有新增 HTTP、UI、正式权限码或服务启动；日志仅计划/计数/固定拒绝。实际数据库行数、FK、锁和真实授权结果待总控验收。访问地址本任务未启动或验证。下一依赖为总控精确接收候选、正式注册/verify:task、数据库串行验收及与 API/UI Worker 集成，随后负责人 OWNER_CHECK_PENDING；本地提交不等于正式接收。

## 本地验证

独立 `pnpm install --frozen-lockfile --ignore-scripts` 成功，Node `v24.22.3`（`/opt/homebrew/opt/node@24/bin`）、pnpm `10.0.0`，本 Worktree 自有 node_modules，无复制/共享或符号链接到其他工作区。未运行依赖生命周期脚本、未生成/复制凭据、未读取本机私密 test 文件、未连接数据库或启动/停止服务。

目标测试、局部类型、局部 lint 和 JS 语法检查以提交前最终输出为准；覆盖两企六记录、本人/明确分派/私有语义、未知/停用身份和角色、重复/冲突/错项目、事务回滚、撤权不修复、参数化 SQL 及导入无入口副作用。所有 repository 均为有限假实现，真实 PG/HTTP/浏览器验收 NOT_RUN。正式 `verify:task IT-005` 未运行：此起点 registry 仍登记 S1，Worker 无权改为 S2 或执行总控独占 DB 链。

最终本地检查：`node --test scripts/ai-itrade/enterprise-fixtures/fixtures.test.mjs` 55/55 PASS（0 skip/todo/fail）；`pnpm exec tsc -p scripts/ai-itrade/enterprise-fixtures/tsconfig.json` exit 0；`pnpm exec eslint scripts/ai-itrade/enterprise-fixtures --max-warnings=0` exit 0；main/repository 的 `node --check` 均 exit 0。`git diff --check` exit 0；暂存后再做候选范围及 whitespace 检查。上述命令使用指定 Node/pnpm，不涉及数据库。Git 既有 AppleDouble pack index 警告可复现，未清理共享 .git，未影响 HEAD/状态读取。候选提交完成后 Writer STOP，不 push、不续卡；SHA 由 worker_done 交接回读，避免提交内自引用。
