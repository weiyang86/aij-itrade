# IT-B7-A 复用AIJ模型执行链的营销业务桥接

候选状态：TARGET_VERIFIED / OWNER_CHECK_PENDING。基线 `e019fda911850b493007611dce27e122fbf95e6b`；Run `run_ea85fb033593`，Task `task_fa63b8422bc3`，Dispatch `ctx_2a4961b6a71e`；独立卡865-182。Writer 注册目录 `/Users/lei/orca/workspaces/aij-itrade/ITRADE-B7-MODEL-BRIDGE`，分支 `weiyang86/ITRADE-B7-MODEL-BRIDGE`。已先读 AGENTS 第0节与 B6 交接中的模型运行缺口、门禁合同和有效证据。

## 实际 diff 与边界

新增 `apps/api/src/plugins/ai-itrade/model-execution/` 的 types/index、服务、目标测试、局部 tsconfig 和 README；另新增本候选记录，共7文件。唯一业务适配调用原 AiCenterRunService，固定 Agent/文本 prompt v1；严格输入与可信 scope 投影、原项目匹配、Run前后归属/快照校验、安全结果/原Trace映射。不写AIJ执行/队列/成本/Trace owner，不新建数据库真值。

数据库/schema/迁移零改动、零DB连接；未创建公共接口或菜单；未改 Controller/Guard/module/filter、registry、正式队列、锁文件、环境或原 Foundation。没有启动服务、HTTP访问地址或收费请求，没有读取.env.local或其他真实凭据；API权限继续由原workspace.ai.execute/read和业务门禁双层负责。无新增应用日志；错误正文/输入/prompt/SecretRef不透传。

## 验证与失败

独立离线锁定安装通过；Node24.22.3/pnpm10.0.0，本工作区依赖独立。`@aij/contracts build`、`@aij/runtime-contracts build` 和当前schema的本地 `prisma generate` 通过，均为本地生成、不写数据库；执行命令见[目录 README](../../../../apps/api/src/plugins/ai-itrade/model-execution/README.md)。

- `TS_NODE_PROJECT=apps/api/src/plugins/ai-itrade/model-execution/tsconfig.json node --test -r ts-node/register apps/api/src/plugins/ai-itrade/model-execution/marketing-model.test.ts`：最终16/16通过，模拟DB/队列/provider，不是收费调用证据。包含原AiCenterRunService实际submit/read方法的幂等、权限、pending/running与terminal-job reconciliation检查。
- `pnpm exec tsc --noEmit --project apps/api/src/plugins/ai-itrade/model-execution/tsconfig.json`：通过，strict；原 AiCenterRunService 赋给桥接结构driver的编译兼容检查也通过。
- `pnpm exec eslint apps/api/src/plugins/ai-itrade/model-execution --max-warnings=0`：通过。
- `git diff --check`：通过。Git有既存AppleDouble `._pack-*.idx` non-monotonic警告，未修复共享.git；真实命令退出状态和最终SHA回读单独核对。

首次14项中13通过、原submit夹具漏配configuration.approvedBases导致1失败；补齐模拟依赖后14通过，再新增原terminal-job结算与返回runId/Agent注入用例，最终16通过。没有隐藏失败、绕过权限或跳过断言。

## 总控装配与剩余验收

构造 `new ITradeMarketingModelService(prisma, originalRuns, plugins)` 并绑定 `ITRADE_MARKETING_MODEL`。可通过ModuleRef延迟使用唯一AiCenterRunService保持配置宿主兼容；不要新建原owner。B必须在业务gate提交前检后调用桥接，随后单独gate重检并关联原任务/版本/审计；不在持有scope.tx时调用嵌套admission。相同用户其他营销任务的Run关系、expectedRevision和稳定幂等键归B，桥接只负责固定Agent/当前项目/Workspace/member。

已于开工10分钟内邮件交出最小环境、目录、权限、导出合同和reconciliation核验；后续交出types.ts固定prompt常量、实际Trace字段与官方模型/计价证据。root已经回信选择deepseek-flash、原SecretRef/目录、8192/1500、人民币峰值预算模型、项目/Workspace各1元，以及原预算owner的cap20和通用legacy读取拒绝名单；这些均未在本候选修改或验收。原单进程worker并发1，不代表多宿主全局上限；原费用只有内部估算，本桥接只返回provider_reported实际金额（当前provider不报金额则缺省）。

共享建议：当前iTrade Filter不保留410/429或MODEL错误码，root可串行补固定映射或接受通用503，按真实HTTP验证。目录前检与原admission非同事务；v1配置须冻结，若要求配置竞争也必须排队前拒绝，应在原admission配置锁内支持expected-prompt约束，不能外层持锁包装。原read内部已有活跃Job安全保护，不需修改。

未运行正式verify:task、真实PG/HTTP/页面/会话与业务门禁重检、收费成功/失败/超时/限流/并发/20次及金额预算、实际上游响应模型/usage；root在独立test顺序完成。人工验收：受权企业记录提交→queued→read running/succeeded→人工复核草稿；同键重试同run，异输入409；错Agent/项目/成员/Workspace及被撤权拒绝；pending/running读取不改失败；unknown明确结果不确定且不换键自动重发；Trace/token来源可对照，内部估算不冒充发票。只有保存并重新打开任务后仍能关联正确Run、成功与拒绝审计提交后才开放入口。

候选提交标题逐字 `IT-B7-A 复用AIJ模型执行链的营销业务桥接`；实际SHA通过最终worker_done回传，不在文内自引用。未push、未改dev；正式verify:task/队列/集成由root负责。Writer完成候选后明确 **STOP**，不继续写入；总控可精确接收并释放席位。
