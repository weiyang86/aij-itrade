# IT-B10-B 五个预设问数客户端闭环

- Linear865-208；唯一 Writer，Task `task_99812e143014`，Dispatch `ctx_5594447f542f`。
- 注册 Worktree：`/Users/lei/orca/workspaces/aij-itrade/ITRADE-B10-BUSINESS-QUESTIONS-UI`；分支 `weiyang86/ITRADE-B10-BUSINESS-QUESTIONS-UI`。
- 起点 `411580aa71b415669c0847914bacf717be3730ed`，B9 集成 `task_06c18e92171f`；未切换分支、未 push。
- 派工给定开工 2026-11-29 15:21:57 CST；本次代码及目标验证完成于同日 15:57 CST。
- 交付为客户端候选，自查不是独立 Review，正式出口仍为 `OWNER_CHECK_PENDING`；最终候选 SHA 以 Worker 完成邮件为准。

## 精确写入边界与复用

所有源码/目标/记录只新增在本目录。没有改原 Host、路由、Overview、营销、贸易、公共样式、权限、schema、registry、队列、锁或 env；没有数据库、HTTP 服务、模型、凭据操作。

- `types.ts`：固定 q1..q5、Q1 DTO/快照/答案/权限与公开 props；沿用 B9 `OverviewRange/OverviewMetric/OverviewRecord/MetricId`，其中客户端 `OverviewRecord` 对应服务端 `OverviewItem`。
- `api.ts`：`createBusinessQuestionsApi(clientApi, fence, onDenied)`，六条 Q1 操作；沿用 B9 `trade-analysis/api.ts` 和 `business-overview/api.ts` 的原 SDK/原 fence 模式。拒绝先检查原 generation，再 invalidate 并通知宿主；宿主回调异常也保留真实 401/403。
- `state.ts`：内存控制器、原键绑定、明确另建、历史分页、详情、原 Run 同步与受控导出；未知失败及 409 不换键，不轮询、不自动付费重试。取消保留原键；身份/企业重挂载与 dispose 清空，迟到结果丢弃。
- `model.ts`：复用 B9 `validateRange/safeRecordTarget`，补问数企业/记录/题目归属、选中指标全覆盖、精确数值、全 ready、来源上限与去重、叙述长度/数字禁止/白名单校验；拒绝已知原 Run 被替换。
- `panel.tsx/index.ts/questions.module.css`：公开 `BusinessQuestionsPanel`；复用 `@aij/ui PageHeading`、Ant `Alert/Empty`、B9 页面/控件/焦点/范围/分页样式。新 CSS 仅问数专属布局，不建立通用壳。
- `questions.test.mjs/test-fixtures.mjs`：十九项目标测试；替身与合成样本明确隔离，无 localStorage、假持久化或产品 Mock。
- `questions.browser.test.mjs/browser-fixture.mjs`：九个 ReactDOM 场景、两种宽度、原生键盘，加外层测试共十三项；复用原 personal-files webpack test loader。
- `tsconfig.json`：局部 strict、源码 alias，无全局配置改动。

所有复用文件均来自起点 `411580a`；只读核对了 A Worktree 新目录的 Q1 类型和 JSON export controller/service，没有向 A 写入。没有另取 Foundation 版本或改写来源/许可证。

## 宿主最小合同

从本目录导入 `BusinessQuestionsPanel/createBusinessQuestionsApi`。由 root 提供已认证 `clientApi`、同一个 `SideEffectFence`、当前 `enterprise`、不含凭据的 `sessionKey`、`permissions:{view,operate,export}`、`executeAllowed/readRunAllowed` 和原导出 sink。

`onExport` 必须将收到的**同一个对象**交原 fence，例如 `data => fence.deliver(data, existingJsonSink)`；不要复制后再 deliver。Panel/adapter 不创建 Blob、ObjectURL 或下载元素。缺 callback 时导出禁用。

A 当前 `/export` 是 `application/json` attachment，内容为 `{format:"ai-itrade-business-question/v1", exportedAt, question, snapshot, answer}`，不是 SDK envelope。adapter 经原 `clientApi` 的 `responseKind:"binary"` 一次读取（上限 512 KiB），验证 MIME/UTF-8、解析 JSON、擦除临时字节，再给 JSON 对象加原 fence receipt；不新增 fetch 或通用文件 owner。root 若改变导出线协议，应同步本适配器及目标，不得把 attachment 当 envelope。

