# 865-173 候选执行与 STOP 交接

- 正式标题：`[IT-B4/E] 验证独立文件存储与底座文件入口`。
- Task `task_7a5fbee0470d` / Dispatch `ctx_152d36915d71` / Run `run_ea85fb033593`。
- Worktree `440b3301-71fb-42cf-a741-5b151f50a11b::/Users/lei/orca/workspaces/aij-itrade/ITRADE-B4-FILES`；instance `96ed259f-24d3-4f17-ab3e-881390f25f7f`；branch `weiyang86/ITRADE-B4-FILES`。
- 指定起点与开工 HEAD：`579c9b8d34287222ba972056a412aaad5f861406`，开工 status 干净。origin 为 `weiyang86/aij-itrade`；foundation push 为 disabled，只读源提交见 PROVENANCE。
- 前置集成依赖：I-169 `task_9abb8940dca5`、I-170 `task_490473057258`、I-171 `task_344419eb79ae`，派工声明 completed；本候选不重写依赖或正式队列。
- Writer：本派工 Codex 独占；未派子代理。仅新增本目录文件；无现有 tracked 文件修改。

## 精确 diff 范围

| 新文件 | 内容 |
| --- | --- |
| resources.mjs | 固定一权限/一顶层菜单、来源和派工身份 |
| plan.mjs | 纯插入计划与固定声明、碰撞/停用/软删/归属/子项/上限拒绝 |
| runner.mjs | 同一 guarded PG 连接、只读 plan、显式 apply、事务身份复核/锁/参数化 insert/回滚 |
| main.mjs | 惰性 withTestDatabase 入口、参数拒绝、控制台错误去敏 |
| http-contract.mjs | 纯 HTTP 目标/响应/列表安全边界 |
| verify-http.mjs | 总控独占真实验收准备，默认无副作用、显式 --execute |
| plan.test.mjs | 固定范围、幂等/冲突、B planner 共存回归 |
| runner.test.mjs | 事务替身、锁顺序/回滚/身份边界、惰性/参数路径 |
| http-contract.test.mjs | HTTP 纯边界拒绝及现有源码合同核对 |
| tsconfig.json | 五个生产入口/纯模块 strict checkJs；无全局 tsconfig 改动 |
| README.md | 已有复用事实、缺口、接口、总控验收步骤与限制 |
| PROVENANCE.md | 指定 Foundation 文件逐字比对 SHA-256、业务源码证据 |
| EXECUTION.md | 本记录与 Writer 停止交接 |

数据库影响仅为 root 显式 apply 时最多插入一条 sys_permission/一条 sys_menu，绝无授予角色；真实验收另有明确合成上传和同库 foreign FileAsset 样本。API/页面实现、认证/RBAC/文件归属/审计实现、schema/migration/lock/env/registry 均无改动；无新运行地址。顶层菜单是元数据可见性变化，仍依赖既有 API/page 权限。

## 已执行验证

环境 Node 24.21.0、pnpm 10.0.0。独立 offline frozen install `--ignore-scripts` 成功；锁文件未改，未共享依赖或拷贝凭据。

| 命令 | 结果 |
| --- | --- |
| `node --test scripts/ai-itrade/file-reuse/*.test.mjs scripts/ai-itrade/core-management-resources/*.test.mjs` | 33/33 通过，E 16 + B 17；无实际 DB/HTTP |
| `pnpm exec tsc -p scripts/ai-itrade/file-reuse/tsconfig.json` | strict checkJs 通过 |
| `pnpm exec eslint scripts/ai-itrade/file-reuse --max-warnings=0` | 通过 |
| `node scripts/ai-itrade/file-reuse/verify-http.mjs` | PREPARED_ONLY，无真实请求 |
| `git diff --check` / 范围检查 | 交付前核对，仅本目录新文件 |
| 定向 Foundation `git show 224a2d3:<path>` 与业务 bytes 比对 | 十个指定文件一致 |

未运行：实际 main plan/apply/重复 PG、真实 HTTP/存储/UI、正式 IT-002-C、重型 build、所有无关 AF。测试替身不冒充真实 PG/HTTP。Worker 未读取任何私有配置/凭据、未启动或停止服务、未触碰 Foundation 环境/进程/数据库、未做 DB/存储写。

发现既有文件 owner 没有上传/下载专用审计事件；保留此缺口，真实 HTTP 准备只验证现有登录和拒绝审计去敏，不新造日志真值。Git 操作出现外置盘 AppleDouble `._pack-*.idx` non-monotonic index 告警，HEAD/status/定向对象读取仍成功；未清理或修改共享 .git。

## 接收条件与停止写入

候选仅目标通过，真实验收待总控；不等于 CODE_VERIFIED、负责人接收或 Linear Done。候选提交按正式标题，本地候选 body 明确上述限制；候选 SHA 由交接消息提供。无 push。

总控接收后在原 root 审查 SQL/脚本，登记并执行 IT-002-C、受保护 plan/apply/重复、保持 B 实际幂等为零，显式真实 HTTP 和 `/auth/files` 页面验收；运行方式和保留样本见 README。后续依赖应引用总控实际 E 集成 Task ID，不能引用本候选冒充完成 115/112。

**STOP：候选写入与目标校验结束后，本 Writer 明确停止本目录的一切写入并交回总控；无自动续跑。**
