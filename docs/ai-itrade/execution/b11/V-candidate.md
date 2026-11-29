# IT-B11-V 营销发布留资真实验收工具

状态：CANDIDATE_READY / Writer V STOP（候选工具交付，不是真实验收通过、CODE_VERIFIED 或负责人接收）。最终候选 SHA 见 worker_done 回执。

- Linear865-217；唯一 Writer V；Task `task_7abe81b924f6`；Dispatch `ctx_cd356adfe2f7`；Run `run_ea85fb033593`；没有子 Worker。
- 注册工作区 `/Users/lei/orca/workspaces/aij-itrade/ITRADE-B11-PUBLICATION-ACCEPTANCE`，分支 `weiyang86/ITRADE-B11-PUBLICATION-ACCEPTANCE`；起始已验证业务 SHA `8c81cf643ed33739a21aee02ac80a7aa44cabbf3`；前置 I-210 `task_b4eeecab5888` CODE_VERIFIED。
- 定向只读 B `73247b5c79994e9db6f144596cdf9f177340c128`、C `c3becfa3b27cf5948806028c5ca49c0f07c1e6ef` 的 API/UI 合同和交接、主仓 B/C-spec、当前原 B9 harness/fixture/schema/review 脚本；没有读取实际私有引用、凭据、运行配置或 Foundation。
- 只新增 `scripts/ai-itrade/b11-publication-acceptance/{main,contract,temporary,execute,safety.test}.mjs` 及本记录。没有写产品、共享 harness、registry、权限、schema、env、正式队列；没有数据库/真实 HTTP/浏览器/模型操作，没有 push。

## 入口、原能力复用和输出

总控完成 B/C 正式装配、隔离库门禁、有效会话前置并冻结源码后，才在原 dev 根目录显式运行：

```sh
node scripts/ai-itrade/b11-publication-acceptance/main.mjs --execute
```

程序调用仅 `await main(['--execute'])` 可进入执行；其他参数（含缺参、额外参数）先返回 `B11_EXPLICIT_EXECUTION_REQUIRED`，不加载任何私有 test runtime。main/execute 的普通 import 都无副作用。导入边界测试没有调用该有效 execute 入口，也没有用替身演示发布成功。

执行动态复用原 `createB9TestHttp`、`withTestDatabase`、原 cache/Cookie/CID/Origin/本地 Docker 容器及卷/SQL 身份保护。首个 HTTP 必须 `/ready` 成功。仍使用账号 0 Aadmin 审核、1 Aoperator 操作、2 Auser 无 export、4 Boperator；最多四个初始 fresh login 加一次原缓存过期回退，预算 5 次，不改原 harness 的 6 次硬限制。预计上限 94 次 HTTP（包括至多 5 次 login 及缓存探针），公开 POST 共 10 次，只有规范化去重的两次并发；没有自动 HTTP 重试、清桶或降限流。429 保存原状态和 Retry-After 后停止后续 HTTP，并先等待已发出的两个并发请求全部落定再清理。

输出忽略的 `.artifacts/itrade-test/B11-publication-acceptance.json`（0600）：`status/stage/failedStage/checks/requests/cleanup/evidence/notRun`。每个计划检查初始 NOT_RUN，全部范围内检查通过且精确清理完成才可 PASS；任一未预期状态/断言/模型增量/清理失败都 FAIL，不把部分执行写成通过。`scope` 明确是总控批准的本工具 HTTP 计划，独立列出的范围外 NOT_RUN 不冒充完整 B11/浏览器/供应商验收。仅成功后另写原私有目录的 `B11-publication-acceptance-reference.json`（最小 source/合成 ID），不会覆写原 `B11-campaign-review-reference.json`。

不保存 Cookie、Authorization、密码、完整请求头、请求 body、CSV 正文或联系人详情；不打印原 PG 错误。请求只记录名称、路径、method、CID、实际/预期状态和请求断言结果；失败定位保留本工具文件行号及 stage。

## 总控实际执行时的检查与写入边界

