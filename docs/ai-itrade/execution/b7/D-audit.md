# B7-D Admin范围合同核验与已就绪模块只读复核

结论：**当前业务基线没有可直接启用的 Admin 企业业务台账授权合同，继续不装入口是正确的；但 Foundation 已提交版本存在被遗漏的显式 Admin→Workspace 授权 owner，可定向复用，不能将缺口记成“原底座也没有”。** 本次另发现两项 P2：营销链丢失上游结果不确定语义；C 的 SQL 建议没有 TRUNCATE 不可变保护。没有确证 P0/P1，不表示真实运行验收通过。

## 身份、范围与证据版本

- Run `run_ea85fb033593`；Task `task_a067137fa455`；Dispatch `ctx_e96632293cbd`。
- 注册 Worktree `440b3301-71fb-42cf-a741-5b151f50a11b::/Users/lei/orca/workspaces/aij-itrade/ITRADE-B7-READONLY-REVIEW`；分支 `weiyang86/ITRADE-B7-READONLY-REVIEW`；开始 HEAD `e019fda911850b493007611dce27e122fbf95e6b`，初始干净。远端 origin 为业务仓，foundation push 为 disabled，只读，未 fetch/push。
- 开始检查时间 `2026-11-28 04:18:37 UTC`（北京时间 12:18:37），限时25分钟，提前交回后 STOP。唯一写入为本报告；无产品代码、schema、迁移、registry、队列或依赖改动。
- A 使用固定提交 `859c35f9155d2e51f579c24daf78911c02d80a38`；B 使用固定提交 `8ab36c705e73acaca82326721a9d629851384b32`，均按派工已 STOP。离线探针分别在对应注册候选目录执行，未改文件。
- C 只读取 `/Users/lei/orca/workspaces/aij-itrade/ITRADE-B7-TRADE-REPORTS/docs/ai-itrade/execution/b7/C-candidate.md`，没有读取其产品源码。文档在检查期间由进行中变成自述 STOP；这不冒充总控接收或固定候选 SHA。`2026-11-28T04:23:45.810143Z` 所见文档 SHA256 为 `d546340d8452f354b0d1a468c16d1608ea80fc10be3d6370e71fae46918edd18`。
- Git 读取持续报既有 AppleDouble `._pack-*.idx non-monotonic index` 诊断，所用 show/status/rev-parse 命令仍成功；未修共享 Git 对象库。

## Admin：找到的原 owner 与尚未成立的业务合同

### 当前业务基线

`apps/api/prisma/schema.prisma:75` 的 SysUser / `:120` 的 SysRole.dataScope 只提供后台身份/全局角色；`:424` 的 ClientWorkspaceMembership 绑定 MemberUser；`:502` 的 ITradeEnterprise 绑定 projectId/workspaceId。业务基线没有 AdminWorkspaceGrant / AdminWorkspaceAccessService。

`apps/api/src/rbac/permissions.service.ts:22` 起只解析当前有效管理员、角色和有效权限码，isSuperAdmin 扩展的是功能码，不产生企业授权。`apps/api/src/plugins/ai-itrade/ai-itrade.controller.ts:22–30` 的后台入口只是受 `plugin.ai-itrade.project.view` 保护的 context，没有记录读取合同。`business-access/business-access.service.ts:83` 起要求 `clientClaims` 与 `request.client.id`，`:172` 起读取 MemberHome / 企业 / 当前 Workspace 成员及 grant，不能接收 SysUser 伪装的 ClientMember。

撤权原 owner 仍有效：`apps/api/src/client-workspaces/workspace-context.service.ts:14–40` 在同一事务锁住当前 member/workspace/membership/role/grant/permission，检查 disabled/removed/deleted；`apps/api/src/client-auth/client-auth.service.ts:411–424` 检查原会话、namespace、tokenVersion 和实时时钟。B6 的 `docs/ai-itrade/execution/IT-007-A-integration.md` 记录真实66项 HTTP/PG 验收及撤权锁等待，但它证明的是 ClientMember 路径，不证明 Admin 台账。

### Foundation 已提交可复用来源

只读原仓 `/Volumes/Lexar/日常工作/2026/aij底座/aij-foundation`，以下全部固定于已提交 **`224a2d3735ca20579b1fe2603bfb228b07a51c16`**，通过 `git show <SHA>:<path>` 读取，不使用其未提交内容或运行资源：

