# [IT-045/S2] 真实邮箱登录适配组件

865-167；Run `run_ea85fb033593`；Task `task_9ef0fbf26e5d`；Dispatch `ctx_0a399cf4cfef`；终端 `term_0e60f668-ee0a-47ac-b739-ad9dbed82f76`。本卡是受控组件候选，`OWNER_CHECK_PENDING`；公共路由与真实接口接线由总控串行完成，不代表121/129或112整体解锁。

## 登记、来源与变更

- 注册 Worktree `440b3301-71fb-42cf-a741-5b151f50a11b::/Users/lei/orca/workspaces/aij-itrade/ITRADE-B3-EMAIL-S2`，分支 `weiyang86/ITRADE-B3-EMAIL-S2`，起始 HEAD `01b216668636d04c7a458f402c5643a1170df39e`，初始 status 干净；唯一 Writer，无辅助 Worker。提交后 SHA 由 worker_done 回传，本文不自引用。
- `origin` fetch/push 均为 `https://github.com/weiyang86/aij-itrade.git`；`foundation` fetch 为 `https://github.com/weiyang86/aij-foundation.git`、push 为 `disabled://aij-foundation-read-only`。未 fetch/push、改 remote、改 dev 或触碰原 Foundation。
- 已读仓库/Web AGENTS、RUN、`b3/IT-005-parent-integration.md`、125交接和四份冻结材料相关区域。复用111/128/164工程证据；不重做企业授权、认证或菜单。四份冻结 SHA256 与 manifest 一致。Brain 原型认证区域 L2106–2240 / L6378–6478；Admin L5995–6012仅作账号边界参考；附件 PLT-01/02、AT-01保留真实角色/审计验收要求。
- 已读实际安装 Next16.4.5 bundled `01-app/01-getting-started/{02-project-structure,05-server-and-client-components,11-css}.md`。继续使用 client component、私有组件目录、原 CSS Module、原品牌/故事/双栏结构，不新增路由或全局样式。
- 真实输入策略来自 `apps/api/src/client-auth/dto.ts` 的 `ClientLoginDto`（邮箱 trim+lowercase/max254、密码 Length1–72）和 `client-auth.service.ts` L330–337 的 UTF-8 72字节校验。不是注册/重置密码强度策略；服务端始终拥有验证、密码核对、会话和审计真值。

`login-form/model.ts` 增加可选 `serverPolicy`（`emailMaxLength`、`lowercaseEmail`、`passwordMaxUtf8Bytes`）、`onResult` 和禁用说明；`login-form.tsx` 使用同一策略设置 HTML 长度和帮助文案。未传策略时仍保持邮箱120、local-part保留大小写、默认密码8/128，无字节上限；原18测试文件逐字未改。策略仅作前端提示与早期拒绝，格式检查不声称全面覆盖服务端 IsEmail。

`email-login.tsx` 仅组合实际 `ITradeLoginPreview`/`ITradeLoginForm`；固定 method=email、supportedMethods=[email]，通过既有 props 传密码 min1/max72，使用冻结 `AIJ_EMAIL_LOGIN_SERVER_POLICY`。邮箱 trim 后整体小写，密码不 trim/lowercase/Unicode归一化；1字符、空格和历史弱密码可提交。手机号 tab 原生 disabled，并关联“尚未配置”说明；注册/忘密/语言沿用原禁用状态。

## 宿主接入与生命周期

导出 `EmailLogin` / `EmailLoginProps`。Client host 必须提供：

| Prop | 责任 |
| --- | --- |
| `pending` / `error` | 受控外部锁与当前安全错误。组件自行维护本次提交 pending；外部 pending=true 时不提交、不通知成功。宿主应在返回结果前解除自己的 pending，或只使用组件内部 pending。 |
| `onSubmit(input): Promise<ITradeLoginResult>` | 接既有真实 AIJ adapter；组件只传冻结 input，不自行发请求。宿主负责真实 Cookie/session/权限验证，不得返回模拟成功。 |
| `onAuthenticated()` | 仅当前请求返回严格 `authenticated === true`、未卸载/失效且无外部 pending 时调用；由宿主决定后续页面与会话读取。 |
| `onRejected?(error)` | 当前服务端明确 false 结果的安全映射错误；不暴露原始异常/message。Promise拒绝/形状不合法只显示本地安全错误，不通知成功。 |
| `resetKey?` | 登录上下文改变时更新，重建表单、清空草稿并使旧请求失效。 |

宿主用稳定的 `useCallback` 提供回调；在途时替换 submit/result回调或策略会取消旧请求的 UI 结果，清空密码并恢复当前表单。新宿主错误、方式/支持列表切换、resetKey和卸载均可使迟到结果失效；同步重复 submit 只调用一次 adapter。成功、失败、异常和卸载均释放内存密码。组件不能撤回服务端已经发生的认证副作用，宿主仍须处理自己的请求生命周期。

`onResult` 是局部表单结果通知，受 model generation 保护，先更新安全表单状态再通知宿主；不在表单内存储 authenticated/session。成功通知不是新认证实现；回调抛出会转为可重试的安全错误，不重复调用。无 fetch/router/storage/Cookie/Token、手机号验证码、开放注册或演示认证。

