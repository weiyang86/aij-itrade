# IT-018-A AI 营销工作台受控组件与交互验收

本目录是 B5 候选组件，覆盖 `865-178` 的 `141` 独立子片段。没有接入业务路由、菜单或营销 API，不改变 141 的前置条件，不表示 141 已完成或真实集成已通过。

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