1. 原私有审核引用只在运行时按原 private-path/权限/instance/project 规则读取；HTTP 重读准确保存活动和 current approved 审核，SQL 核真实 succeeded generation/current task/result、原两合成企业及普通用户未分派前置。只从这条真实保存来源新建五个标准合成 campaign，通过真实提交和不同且有权成员批准/退回，不调用模型、不直接种成功状态。
2. pending/returned 发布409且真表无 publication；批准活动发布v1、同 key 原结果、改 input409、同 review 新key409；公开匿名 GET200只允许六字段，内部重读/列表核实际记录。缺失/非法 slug404；保护接口匿名401；跨企业、普通用户其他父记录、伪造企业绑定403或合同安全404。
3. contactName/email/consent 必填和伪造 enterpriseId400；同 publication 大小写/trim 邮箱双并发统一 `{received:true}` 且 SQL仅一条。内部列表/详情/跟进、revision2和旧版本409；差异 payload 重复提交不得改首条联系人、授权时间或跟进；当前原会话探针和刷新重读仍相同。
4. 原权限允许的 JSON CSV 导出，独立解析 BOM/CRLF/每格引号/逗号/引号/格内换行，核联系人、公司、电话、留言及备注公式前缀中和；无 Content-Disposition。普通用户和跨企业导出403，无增权。CSV只在内存验证，报告只留行数/字节数/合成ID。
5. 仅在上述原本未分派的纯合成营销 parent 上插入一条**原表** `ai_itrade_record_assignment`。先核原 project `ai-itrade-test`/test 环境、企业/Workspace、用户/会员/原 role、active/synthetic parent，已有复合键立即拒绝；不覆盖、不恢复旧撤销行、不新建分派 owner。记录原复合主键 `(record_id,member_id)`、准确 project/enterprise 及自建 created_at；分派后普通用户可真详情/列表/跟进到revision3，但 export仍403。finally只删除该精确新行并验证不存在，撤销后详情/跟进拒绝、列表排除、export仍403；运营合法读不受影响。
6. 临时审计故障只匹配本次 `fault_publish/fault_lead/fault_update` 三个准确 CID 和 success AuditLog；失败审计与其他请求不被阻断。新建唯一函数/触发器，记录新 OID 与定义 hash，真实 HTTP503后分别核 publication零行、lead未增加、跟进/head/history未变。finally重核同一新对象身份后准确 DROP，不使用 OR REPLACE/CASCADE/修改原触发器；清理完才继续正常发布。
7. 撤回v2、同撤回key原结果、新key旧revision409，发布旧key只返回withdrawn、不复活；旧公开GET/新留资404。原父ACL允许的历史列表/详情/导出继续成功。
8. 对本次新建的另一个已发布 campaign PATCH revision2，真实旧公开GET/留资404、旧批准发布409；新版本需要重新批准。复查原批准引用仍 current approved。最后原 SQL重算两条 publication、一条 lead、两条 change，核 enterprise/workspace/parent/generation/result/review/template和actor绑定，所有业务请求CID的原 AuditLog成功/拒绝状态及联系人不进入审计；原 model Run/Budget reservation全局计数前后相等。

所有 DML/DDL 及补偿每次均由原 `withTestDatabase` 核配置/容器/卷及该连接实际 DB/user/sessionUser/端口/PG16 身份；BEGIN/检查/写入/COMMIT或ROLLBACK均只用**同一回调的同一 db**。没有 BEGIN后用独立 `h.sql` 假称同事务。普通 `h.sql` 只做独立受保护只读查询。

业务合成 campaign/review/publication/lead/change 与原 AuditLog 按产品保留约束作为验收证据留存；不删除原保留数据或清空任何表。需要恢复的只有本次新分派与CID故障对象，清理失败绝不能 PASS。失败报告包含已创建合成ID与需要处理的精确临时对象绑定。

## 明确 NOT_RUN 与总控决定

总控回复 `msg_b65131e37c44`：保留已有营销源及批准引用，只对本次新 campaign revision2 做真实失效；原 marketing task/result 源失效本轮 NOT_RUN，后续由总控建立独立新真实源再测。没有永久编辑原已保存 generation/result，也没有用 SQL模拟旧源恢复。

已有 B候选源码证据：`campaign-publication.test.ts` 的 `public read allowlists fields and checks all current/source/approval bindings with held row locks`（line115）核 `t.revision=p.source_task_revision`、`g.result_revision=p.result_revision`、`rv.text=c.source_text`；line128 的 uniform404目标测试核无效/stale SQL结果及主体撤权拒绝。引用 B交接中9/9已通过证据；这是替身SQL/transaction目标测试，**不是原 task/result失效的本轮真实 HTTP、数据库或供应商实测**。

本 Worker 未运行有效 `--execute`，未读取私有引用文件，未启动进程或提供已运行 URL；正式 `verify:task`、真实HTTP/DB/限流/trigger/CID校验与浏览器桌面/窄屏/键盘仍由总控。工具不承担模型供应商调用或浏览器内存造来源；没有声称这些已通过。

## 已执行目标验证（仅工具）

- `pnpm install --offline --frozen-lockfile --ignore-scripts`：802包独立安装通过，锁文件不变；未共享 node_modules。
- `node --test scripts/ai-itrade/b11-publication-acceptance/safety.test.mjs`：10/10通过。覆盖纯导入/无私有runtime边、错误CLI先拒绝、执行模块导入禁私有读写/子进程/HTTP、同 checked client事务失败回滚、已有分派不写/删、新分派精确marker补偿、危险CID先拒绝、故障对象身份改变不DROP、部分执行/清理失败不能PASS、独立CSV解析。
- `pnpm exec eslint scripts/ai-itrade/b11-publication-acceptance --max-warnings=0`：通过。
- `node --check`：main/contract/temporary/execute/safety.test语法通过；`git diff --check`及暂存范围检查通过（最终复检以worker_done为准）。

上述是工具安全与边界检查，不是产品语义或真实验收。Git仍有既有共享 objects 下AppleDouble `._pack-*.idx` non-monotonic告警，命令成功；未触碰共享Git objects。

总控接收前先查精确候选 diff、按原任务标题本地提交的SHA和允许范围，串行集成并注册/执行正式验证；真实运行全程冻结源码，核报告全阶段及cleanup后再判断本轮有限HTTP范围。父任务只能引用真实集成Task ID，不能以本Worker完成替代正式接收。Writer V明确STOP，不续跑、不改队列、不push。
