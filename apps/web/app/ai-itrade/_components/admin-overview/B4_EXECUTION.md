# 865-171 / B4-C 候选执行记录

任务：`[IT-B4/C] 还原项目概览布局并保持真实授权`。候选目标通过，待总控精确集成与 `IT-038-A` 正式登记/验收；出口 `OWNER_CHECK_PENDING`，不表示 CODE_VERIFIED 或 Linear Done。

## 注册与基线

- Run `run_ea85fb033593`；Task `task_bd2ce219677a`；Dispatch `ctx_13eb85894e24`；Terminal `term_c7de4e1c-e023-4e15-b8f6-e4653a0b4a5a`。
- 本机唯一 Writer；Worktree `440b3301-71fb-42cf-a741-5b151f50a11b::/Users/lei/orca/workspaces/aij-itrade/ITRADE-B4-OVERVIEW`，instance `2a6b8b6a-37b5-48e4-8282-313fcd0461b5`，分支 `weiyang86/ITRADE-B4-OVERVIEW`。
- Orca 注册 `baseRef` 和实际初始 HEAD 均为 `5383f34f68ba01cb0395c8ea57fa6861e525007d`，开始时工作区干净；按当前派工使用此注册起点，未换回 CONTRACT 中较早的批次起点。无 rebase、fetch、push 或 dev 修改。
- 已读主仓 B4 CONTRACT、本仓 AGENTS、`apps/web/AGENTS.md`、当前模型/17 项测试/预览/README，及独立安装的 Next 16.4.5 文档 `01-app/01-getting-started/11-css.md`、`01-app/03-api-reference/01-directives/use-client.md`。
- 冻结 Admin `docs/ai-itrade/baseline/AIJ-Foundation-AI-iTrade-Admin.html`：基线提交同上，blob `10c1ab5405e8d01896bdf0057a50529f5269f43c`，SHA256 `00b50d998a8ec0bb96fa0d007c8385bfe02bf86ab37854bd6ddb7c62010c5974`。A5760–5795 为概览内容/受限范围参考，A5809–5833 为身份与栏目参考；A626–682 为卡片、间距、统计与记录 token。本次只沿用这些已冻结的展示定义，未复制原型角色/授权脚本。
- 未读取 Foundation 源码或秘密、真实环境配置；未修改来源文件或许可证声明，未将来源数据库/运行目录接入本项目。没有子代理或其他 Writer。

## 精确差异

所有差异均在 `apps/web/app/ai-itrade/_components/admin-overview/`：

| 文件 | 改动 |
| --- | --- |
| `model.ts` | 顶层 `layout?: "full" \| "auto"`；新增三个固定底座动作 ID；完整布局仅增加动作展示，受限业务动作继续拒绝，底座动作逐项依赖宿主当前 grant 和回调；未知 grant 忽略，重复拒绝优先。restricted 的 stats/businessCounts/recentOperations 裁剪与上下文校验保持。 |
| `admin-overview.tsx` | full 显示四统计卡、五业务计数、最近操作、资源、底座及企业范围表；受限卡片只用常量标签加 null，不读取原始统计/操作；范围提示解释当前未接入。auto 沿用原布局。 |
| `admin-overview.module.css` | 仅新增受限范围说明文字的局部样式；沿用冻结蓝灰卡片、12px 面板间距及已有 550px/480px 断点。 |
| `admin-overview.test.mjs` | 原 17 项逐字保留，增加 10 项模型、实际 React DOM 和实际按钮 handler 测试。 |
| `tsconfig.web.json` | 继承实际 Web strict 配置和全部 Web include，以本仓 contracts/sdk/ui 源码作路径别名，无 emit/增量文件；用于独立 Worker 在不生成共享包产物时验证 Web 类型。 |
| `README.md`、`B4_EXECUTION.md` | 当前 API/授权边界、验证与交接；历史 IT-038/S1 记录保留并标明阶段。 |

数据库、接口、日志、project-host、AdminShell、公共样式、contracts、registry、正式队列和锁文件无差异。没有请求/路由/URL 决策；所有操作仍只向宿主回调白名单 ID。`layout` 不改变 display.visibility，不从 root/角色名/权限数组长度制造统计或全局授权。13 栏目中只有当前概览可显示，其余 12 项一直 disabled；其他业务功能未实现。

## 真实验证

Node `v24.21.0`，pnpm `10.0.0`，Next `16.4.5`。在本工作区执行 `pnpm install --frozen-lockfile --ignore-scripts --offline`，798 个锁定包从本机缓存安装到本工作区 node_modules，下载 0；按仓库 hoisted/copy 配置安装，未共享 node_modules、复制凭据或修改锁文件。

命令均在本工作区根目录执行：

