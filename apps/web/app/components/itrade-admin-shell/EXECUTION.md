# 865-169 / B4-A 候选执行记录

- 正式标题：`[IT-B4/A] 复用 Admin 外壳与分组导航`。
- Run `run_ea85fb033593`；Task `task_0e0ae05714c2`；Dispatch `ctx_ccc31d1ef243`。
- 实际注册工作区：`440b3301-71fb-42cf-a741-5b151f50a11b::/Users/lei/orca/workspaces/aij-itrade/ITRADE-B4-ADMIN-SHELL`；分支 `weiyang86/ITRADE-B4-ADMIN-SHELL`。
- 开始 HEAD `260e8f3d137af3ecb134a70e81b67e3ee507bb82`，初始工作区干净；origin 为 `weiyang86/aij-itrade`，Foundation remote push 已禁用。本卡不切分支、不 push、不改 Linear 正式状态。
- 2026-11-28 Asia/Shanghai；Node `v24.21.0`、pnpm `10.0.0`、安装 Next `16.4.5`、React `19.2.6`。
- 已先读主仓绝对路径 B4 `CONTRACT.md`、工作区 `AGENTS.md`、`apps/web/AGENTS.md`；本仓 hoisted 安装的文档位于根 `node_modules/next/dist/docs/`，已读 CSS、use client 和 Link 的 prefetch/onNavigate 指引。

## 实际差异

全部仅新增于 `apps/web/app/components/itrade-admin-shell/`：

| 文件 | 内容 |
| --- | --- |
| `ITradeAdminFrame.tsx` | 冻结 props 的外壳、递归导航、面包屑、身份/登出显示、props 更新后重建临时导航状态 |
| `types.ts`、`index.ts` | 冻结 ShellMenuNode / Frame props 与公开导出 |
| `menu-tree.ts` | 输入树防护、稳定 ID、空目录剔除、精确当前页与祖先链 |
| `drawer.ts` | 窄屏焦点循环、Escape、滚动恢复与断点关闭 |
| `itrade-admin-frame.module.css` | 新前缀 CSS module；224px 深蓝侧栏、蓝当前项、分组/图标、顶栏和窄屏抽屉 |
| `frame.test.mjs` | 10 项真实 React/Next Link SSR、树边界、状态 props、controller 与 CSS 检查 |
| `typecheck.json`、`next-types.d.ts` | 继承宿主 strict 的定向类型检查，使用已安装 Next 声明 |
| `browser-fixture.jsx`、`browser-loader.mjs`、`browser-preview.mjs` | 纯合成、动态 loopback、内存组件打包预览；实际 DOM/键盘与旧 globals 共存检查 |
| `README.md`、`SOURCE_NOTICE.md`、`EXECUTION.md` | 宿主接线、来源/许可与候选执行/交接记录 |

数据库/接口/权限/日志影响：没有 schema、迁移、种子、API、权限注册、会话或审计写入；没有网络/存储身份逻辑。页面影响：新增可供宿主组合的展示组件，公共 AdminShell 与根接线仍由总控完成；内页表格等保持原 owner。只读来源未改动、未读 `.env`/凭据、未触碰来源进程。没有复制或共享 node_modules/上传目录。

## 来源证据

只读 Foundation 实际 HEAD 核对为 `224a2d3735ca20579b1fe2603bfb228b07a51c16`；通过 `git show <SHA>:<path>` 读取三个定向来源：`apps/web/app/components/admin-navigation.tsx`、`admin-shell.tsx`、`apps/web/app/globals.css`。没有全量复制壳，没有迁入新版 resolve/catalog、权限或认证逻辑；完整使用范围摘录保存在 `SOURCE_NOTICE.md`。

冻结 Admin HTML 已实际 `shasum -a 256` 回读，结果为 `00b50d998a8ec0bb96fa0d007c8385bfe02bf86ab37854bd6ddb7c62010c5974`，与冻结记录一致。未运行其演示账户/权限或导入其菜单目录。

## 命令与结果

