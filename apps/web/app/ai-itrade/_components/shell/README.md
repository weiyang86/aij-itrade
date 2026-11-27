# [IT-010/S1] 客户端主壳组件候选交接

本目录为 865-122 的唯一写入范围。Run `run_ea85fb033593` / Task `task_d0366692284e` / Dispatch `ctx_c1ac20275759`；注册 Worktree `440b3301-71fb-42cf-a741-5b151f50a11b::/Users/lei/orca/workspaces/aij-itrade/ITRADE-IT010-S1`，分支 `weiyang86/ITRADE-IT010-S1`。原只读预检 `task_d96016dc485a` / `ctx_f59479533a10` 已完成，其 `msg_1d1827b40018` 的源码区间、尺寸、边界和测试矩阵已复用。

起点为总控指定的 `dea100ccb458b7e9c7d467dc6d9af76e032a048e`（I-109 `task_65f3e6d3ecb8` completed）；先确认干净 status / branch / HEAD / remote，再从旧 `8be9d2450ec45bd29c048f4cecc2b22aa5688d90` 执行 `git merge --ff-only dea100ccb458b7e9c7d467dc6d9af76e032a048e`，未 fetch / push / rebase。总控后续邮件 `msg_06a6176943fc` 确认 IT004 集成 `task_a28f4e97d71e` 已通过、起点继续保持 dea100c。

这是纯组件候选，尚未挂入公开路由或真实宿主；本 Worker 没有启动 Web/API、数据库、浏览器或重型构建，没有可访问运行地址。正式 verify 登记、真实会话成功/拒绝路径、浏览器与负责人验收由总控接收后执行，不把本地组件测试称为正式 CODE_VERIFIED 或独立复核。

## 装配 API

```tsx
import { ITradeShell } from "./_components/shell/ITradeShell";

<ITradeShell
  {...hostLoadState}
  activeHref="/ai-itrade"
  onSignOut={hostSignOut}
  onRetry={hostReload}
  scopeControl={verifiedAccessScopeControl}
>
  {authorizedPage}
</ITradeShell>
```

`ITradeShellViewProps` 精确扩展 contracts 的 `ITradeShellProps`，不复制或修改共享合同：

| 字段 | 类型与行为 |
| --- | --- |
| `loading / data / error / activeHref` | 原合同 `ITradeLoadState<ITradeHostContext>` 与当前 href；loading 优先，随后 error、空 data/范围/菜单和未授权当前页面均不渲染旧 children、scopeControl、身份或导航。仅 client audience 且有效当前入口才渲染 children。 |
| `children?` | `ReactNode`，由宿主装配页面；组件不实现业务页面或接口鉴权。 |
| `enterpriseScope?` | `{ id: string; name: string } \| null`；明确且非空的映射才写“当前企业”。未提供时显示“当前空间”与企业映射尚未配置，Workspace / Project 不转换成企业。 |
| `scopeControl?` | `ReactNode`；IT124/宿主拥有选择、验证、加载/拒绝处理与回传新 props。放在始终可见的当前范围提示行，窄屏也可访问；shell 不做乐观切换。 |
| `search?` | `{ value: string; onChange(value): void; onSubmit?(value): void }`；完全受控，Enter 提交一次；没有 onSubmit 则禁用并解释尚未接入。 |
| `language?` | `{ value: string; options: readonly { value; label; mark }[]; onChange?(value): void }`；有效选项与回调存在才可切换，选择后等待新 props，不改变全局语言或持久化。否则语言按钮禁用并说明。 |
| `noticeCount?` | `number \| null`，有限非负整数展示，超过 99 显示 99+，完整数量保留于通知 accessible name。未知数量不制造 0 条事实。 |
| `onNavigate?` | `(item: ITradeNavigationItem) => void`；正常点击/原生 Enter 激活只回传原授权 item 一次并 preventDefault；Cmd/Ctrl/Shift/Alt/中键保留浏览器链接行为。没有回调时真实内部 href 使用原生导航；预览 `#` 动作禁用。 |
| `onOpenNotices? / onSignOut? / onRetry?` | `() => void`，一次激活调用一次；无回调禁用并有 title 解释。登出、重新验证、通知结果属于宿主。 |

导航只来自 `data.navigationItems`，按宿主 `data.permissions` 做展示过滤，不读取 role 推导权限、不生成菜单、不替代服务端 Guard。重复 id、非内部路径/锚点去除；href 精确匹配仅首项 aria-current。原型八项稳定 id 排序，真实 `overview` 映射 home 图标并居首，`settings` 移入底部分组；未知已授权 id 保留原 label/href。当前真实 context 只有 `overview / 工作区概览 / /ai-itrade / workspace.context.read`，绝不补全八项。

账号浮层的已保存分析、双端数据等未实现动作明确禁用；系统设置只有原授权导航里存在才提供入口。品牌为静态标识，避免空菜单时跳往未授权 dashboard。头像使用当前身份首字符，不把原型人物照片冒充真实账号。

## 合成预览

仅在隔离预览中显式 import `SyntheticShellPreview` from `./preview-fixture`。它包含固定“合成测试数据预览”说明与八项禁用菜单、合成账号/企业，没有业务路由、无虚假成功回调；`syntheticShellContext` 独立导出供测试，**不能并入真实 context 或用于授予权限**。没有把此 fixture 从正常组件入口自动加载。

## 原型与样式

唯一客户端原件 `docs/ai-itrade/baseline/AI-iTrade-Brain.html`，SHA256 `df68b17bb2d54db6ec8eea1dede92c9d7cf4e24c287d208564dbe30d8393866f`，四基线不改：

