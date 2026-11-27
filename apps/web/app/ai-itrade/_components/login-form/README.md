# [IT-045/S1] 邮箱与手机号登录表单组件

2026-11-27，Issue `865-125`，Run `run_ea85fb033593`，Task `task_4119899d7231`，Dispatch `ctx_d983b3d26e5d`，唯一 Writer，无辅助 Worker。本目录为 **本地候选 / OWNER_CHECK_PENDING**；正式 `verify:task` 注册与执行、公共路由装配、Linear、dev 串行接收由总控负责，本地候选不等于正式 CODE_VERIFIED 或负责人接收。

## 工作区登记与来源

- 注册 Worktree：`440b3301-71fb-42cf-a741-5b151f50a11b::/Users/lei/orca/workspaces/aij-itrade/ITRADE-IT045-S1`，instance `8adc2b70-2075-4be6-bb5c-b4697ce1912d`，local，Orca lineage 归属本 Run/Task。
- 分支 `weiyang86/ITRADE-IT045-S1`，起始 HEAD `7c91b8625c3cf3d02fb8133ecbae928f5c53198e`，初始 status 干净。前置集成 IT002 `task_65f3e6d3ecb8` 与 IT004 `task_a28f4e97d71e` 已完成；已读二者交接与四份冻结原件、manifest、需求验收映射。
- `origin` fetch/push 为 `https://github.com/weiyang86/aij-itrade.git`；`foundation` fetch 为 `https://github.com/weiyang86/aij-foundation.git`，push 为 `disabled://aij-foundation-read-only`。未改 remote、dev、Foundation 或其他库，未 push。
- 依据 `AIIT-IT003-20261127-v1` 的 Brain 原型：C:L2106–2226 认证 CSS、L2227–2240 窄屏规则、L6378–6478 authView；品牌 logo 从 L3613 数据 URI 逐字复制至 `prototype-brand.ts`，四能力图标与邮箱/电话图标来自 L3557–3560 / L3576–3577。保留既有来源/许可边界，不引入公开分发授权。
- 保留 77rem 最大宽度、1.08/.92 双栏、蓝灰背景、深蓝故事面板、白色登录卡及标题/四能力文案。850/640 断点局部适配；窄屏保留输入 16px 字号，避免原型根字号缩小影响输入可读性。没有修改全局根字号或复制整页 HTML。
- 按 web AGENTS 读取实际安装的 Next16.4.5 bundled `11-css.md`、`02-project-structure.md`、`05-server-and-client-components.md`。本仓 hoisted linker 使文档实际位于根 `node_modules/next/dist/docs/01-app/01-getting-started/`；私有目录不会产生路由，所有样式为本目录 CSS Module。

## 交付文件与影响

`login-form.tsx` 导出 `ITradeLoginForm`（白卡）与 `ITradeLoginPreview`（独立页组合，含品牌/左故事/白卡/页脚）。`model.ts` 为真实组件使用的局部内存状态与校验，`login-form.module.css` 为局部样式，配有精确 CSS 类型声明。`fixtures.ts`、`login-form.test.mjs`、`tsconfig.fixture.json` 只供本目录目标验证；fixture 明确使用 `.invalid` 邮箱和合成密码/号码，没有预填到产品组件。

没有数据库、API、权限码、会话、日志 owner、依赖、锁文件、registry/队列、公共 route/_host/AdminShell/global CSS 的修改；没有启动服务、重型 build 或实际访问地址。node_modules 独立安装在本 Worktree，沿用仓库 `package-import-method=copy`，没有共享 node_modules 或复制凭据。

## API 与宿主责任

类型通过 `@aij/contracts` 直接复用冻结的 `ITradeLoginMethod/Input/Result/FormProps`；未修改共享合同。局部 `LoginFormOptions` 扩展如下：

