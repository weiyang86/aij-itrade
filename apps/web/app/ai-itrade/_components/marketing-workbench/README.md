# IT-018-A AI 营销工作台受控组件与交互验收

本目录保留 B5 受控组件及兼容合同，并新增 B6 独立持久化候选（见文末）。以下 B5 阶段说明保留原阶段证据；B6 组件没有自行接入业务路由或开放授权入口，不改变 141 的完整前置条件，也不表示 root 的真实集成验收已通过。

## 来源与复用

- 基线：`04ffa363da91ed8240ae8be224f2c983f729a7a6`。
- 冻结原型：`docs/ai-itrade/baseline/AI-iTrade-Brain.html`，营销步骤（3664–3669）、字段选项（3759–3766）、表单（4400–4421）、任务/版本（5201–5225、5335–5361）、营销视图（5526–5556）。原型的本地存储、样例生成、模拟审核与发布行为未迁入。
- 复用现有 shell 的 `--shell-unit`、字体继承、蓝白配色和局部组件模式；没有另建 AdminShell、导航或通用后台。独立展示回退字号为 16px。
- 源码核对：当前 `_components/` 中没有营销工作台实现，企业上下文组件不承担营销草稿、步骤与版本 owner。本次只补插件专属展示和交互。
- Foundation 只读源仓没有被访问或写入；没有新增许可或发布授权。

## 冻结导出合同

从 `./index` 导入 `MarketingWorkbench` 及 `MarketingWorkbenchProps`、`MarketingDraft`、`MarketingEnterprise`、`MarketingStep`、`MarketingTask`、`MarketingVersion`。完整类型在 `types.ts`，不修改公共 contracts。

| Prop | 合同 |
| --- | --- |
| `enterprises` | 宿主已完成授权的 `{ id, name, canEdit }[]`，组件不推导企业、不获取授权 |
| `status` | `ready` / `loading` / `error`，非 ready 不展示输入或历史任务 |
| `errorMessage?` / `onRetry?` | 错误说明及宿主重试事件 |
| `readOnly?` | 全局只读；企业 `canEdit: false` 或缺少 `onDraftChange` 也只读 |
| `draft` | `{ enterpriseId, product, markets, countries, languages, goal }`，数组均只读 |
| `step` | `1 / 2 / 3 / 4`，切换步骤只改变查看阶段 |
| `task?` | `{ id, enterpriseId, versions }`，跨企业任务不展示 |
| `selectedVersionId` | `string \| null`，不存在时显示空态，不隐式选择版本 |
| `onDraftChange?` | 完整新草稿，组件没有内部草稿副本 |
| `onStepChange?` | 新步骤，前进需有效输入，返回保留草稿 |
| `onVersionChange?` | 当前企业任务中的版本 ID，回显由宿主负责 |

`MarketingVersion` 为 `{ id, number, kind: 'plan' | 'content', createdAt, title, body, input: MarketingDraft }`。正文作为纯文本转义显示，版本输入与当前输入不同时标为历史快照；语言顺序是快照的一部分，首项为主要语言。没有 HTML、活动 URL、发布状态或假生成数据入口。

宿主应是 Client Component，由它持有状态并回传 props。下面只有空草稿与合成企业输入，不模拟成功结果：

```tsx
const [draft, setDraft] = useState<MarketingDraft>({
  enterpriseId: "synthetic-A", product: "", markets: [],
  countries: [], languages: [], goal: "",
});
const [step, setStep] = useState<MarketingStep>(1);
const [selectedVersionId, setSelectedVersionId] = useState<string | null>(null);

<MarketingWorkbench
  enterprises={[{ id: "synthetic-A", name: "合成验收企业 A", canEdit: true }]}
  status="ready" draft={draft} step={step} task={null}
  selectedVersionId={selectedVersionId}
  onDraftChange={setDraft} onStepChange={setStep}
  onVersionChange={setSelectedVersionId}
/>
```

