# IT-B12-A 营销任务协作分派与撤销闭环

状态：TARGET_VERIFIED_CANDIDATE，等待 root 串行接收、正式 verify:task 和真实验收；不代表 CODE_VERIFIED、正式 Done 或负责人接收。Writer 在本地候选提交后 STOP，不续卡、不 push。

- 唯一 Writer：865-224；Task `task_ac8f3550396b`；Dispatch `ctx_4022488f322c`；Run `run_ea85fb033593`。
- Worktree `/Users/lei/orca/workspaces/aij-itrade/ITRADE-B12-MARKETING-COLLAB`；分支 `weiyang86/ITRADE-B12-MARKETING-COLLAB`；起点 `7489ffa4670e1e5c35ab90e1b3e615f859a8fe90`；B11 前置 `task_36bc2af87095`。
- 本地提交标题逐字为本文标题；候选 SHA 通过 worker_done 回报，不在提交内自引用 SHA。
- 冻结输入：只读主仓 `docs/ai-itrade/execution/b12/CONTRACT.md` C1 A 节与 AGENTS；Orca 答复 `msg_9e855bbb1ad2` 明确同 home 企业、无效成员占位、原集合 revision 和可撤销边界。`msg_b17296ffd838` / `msg_63ec84e61415` 告知原 Gate 提供可信 scope.recordId、四事件 AND operate/assign、普通 user 拒转授与 PUT/DELETE 审计；未读取 root 活跃代码。
- 来源复用均为上述起点已提交业务源码：原 `business-access/types.ts`、`marketing-tasks/business-access.port.ts` token、marketing-tasks/campaigns DTO/controller/service 模式、原 ClientRequest/Origin/Guard/Filter/EntryAudit、原迁移的 assignment/home/membership/role/grant、ClientApi、SideEffectFence 及营销组件风格。没有读取或写入 Foundation；原来源/许可保持。

## 精确差异和影响

仅新增三个授权路径内 16 个文件：

- API `apps/api/src/plugins/ai-itrade/marketing-collaboration/`：`types.ts`、`collaboration.dto.ts`、`collaboration.service.ts`、`collaboration.controller.ts`、`index.ts`、`tsconfig.json`、`collaboration.test.ts`。
- UI `apps/web/app/ai-itrade/_components/marketing-collaboration/`：`types.ts`、`api.ts`、`state.ts`、`panel.tsx`、`styles.module.css`、`index.ts`、`tsconfig.json`、`collaboration.test.mjs`。
- 本文 `docs/ai-itrade/execution/b12/A-candidate.md`。

数据库仅在实际挂载后读写原 `public.ai_itrade_record_assignment`，唯一键仍 `(record_id,member_id)`，没有新增表、状态或 revision 列。所有工作都在原 BusinessAccess.run 的 scope.tx 内，未自行开事务或写审计。父记录绑定 project/enterprise/workspace/kind/active，要求可信 scope.recordId；普通 user 在服务处也拒绝。锁顺序接续 Gate 的生命周期/Workspace/父 record，目标仅锁当前同 home 企业原身份、成员、角色、grant；不反向申请其他企业锁。目标有效性要求 active 未删除账号、verified email、active Workspace/membership/role、原 context.read grant，排除本人、任务所有者与非 iTrade 角色。

revision = SHA256(JSON.stringify(按 memberId、createdAt 排序的 `[memberId, ISO毫秒创建时间]` 数组))，覆盖原父 scope 全部分派行。相同目标已经在期望集合状态时返回 `changed:false`，仍经过原权限/身份重验，PUT 仍要求目标当前有效；其他陈旧 revision 返回 409。有效 PUT 使用 INSERT ON CONFLICT，DELETE 只删该父 scope 精确成员；可撤销失效目标且不恢复身份或 grant。失效分派返回 memberId/createdAt、`available:false`、`displayName:null`，无其他成员资料。

API 新增为候选 Controller，未挂载至 runtime module。无共享 Gate、路由、host、schema/migration、权限种子、registry、正式队列、锁、env、原 owner、进程或真实数据库差异。日志仍由原同 tx AuditLog 与失败 EntryAudit owner 处理，不另造协作账本。

## root 接线合同

1. 从 API index 注册 `MarketingCollaborationService` 和 `MarketingCollaborationController`，依赖原 `ITRADE_BUSINESS_ACCESS` token。不得用原 Gate 的通用 read/update 事件替代本卡固定事件。
2. Controller base `/client/plugins/ai-itrade/marketing-tasks/:recordId/collaboration`：GET read、GET `/members`、PUT/DELETE `/members/:memberId`。GET query 仅 enterpriseId；PUT/DELETE body 仅 enterpriseId+expectedRevision。严格 DTO、直接 service 校验、Origin、private/no-store 和四个原 EntryAudit 元数据已在本片实现。
3. 原 Gate 的固定事件为 `marketing-task.collaboration-read` / `-members` → view，`-assign` / `-revoke` → operate。四者必须额外 AND 当前目标 Workspace 的 enterprise.operate 与 marketing.assign、前后双次重验、普通 user 拒转授、parent 锁与可信 scope.recordId。root 已报告 M1 `task_5ebf9445059e` CODE_VERIFIED `b3575f56f52aa16fc2bbccd78e5458568c7d40ad`；本候选不重复修改该 owner。
4. read/assign/revoke 返回 `{recordId,enterpriseId,revision,task:{title,revision},assignees:[{memberId,displayName,createdAt,available}],changed}`。members 返回 `{recordId,enterpriseId,members:[{memberId,displayName}]}`，不含 email/mobile/凭据/跨企业账号。
5. 从 UI index 导入 `MarketingCollaborationPanel/createMarketingCollaborationApi`。用原 ClientApi、原同一 SideEffectFence 与原拒绝重验回调构建 adapter。组件受控 props：`api, enterprise:{id,name,synthetic}|null, sessionKey, memberId, task:{recordId}|null, permissions:{view,operate,assign}`；三权限均需 true，sessionKey 非空和三个 ID 格式合法才挂载。宿主可从原任务链接取得经校验 recordId，未选任务时提示选择已授权任务。宿主/URL 输入/菜单由 root 装配。
6. 组件随 session/member/enterprise/task 切换立即创建空状态，API/权限变化也创建新 store；卸载取消请求，原 SideEffectFence 拒绝迟到成功/迟到 403。409 保留成员选择并冻结修改直至显式刷新；未知结果可原请求重试或刷新；401/403/404 清空受保护数据及选择，需宿主重新核验。失效分派展示“当前不可用成员”且可明确撤销。
7. UI 使用 Ant Design Card/Button/Alert/Tag/Empty、原营销配色和可折行双列布局，680px 以下单列；原生带 label 的 select/form 支持键盘。提示明确本任务派生活动和线索范围、无附送操作/审核/导出权、撤销后逐次重验、所有者及其他独立授权继续按原规则。

