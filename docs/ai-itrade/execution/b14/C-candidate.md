# IT-B14-C 贸易文档协作分派与撤销闭环

状态：TARGET_VERIFIED_CANDIDATE；只交候选，非正式 CODE_VERIFIED、模块真实验收或负责人接收。候选提交后 Writer **STOP**，不 push、不续片。B13 `task_0a043fc1c4bf` CODE_VERIFIED 前置与 OWNER_CHECK_PENDING 保留。

## 身份、来源与范围

- Linear865-235；Run `run_ea85fb033593`；Task `task_3603cb250786`；Dispatch `ctx_942981d2cee3`；terminal `term_5d911e38-0684-4708-8712-599f3236b71a`。
- 注册 Orca Worktree `440b3301-71fb-42cf-a741-5b151f50a11b::/Users/lei/orca/workspaces/aij-itrade/ITRADE-B14-TRADE-COLLAB`；instance `0009cb84-0555-4b1e-95d4-fafd8a436204`；本机 local；唯一 Writer，无子 Worker。
- 本片实际工作约 15:19–15:40 CST，约 0.35 有效工程小时；提前收敛交候选，未以剩余预算扩展授权范围。
- 分支 `weiyang86/ITRADE-B14-TRADE-COLLAB`，起始干净 SHA `2ed4d8a8214a0cd7225258945bd554607d30498f`；origin `https://github.com/weiyang86/aij-itrade.git`，foundation push disabled。未切分支、拉取、改 dev 或远端。
- 定向读取 AGENTS、B13/M-integration、B12/A-candidate 与 C1、原营销协作 API/UI、贸易文档 Service/DTO/原页面、BusinessAccess 固定事件/授权合同。此卡无新 Admin；未读取或写入 Foundation 原仓、凭据或真实 env。
- 所有复用来源固定为上述业务 SHA：`marketing-collaboration/{collaboration.dto,collaboration.service,types}.ts` 的严格 DTO、ID、全行 revision 哈希与成员投影，原 BusinessAccess token/scope/Guard/Filter/Origin/EntryAudit；UI 的 `marketing-collaboration/{api,state,types,styles.module.css}`、原 SDK `ClientApi`、原同一个 SideEffectFence。
- 协调答复 `msg_5ccca3fd4731`（问题 `msg_71def873be2e`）明确允许本片暂时在 trade-collaboration 保留原 candidates **完全相同** SQL，并要求 root 在 STOP 后串行抽共用 helper，最终不能保留两套限制实现。已经用脚本逐字比较原 private candidates 方法，完全相同；没有新增归属/成员/权限真值。
- Node `v24.21.0` / pnpm `10.0.0` / Next `16.4.5`；本树独立 `pnpm install --frozen-lockfile --ignore-scripts`，未共享 node_modules，锁文件未改。`node scripts/prisma-schema.mjs generate` 只在本树生成 Prisma 类型；原脚本剥离凭据并使用端口 1 编译 URL、跳过 env 文件，未连接或写入数据库。

## 精确差异与接口

仅新增授权路径内 16 文件，无既有源码差异：

- API `apps/api/src/plugins/ai-itrade/trade-collaboration/`：`collaboration.controller.ts`、`collaboration.service.ts`、`collaboration.dto.ts`、`types.ts`、`index.ts`、`tsconfig.json`、`contract-samples.ts`、`collaboration.test.ts`。
- UI `apps/web/app/ai-itrade/_components/trade-collaboration/`：`api.ts`、`state.ts`、`types.ts`、`panel.tsx`、`index.ts`、`tsconfig.json`、`collaboration.test.mjs`。
- 本候选记录。

Controller base `/client/plugins/ai-itrade/trade-documents/:recordId/collaboration`：GET query `{enterpriseId}`；GET `/members` 同 query；PUT/DELETE `/members/:memberId` body `{enterpriseId,expectedRevision}`。DTO/ID 直接 re-export 原实现，未知字段、authority 字段、原始 constructor/__proto__、非 64 位小写哈希拒绝；变更沿原 Origin 检查。四入口 private/no-store，原 EntryAudit kind `trade-document`，事件分别 `trade-document.collaboration-read/members/assign/revoke`，action 分别 view/view/operate/operate。