切换企业会发出清空产品、目标和全部选项的新草稿，并请求第一步。宿主仍应在实际企业上下文变更时清除旧任务、旧选中版本和异步结果；组件按 `task.enterpriseId` 与 `version.input.enterpriseId` 二次过滤展示。这里的 props 检查不能替代服务端会话、企业成员关系及权限验证。

## 交互与门禁

- 企业必须属于传入授权列表；产品去空格后 1–70 字；目标市场、国家、语言至少各一项且属于冻结选项；营销目标必须属于冻结选项。重复选项也阻止前进。
- 表单、草稿、步骤与版本选择全受控。下一步/上一步/步骤导航不保存、不生成，也不构成业务完成。
- 多选使用原生 `details/summary` 与 checkbox，支持 Tab、Enter/Space 展开和 Space 勾选；标签、移除按钮、无效提示与步骤 `aria-current` 明确。多实例没有固定 DOM ID。
- 加载、失败、无授权、授权失效不展示任务和输入。只读允许查看步骤、版本和快照，禁止编辑。
- 保存任务、生成方案/内容、重新生成和发布按钮始终 disabled，旁边持续显示未接入说明。没有 fetch、浏览器存储、成功通知或随机任务/版本号。
- CSS 只在本目录的 module 内；980px 合并主侧栏，640px 表单单列，步骤为两列。

## 局部验证与责任边界

运行环境：Node `24.22.3`、pnpm `10.0.0`，独立 worktree 本地依赖；执行 `pnpm install --offline --frozen-lockfile` 成功，未下载、未改锁文件。依赖 lifecycle build scripts 被 pnpm 忽略；本组件不依赖 Prisma 生成或数据库节点。

```sh
PATH=/opt/homebrew/opt/node@24/bin:$PATH node --test apps/web/app/ai-itrade/_components/marketing-workbench/marketing-workbench.test.mjs
PATH=/opt/homebrew/opt/node@24/bin:$PATH pnpm exec tsc --noEmit --project apps/web/app/ai-itrade/_components/marketing-workbench/tsconfig.json
PATH=/opt/homebrew/opt/node@24/bin:$PATH pnpm exec eslint apps/web/app/ai-itrade/_components/marketing-workbench --max-warnings=0
git diff --check
```

目标测试为真实 React 服务端渲染及真实 JSX 事件处理器/模型验证，9 项通过：字段校验、受控输入回显、前进返回、授权企业切换、加载失败/空态拒绝、只读、版本绑定/转义/历史快照、全阶段服务操作禁用、语言顺序。strict 和定向 lint 通过；没有全库重型构建或正式 `verify:task`。

Git 在初始状态和 SHA 读取时持续输出共享对象目录中 `._pack-6b1c3a85a3c6a96560cad36e729699b54b70f8c3.idx` 的 `non-monotonic index` 警告；命令退出为 0，工作区与基线可读。本 Writer 不修复或清理共享 Git 目录。

未运行 Web/API 进程，没有可宣称已运行的访问地址。真实 HTTP、浏览器键盘/窄屏视觉验收与 `/ai-itrade/preview` 合成画廊桥接由总控独占；本候选不能替代这些证据。数据库、接口、权限真值、日志和路由均无改动，组件只有传入数据的展示与回调，没有写入副作用。

总控手工验收：在 test 环境画廊输入合成授权企业，核对空白、有效草稿、只读、loading/error/empty、跨企业任务及过期版本场景；用 Tab/Enter/Space 操作选择、移除和步骤返回；确认返回保持输入、企业切换清空旧输入、所有服务操作禁用且无成功提示；在 1440/980/390px 查看主侧栏、字段和长文本换行。接入真实业务需要独立服务合同与授权验证，不能取消当前禁用门禁来冒充完成。

## Writer 交接