- C2641–2677 壳结构、品牌、搜索/范围/语言/通知/账号；C3623–3632 八菜单顺序；C8401–8424 输入过滤与 settings 底部分组。
- C56–179 基础尺寸，C872–946 最终覆盖：深蓝 radial + 166deg 渐变、蓝色活动项与青色左标、#edf3fb 工作区；C181 内容 padding、C2204–2213 当前企业提示。品牌资产来自 C2644、图标为 C3555 起原静态路径。
- 1440 时局部单位 16px、侧栏 251.2px、顶栏 64px；821–1200 顶栏首列 17%。<=820 单位 12px、侧栏 57.6px、顶栏 45px；<=540 单位 13px、侧栏 44.2px、顶栏 46.8px。窄屏隐藏文字与顶栏范围入口，主内容当前范围/控制槽仍可见。没有另做抽屉或改全局根字号。
- `shell.module.css` 用局部 `--shell-unit` 替代原型 rem；`.shell .main` 覆盖现有全局 main 的 780px/72px。minmax(0,1fr)、长文本省略/换行、窄屏固定且限宽浮层和 logo 可收缩避免壳自身撑宽；children 的复杂表格/业务布局由对应页面负责。
- 原生 button/a 的 Tab、Enter/Space 顺序；浮层互斥，Escape 关闭返回触发器，浮层动作返回触发器，点击外部/Tab 离开关闭且不抢回焦点。未添加未经原型要求的方向键菜单或全局键盘快捷键。

已读取 `apps/web/AGENTS.md`，以及本次独立安装后 hoisted 路径 `node_modules/next/dist/docs/01-app/01-getting-started/{11-css,02-project-structure}.md`，采用 CSS Modules 和私有 `_components` 目录，不产生路由。使用 frontend-design-review 原则作同 Writer 自查，定稿原型优先于另行美术设计。

## 实际验证

环境：Node `/opt/homebrew/opt/node@24/bin/node` = 24.22.3，pnpm = 10.0.0；本 Worktree 从零 `pnpm install --frozen-lockfile --ignore-scripts` 成功，798 包，本地 hoisted/copy node_modules，无共享 node_modules 或凭据复制、无依赖/锁文件改动。

从仓库根执行：

```sh
export PATH=/opt/homebrew/opt/node@24/bin:$PATH
node --test apps/web/app/ai-itrade/_components/shell/shell.test.cjs
pnpm exec tsc -p apps/web/app/ai-itrade/_components/shell/typecheck.json --noEmit
pnpm exec eslint apps/web/app/ai-itrade/_components/shell --max-warnings=0
```

实际结果：11/11 node:test PASS；严格定向 typecheck exit 0；定向 lint exit 0。覆盖真实 React server render 的正常/空/加载/拒绝/错误及旧数据隔离、有效菜单过滤/重复/current 唯一、长名称/身份与企业映射、受控范围替换、正常与修饰键导航、各回调一次/缺回调禁用、fixture 不路由、原生 disclosure 结构与关闭事件、Escape/外点/cleanup/焦点。CSS 使用现有 PostCSS 真实解析并检查 320/390/820/1440 的网格、局部覆盖和空间预算。

测试界限：SSR 使用真实 React，CSS 只映射类名；回调测试对实际 TSX 的浅层事件 handler 执行，临时替换 useState/useCallback；disclosure DOM 绑定用 EventTarget/最小 DOM port 执行，非真实浏览器。Tab/Enter 的原生语义与事件路径已测，**真实浏览器 Tab/Enter/Escape、焦点与像素无溢出仍待总控复验**，不将静态空间预算称为浏览器验收。

曾执行完整 `pnpm exec tsc -p apps/web/tsconfig.json --noEmit --incremental false`：exit 2，干净独立安装缺少 @aij/contracts/ui/sdk 的 dist 导出，导致宿主及既有 Web 页面级联报错。为遵守不越界构建，本卡定向配置继承 Web strict 配置且将 @aij/contracts 映射至同仓真实 `packages/contracts/src/index.ts`，没有 mock 合同、降低 strict 或生成包 dist。正式全 Web typecheck/build 归总控。

测试初跑发现 CSS 测试导入 stub 和 EventTarget 重复派发问题，已修复并真实重跑 11/11；lint 初跑发现测试全局声明不完整，已修复后重跑通过。共享 Git 对象库已有 AppleDouble `._pack-*.idx non-monotonic index` 提示，操作 exit 0，未清理共享元数据。

## 变更与待验

仅本目录：`ITradeShell.tsx` 主壳、`Popover.tsx`/`disclosure.ts` 焦点绑定、`model.ts`/`types.ts` 局部边界、`shell.module.css`、`Icon.tsx`/`assets.ts` 原型资产、`preview-fixture.tsx`、`shell.test.cjs`、定向 `typecheck.json`/`next-types.d.ts` 和本 README。无数据库/接口/权限模型/日志影响；未写 public route、_host、AdminShell、globals、contracts、registry、正式队列、Linear 或 dev。

总控人工步骤：先在独立 preview 显式挂 `SyntheticShellPreview` 核对原型八项与数据标记，再挂真实 context 确认仅一个概览入口；验证加载/401/403/错误时旧内容消失，注入 IT124 与受控范围更新，分别以 320/390/820/1440 宽度和长身份/企业名核对无壳横溢；Tab/Enter 打开账号/语言，Escape 返回焦点，Tab 离开/外点关闭，确认缺回调动作禁用。随后执行正式登记、宿主成功/拒绝和负责人验收。

剩余未实现：真实企业映射/IT124控制槽、搜索结果、语言翻译、通知内容、登出/重试请求、业务菜单页面以及登录/register/campaign 路由对壳的选择均由宿主/后续任务负责；本组件没有 fetch、Token/角色存储或 localStorage。候选交接后 Writer STOP，等待总控接收/退回，不自动续写；本地候选提交不代表负责人验收。