## 实测命令与结果

环境 Node `v24.22.3`（`/opt/homebrew/opt/node@24/bin`）、pnpm `10.0.0`、Next `16.4.5`；下列命令前置 `PATH=/opt/homebrew/opt/node@24/bin:$PATH`。独立 `pnpm install --frozen-lockfile --ignore-scripts --network-concurrency=2` 成功，798包沿用 copy/hoisted 配置，无凭据、无共享 node_modules、无依赖/锁文件修改。

| 命令 | 结果 |
| --- | --- |
| `node --test apps/web/app/ai-itrade/_components/login-form/login-form.test.mjs apps/web/app/ai-itrade/_components/email-login/email-login.test.mjs` | 27/27：原18 + 新9；0 skip。长邮箱121/254/255、整体lowercase、原样弱/空格密码、ASCII/CJK/emoji 72/73字节、默认行为、严格结果/拒绝、失效与SSR。 |
| `node --test apps/web/app/ai-itrade/_components/email-login/email-login.browser.test.mjs` | 19个实际 ReactDOM/DOM事件场景通过，Node统计20项含外层 harness；0 skip。真实输入/submit/disabled/focus/清密、防重、服务拒绝/异常、严格true、卸载/resetKey/transport及callback替换/宿主错误/pending、StrictMode。 |
| `pnpm exec tsc --noEmit -p apps/web/app/ai-itrade/_components/email-login/tsconfig.json` | 独立strict通过，覆盖真实组件/表单/contracts。 |
| `pnpm exec eslint apps/web/app/ai-itrade/_components/login-form apps/web/app/ai-itrade/_components/email-login --max-warnings=0` | 通过，0 warning。 |
| `AIJ_VERIFY_WRITER=IT-045 pnpm verify:task IT-045` | 已有S1正式门禁PASS（18项+局部类型），最终证据 `.artifacts/verification/IT-045/run-XjIxaR/`；不冒充S2新注册门禁。S2正式注册由总控负责，本Worker未改registry/队列。 |
| `git diff --check` / 精确暂存路径核对 | 通过；仅两个原表单文件及本目录新增文件。 |

浏览器测试使用现有安装的 TypeScript/Next bundled webpack，将**实际生产组件和原CSS**打包至本机忽略的 `.artifacts/itrade-test/email-login/`，Orca 打开静态 file URL。使用真实 ReactDOM createRoot/StrictMode、原生 input/submit/click 事件及DOM焦点；回调数据全为合成fixture，无网络/会话。不是 Next 公共路由或真实HTTP验收。测试创建的临时tab在finally关闭，无服务启动/停止。`browser-fixture.mjs`、`test-loader.cjs` 和 `.browser.test.mjs` 仅被测试入口引用，产品组件不导入fixture。

最终一次合并执行三个 `.test.mjs`：**47/47 PASS，0 skip**（18原用例 + 9新增模型/SSR + 19浏览器场景 + 1浏览器harness）；浏览器原始结果 `.artifacts/itrade-test/email-login/run-uCq1el/results.json`。之后独立strict、定向lint和正式IT-045均通过；未运行全Web类型或全量build。

测试过程保留失败事实：首次原18项17通过，因替换空闲回调时错误清空草稿，已限制为仅取消在途请求后恢复18通过；新邮箱fixture最初长度算错，已用合法长度/标签重新构造；首次browser构建缺Next环境常量，第二次19场景全通过但结果JSON解包错误，两项harness问题修复后20/20；定向lint首次要求测试CommonJS loader显式声明环境，已修正。未降低产品校验、删除原测试或添加依赖。

390/1440静态组件实测 scrollWidth=clientWidth（375/1425），最终截图 `.artifacts/itrade-test/email-login/run-uCq1el/component-{390,1440}.png` 已逐张打开检查，保持原Brain结构；仅新增手机号说明与字节提示。没有重跑125四档真实路由全验，公共宿主布局由总控继续验证。共享外盘Git持续报告 `._pack-…idx non-monotonic index`，status/diff/commit可用；未清理或改共享Git元数据。

## 剩余验收与交接

无数据库/迁移/接口/权限码/服务端日志/认证真值变化；未服务启停、全量build或操作其他项目进程。没有创建 `/ai-itrade/login` 或修改 `_host`、adapters、contracts、正式队列/registry；本卡没有可宣称已运行的新HTTP访问地址。真实邮箱成功/拒绝HTTP、会话再读取、三角色/匿名/跨企业、正式路由四档键盘与视觉、真实服务日志由总控接既有接口后执行；本次合成结果只证明组件分发与安全生命周期。

总控精确接收候选后，注册/执行S2门禁并在 public `/ai-itrade/login` 以真实adapter装配；验证成功只回调一次、拒绝不导航、手机号/注册始终禁用、迟到请求不覆盖新状态。原生 select popup 的Orca键盘限制沿用父卡记录，未修改产品掩盖。121/129及112整体仍有真实邮件/SMS渠道和手机号可信验证绑定前置，均不据本卡标记通过。

**Writer STOP：完成本地精确候选提交后停止写入并释放本卡范围；等待总控接收或明确交回修复，不自动接新任务、不push。**
