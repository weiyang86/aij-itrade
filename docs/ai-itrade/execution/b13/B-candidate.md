# IT-B13-B 企业知识共享审核与检索界面 · 候选交接

- Writer：Linear865-233，Task `task_f53603471d7a`，Dispatch `ctx_12ef5a13f3aa`，Run `run_ea85fb033593`。
- 注册工作区：`/Users/lei/orca/workspaces/aij-itrade/ITRADE-B13-KNOWLEDGE-SHARING-UI`；分支 `weiyang86/ITRADE-B13-KNOWLEDGE-SHARING-UI`。
- 起始来源：已验证业务 dev `9e475cb70873b5b48d595053a1e04a89549587fc`；代码前置 `task_3e175964cdf7`、B12 `task_ae5bfa9b62fd`。不改变 B12 负责人待接收状态。
- 仅交独立受控 UI 候选；正式 owner/Gate/路由/host、真实验收、verify:task 与集成状态由 root 接续。未更新正式 registry、队列或 Linear，未 push。

## 冻结输入与复用

只读 A 注册工作区的 `apps/api/src/plugins/ai-itrade/knowledge-sharing/types.ts`、`ports.ts`；这两份尚未提交的公开源码作为已冻结输入，未读取 A 的配置、依赖或其他源码，也未写入 A。

- A `types.ts` SHA-256：`2281acd236ee8fb1326be08664b6261a2af7dcc64c97626afe5c6c88b037c10e`。
- A `ports.ts` SHA-256：`44acd893385b636f3057f6c6b187a5414116f0c8d8886b6242f81b34bfa88c43`。
- 补充依据：root `docs/ai-itrade/execution/b13/CONTRACT.md` C1 的 A/B 最小合同。无自行变更接口。
- 接续本业务基线的 `enterprise-knowledge/{panel,api,model,state}.ts(x)`、`business-overview.module.css`、原 `SideEffectFence`、`@aij/sdk` ClientApi 与 `@aij/ui` PageHeading；未另建壳、认证、公共表单或资料正文 owner。
- 定向阅读业务仓冻结原型 `AI-iTrade-Brain.html` 的 rag 来源/位置/目录和 workflow 审核记录语义；只接续资料→申请→独立审核→发布→来源的布局与词汇，不复用其模拟状态或角色名推权。
- 已读 `apps/web/AGENTS.md` 和本工作区独立安装的 Next 16.4.5 本地文档 `use-client`、server/client boundary 与 CSS Modules。依赖由冻结锁文件离线安装到本工作区，不共享其他工作区 node_modules，无锁文件变更。

## 精确差异

全部新增在 `apps/web/app/ai-itrade/_components/knowledge-sharing/`：

| 文件 | 本次职责 |
| --- | --- |
| `types.ts` | 与 A 冻结 wire 双向结构兼容的 16 个类型、受控 API 与 trusted props；无 Nest/Prisma 浏览器 runtime 导入 |
| `api.ts` | 原 ClientApi/SideEffectFence 适配，精确白名单请求、编码路径、no-store、AbortSignal、迟到拒绝保护 |
| `model.ts` | 响应绑定/申请与发布状态、准确 revision、原文 SHA-256 与 UTF-16 位置核验，固定安全错误文案 |
| `state.ts` | 内存控制器、本人版本/申请/审核/发布/撤回/检索/来源、幂等重试、真实 CAS、迟到响应废弃与输入保留 |
| `panel.tsx` | 原企业 Shell 内的独立工作区内容；AntD 申请/队列/详情/来源，独立审核与单独发布，纯文本内容 |
| `styles.module.css` | 局部步骤、来源、版本、长 ID/digest、响应式和焦点样式；复用原公共样式，不改共享 CSS |
| `index.ts` | Panel、工厂、控制器、结构类型导出 |
| `tsconfig.json` | 局部 strict/noEmit 配置，引用现有真实 SDK/UI 源码 |
| `knowledge-sharing.test.mjs` | 23 项目标测试；替身 API 仅存在测试文件中，不由生产入口导入 |

另新增本执行记录。没有数据库、接口实现、权限登记、schema、认证、Shell、导航、公共路由、registry、锁文件、env 或审计 owner 变更；没有新增产品日志、导出或下载入口。

## 行为与保护

- 本人服务器版本元数据→用途与固定本企业范围→明确申请→本人列表/准确版本详情；审核队列要求 operate+review。作者与申请者的自审按钮禁用，控制器同样拒绝；不借 SysUser 证明独立。
- 原申请 pending/approved/returned 与 publication published/withdrawn/current 独立展示。approved 不等于发布；只有独立发布调用返回当前 published 才提示可检索。源 V7 与私有新 V8 分开展示，私有修改不会宣称同步更新已发布正文。
- 显示真实申请 revision、独立 publication revision、原资料版本、SHA-256、原文摘录（明确标为原文前 240 字）、完整纯文本、用途/范围与申请/审核/发布/撤回操作者及时间。
- 发布、撤回一律使用最近服务端申请 revision，绝不使用 source/publication revision 或本地加一。相同申请/发布/撤回意图重试沿用内存幂等键，重复点击不并发写；不使用 localStorage。
- query-only 成员可看同企业当前发布目录、词项证据与准确来源，无 operate 附赠；管理员身份不推导全企业读取。界面明确非向量检索，共享模型问答未接入，无假答案。
- API 或 session/member/enterprise/权限值变化会重建控制器，首帧不继续展示旧数据；原请求 abort 并由 epoch 废弃。旧传输即使忽略 abort，也不能用迟到 403 撤销新视图；原 SideEffectFence 仍由 host 管理。
- 查询输入变动、来源切换、关闭窗口均取消旧读取；旧查询/来源响应不回填。窗口 blur/pagehide/隐藏时收起服务器数据并保留未提交输入，显式重新加载再核验；客户端取消不伪装成 401。
- 409 清旧详情/来源/结果，保留用途、审核理由、撤回理由与查询，保留申请 ID 供重新读取真实 CAS。404/410 同样清旧结果并说明撤回/替换/停用/删除可能；真实 401/403 清全部私有状态并停止后续操作。
- 本地撤回成功即清已打开来源与旧搜索结果；其他成员的撤回通过重新核验/刷新/窗口生命周期由后端拒绝旧读取，不声称拥有实时推送。所有文本均由 React 文本节点/`pre` 展示。
- 有加载、失败、空、只读、无权限和 api=null 未连接态；未连接时所有业务动作禁用，不报成功。AntD Modal 保留原生焦点管理、Escape 与关闭恢复；提交中的写操作不允许关闭丢失上下文。

