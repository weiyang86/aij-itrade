# IT-B9-E 双模块真实HTTP与拒绝验收工具

Linear 865-203；Task `task_d66aaf3d5f13`；Dispatch `ctx_37c79b450e64`；Writer：本 Orca 工作树，完成交付后 STOP。

起点 `424e898b4b2543122705b0abb841c72a8b245801`，分支 `weiyang86/ITRADE-B9-MODULES-HTTP`。只新增本目录三个文件，不修改产品、配置、registry、依赖、数据库或共享 helper。候选完成不表示真实用例通过；正式 `verify:task`、接收、数据库及 HTTP 均由 root 负责，本 Worker 未执行 `--execute`。

## 运行

在 root 已接收代码、部署正式 schema 并完成真实模型/人工版本/报告之后：

```sh
node --test scripts/verification/itrade/b9-modules/contract.test.mjs
node scripts/verification/itrade/b9-modules/main.mjs --execute
# root 独占真实验收；另行启用可恢复合成变更和单 CID 审计故障：
node scripts/verification/itrade/b9-modules/main.mjs --execute --enable-fixture-mutations --enable-audit-fault
```

CLI 仅接受以上三个参数，无付费/live/model 参数。import、`node --test`、缺少 `--execute` 和非法参数均不加载配置/helper/数据库/凭据，不发请求。显式执行时才动态 import `../../../ai-itrade/b9-test-http.mjs` 并调用 `createB9TestHttp()`；本候选不携带该 root helper。所有 HTTP、SQL、登录、Admin API、私有证据写入均使用它，沿用原 55440 目标保护、Cookie 隔离、最多六次客户端登录及 429 停止规则，不清限流桶。

root helper 的 `directory` 下必须已有忽略文件 `B9-analysis-reference.json`，常规文件、无符号链接、权限不宽于 0600，且在 helper 的仓库 root 内并确实被 Git 忽略。缺失、结构无效或 instance/project 不匹配时为 `INCOMPLETE`，不登录、不创建模型，不伪造来源。结构如下（示意标识，不是运行 fixture）：

```text
{ instanceId, projectId, slots: [
  { type: "contract", member: 1, exportMember: 1, ... },
  { type: "packing-list", member: 2, exportMember: 0, ... },
  { type: "invoice", member: 0, exportMember: 0, ... }
] }
```

每槽其余必填字段为 `recordId,enterpriseId,sourceRevision,idempotencyKey,analysisId,runId,traceId,reviewRevision,reportId`。`exportMember` 兼容旧引用省略；省略时正向导出使用原 member 并验证其真实授权，不能因缺权限增权。root 2026-11-29 更新的新引用固定 exportMember 为 1/0/0；member 保持真实模型/人工操作者。三槽类型、member、唯一 ID 与精确字段均校验；幂等键只留内存，不进入证据。

## 实际覆盖与副作用

- 分析：从正式 `ai_itrade_trade_analysis`、原版本表、成员/角色/权限表核对绑定后，只重复同键 POST 和原 Run refresh；无新 key、无重试模型或轮询。验证 source/UTF16 原 quote、类型、分析/人工 DTO、同键绑定变化 409、历史源标识、人工 1/2 与 CAS 冲突、列表去重、旧版本重读。若 root 仅保存人工 1，则以同一人工内容追加 2，并在证据记录 `analysisId+revision=2`；已有 1/2 不改写。工具重复运行不会继续追加 3。
- 报告：复用原 `/trade-documents/:recordId/reports` API；同分析版本重复保存返回原 v3，比较 root 引用的 v3 原快照在追加人工 2 前后不变；有权账号下载原报告，user2 无 export 时保留真实 403，并以 exportMember 正向取回。v1/v2 原快照通过数据库前后比较保持不变，无旧报告时明确 `INCOMPLETE`。
- 原模型真值：核对原 Agent、输入 text/fieldsJson、Prompt、Run、Trace、正 token 数、原 Trace CID 对应原业务审计；运行前后原 `ai_agent_run` 与 `ai_evaluation_budget_reservation` 全局计数必须零增长。工具计划新增模型请求恒为 0；任何观察到的增长直接 FAIL，证据保留前后计数。
- 概览：按数据库真实企业、home、workspace membership、active role/grant、synthetic、父记录 owner 与 assignment 独立建立 oracle，不以 client role 或企业参数作为授权事实。对两个企业的既有六账号按实际 view 权限验证成功或 403；固定同一 UTC asOf，检查 `[from,to)`、7/30/90 天、六指标、定义元数据、每页两条及空尾页、总数、排序、href 和跨页去重。先读真实来源行，再在内存复算，不消费 C 的 SQL 或 API 总数。识别在严格 quote 验证后按文档去重，较新无效识别不覆盖较早有效识别；未装表只能 null/unavailable，并使六项完整验收为 `INCOMPLETE`。
- 默认拒绝：匿名两模块 401、跨企业两模块 403、未分派 user 403、伪造企业、未知 DTO 字段/类型/窗口/分页。原成功/拒绝路径审计按每次唯一 CID 验证动作、方法、身份、workspace、企业/project 与白名单摘要；同键/refresh 必须各有原 admission+settle 审计。
- `--enable-fixture-mutations`：仅原 active 合成会员/角色/记录；添加精确 assignment 并在 finally 用 created_at 标记删除；相同 asOf 复算添加前/后/移除后的普通用户概览；禁用/恢复原 membership；临时撤销原 view/execute grant 后重验；全部带原状态及唯一时间标记 CAS，禁止恢复预先停用/撤权行。账户 4 仅通过 `setActorStatus(index,target,name)` 原 Admin API 停用/恢复，密码完全封装在 root helper；不直接 UPDATE MemberUser，不恢复 tokenVersion/会话，恢复后旧 Cookie 仍须 401。helper 不具备该方法时明确 NOT_RUN。
- `--enable-audit-fault`：只对当前 project/enterprise/member/record 的唯一 CID 和 `analysis-review` 成功审计注入故障；503 后父 review_revision/updated_at 与全部 review 行必须原样不变。DDL 标识/常量经严格白名单，原业务合成记录存在条件再次限定；finally 检查并删除唯一 trigger/function。每个 temporaryObjects 必须 REMOVED，否则整体 FAIL；任何清理失败停止，交 root 精确处理，不 reset 或宽泛覆盖。