| 原路径/位置 | 真实合同与边界 |
| --- | --- |
| `apps/api/prisma/schema.prisma:491–506` | AdminWorkspaceGrant 明确绑定 namespace/projectId/sysUserId/workspaceId，mode 与 active/deleted 状态；不是同邮箱匹配，不复制 MemberUser/Membership |
| `apps/api/prisma/migrations/20261121020000_workspace_departments/migration.sql:16–27` | 原授权表 FK、四元唯一键、mode=read/manage、status=active/suspended；明确不为现有管理员推断 grant、不回填租户数据 |
| `apps/api/src/client-workspaces/admin-workspace-access.service.ts:17–44` | `scope`/`run`/`assertInTransaction`；原 Admin 会话、可信项目与 namespace、当前 RBAC、目标 organization Workspace 和显式 grant AND 检查；全局管理员也必须有该 grant；原 admin-users/workspace advisory 锁及 grant/workspace 行锁，事务后再检会话 |
| `scripts/workspace-admin-policy.cjs:2–7` | 原功能码为 `admin.workspace.read`、`admin.workspace.manage`、独立 `admin.workspace.grant.manage`；组织 grant 不增加 RBAC 功能码 |
| `apps/api/src/client-workspaces/admin-workspace-grants.service.ts:59–88` | 原授权配置 owner：当前 manage 资格和独立码、目标有效非超级 SysUser、禁止自身；完整状态 CAS，撤销写 suspended，成功变更与安全 AuditLog 同事务 |
| `apps/api/src/developer-sdk/trusted-workspace-access.ts:23–38` | 已有业务插件适配：要求非空 `plugin.<pluginCode>.*` 权限，委托上述原 owner，并在同一事务检查插件 enabled，向业务只投影可信 namespace/project/workspace |
| `apps/api/src/developer-sdk/trusted-business.module.ts:12–18` / `client-workspaces/admin-workspace-access.module.ts:7` | 原组合与导出，可定向复用原 owner；无需另造通用后台、身份或 ACL |

精确撤权证据（同一来源 SHA）：

- `scripts/verification/linear-b14/grants.test.mjs:23–27`：read/manage/revoke；目标原旧会话下一次列表过滤、部门/成员详情404；没有 RBAC 的账号获 manage 仍403，SysUserRole/Membership 不增加。
- 同文件 `:29–33`：撤独立授权码或自身 manage grant，操作者旧会话下一次写403；`:20`：超级管理员自己的目标 grant suspended 后旧会话404；`:35–37`：真实 PG 审计故障时修改503并回滚、CAS409保留及安全审计。
- `docs/execution/AF-293.md:17–24` 记录正式 `AIJ_VERIFY_WRITER=AF-293 pnpm verify:task AF-293` PASS、真实测试7/7、原生页面与即时撤权，报告指针 `.artifacts/verification/AF-293/run-qvkO2K/report.json`。本次只读这份**已提交历史记录及测试源码**，未读取其私有证据/日志或复跑数据库；不能借此认定 iTrade 新装配已验证。

因此，原 owner 已能提供可信的 **SysUser→指定 Workspace** 范围。结合业务当前 `ITradeEnterprise(projectId,workspaceId)` 唯一归属，有可行的原 owner 复用途径，无需把 SysUser 变成 MemberUser。仍未就绪的是：原 owner 及必要模型尚未迁入业务仓；当前 ClientWorkspace 还没有源 owner 使用的 kind/personalOwnerMemberId 等组织资格字段；iTrade Admin 两类记录的独立业务权限、服务端企业解析、SQL范围/字段投影和安全审计尚无装配。源 record-scopes 使用 `ownerSysUserId`（`record-scope.service.ts:95` / `record-scope.rules.ts:75–76`），也不能直接解释业务 `ownerMemberId` 的“本人/分派”。这需要另行冻结并定向适配的任务，不是加菜单即可完成。

**本卡不迁入、不启用、不授予权限，不把 admin/allEnterprises、isSuperAdmin、project.view、同邮箱或原型角色当业务范围。Admin 真实台账仍 NOT_IMPLEMENTED / NOT_ACCEPTED；缺口应准确记录为“现业务仓未装配原底座显式组织授权及业务记录适配”。**

## 具体发现