| 参数 | 行为 |
| --- | --- |
| `method` | 受控 `email` / `phone`；无效或不支持的方法不会自动降级提交 |
| `supportedMethods` | 由宿主声明已真实接入的方式；空列表全部禁用，不支持的 tab 禁用并提示；不根据演示账号推断能力 |
| `pending` | 宿主 pending 与组件当前请求 pending 取并集，输入/提交锁定；同步重复事件也只调用一次回调 |
| `error` | 宿主安全错误；只显示本地安全文案映射，不原样显示 message/code；合规关联 ID 可展开 |
| `onMethodChange?(method)` | 请求宿主切换；宿主更新 `method` 才改变受控方式。缺少此回调时其他 tab 禁用 |
| `onSubmit?(input)` | 同步或 Promise `ITradeLoginResult`；缺少时禁止提交。只调用一次，不自行 fetch 或确认会话 |
| `passwordMinLength?` / `passwordMaxLength?` | 默认 8/128，可由宿主按真实服务策略约束；安全夹在 1–128，min 不大于 max。长度按 JS/HTML UTF-16 单元，服务端须再次校验 |

总控在 client component 中装配，例如传入现有真实 adapter、受控 method/pending/error 和已接通方法列表；Server Component 不直接传函数。**目前应只声明真实邮箱能力，865-129 未接入前不得启用真实手机号登录**。`ITradeLoginPreview` 接收相同 props，没有模拟回调或默认成功结果；名称表示可独立装配的展示壳，不意味着后端已可用。

组件不会写 Cookie、Token、账户、role、浏览器存储，亦不跳转。SSR/首次 hydration 保持凭据字段与提交禁用，直到 React 可拦截 submit，避免原生 GET 将密码带入地址；关闭 JavaScript 时有启用说明。即使回调返回 `{ authenticated: true }`，只清空密码并显示“登录请求已处理”，不建立 authenticated 状态。宿主必须通过真实服务确认会话/身份后再决定页面和跳转。宿主的 pending/error 要归属当前 method/请求；组件切换或支持列表变化会清空旧密码/错误并使旧 Promise 失效，但不能撤销宿主或服务端已发生的认证效果，宿主仍须隔离迟到回调。

切换方式、支持列表变化、当前提交完成/失败、组件卸载均清除组件内存密码；显示密码切换也会复位。回调同步抛出/Promise 拒绝均可恢复重试，不展示异常对象。关联 ID 只接受 1–128 位字母/数字/下划线/冒号/连字符，并剔除包含本次凭据的值；不展示原始响应、堆栈或密码。

注册、忘记密码、语言切换始终 disabled 并有可见说明。没有原型演示角色免密入口、验证码、本地账号持久化或企业自动授权。

## 格式与归一化边界

- 邮箱：去除两端空白后最多 120 字符，要求 `local@domain.suffix` 基本格式；仅 domain 转小写，保留 local-part 大小写。不声称地址存在、所有权已验证或全面 RFC 邮箱解析。
- 手机：手输国家/地区区号 `+` 加 1–3 位数字；附原型七个区号建议，允许其他国际区号。号码允许空白、括号、点、连字符；去掉这些格式字符，`00` 前缀转换为 `+`。完整国际号码忽略左侧区号；其余拼接区号，最终只接受 `+` 开头、首位非零、共 7–15 位数字的产品 E.164 格式边界。不会猜测/删除国家特定的本地拨号前缀，不支持分机；7 位最小值承接原型产品约束，不声称是 E.164 标准的最小长度。号码输入原始长度上限 40。号码存在性、国家编号计划、所有权和认证由服务端验证。
- 密码：不 trim、不做大小写/Unicode 归一化，空格原样传递。字段校验失败不调用宿主；服务端仍为最终策略 owner。

## 可访问性与响应式

显式 label、唯一 useId、tablist/tab/tabpanel 关联；支持左右箭头循环、Home/End、原生 Tab、Enter/Space。未支持/不可切换的 tab 无动作；原生禁用的辅助按钮无导航。字段错误设置 aria-invalid/描述，焦点移至首个无效字段；服务错误聚焦 alert，状态为 polite aria-live，关联 ID 为原生 details/summary。