artifact 仅由 helper 写入忽略目录 `B9-modules-http.json`。证据只含固定短标签、来源 SHA、状态、ID、CID、版本与计数；不包含请求路径/query/body、原文/人工字段/建议、邮件、headers、Cookie、Token、密码、SQL 或异常内容。stdout 仅汇总状态及计数；非 PASS exit 1，CLI 拒绝 exit 2。默认省略 mutation/fault 时五项明确 NOT_RUN，整体为 INCOMPLETE，不能称完整 PASS。

## 复用来源与验证

- 分析/types/DTO/service：本基线已集成的 A owner，`apps/api/src/plugins/ai-itrade/trade-analysis/`。
- 原报告及纯 v3 投影：本基线 `trade-reports/`；root 后续接线只读核对，不复制 owner。
- 概览：C STOP 候选 `a1eeff0e33e15abc2ac1c6531c43bd3eb5230617`，只读核对 cohort/metrics/recognitions/input；oracle 独立计算。
- 目标保护、证据白名单、可恢复 fixture/CID audit trigger：只读参考 B8 recognition/campaigns/in-app 验收代码，保留该工程来源，不引入第二个配置或数据库 owner。
- 运行合同：主工作区 `docs/ai-itrade/execution/b9/CONTRACT.md` 与 root 两次权限/helper 更新消息；未读取 `.env` 或任何忽略凭据文件。

本候选目标验证：Node 24.21.0，12 项 `node --test` 通过；两个文件 `node --check` 与暂存差异检查通过。定向 ESLint 9.39.2 使用机器既有 pnpm dlx 缓存和 `@eslint/js` recommended，仅检查这两个 mjs，显式 Node globals，无安装、无项目依赖/锁变更；完整仓库 lint/正式 registry gate 留给 root。测试覆盖文件权限隔离下的纯导入、CLI、引用和输出白名单、UTC/ACL/去重/窗口边界/无效识别回退、分页和 DTO、原版本、审计故障范围；没有用 Mock HTTP/DB 冒充实测。

## 交接与人工验收

root 接收精确三文件候选后运行纯测试和正式注册门禁，再在独占的已验证环境先运行默认命令，核对 mutation/fault 均为 NOT_RUN；正式运行前确认三槽真实引用、历史源/另一个可用源版本、人工 1/v3 报告、旧 v1/v2 报告均具备。随后由 root 启用两个开关，确认六指标及原审计全覆盖、模型 Run/Reservation 不增加、所有临时对象 REMOVED，最后按页面与下载人工确认；访问地址/服务未由本 Worker 启动或验收。若缺历史源、其他保存版本、旧报告或 exporter 权限，证据必须保留 INCOMPLETE，不补模型、不改授权来凑通过。

本 Writer 不改执行队列/registry、不 push、不标记正式接收。下一依赖为 root 集成 Task 的真实 ID 与完整运行证据；交付状态仅候选、OWNER_CHECK_PENDING。