## 验证

本工作区 Node `v24.21.0`，仅目标和局部检查，无重型构建：

```sh
node --test apps/web/app/ai-itrade/_components/knowledge-sharing/knowledge-sharing.test.mjs
pnpm exec tsc --noEmit -p apps/web/app/ai-itrade/_components/knowledge-sharing/tsconfig.json
pnpm exec eslint apps/web/app/ai-itrade/_components/knowledge-sharing --max-warnings=0
git diff --cached --check
```

结果：23/23 PASS、局部 strict PASS、定向 lint PASS、差异检查 PASS。目标测试覆盖 exact wire/白名单、原 fence、abort 后迟到成功/403、只读/未接后端/query-only、作者/申请者禁自审、权限快照不提升、幂等重复点击与不确定重试、真实 request CAS（特意与 source/publication revision 取不同数值）、409 保留输入与重读、跨企业/作者/申请人绑定拒绝、digest/位置/来源绑定拒绝、私有新版本与旧发布分离、查询/来源迟到竞争、撤回旧来源失效、dispose/隐藏恢复、真实拒绝清空、错误响应不得宣称发布成功和 SSR 纯文本转义。

另用 TypeScript 内存 compiler host 对本地 wire 与 A 冻结 `types.ts` 的 16 个类型逐一做双向结构赋值检查：PASS。该检查没有写入文件，也未引入服务器 runtime。SSR 只证明受控输出；测试替身不证明产品持久化、授权、数据库、HTTP 或模型能力。

Git 从开工即持续报告共享对象目录 AppleDouble `._pack-*.idx` 的 `non-monotonic index` 警告，命令仍成功；未修改共享 Git 对象或清理任何文件。

## 宿主接线与待验

root 在真实原 owner/Gate/权限通过后，从本目录导入 `KnowledgeSharingPanel` 与 `createKnowledgeSharingApi`，在原客户端受信企业宿主中装配。工厂参数为原 `ClientApi`、原 host `SideEffectFence` 和当前拒绝回调；不要传 `fetch` 或另解 envelope，不从 Server Component 直接跨 RSC 传函数。props：

```tsx
<KnowledgeSharingPanel
  api={createKnowledgeSharingApi(originalClientApi, originalHostFence, onCurrentDenied)}
  enterprise={trustedEnterprise}
  sessionKey={opaqueSessionLifecycleKey}
  memberId={liveClientMemberId}
  permissions={effectivePermissions}
/>
```

宿主需稳定 memoize API 实例，改变真实 API 时才替换；同一权限/企业值的父层普通重渲染不会丢输入。sessionKey 为不透明生命周期键，不能传凭据。企业/member/权限须来自原 host 的可信实时结果；view 取原企业访问结果，operate 映射 `plugin.ai-itrade.enterprise.operate`，manage/query 映射原 `workspace.knowledge.manage/query`，review/publish 映射本企业显式 `plugin.ai-itrade.knowledge-sharing.review/publish`。宿主仍在身份、授权与企业变动时 invalidate 原 fence，重验后 activate；UI 不替代原 Gate 或审计。

本片没有启动 Web/API/test port，没有执行真实 HTTP、数据库、模型、配置读取、页面联调或原生截图。实际访问地址：无新增可访问入口。1440/390 的原生渲染、CSS 就绪、长中文/ID/digest 溢出、Tab/Enter/Escape/焦点和权限后端联调全部为 root NOT_RUN；响应式源码和 SSR 不计这些项目通过。

root 人工/真实验收步骤：

1. 原受信企业入口登录作者，保存资料 V1，选择服务器版本、用途与范围，提交并核对本人申请，刷新/重登恢复。
2. 作者/申请者自审禁用且服务端拒绝；无 review、跨企业、失效成员、撤权的队列/详情/决定均按原拒绝路径检查。
3. 独立显式 reviewer 查看准确原文/摘要值/用途/范围，退回必填理由；另申请批准后核对仍不可检索。
4. 显式 publisher 单独发布；原 query-only 成员可看 published 并进行关键词检索，复核来源原文/UTF-16 位置、原版本和真实审计。
5. 作者另存私有 V2，确认旧发布 V1 不被替换；并发/CAS 409 保留输入，人工重读后继续，不猜 revision。
6. 撤回、替换或停用来源后，已打开来源和旧检索再次核验失效；身份/企业/权限/API 切换与迟到成功/拒绝均不泄漏旧资料。
7. 原页面在 1440/390 检查长中文、ID/digest、原生键盘和焦点；核验刷新/重登、CID/no-store、审计失败回滚与原 HTTP 成功/拒绝，再由 root 跑正式门禁。

本候选不关闭 136/135/132 或完整 KB01，不代表负责人接收。Writer 完成候选后明确 **STOP**；剩余工作仅为 root 接收、公共装配与真实验收，批次出口仍由负责人确认。