## 已运行验证

Node `v24.21.0`、pnpm `10.0.0`。本工作区独立执行 `pnpm install --frozen-lockfile --ignore-scripts`，未复制/共享 node_modules 或凭据；直接 `pnpm --filter @aij/api exec prisma generate --schema prisma/schema.prisma` 仅生成本地类型（原 prisma.config 无 dotenv/数据库 hook），没有数据库连接。已读取本工作区 Next16.4.5 的 `dist/docs/.../use-client.md`。

以下最终均 exit 0：

```sh
TS_NODE_PROJECT=apps/api/src/plugins/ai-itrade/marketing-collaboration/tsconfig.json node --test -r ts-node/register apps/api/src/plugins/ai-itrade/marketing-collaboration/collaboration.test.ts
# 8/8：严格 DTO/ValidationPipe，revision，当前候选SQL范围/无PII，幂等/CAS，同父串行并发，失效/本人/owner/user/异父拒绝，事务审计回滚，Controller/Origin/EntryAudit
node --test apps/web/app/ai-itrade/_components/marketing-collaboration/collaboration.test.mjs
# 10/10：四wire/AbortSignal/no-store，原fence迟到成功/403，范围提示/文本转义/label，CAS/单次写，409保留，原请求重试，失效撤销，拒绝清空，权限/范围/本人，身份key/卸载/StrictMode
pnpm exec tsc -p apps/api/src/plugins/ai-itrade/marketing-collaboration/tsconfig.json --noEmit
pnpm exec tsc -p apps/web/app/ai-itrade/_components/marketing-collaboration/tsconfig.json --noEmit
pnpm exec eslint apps/api/src/plugins/ai-itrade/marketing-collaboration apps/web/app/ai-itrade/_components/marketing-collaboration --max-warnings=0
```

API 并发/审计回滚测试为明确标注的事务端口替身，验证本片在 Gate 串行合同下的行为，不是 PostgreSQL 锁、原 Gate、真实 HTTP 或产品验收。UI 为状态/adapter/静态渲染目标测试，没有浏览器/真实页面验收。首次局部检查发现测试 tuple 语法与缩窄后的冗余 role 比较，均在最终通过前修复；最终自查还修复刷新失败应保留未知修改状态、卸载后不得接续第二个读取请求，新增相应断言后 UI 10/10、局部 strict/lint 再通过。Git 回读持续报告主 Git 对象目录既有 AppleDouble `._pack-*.idx` non-monotonic 警告，status/log 等仍 exit 0；未触碰共享 Git 对象或做清理。

## 未测、真实验收与 STOP

Worker 按边界没有执行数据库、真实 HTTP/页面、模型、全库 build、历史数据库套件、正式 verify:task；没有启动访问地址，不能将组件或静态渲染视为模块 Done。root 需在隔离测试库接入并执行正式门禁、两企业/三角色真成功和拒绝、浏览器 1440/390 与键盘验收：

1. 当前有 operate+assign 的管理员/操作员读取原任务摘要、原候选；无 assign、有其他企业 assign、普通 user（即便误获 assign）、跨企业/异父/本人/owner/失效目标均拒绝且不写分派。
2. 原 GET 获取 revision，分派同企业有效普通成员；目标用原任务/活动/线索入口读取及具有独立权限的跟进。未授操作/独立审核/导出必须继续拒绝，不因分派扩大权限。
3. 双窗口同 revision 修改不同成员，一方成功一方 409；重复同目标 assign/revoke 返回当前未变状态。失效分派无 PII 占位仍可撤销；原父集合历史行参与 CAS。
4. 撤销后以目标旧会话请求原任务/派生活动/线索及旧下载地址，逐次重验应拒绝；原所有者/其他独立授权按原规则保留。使审计失败、身份或 grant 被撤销时原事务回滚，无成功返回。
5. UI 390/1440 布局、Tab/原生 select/提交、网络失败与409保留、失效撤销、企业/成员/session/task/权限切换和迟到响应，均用实际 root 页面验证。

下游依赖应引用 root 本卡真实集成 Task ID，不能把本 Worker Task 当作正式完成。Writer 本地候选提交后明确 **STOP**，交由 root 精确接收；未经新派工不写共享文件、不更新队列、不续卡。