### D-P2-01：上游 unknown 被业务永久折叠为普通失败，界面引导新键付费重做

位置：A `model-execution/marketing-model.service.ts:111–119`；B `marketing-generation/marketing-generation.service.ts:158–165,178–185`；B `marketing-generation-state.ts:73–78,157–181`；B `marketing-generation-panel.tsx:41,78`。均以上述 A/B 固定 SHA 为准。

原 owner 在总控当前 `aij-ai/ai-center-run.service.ts:342–348,462–466` 区分失败与不确定：attempted 后失败记 `unknown`，保留预算保留额，可能已经发生上游费用。A 将它投影成 `status=failed,errorCode=MODEL_OUTCOME_UNKNOWN`；B 只复制 runId/status/promptVersion/text，丢掉 errorCode，并写 `error_code=MODEL_FAILED`，且 terminal 业务记录以后只读旧结果。前端接受响应后清 retryKey/uncertainRequest，把它展示成“模型执行失败，可以重新生成”，下一次生成创建新键。

触发/复现：

1. 合成授权任务发起一次生成；在原 provider 已尝试发送后制造响应断流/超时，使原 AI Run 为 unknown（真实网络故障注入仍由总控执行）。
2. 刷新该业务请求；观察原 owner 仍为 unknown/预算未释放，而业务历史已经永久为 failed/MODEL_FAILED。
3. 页面点击“重新生成文案”，新 requestKey 和新 AI Run 被允许，再次消费请求额度及可能的上游费用；用户看不到前一次可能已收费的不确定语义。

影响是**未知结果被误报成确定失败，用户被引导以新键重做同一意图**；没有证据表明原同键幂等坏掉、自动重发或绕过20次上限，因此定为 P2，不夸大为无限重复扣费。最小修复需要保留原 unknown 语义及不确定提示/重做决策，不能只改一行界面文字却继续永久丢失来源状态。

已独立离线复现：在 A 候选以 ts-node 加载实际 service 的 project 投影，unknown 得到 `failed/MODEL_OUTCOME_UNKNOWN`；在 B 候选加载实际 MarketingGenerationService.reconcile 和实际 UI controller，模拟 SQL/授权/model 端口，得到：

```json
{"proof":"OFFLINE_PORT_SUBSTITUTES_ONLY","inputError":"MODEL_OUTCOME_UNKNOWN","storedError":"MODEL_FAILED","status":"failed","uncertain":false,"keys":["unknown-followup-key-1","unknown-followup-key-2"]}
```

两个 `node -e` 探针最终 exit0，无文件写入/DB/HTTP/provider 调用；直接调用 TS private 方法仅核对真实方法逻辑，不证明公开 HTTP 或生产 PG。首次合并探针误用 Web tsconfig，API DTO 装饰器加载失败，改用原 API tsconfig 与 reflect-metadata 后通过；这属于审计探针错误，未改产品。

### D-P2-02：C 的拟定不可变 SQL 允许 TRUNCATE 清空报告

位置：C 上述哈希版本 `C-candidate.md:43–50`。建议触发器为 `BEFORE UPDATE OR DELETE ... FOR EACH ROW`，没有 TRUNCATE 触发器；建议表没有被其他表反向 FK 引用。

触发步骤（**仅供总控在批准的隔离库复现，本次未执行**）：应用建议迁移并创建一条报告；在有 TRUNCATE 权限的验收连接中执行 `BEGIN; TRUNCATE ai_itrade_trade_document_report; SELECT count(*) ...; ROLLBACK;`。此操作不触发 UPDATE/DELETE 行触发器，按当前建议会得到0行，而预期不可变拒绝；可导致历史与幂等占位一起丢失，再次创建同源报告改变原 ID/creator/time。普通浏览器用户没有此 SQL 能力，本发现不是 HTTP 越权证明。

这是 **C 合同建议的 P2 结构缺口**，不声称尚未稳定的 C 产品源码已有漏洞。总控正式迁移应在原拒绝函数上补 statement 级 TRUNCATE 拒绝并真实 PG 验证；B 当前营销迁移 `:49–53,72–75` 已对结果表/请求表采用 UPDATE/DELETE/TRUNCATE 或 DELETE/TRUNCATE 拒绝，C 不应遗漏同一要求。

## B/C 最小真实成功与拒绝矩阵（全部待总控执行）