snapshot 为 `{recordId,enterpriseId,revision,document:{title,revision},changed,assignees:[{memberId,displayName|null,available,createdAt}]}`，members 为 `{recordId,enterpriseId,members:[{memberId,displayName}]}`；不包分页。外层 revision 直接调用原 `collaborationRevision`，覆盖当前父 scope **全部**原 assignment 行 ID/毫秒创建时间，内层 document.revision 来自真实 `ai_itrade_trade_document.revision`，不混淆、不随分派改内容版本。成功样本在 `contract-samples.ts`，测试 `T1 serialized success samples consume the actual Controller and real service projection` 消费实际 Controller + Service 并核对 JSON 序列化 read/members/assigned/revoked，供 D 读取。

父记录 join 真实 `ai_itrade_scoped_record` + `ai_itrade_trade_document` + 原 enterprise，绑定 project/enterprise/可信 workspace/active/kind/synthetic、可信 scope.recordId 和原本人/分派范围；user 即使收到 enterprise visibility 输入也不能越过本人/分派范围。read 使用 view；members 与写入额外在服务层拒绝 role user，避免其自授或转授。角色名称不能代替 root 的明确 assign 权限。

写入只通过原 BusinessAccess.run 的 scope.tx，沿 Gate 的父锁顺序，自己不新开事务、不申请别的企业锁、不写另一份审计。目标沿原同 home、有效/已验证账号、有效 Workspace/membership/role/context.read 投影；排除本人/父 owner。PUT 前仍核验当前有效目标，即使自然幂等也不能复活失效成员；DELETE 能精确撤销旧失效目标。全行哈希 CAS，目标已在所需集合状态时 `changed:false`；真实集合冲突 409；实际写只 INSERT ON CONFLICT 或带 project/enterprise/record/member 的 DELETE。失效旧行参与哈希，返回 null 名称和不可用标记。Gate 未登记本片固定事件而抛原 `Invalid business event` 时映射 503，不回假成功；权限/会话/审计异常继续按原 Gate 拒绝或回滚。

UI API 只改固定业务 route 前缀，原营销 adapter 保留原 SDK、PUT/DELETE body、cache、AbortSignal 和同一 fence。UI state 将 document 投影适配给原营销状态控制器，原 CAS/retry/409/失败保留/拒绝清空/迟到丢弃逻辑直接调用，未复制第二套状态算法。新增确认层：选成员或撤销先显示准确文档/目标确认，确认前不发写请求；取消、换选择或刷新作废确认；请求未知结果只能重试原已确认请求。确认区可聚焦、Enter 原生提交、Escape 取消，结束后返回刷新按钮。布局直接导入原营销 CSS，680 以下单列、长 ID/hash 折行。

组件 props：`api,enterprise:{id,name,synthetic}|null,sessionKey,memberId,document:{recordId}|null,permissions:{view,operate,assign}`。document 输入应来自**原文档列表选择**；不新增列表/归属 owner 或任意 URL 读取。三权限均满足才展示维护控件；否则明确只读说明。session/member/enterprise/document 改变用新空 store，API 或权限改变也重建，原迟到 fence 不影响新身份。明确说明父文档至识别/分析/报告的范围；分派不附赠 operate/export/audit/file 权限，FileAsset 保持额外资格核验，不借上传者身份、不生成公开 URL。

## root 必须串行接收的共享适配