- Run `run_ea85fb033593`；Task `task_a0d480131769`；Dispatch `ctx_bb8b92464ffd`。
- 注册 worktree：`440b3301-71fb-42cf-a741-5b151f50a11b::/Users/lei/orca/workspaces/aij-itrade/ITRADE-B5-MARKETING`。
- 分支 `weiyang86/ITRADE-B5-MARKETING`；写入仅本目录，不改队列、registry、共享桥接、环境或 dev。
- 交付为候选提交，正式验证/集成/负责人验收待总控进行；141 前置保持不变。
- 完成候选提交后 Writer 明确 STOP，无续写、无 push、无正式集成通过声明。

## B6：IT-B6-B 营销任务创建保存版本与重登恢复闭环

本次基线 `e6917136fd272e1f0ce043a5efdb0509a291f923`，Linear 865-180（关联141的独立完整功能卡）。复用 `MarketingWorkbench`、B5 字段校验、冻结选项、CSS 与现有 SDK `ClientApi`；没有另造表单、身份、RBAC、审计、路由或通用后台。后端候选与精确迁移建议见 `apps/api/src/plugins/ai-itrade/marketing-tasks/README.md`。

新增导出：

- `createMarketingTasksApi(clientApi)`：薄适配现有 SDK `/client/plugins/ai-itrade/marketing-tasks` API；Cookie、no-store、统一信封与安全错误由原 SDK 负责。没有第二次 fetch 或客户端业务数据存储。
- `MarketingTasksPanel`：root 的 Client host 注入稳定的 `api`、`sessionKey`、真实 `enterprise`，组件持有易失的交互状态，再将 draft/step 受控传给 B5 工作台。
- `downloadMarketingTaskSnapshot`：可传为 `onExport`，下载从真实 export API 返回的已保存 JSON 快照；API 拒绝时不调用下载端口，下载失败不显示成功。
- `SavedMarketingTask`、`SavedMarketingVersion`、`MarketingTaskPage`、`MarketingTaskSnapshot`、`MarketingTaskWrite`、`MarketingTasksApi` 与 `MarketingTasksPanelProps` 类型。保存版本与 B5 的 AI 方案/内容版本分开，不把输入快照伪装为模型产物。

`MarketingTasksPanel` props：

| prop | 合同 |
| --- | --- |
| `api` | `createMarketingTasksApi` 结果或同结构真实 API 端口；在同一会话挂载期间保持稳定 |
| `sessionKey` | 非秘密的已验证成员/会话代次标识，切换账号/重登必须变化；不能传 Token、Cookie 或密钥 |
| `enterprise` | 当前已授权真实 `{id,name,canEdit,canExport}` 或 null；不是客户端自报企业授权 |
| `status?` | 宿主企业授权 loading/error/ready，默认 ready；非 ready 或无企业时不载入/展示任务数据 |
| `readOnly?` | 禁止保存与输入修改，独立 export 权限仍由 `canExport` 决定 |
| `initialTaskId?` | 挂载时指定恢复任务 ID；无值时从真实列表恢复最近更新任务，不使用本地存储 |
| `onExport?` | 接收真实 API 快照的下载动作；缺少端口则按钮禁用 |
| `errorMessage?` / `onRetry?` | 宿主企业授权读取失败状态及重试 |

Client host 装配示意（成员、企业和 sessionEpoch 必须来自宿主真实会话/授权流程）：

```tsx
const api = useMemo(() => createMarketingTasksApi(clientApi), [clientApi]);
<MarketingTasksPanel
  api={api}
  sessionKey={`${member.id}:${sessionEpoch}`}
  enterprise={{ id: enterprise.id, name: enterprise.name,
    canEdit: enterprise.canOperate, canExport: enterprise.canExport }}
  initialTaskId={selectedTaskIdFromRoute}
  onExport={downloadMarketingTaskSnapshot}
/>
```

不要从 Server Component 跨 RSC 边界传函数端口；`api`/下载回调在已有 Client host 创建。已读本地 Next 16.4.5 `use-client.md`、数据读取和 server/client boundary 指南。`initialTaskId` 是挂载初值；同一挂载的列表选择由面板处理，需要外部强制选择另一个任务时由宿主按其路由重新挂载。

