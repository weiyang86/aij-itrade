# IT-B9-A 贸易分析建议服务与人工版本 — 候选交接

2026-11-29，Linear865-198；Writer `task_22f9016b3e62` / Dispatch `ctx_49d0914bbb1b`，注册目录 `/Users/lei/orca/workspaces/aij-itrade/ITRADE-B9-TRADE-ANALYSIS`，分支 `weiyang86/ITRADE-B9-TRADE-ANALYSIS`，起始 `6fcc009168a861767fe5f922a244d3cc8abf7b03`。候选以本目录唯一提交为准，精确 SHA 随 worker_done 回传；不 push、不更新公共队列/registry。

差异仅本目录 11 个新增文件：model.port/types 冻结接口，analysis-output/analysis.dto 严格输入输出，trade-analysis.service/controller 七路由与八事件，migration-proposal.sql 未执行建议，tsconfig、19 项目标测试、README 和本交接。无原 trade-recognition/model-execution/trade-reports、公共 Gate/装配/schema/迁移/锁文件修改。

实际行为：读取所选真实保存版本并绑定幂等 key；保存原模型建议与精确引文/UTF-16 偏移；request/refresh/settle 分段通过原 BusinessAccess，模型等待在业务事务外；仅原 requester refresh 原 Run。unknown/failed 原状态保留，不发起新收费 key。原成功 Run 的迟到 Trace 可一次绑定，不覆盖输出。人工 summary/title/detail 按原 id/kind 集合独立 append，expectedReviewRevision CAS 首次 0、冲突 409，保留操作者/时间；不改原文档。报告通过 `readConfirmedInScope` 重验原 Run/成功 Trace/job、保存源和指定人工历史，返回固定投影；没有新报告/文件/队列/费用 owner。

权限/日志：沿用原本人/明确分派/企业/project/workspace/synthetic 范围，SQL 同时限定真实 trade-document 与 active 父记录；所有路由 private/no-store，写路由复用同源检查。日志/审计只通过原 BusinessAccess，记录八个固定事件；业务建议、输入、凭据不进入新增日志。所有 data-gap/logistics-check 均为待核实内容，UI 显示和固定 Agent 无法律结论指令由 B/root 接收。

验证（Node v24.21.0 / pnpm 10.0.0，各命令最终 exit 0）：

- 独立 `pnpm install --frozen-lockfile --ignore-scripts`，未共享 node_modules；`node scripts/prisma-schema.mjs generate` 使用仓库无环境加载、无数据库连接的编译脚本，仅本地生成依赖。
- 在 apps/api：`node --test -r ts-node/register src/plugins/ai-itrade/trade-analysis/trade-analysis.test.ts`：19/19 PASS，精确文件不含 `._`。
- 仓库根：`pnpm exec tsc -p apps/api/src/plugins/ai-itrade/trade-analysis/tsconfig.json --noEmit`：PASS。
- 仓库根：`pnpm exec eslint apps/api/src/plugins/ai-itrade/trade-analysis --max-warnings=0`：PASS。
- 候选暂存后 `git diff --cached --check` 与精确路径核对：PASS。

测试覆盖：三种类型、全部 item kind、重叠/重复/Unicode 引文、严格 JSON/额外字段/重复 key/类型、UTF-8/UTF-16/总字节边界、真实保存历史源选择、key 不能改绑、迟到源/Trace、Run 状态进展与 failed/unknown、不占模型等待事务、撤权/身份/源变化拒绝落库、requester-only refresh、人工多版本/CAS/身份集合/历史分页、报告可信源与损坏 JSON 拒绝、审计/append 回滚、同源/私有头。内存 SQL/Gate/模型替身不等于真实授权/DB/provider 验收。

过程失败已修复：独立安装后首个 strict 因未生成 Prisma Client 失败，使用上述纯编译脚本后通过；首轮测试编译有测试 getter 被 assert 缩窄为 never，修复测试类型后通过；自查补迟到 Trace 和 kind 非字符串拒绝并复验通过。Git 一直提示共享原仓 `._pack-*.idx` non-monotonic 噪音，读取/精确暂存提交可工作，未触碰该只读来源文件。

未测/未运行：真实 DB（包括 SQL 建表/触发器/并发与回滚）、真实 HTTP/页面、真实模型/额度、公共 `verify:task`、v1/v2/v3 报告完整回归均由 root 独占；本 Worker 不启动服务，故无声称运行的访问地址。没有本卡内阻塞，候选通过不代表正式 CODE_VERIFIED 或负责人接收。

Root 下一步：精确接收本候选；登记 controller/provider、原 Gate 八事件与入口拒绝 params.id 审计；固定 Agent adapter 三输入保持 text/fieldsJson UTF-8/UTF-16 6000/4000、三个值 UTF-8 字节和 ≤9000；审查迁移建议并独占 DB；原 Report owner 在同一授权事务调 `readConfirmedInScope(scope,recordId,analysisId,reviewRevision)`，核对报告 sourceRevision 与投影一致后调用 B 纯快照函数。v3 唯一性及旧不可变触发器、公共任务注册/正式 verify:task、真实成功/拒绝路径与 OWNER_CHECK_PENDING 记录由 root 串行完成。

建议人工验收：保存文本/人工字段的 contract、invoice、packing-list 各一份；发起分析、读取历史/刷新同 Run、保存人工版本 1/2 并重读 1；以过时 expectedReviewRevision 确认应 409，切换企业/成员/撤权应拒绝；修改原文档后仍能读取绑定历史源，原建议/文档/人工历史不被迟到结果覆盖；指定 analysisId/reviewRevision 生成原 owner 的 v3 报告，旧 v1/v2 读取导出保持，缺失/错配/未确认/越权来源拒绝。实际 HTTP/页面地址以 root 本批真实启动记录为准。

STOP：候选提交后本 Writer 停止写入并释放目录，后续仅按总控新派工处理；未擅自续卡。
