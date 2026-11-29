# IT-B12-D 原邮箱账号门户入口复用装配

2026-11-30；候选组件交付，非产品验收或正式集成 Done。

## 派工与来源

- 唯一 Writer：865-227；Run `run_ea85fb033593`；Task `task_3b8886e79a5a`；Dispatch `ctx_8ce856b9bd0e`；终端 `term_c8a9af50-061f-4437-b482-98b7a0bbf394`。
- root 最终 Task `task_ae5bfa9b62fd`；代码前置 `task_c51a17346c0e` CODE_VERIFIED。
- Orca 回执 Worktree `440b3301-71fb-42cf-a741-5b151f50a11b::/Users/lei/orca/workspaces/aij-itrade/ITRADE-B12-ACCOUNT-ENTRY`，instance `ba8364b0-8bed-421a-8690-eb1ee2c480ac`，本机 local。
- 分支 `weiyang86/ITRADE-B12-ACCOUNT-ENTRY`；起始 SHA `572df31cea94821b39758a2b98698f042cfb7646`，来自指定已验证本地 dev；未使用落后 origin/dev，未切换分支或拉取远端。
- 定向读取本树 AGENTS、`CD-preparation.md`、原 EmailLogin/LoginForm、原四个 client 页面及 `app/components/client-workspaces.tsx`；未读取或写入原 Foundation。
- 复用核对：原四页已经委托 `ClientRegister` / `ClientEmailVerification` / `ClientPasswordResetRequest` / `ClientPasswordResetConfirm`；该 owner 保留原表单、API、会话、Token 和返回 `/client/login` 的行为。新增代码仅补 AI-iTrade 入口链接差异。
- 按总控答复 `msg_a0b690a360fc`，在本树运行离线隔离安装 `pnpm install --offline --frozen-lockfile --ignore-scripts`，Node `v24.21.0` / pnpm `10.0.0`；本地独立 node_modules，未复制凭据、未共享其他 worktree node_modules，锁文件未变。已阅读本树 Next `16.4.5` 内置 Link / CSS Modules / Server and Client Components 文档。

## 精确差异与接入合同

只新增以下文件；无既有源码修改：

1. `apps/web/app/ai-itrade/_components/account-entry/index.ts`：导出组件与 props。
2. 同目录 `account-entry-links.tsx`：受控 `AccountEntryLinks({ configured: boolean, pending?: boolean })`，pending 默认 false；无内部业务状态。
3. 同目录 `account-entry.module.css` / `.css.d.ts`：独立 CSS Modules，沿用 LoginForm 的颜色、间距、字号与焦点样式；100% 容器宽度、min-width:0、flex-wrap、overflow-wrap，适应宽窄卡片。
4. 同目录 `account-entry.test.mjs`：7 项定向 Node / 真实 React SSR 测试，仅按原测试模式替代 CSS 类名，Next Link 未替代。
5. 同目录 `account-entry.typecheck.tsx` / `tsconfig.json`：局部 strict 与公开 props 正反向编译检查；禁止省略 configured、任意 href、returnTo、认证回调和 children。
6. 本候选记录。

配置就绪且未提交时，仅呈现原 Next Link `/client/register` 与 `/client/forgot-password`，关闭预取；没有 returnTo、查询参数、任意 URL 或扩展 DOM props。未配置或 pending 时，两项为无 href、无 tabIndex、无事件的 `role=link aria-disabled=true` 文本；可用项保留原生锚点 Tab / Enter 行为并有 focus-visible。说明文字由 aria-describedby 关联，状态以 polite live region 公布，明确先验证邮箱再登录、注册不自动加入 Workspace 或取得企业权限。

root 接入示意（本候选未修改共享文件）：

```tsx
import { AccountEntryLinks } from "../account-entry";
// 在 EmailLogin → ITradeLoginPreview / ITradeLoginForm 的可选 UI 插槽中：
accountActions={(pending) => <AccountEntryLinks configured={configured} pending={pending} />}
```

root 必须把插槽传入的 pending 绑定到 LoginForm 内部真实 pending（含内部请求期间），不能只读取外层 prop；此插槽不进入认证 model/contracts。原手机号尚未配置的提示和禁用状态保持原行为；组件不增加手机号操作。原 client 页面完成后的返回 `/client/login` 行为保留，组件不承诺自动回到 AI-iTrade 或自动授权工作区。

## 定向检查

- `node --test apps/web/app/ai-itrade/_components/account-entry/account-entry.test.mjs`：7/7 PASS，覆盖固定原链接、未配置/pending 拒绝导航、受控恢复、未知 props/HTML 注入不进入 DOM、独立 SSR ID/说明关联、原四页委托源码合同、键盘原生语义与 CSS 窄屏约束。
- `pnpm exec tsc -p apps/web/app/ai-itrade/_components/account-entry/tsconfig.json`：PASS（strict / noEmit；仅本目录项目入口，skipLibCheck）。
- `pnpm exec eslint apps/web/app/ai-itrade/_components/account-entry --max-warnings=0`：PASS。
- `git diff --cached --check`：候选提交前 PASS；暂存清单限定本目录与本记录，锁文件及其他既有源码无差异。
- 基线 Git 命令会输出现存 `._pack-6b1c3a85a3c6a96560cad36e729699b54b70f8c3.idx` non-monotonic index 诊断，status/rev-parse/diff 本次均可完成；未修复或删除共享 Git 对象文件。

## 影响、未测与交接

- 数据库、schema、API、权限、会话、Token、邮件、审计/日志、env、registry、公共路由和现有认证实现：均无修改、无调用；未连接数据库、SMTP 或真实模型。
- 未启动服务器或打开访问地址，未做真实 HTTP/账号认证；SSR、源码合同与 CSS 约束不等同产品验收，未执行完整类型检查、构建、Prisma 或重型门禁。
- root 后续：按上方合同装配插槽，执行正式 `verify:task` / 适用门禁，实际打开原页面；在本项目隔离环境以合成邮箱完成注册→真实本地 SMTP 收件→验证→登录、找回→收件→重置→旧密码/旧会话拒绝，并核对原 1440/390 页面、Tab/Enter 和真实 pending 禁用。不得以 202 代替实际收件，父卡 112/141 与 SMS 均不随本片关闭。
- 本地候选提交标题逐字为 `IT-B12-D 原邮箱账号门户入口复用装配`，候选 SHA 以 worker_done 回执及该标题提交为准；不 push，不更新正式队列、registry、Linear Done。
- **Writer STOP**：本候选提交后停止全部写入并交回 root；只完成独立组件候选，接收与产品验收仍由 root 执行，不续卡。
