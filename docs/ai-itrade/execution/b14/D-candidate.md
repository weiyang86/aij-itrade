# IT-B14-D 共享问答PDF与贸易协作契约验收工具

状态：**TARGET_VERIFIED_CANDIDATE / STOP**。仅工具候选，不是业务模块/父卡 Done、真实 HTTP 或正式 CODE_VERIFIED；B13 `task_0a043fc1c4bf` 代码前置及 OWNER_CHECK_PENDING 原样保留。候选完整 SHA 以本次 worker_done 和 `git rev-parse HEAD` 回读为准，不 push、不部署、不续片。

## 本次身份与定向来源

- 唯一 D Writer；Linear865-237；Run `run_ea85fb033593`；Task `task_c57ca7b7055d`；Dispatch `ctx_6730c51a267c`；terminal `term_6191db3e-22c2-4cf5-8c29-3634bc6ea3b4`。没有子 Agent、其他 Worker 控制或重型构建。
- 注册目录 `/Users/lei/orca/workspaces/aij-itrade/ITRADE-B14-CONTRACT-TOOLS`，分支 `weiyang86/ITRADE-B14-CONTRACT-TOOLS`；干净起点 `d232a7609616d38a0a22284c48f46489fef45bf9`，C 已接收。origin `https://github.com/weiyang86/aij-itrade.git`；foundation push disabled；未切分支或操作远端。
- 只读取 AGENTS、B13/M/M1 与合同必要区、B14/C 交接、原 Service/DTO/Controller/exception filter、原客户端 adapter/state/model/fence、原 B9 helper 和精确 FileAsset/知识旁路路由。未读取 Foundation 原仓、私有配置或凭据。
- A 源样本定向只读 `/Users/lei/orca/workspaces/aij-itrade/ITRADE-B14-SHARED-QUESTIONS/.../shared-knowledge-questions/contract-sample.ts::serializedContractSample()`；实际源 HEAD `6c8c8a3195730d724cc03b207dd9ca7e0a6ae3ba`。协调消息 `msg_74e14ba60fa1` 确认 A 已 STOP 接收为 root `f02f924`，C 已接收为基线 `d232a76`；root 集成后工具默认使用本仓正常路径，无外部目录硬编码。
- Node `v24.21.0`、pnpm `10.0.0`。本树独立 `pnpm install --frozen-lockfile --ignore-scripts`；原 `node scripts/prisma-schema.mjs generate` 仅生成本树依赖中的编译类型，跳过 env/凭据、使用端口 1，无 DB 连接。没有共享 node_modules、修改 manifest/lock 或操作运行进程。

## 精确差异

仅新增以下五个文件；没有改实现目录、公共脚本/registry/正式队列/schema/环境/数据库/dev：

| 文件 | 实际差异 |
| --- | --- |
| `scripts/ai-itrade/b14-tools/contracts.mjs` | 显式运行 A/C/错误合同；真实 A Service/DTO projection 样本→真实 adapter/model/state/fence 导出；C 原实际 Controller producer 目标测试→原样本→公开 adapter/state；实际 filter 的 8 类错误→两真实 adapter。另提供 HTTP 实际响应的原 A/C 消费器，未建立第二套 schema/实现 |
| `scripts/ai-itrade/b14-tools/http.mjs` | 63 项源路由定向矩阵（shared 32、pdf 7、trade 24）；可注入真实 request 或已有 B9 helper。导入纯净，默认 plan 0 请求，只有 root `--execute --bindings` 执行；缺任一 case/实际消费者/证据前置 NOT_RUN。原 `/me` 身份、CID、错误无正文/下载、逐项原审计和零新模型账本强断言，构造 Response 不得当真实网络 |
| `scripts/ai-itrade/b14-tools/tools.test.mjs` | 6 项工具拒绝/报告目标：纯导入/dry 不读 bindings、不自动 HTTP；显式执行缺绑定失败；缺证据不认证；端口替身始终 PORT_TEST_ONLY；构造 Response 伪报 real-http 失败；错误 CID/status/audit/模型账本/路径不能通过；B 缺口不跳过 |
| `scripts/ai-itrade/b14-tools/README.md` | root 可复现命令、注入接口与原 helper 适配、合成身份/真实源版本/已有模型结果前置、63 项顺序与人工核验、B 实际合同接入口、未测与收尾边界 |
| 本文 | 本卡来源、验证、缺口、影响与 STOP 交接 |

A 合同为 `SharingPage {items,total,page,pageSize}`，C 候选是非分页 `{members}`；6 个 C 和 13 个 A 负样本从实际响应做最小破坏，含数组/分页错配。没有自己写 schema 再校验自己。C 原内部 validator 未导出，使用真实 ClientApi 端口注入和 `createTradeCollaborationApi` + 公开状态控制器；A 使用原 model 导出并走真实 adapter/state。样本端口不能证明认证、Gate、真实 DB、HTTP 或模型通过。