| 验证 | 实际结果 |
| --- | --- |
| `pnpm install --frozen-lockfile` | PASS，独立 hoisted 依赖安装；798 包复用/复制入本工作区，无锁文件/manifest 差异；安装提示现有 Prisma 等 build scripts 被忽略，本任务不需要它们 |
| `node --test apps/web/app/components/itrade-admin-shell/frame.test.mjs` | PASS，10/10，零跳过；最终生产代码修改后已重跑 |
| `pnpm exec tsc --noEmit -p apps/web/app/components/itrade-admin-shell/typecheck.json` | PASS，strict 继承宿主配置，无输出，exit 0 |
| `pnpm exec eslint apps/web/app/components/itrade-admin-shell --max-warnings=0` | PASS，最终 exit 0；初次发现控制字符 regex 与测试 children-prop 写法，均已修正 |
| 实际浏览器 1440×900 | PASS：224px 侧栏、背景 `rgb(16,38,60)`、当前项唯一、主容器 max-width 1510px，无页面横向溢出；已看截图 |
| 实际浏览器 390×844 / 320×740 | PASS：抽屉聚焦当前菜单、背景 inert/锁滚动；真实 Tab/Shift+Tab 循环，Escape 归还开关焦点；分组 Enter 折叠 / Space 展开，Next Link 激活后抽屉关闭并更新当前项；320px 无横向溢出且优先显示当前面包屑 |
| 实际挂载 React 的 props 更新 | PASS：pending button disabled/aria-busy，点击不调用；恢复后回调一次；身份清空立刻移除身份/关闭抽屉/恢复滚动，恢复原身份不复开旧抽屉；menus 清空后零菜单链接、显示真实空态，disabled 生效 |
| 浏览器资源检查 | 最终初始资源仅 `/fixture.js`；没有认证/菜单/API 请求，Link prefetch 已关闭 |

浏览器预览首次因独立 webpack fixture 没有 Next 注入的 process polyfill 报错；已在测试预览中补齐现有 Next polyfill，重新打包/导航并通过上述检查。该问题不涉及生产组件；旧 tab console 保留了首次失败的历史 warning，不把历史日志擦除或写成从未失败。

预览使用过动态端口 63557、64393、49502，均是纯组件合成测试地址，不是业务 4775。交接前关闭本 Worker 创建的预览进程和浏览器 tab；交付后无本卡常驻访问地址。截图仅为 Orca 临时验证产物，没有把构建产物、日志或截图加入 Git。

Git 命令存在仓库继承的 `._pack-*.idx non-monotonic index` stderr，状态/SHA/diff 操作仍成功；本卡未修改或清理共享 Git object 文件。

## 未测、接收与下一依赖

- `IT-002-A` 正式 verifier 尚未登记，由总控独占注册/执行，本卡没有修改 registry、正式队列、RUN 文档或用其他 AF 门禁替代。
- 未运行重型 Next build、全仓检查、数据库或真实 4775 页面；未验证真实登录/CSRF/B3 错密码 401，因为它们仍由原宿主及总控拥有。
- 独立浏览器 fixture 将 CSS module 映射为同名本地前缀以加载真实 CSS，验证了旧 globals 共存；Next 应用构建中的实际 CSS hash/chunk 顺序需总控接线后确认。
- 本 Writer 目标检查属于自查，不冒充独立复核、CODE_VERIFIED 或负责人接收。没有待本 Worker 解决的实现阻塞。

总控人工验收：接收本候选后在公共宿主以真实 session/旧 menus 接线；先确认加载/拒绝/退出状态同时清空身份、menus 和 children，再检查实际授权分组、当前项/面包屑、登出和 B3 401 例外；在桌面及 390/320px 重做键盘/导航关闭检查。接线时注意 Frame 在菜单内容、pathname 或 identityLabel 变化时会重新挂载 children；需持久保留的表单状态放在 Frame 外。无需新菜单 API 或额外权限接口。

下一依赖：总控接收候选、串行集成和运行 IT-002-A / 真实页面验收；下游引用总控真实集成 Task，而非把本候选 Task 当成已正式接收。

Writer 交接：仅按本任务正式标题创建一次本地候选提交，提交 SHA 通过 worker_done 回传；本候选提交完成后 **STOP**，不再写入，不 push，不自动续卡。批次出口仍为 OWNER_CHECK_PENDING。