前置：总控独占核验测试库目标、迁移及真实运行装配；沿用 B6 两个企业、三种客户角色和已有真实会话/明确分派。不能用本文替身替代这些前置；无需重复未变外壳的重型构建。

| 模块/最小用例 | 成功观察 | 拒绝/竞争观察 |
| --- | --- | --- |
| B 当前源生成 | 保存任务rN，选已保存语言提交→queued/running→成功结果r1；业务 request+audit 在模型前提交 | 不支持语言、客户端 run/owner/workspace/prompt、错 source revision 400/409；不得 enqueue/reserve |
| B 网络与事务 | provider 等待期间业务事务已结束，原 owner 网络/凭据 IO 在事务外 | 断流/超时保持原键与不确定语义；按 D-P2-01 验证当前缺口和修复，不能普通失败换键自动重试 |
| B 幂等/费用 | 同键重复/并发/丢响应后重试只有一个原 Run/Job/reservation，业务初始版本仅一条 | 同键不同语言/输入409；第20次后新增请求拒绝，同键恢复不新增计数；实际 reservation/Trace 计数佐证 |
| B 两阶段撤权 | 原授权下模型完成后第二 gate 绑定相同企业/Workspace/member/源版本/Run | 等待期间撤 operate/成员/邮箱/会话或改源；业务不写结果、不输出正文；原 AI 已尝试费用事实保留 |
| B 记录范围 | 普通用户本人/明确分派可查看，运营仅原明确授权企业 | 跨企业/未分派/替换 requester/record/generation ID 拒绝；同企业另一用户不因可读而获得 requester 编辑/refresh 权 |
| B 结果版本 | 审阅r1另存r2，r1字节不变；刷新/重登恢复 | 两人/两页同 expectedResultRevision 一成功一409，旧源不覆写为新源；SQL UPDATE/DELETE/TRUNCATE、错run/scope FK真实拒绝 |
| B 导出与审计 | 独立 export 导出选定旧结果和原 sourceRevision，未保存输入不导出 | 无 export、审计INSERT故障均不返回正文/下载；保存审计故障事务回滚；仅已提交审计后交付 |
| B 私有 AI 通路 | 营销业务 owner 经双门禁读取原 Run | 即使有 workspace.ai.read/execute，legacy agents/submit/read/recovery/image 不投影私有营销Run；snapshot配置竞争在排队/保留额前拒绝 |
| B 原生 UI sink | 1440/390，Tab/Enter/Escape，历史/版本选择，实际 Blob 下载一次 | 加载/导出期间换账号、企业、任务、源版本或撤权；迟到响应不显示，URL/anchor.click 为零；真实401/403清状态，内部取消不伪装401 |
| C 指定源创建 | 选已保存旧版本rN创建，snapshot取该版本；同record/revision/format重复返回同id/creator/time | 不存在revision、非法字段、客户端snapshot/actor/body注入拒绝；同文档并发重复只有一行 |
| C 历史恢复 | 原文档改rN+1后旧报告正文/字段保持rN；重登从服务端恢复 | 错reportId/跨record/跨企业不可通过 report 存在性推断或回退读当前源 |
| C 记录/权限 | 本人/明确分派/授权运营按原 view/operate/export 分工 | 未分派、失效成员/会话/邮箱、逐一撤view/operate/export均真实拒绝，旧报告不能豁免 |
| C SQL/审计 | 复合FK/唯一键生效，报告INSERT+审计同事务 | UPDATE/DELETE/TRUNCATE拒绝；审计故障INSERT回滚、导出零报告headers/bytes；D-P2-02须先补建议 |
| C JSON与文件归属 | 指定报告JSON确为旧快照；文件仅受控引用 | 报告不能携对象键/公开URL/原文件字节；原file endpoint每次重新验 export/关联/FileAsset/字节hash，报告存在不授下载权 |
| C 原生 UI sink | 1440/390历史选择/下载、加载/失败/只读均可操作 | 换身份/企业/记录时迟到响应和原生下载为零；实际二进制上限覆盖最大合法UTF-8 JSON，原B6上传/取回不退化 |

## 总控未提交快照：已核对与限制