真实闭环行为：

- mount/relogin → 真实 list → detail → versions，恢复已保存输入和步骤；刷新仅从服务器恢复已保存版本。未保存输入明确标注，切换任务/新建时先保留输入并提供取消/放弃选择。
- 保存使用 POST 或 PATCH+expectedRevision，保存中禁用重复提交和编辑，只有服务器成功响应后更新 task/revision/成功提示；400/401/403/409/503 保留原输入、步骤与已载入版本。未知错误正文不显示。
- 保存已经成功、随后历史读取失败时仍如实显示已保存版本，并单独提示版本记录暂不可用；可重试历史读取。
- 选择历史版本只查看；明确恢复动作只把快照放入编辑区，保存后才新增 revision，不改历史记录。普通步骤导航也不隐式保存。
- 记录/企业/会话变化时清除旧组件状态，abort 在途请求并忽略旧响应。请求保留 SDK 默认 8 秒等待上限，并支持卸载取消。
- `canEdit=false`、`readOnly` 或无有效输入不能保存；前端不授予服务端权限。导出使用独立真实 export API，内容为服务器已保存快照，与当前未保存输入分离。
- B5 不传 `persistence` 时维持原来的 disabled 保存按钮（没有 onClick）与原说明。新宿主通过可选 `persistence:{saving,revision,onSave}` 接入保存，其余生成/发布/线索/图像能力继续禁用。
- 使用原生 select/button/details/summary；加载、空态、错误、确认、保存状态均有可访问名称和状态文本。CSS 复用原 980/640px 规则，工具栏 flex wrap，保留 `.summary { display:block }` 隔离。真实 1440/390 与键盘验收留给 root，不以静态渲染测试冒充。

新增目标测试 `marketing-tasks.test.mjs` 13 项通过，原 B5 9 项继续通过，共 22 项。覆盖真实 JSX 事件处理器、异步端口等待/失败、重复提交抑制、expectedRevision、409保留、服务端列表/详情重登恢复、只读、历史输入恢复、导出等待/拒绝/下载失败边界、取消与跨企业响应拒绝，以及保持生成/发布禁用。

```sh
PATH=/opt/homebrew/opt/node@24/bin:$PATH node --test apps/web/app/ai-itrade/_components/marketing-workbench/marketing-workbench.test.mjs apps/web/app/ai-itrade/_components/marketing-workbench/marketing-tasks.test.mjs
PATH=/opt/homebrew/opt/node@24/bin:$PATH pnpm exec tsc --noEmit --project apps/web/app/ai-itrade/_components/marketing-workbench/tsconfig.json
PATH=/opt/homebrew/opt/node@24/bin:$PATH pnpm exec eslint apps/api/src/plugins/ai-itrade/marketing-tasks apps/web/app/ai-itrade/_components/marketing-workbench --max-warnings=0
```

Web scoped tsconfig 对 SDK/contracts 使用源码类型映射，仅用于独立依赖下的目标 strict；没有更改 SDK 公共导出或构建包。没有启动 Web/API、没有实际访问地址；未运行真实 PG/HTTP/UI、全库构建或正式 `verify:task`。默认自动恢复最近更新任务，不能恢复未保存输入；没有本地成功回调、localStorage 或模型结果。root 必须装配 A gate、Controller/Module、受保护迁移与真实宿主后完成正式验证。

B6 Writer：Task `task_97bf4f67fbbd` / Dispatch `ctx_75f7804dde46` / Run `run_ea85fb033593`；worktree `/Users/lei/orca/workspaces/aij-itrade/ITRADE-B6-MARKETING-TASKS`，分支 `weiyang86/ITRADE-B6-MARKETING-TASKS`。候选提交原名 `IT-B6-B 营销任务创建保存版本与重登恢复闭环`；交接后 STOP，未 push，未触碰共享入口、正式队列或 dev。