320/390 使用单列、可换行页头和 `min-width:0` 字段；820 使用原型中间双栏规则；1440 使用原型最大宽度和双栏比例。无固定 page 最小宽度，手机号行剩余列使用 `minmax(0,1fr)` 类约束、长错误/ID可断行。**未把静态 CSS 检查当成实际布局证据**；四宽度浏览器测量/键盘焦点复验由总控在公共路由装配后完成。

## 实际验证

运行环境 Node `v24.22.3`（`/opt/homebrew/opt/node@24/bin`）/ pnpm `10.0.0`，所有命令在本 Worktree 根，前置 `PATH=/opt/homebrew/opt/node@24/bin:$PATH`。

| 命令 | 结果及范围 |
| --- | --- |
| `pnpm install --frozen-lockfile --ignore-scripts --network-concurrency=2` | PASS，798 个依赖独立安装；锁文件未变化，不运行安装生命周期脚本 |
| `node --test apps/web/app/ai-itrade/_components/login-form/login-form.test.mjs` | 18/18 PASS，0 skip；实际生产 model 与真实 React SSR，不是替代版逻辑 |
| `pnpm exec tsc --noEmit -p apps/web/app/ai-itrade/_components/login-form/tsconfig.fixture.json` | PASS；直接绑定本仓 contracts 源码，覆盖本目录 TS/TSX 与真实冻结类型，无 emit/incremental 产物 |
| `pnpm exec eslint apps/web/app/ai-itrade/_components/login-form --max-warnings=0` | PASS，零 warning |
| 已有 `postcss.parse` 解析本 CSS Module | PASS，58 个顶层节点；仅语法，不证明布局 |
| `git diff --check` / 暂存路径核对 | PASS；只包含本目录新增文件 |

测试覆盖邮箱/国际号码归一化、字段错误、密码不 trim、空/未支持 method、空/正常支持列表、无回调禁用、防重复、外部/内部 pending、同步/异步异常恢复、两方向方法切换与旧错误/密码清空、迟到结果与卸载失效、键盘选择算法、受控/禁用动作、成功形状不创建会话、错误脱敏/可展开 ID，以及真实 React 输出的品牌/故事/label/tab/aria-live/disabled 状态。React SSR 不等于挂载浏览器，实际输入、点击、焦点与横溢仍需总控验收。

首次测试 15/17，两个失败来自测试对 React SSR 属性大小写、`id` 正则匹配的错误假设，已修正后复测通过；首次定向类型检查缺 CSS 类型声明，改为相邻精确声明后通过。没有把首次失败改记成功。Git 持续提示共享外盘 AppleDouble `._pack-…idx` 的 non-monotonic index；status/diff 可用，没有删除或修改共享 Git 元数据。

## 总控接收与人工复验

1. 精确接收本目录候选，注册并执行正式本卡门禁；公共路由由总控串行组合 `ITradeLoginPreview`，不导入 fixture，不启用演示登录。
2. 320/390/820/1440 检查 `scrollWidth <= clientWidth`、原型比例/色彩/留白、手机号双字段、长 ID 展开和禁用说明。用 Tab/左右箭头/Home/End/Enter/Space 实测选择、表单提交、显示密码、错误焦点和读屏状态。
3. 接真实邮箱 adapter 测成功、拒绝、异常与重复点击；实际成功必须由宿主会话读取确认。手机号先保持禁用，865-129 完成真实手机号服务后再声明支持并验收。
4. 跨方法迟到返回、宿主控制 pending/error 的生命周期、匿名拒绝/合法会话等需总控真实接口复验。本卡没有数据库、服务端登录审计、企业授权或三角色访问证据，不替代 IT004 或 AT-01。
5. 企业范围始终由后续真实授权企业能力确定；不把项目组织/Workspace 直接当作业务企业档案，也不在登录时自动授权企业。后续 865-129/真实企业边界保留正式依赖。

**Writer STOP：本目录候选提交完成后停止写入，由总控接收或明确交回原 Writer 修复；不继续其他卡、不 push。提交 SHA 通过 worker_done 回传，不在本文自引用。**