只读路径根为 `/Volumes/Lexar/日常工作/2026/AI-iTrade/aij-itrade`。以下为 **2026-11-28T04:27:35.711612Z** 文件字节的 SHA256，不代表任何已提交 SHA；前七文件与04:21:54第一次取样一致，继续集成后的内容须总控自行重新核对。

| 路径 | SHA256 |
| --- | --- |
| `apps/api/src/plugins/aij-ai/ai-center-run.service.ts` | `08b65648966b16d70d6cd95c737c906eb9837a0e7be4288597cfaa30a8a6f8cc` |
| `apps/api/src/plugins/aij-ai/ai-center-budget.service.ts` | `da5e617f105392317a537ec5f2bc13d43c02eb63a418808d1f1cbac380270de1` |
| `apps/api/src/plugins/aij-ai/ai-center-private-agents.ts` | `50b4aafc4c70b3a693260d042e7f5dcc1cf5f5d131dfe752758516e76b5acabe` |
| `apps/api/src/plugins/aij-ai/ai-center-client.controller.ts` | `8c9dcf782425fe577bd26c18405758de7577bd556ab8a05027951d23d58885df` |
| `scripts/ai-itrade/model-test-configuration.mjs` | `ee8d312bc88932b665623484a6303fb88f29cd5a336116e7e43f7e47d62e4d1f` |
| `apps/api/src/plugins/ai-itrade/business-access/business-access.service.ts` | `50baf3bc46de81c7907d4e3a5cb21b81d95035ffe2decf59ea5d18eb908b09d0` |
| `apps/api/prisma/migrations/20261128040000_ai_itrade_marketing_generation/migration.sql` | `dce41636c0d42cbcd777401950b5fd3eb39009b7691fd1a0ee6ae9538e7356f4` |
| `apps/api/src/plugins/ai-itrade/ai-itrade-runtime.module.ts` | `b22b37d53b006ed44ec2fc989e8896757ec56b5c86375502f71c249f77571d36` |
| `apps/web/app/ai-itrade/_host/side-effect-fence.ts` | `b1cbc1356104f4b9337fe2e7e23b4cddfa066ad6b07111d45253865de68355b4` |

定向源码核对没有新增确证问题：原预算owner `:29–43` 在项目预算锁下计算保留额与次数，幂等旧请求在reserve前返回；这只说明实现位置，不证明实际运行值20或真实并发上限。私有名单在原 agents/legacy submit/read/recovery/image入口使用，固定snapshot在原 admission `:250` 和执行重验 `:360` 校验，网络invoke在 `:437` 的事务外；配置工具 `:53–59` 校验源host/path/model白名单，`:64–66` 配置直接客户执行关闭/私有名单/20次，`:165–170` 生成完整snapshot摘要。未执行该工具或读取它指向的凭据。原gate `:24–31,59–65` 只接固定B/C子事件且必须携原recordId，`:147–148` 已补正确POST/PATCH审计method。原SideEffectFence `:13–19` 单次receipt消费；B adapter `:36–45,59–66` 保留代际与原生sink围栏，仍需上表真实浏览器时序验收。

## 验证、未测与 STOP

实际执行：定向 `rg`/`git show`/行号读取、注册worktree与HEAD/remote/status核对、上述两个最终exit0的离线真实方法探针、文件SHA256取样；报告提交前执行 `git diff --check` / `git diff --cached --check`。没有为文档任务跑重型type/build，也没有把A/B/C历史目标测试重跑一遍。

**NOT_RUN**：任何真实DB/迁移/DML/锁等待、HTTP、模型/供应商、凭据读取、服务启动、浏览器/原生下载、正式verify:task、运行配置与20次收费实测。未读 `.env*`、`.local-data`、凭据文件或运行日志；仅审阅配置工具的源代码。没有新访问地址、截图、运行成功或Admin业务Done声明。A/B自述目标测试、Foundation历史记录和C合同测试说明均保留原证据等级，不充当本卡真实验收。

交付差异仅本报告，数据库/接口/页面/权限/应用日志影响均为零。实质审查于 `2026-11-28 04:30:31 UTC` 收束，约12分钟，余下仅本报告差异检查、本地候选提交与交回。交回总控：固定来源复用线索、两项P2与最小真实矩阵；实际修复/迁入/正式门禁及OWNER_CHECK_PENDING由原Writer和总控决定。本Writer已完成只读任务，**STOP / released**，不等待、不续跑、不改产品、不push。