1. 注册 `TradeCollaborationService/Controller` 到原 runtime，继续注入原 `ITRADE_BUSINESS_ACCESS`；菜单、宿主、开关与原文档列表选择由 root 装配。
2. 原 Gate 登记四个固定事件和准确 GET/PUT/DELETE 审计 method；可信父核验后对本片事件填 `scope.recordId`。read=view；members 的明确 assign/membership 条件由 root 按 T1 原合同实现；写入必须 operate **AND** `plugin.ai-itrade.trade-document.assign` **AND** 父范围，前后重验，user 拒转授，不以 admin/operator 名称替代明确权限。原锁、事务、会话、生命周期与 AuditLog owner 不变。
3. 按 `msg_5ccca3fd4731` 抽 `collaborationCandidates(scope:BusinessScope,parent:{ownerMemberId:string},memberId?:string)` 共用 helper：直接搬原营销 private candidates 的完整方法体（只去掉 private/改导出函数签名），营销与本片原方法同时改为委托该 helper；过滤条件、join、排序、锁和 SQL 参数顺序保持不变。本候选方法已逐字相同，root 应在接收后去重，不能把临时两份规则上线。
4. UI 导出 `TradeCollaborationPanel/createTradeCollaborationApi`，原 ClientApi + **原同一个** SideEffectFence + 原 onDenied 重验回调；不要在新模块另建 fence 或自行宣称授权。宿主 permissions 来自当前服务端权限/成员核验，普通 user 不开放维护。
5. 原文档编辑、识别/分析/报告旧读写/导出/下载仍由原 Gate 与 FileAsset owner 决定。本片未改这些 owner，不保证仅有分派即可下载原文件。

## 目标检查、限制与 STOP

最终检查均 exit 0：

```sh
pnpm --filter @aij/api exec node --test -r ts-node/register src/plugins/ai-itrade/trade-collaboration/collaboration.test.ts
# 11/11：严格DTO/ValidationPipe，原全行hash，原候选范围，无PII，幂等/CAS，串行端口并发，失效/本人/owner/user/异父，审计回滚，Controller/Origin/元数据，实际Controller序列化成功样本，真实trade父投影，缺Gate503
node --test apps/web/app/ai-itrade/_components/trade-collaboration/collaboration.test.mjs
# 13/13：T1四wire，原fence，文本转义/范围/FileAsset，CAS/单写，409，原请求重试，失效撤销，401/403/404清空，权限/身份/卸载/StrictMode，确认取消换选择刷新，empty/loading/error/read-only，错误T1合同拒绝
pnpm --filter @aij/api exec tsc -p src/plugins/ai-itrade/trade-collaboration/tsconfig.json --noEmit
pnpm --filter @aij/web exec tsc -p app/ai-itrade/_components/trade-collaboration/tsconfig.json --noEmit
pnpm exec eslint apps/api/src/plugins/ai-itrade/trade-collaboration apps/web/app/ai-itrade/_components/trade-collaboration --max-warnings=0
git diff --cached --check
```

新增确认测试首轮 12/13，失败是 Ant Design 两字按钮 SSR 插入空白导致字符串断言失配；改成归一空白后检查，最终 13/13，产品行为未因该失败放宽。既有 Git AppleDouble pack idx non-monotonic 诊断持续存在，但 status/rev-parse/diff 可完成；未清理/修改共享 Git 对象。

数据库/schema/迁移/权限登记/锁文件/env/正式队列/registry/host/公共路由均无差异；未连接数据库或写审计、未读真实配置、未调用真实模型、未启动访问地址。目标并发/回滚使用明确标注的事务端口 fixture；UI 使用真实 React SSR 和原状态控制器，**不等于真实 Gate/PostgreSQL/HTTP/浏览器通过**。正式 `verify:task` 注册及执行、全局类型/适用门禁、1440/390 原生页面与键盘均留 root 独占串行验收，未冒充完成。

root 实际验收：有明确 assign 与 operate 的维护者从原文档列表选择→候选→确认→普通被分派者依其已有权限读取父文档/识别/分析/报告→刷新与重登→确认撤销→旧会话和旧下载逐次拒绝；无 assign、其他企业 assign、普通 user、跨企业/失效/未验证/本人/owner 均拒绝且不改原分派。同 revision 不同目标并发一成一409，重复目标收敛，失效旧分派可撤销；原审计失败/中途撤权不返回成功并回滚。分派不增加操作/导出/审计/FileAsset资格。1440/390 真实布局、Tab/Enter/Escape/焦点、409/失败保留、身份切换与迟到响应由 root 原宿主验证。

候选提交标题逐字为本文标题，SHA 由 worker_done 回报；原 Task 仅候选交付，下游依赖必须引用 root 真正集成 Task。**Writer STOP**：本地候选提交后停止所有写入；不 push、部署、更新 Linear Done 或自动续跑，交 root 精确接收与 OWNER_CHECK_PENDING 出口。