| 命令/校验 | 结果 |
| --- | --- |
| 修改前 `node --test apps/web/app/ai-itrade/_components/admin-overview/admin-overview.test.mjs` | 原 **17/17 PASS**。 |
| 同上，修改后 | **27/27 PASS**，0 skip。包括 restricted+full 敏感统计和操作不进 model/DOM；完整卡片与企业表同时保留；所有不允许的业务动作即使有 grant 也拒绝；逐个底座动作仅显式 grant 能回调固定 ID 一次；未知/重复/拒绝、缺回调、过期/缺上下文、加载/错误/插件不可用、root/workspace、真实 0 与 null、合成标记/栏目禁用。 |
| `pnpm exec tsc --project apps/web/app/ai-itrade/_components/admin-overview/tsconfig.json` | **PASS**，strict 组件及真实 contracts 源码。 |
| `pnpm exec tsc --project apps/web/app/ai-itrade/_components/admin-overview/tsconfig.web.json` | **PASS**，继承 Web strict、全部 Web 源码，仅用 workspace 源码别名替代未生成的包声明，无 emit。此配置使下述补充检查可重复运行。 |
| TypeScript API 内存源码别名 Web 检查（先行验证） | **PASS**，`strict=true`；读取 apps/web/tsconfig.json，不改文件，contracts/sdk/ui 路径指向本仓 src，`incremental=false`。随后已用上方持久配置复验。 |
| `pnpm exec eslint apps/web/app/ai-itrade/_components/admin-overview --max-warnings=0` | **PASS**，0 warning。 |
| `pnpm --filter @aij/web exec tsc --noEmit --incremental false` | **未通过**：独立 frozen install 没有已生成的 workspace dist 声明，`@aij/contracts/@aij/sdk/@aij/ui` 无法解析，导致大量衍生类型错误。未越界生成 packages/dist 或修改 Web 配置；正式包解析方式的 Web 检查留总控。上方源代码别名检查通过不能冒充此命令通过。 |
| `git diff --check`、差异路径检查 | 无空白错误，差异只在本目录；无继承或其他卡差异混入。 |
| IT-038-A / 跨库 AF / 重型 build / DB / HTTP 授权联调 | **未运行**。按派工由总控登记和接收 IT-038-A；Worker 未触碰 registry、数据库或任何正式服务。 |

Git 持续输出既有共享 pack `._pack-6b1c3a85a3c6a96560cad36e729699b54b70f8c3.idx` 的 `non-monotonic index` 警告；对象读取、diff 和状态检查成功。未清理或修复共享 Git 元数据。

## 1440 / 390 浏览器检查

仅在已确认空闲的 `127.0.0.1:3669` 启动临时内存 Node HTTP harness，使用本目录实际 TSX 的 React server render 和实际 CSS；合成数据从独立 preview 导入，保留所有合成标记和禁用 grant。没有新路由、外壳、认证、真实数据或网络业务请求。此地址只是本次组件布局检查，交付前停止，不能作为产品已运行地址。

通过 Orca browser page `c72fc268-6be7-40d9-b0b8-7737af75433f` 实际截图并读取布局：

- **1440×1100，full+restricted**：四卡横排、业务/最近操作双栏，五项业务计数，完整资源与底座面板及一个企业表；九项均“未接入”，操作为空态。文档无横向溢出（scrollWidth 1425 ≤ innerWidth 1440）。
- **390×844，full+restricted**：统计、业务与操作单列，六个面板均保留；文档 scrollWidth=390，无页面横向溢出；企业表容器 clientWidth=338、scrollWidth=450，仅表格局部滚动，聚焦后 ArrowRight 实际 scrollLeft=40。背景浏览器窗口的焦点可见样式未作人工前台验收，不宣称焦点环浏览器验收通过。
- **1440，full+project 合成预览**：四项统计为合成 `12/4/3/2 / 3`、五项业务计数、三条合成操作及一个企业表同时存在；所有按钮 disabled，合成总提示保留。截图目视确认蓝灰卡片与紧凑间距。此处的统计只在隔离合成 harness 中使用，不曾灌入真实页。
- 目标测试的实际 handler 验证回调/拒绝；浏览器 harness 是无交互服务端渲染，不能代替真实宿主授权装配与 API 联调。

Orca 临时截图（24 小时后到期，未将图像或构建产物写入仓库）：

- `/var/folders/fr/kb9f9wm136b_m4wtc2g52zsh0000gn/T/orca-browser-screenshots/7074efb8-a1c9-49f9-b28f-3857e1047e4d-screenshot.png`：1440 受限首屏。
- `/var/folders/fr/kb9f9wm136b_m4wtc2g52zsh0000gn/T/orca-browser-screenshots/0000b6bd-972b-4d34-b569-b605ecf8bc93-screenshot.png`：390 受限全页。
- `/var/folders/fr/kb9f9wm136b_m4wtc2g52zsh0000gn/T/orca-browser-screenshots/9cd6a851-ca47-4c0f-99a3-16a9a52d2dab-screenshot.png`：1440 项目合成全页。

## 总控接收与未完成项

1. 精确集成本卡候选，宿主显式传 `layout="full"`，继续保持真实 visibility/revision；此 Worker 没有改宿主接线。
2. 只按真实服务端菜单/权限提供 `hostFilteredActions` 与 `onAction(id)`，自行决定已装配页面；底座入口 grant 不得被当作统计或业务数据授权。默认所有未接入入口 disabled。
3. 在实际 AdminShell 下复验 full/auto、受限/项目、身份切换、loading/error、grant 缺失/拒绝/缺回调及 1440/390；真实缺统计/项目数据均保持未接入，确认 0 才显示 0。表格只显示服务端过滤企业。
4. 登记并执行正式 IT-038-A、正式 Web 包解析检查及宿主/API 实际成功与拒绝路径；按总控流程更新正式记录与队列，不回填本候选未运行的验收。118/127 父卡及 112→113 等既有前置不变。

**Writer STOP：本地候选提交完成后停止本任务全部写入，交总控精确集成；无 push、Linear Done、部署、队列或 registry 修改，不续跑其他卡。候选 SHA 由最终 worker_done 及 Git 提交给出；自查不是独立复核或负责人验收。**