HTTP 使用原 route 源码：共享 replace/withdraw 后 history 排除旧问题及 detail/source/export/插件通用/原 owner/两种 citation 旁路；两企业、作者、独立审核者、普通/query-only/无权/匿名；query 不附赠 execute/operate/export。贸易 manager assign→被分派者按独立权限操作原文档/读既有 analysis/report/下载→revoke→同 session 后续 read/write/analysis/report/export/file 拒绝，分派不能授 FileAsset。实际文件下载是 `/client/files/:id`，不是 `/download` 子路由。

原 FileAsset 和 citation 的错误 owner 与插件 filter 不同；公共 B9 helper 对部分原路径有更窄错误假定，本片不改 helper。`createB9Request` 对这些原路径要求 root 注入**真实原始 Response** coreRequest，工具核验原安全 envelope/CID header；插件还严格核验 error.correlationId。root 须按说明绑定实际原权限/审计/账本，禁止无条件 true 或重新包装 Response 绕过断言。

## 验证结果

| 实际命令 | 结果 |
| --- | --- |
| `pnpm install --frozen-lockfile --ignore-scripts` | PASS，802 独立依赖、锁文件未改 |
| `node scripts/prisma-schema.mjs generate` | PASS，编译类型；无 DB/env |
| `node --test scripts/ai-itrade/b14-tools/tools.test.mjs` | PASS，6/6；合成 transport 仅工具自测，不是真实 HTTP |
| `node scripts/ai-itrade/b14-tools/contracts.mjs --shared-root /Users/lei/orca/workspaces/aij-itrade/ITRADE-B14-SHARED-QUESTIONS` | A PASS（13 负样本、非空/空/分页/提交/详情/原文/导出），C PASS（原 Controller producer 实际 1 项 PASS、6 负样本、read/assign/revoke/空候选），errors PASS（8 状态×2 adapter）；PDF NOT_RUN，因此整体正确退出 **2**，不伪报总 PASS |
| `node scripts/ai-itrade/b14-tools/http.mjs` / `--group trade` | 只读计划，NOT_RUN、0 请求；不导入执行 bindings |
| `pnpm exec eslint scripts/ai-itrade/b14-tools --max-warnings=0` | PASS，0 warning |
| `git diff --check` | PASS；提交前再核对精确暂存范围 |

首次目标自测发现原 FileAsset 是三字段错误 envelope，与插件 CID error 不同；修正工具按实际 owner 分开核验。最初 C producer reporter 未固定导致通过数读不到，改显式 TAP 并断言恰有 1 目标通过。错误适配使用公开 ClientApi 的 status 端口，不硬 require ESM SDK 或复制其实现。修复后上述目标与定向 lint 均通过。

## 未测、root 缺口与交接

- **PDF NOT_RUN**：B 实际 producer/客户端尚未提供，不编造 DTO、页码、parser、限额或解析响应；HTTP PDF 五项解析合同状态留空。root 接收 B 后按 README 接入 `runPdfContracts`、实际 status manifest 和实际 `pdfContract.validatePayload`，损坏/无文字/超限、UTF16 非 BMP 页码、真实文本与下载均必须真的执行；缺项继续 NOT_RUN。
- **真实 DB/HTTP/付费模型/页面均未执行**，未启动任何地址；本片没有业务接口、权限、schema、持久化审计或原日志真值变化。HTTP 文件显式执行时会经过 root 原接口追加合成生命周期/分派/审计，root 独占目标保护、fixture 准备、真实成功/拒绝、原审计和收尾。
- root 必须另准备真实已有共享 V1/V2 问答、独立审核批准和贸易 analysis/report；本工具不发新的成功模型请求。replace 与 withdraw 必须各绑定对应真实版本/问题，不能用一个早已失效问题冒充两次生命周期验证。原 query-only、两企业、FileAsset 和原旁路拒绝不得省略。
- 正式 verify:task 注册/执行、队列状态、完整适用门禁、真实并发/审计回滚、原生 1440/390 页面和最终验收由 root 串行完成；Worker 按本次边界未改 registry/队列，也未将工具候选写成正式已验证卡。
- Git 的 `._pack-...idx` 非单调索引警告在开工前已存在，status/HEAD/提交仍可正常工作；未删除/修复共享 Git 目录。

本片在 60 分钟内交候选，未等待/控制 B 或扩展实施范围。候选提交标题逐字 `IT-B14-D 共享问答PDF与贸易协作契约验收工具`；提交后 Writer **STOP**，交 root 精确接收，下一实际依赖使用 root 集成 Task ID，工具完成不表示业务或父卡 Done。