身份、企业、synthetic、任一权限位或 sink 可用性变化均为 React key 边界；layout cleanup 在 commit 时终止旧控制器。root 仍须沿用自己的会话 revalidation/fence 生命周期及服务端 Gate，客户端校验不能替代鉴权。发起/同步要求 operate+execute+readRun；只读可读本人历史，导出独立检查 export。

成功发起显示服务端保存结果；历史列表可用“刷新历史”重新读取。同步只调用 `/:id/refresh`，不新建 Run；重试同键由服务端复用原快照/Run。“另建一次问数”是释放已绑定键的明确动作，并提示可能产生新模型调用。

## 验证证据

本 Worktree 独立安装，Node `v24.21.0` / pnpm `10.0.0`，`pnpm install --frozen-lockfile --offline` 通过，锁无变化；按已有脚本执行一次 `pnpm --filter @aij/ui build` 生成本地 UI 依赖产物，没有运行全仓重型 build。

```text
node --test apps/web/app/ai-itrade/_components/business-questions/questions.test.mjs apps/web/app/ai-itrade/_components/business-questions/questions.browser.test.mjs
32 PASS / 0 FAIL / 0 SKIP / 0 TODO
pnpm exec tsc --noEmit -p apps/web/app/ai-itrade/_components/business-questions/tsconfig.json
PASS
pnpm exec eslint apps/web/app/ai-itrade/_components/business-questions --max-warnings=0
PASS
git diff --cached --check
PASS（提交前检查）
```

浏览器最终证据：`.artifacts/business-questions/dist/run-r4uinI/results.json`；同目录 `1440.png/390.png`。已查看首轮等价截图 `run-avLF0w/1440.png/390.png`；最终复跑包含原记录/Run 约束修正。九个场景覆盖发起/同步/历史/冲突/empty/readonly/企业与身份切换/来源撤权/过期取消/导出/转义，两宽度长企业名和来源均无横向溢出。原生 Tab→Shift+Tab→Enter 激活刷新一次，浏览器解析到了 focus-visible outline；后台 document 未获焦，**可见焦点环像素验收 NOT_RUN**。

目标替身仅验证组件与原 SDK/fence 的接口、事件、拒绝和生命周期，不是实际 HTTP/数据库/模型通过。未启动产品访问地址；测试临时 file:// 页面已关闭。未运行全仓 test/build，未运行未登记的 `verify:task`：现有 runner 仅接受正式 IT-NNN/AF-NNN 且 B10 UI 尚无 registry 项；registry 与正式集成门禁归 root，未借用其他卡号冒充通过。

Git 每次读取已有共享对象库 `._pack-*.idx non-monotonic index` 提示，状态/HEAD/差异命令仍 exit 0；这是基线外资源，未删除或修复共享 Git 文件。

## 真实影响、未测与接收步骤

- 数据库/后端接口/权限/日志/审计：本候选无修改；调用 Q1 服务端能力，权威来源重验、持久化与审计均由原 owner 实施。
- 页面：仅新组件，无路由或菜单装配，现有产品页面无变更。合成标识明确，事实数字从快照渲染，模型文本仅纯文本待人工核实。
- root 尚需接收 A/root snapshot 与 Gate、schema/审定迁移、固定模型 adapter、原 sink 和真实权限宿主，并注册/执行正式 `verify:task`。
- root 真实验收：选授权企业，逐个问题发起；重复同键及 409 不换键；同步原 Run/Trace；刷新历史并翻页读详情；检查来源 href 和完整父记录计数；导出 JSON；撤来源分派/企业授权验证 403、身份/企业切换时延迟结果与导出不触发；只读/无导出权限拒绝；1440/390 及前台可见焦点检查。
- 未做真实服务 HTTP、DB、模型/费用/日志验收；没有用替身把这些前置记为完成。本候选无已知代码阻塞，宿主及正式验收依赖属于 root。

STOP：候选本地提交与 Worker 完成邮件后停止写入，不 push，不改正式队列/registry，不接续其他任务；总控接收本候选后再集成。
