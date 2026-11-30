# IT-B15-D 客户端个人偏好与五语门户导航 — 候选交接

状态：`CANDIDATE_TARGET_CHECKED / STOP`。本记录不表示 root `verify:task`、迁移/真实 DB、真实账号 HTTP、门户闭环或负责人验收完成。

- Writer：本 D Worker；Linear `865-246`；Run `run_ea85fb033593`；Task `task_ce7ecf690ca4`；Dispatch `ctx_6bc8e4d12731`。
- Worktree：`/Users/lei/orca/workspaces/aij-itrade/ITRADE-B15-PERSONAL-PREFERENCES`；Orca 登记实例 `d73584bb-ac01-4828-8878-f9e8ebecb42e`；分支 `weiyang86/ITRADE-B15-PERSONAL-PREFERENCES`。
- 起始完整实测业务基线：`d85b6171f76ca3fe2c6b8536acea3ac362a34a3a`；前置 Task `task_e54a24dea695 CODE_VERIFIED`。没有回退 `origin/dev`；没有把 root `ad88d1d` 共享检查点当完整验收。
- 写入范围只有 API `personal-preferences/`、Web `_components/personal-preferences/` 和本记录；没有修改公共 Shell/宿主/route/module/schema/migration/registry/锁/env/dev。

## 复用核对与最小差异

在上述固定基线定向搜索 `apps/api/src`、`schema.prisma` 的 `personal-preference / uiLocale / defaultBusinessLanguage / member-preference`，既有实现未命中；排除了本候选目录后仍未命中。`MemberUser`（schema 209 起）是基本身份与原业务反向关系，只有组织/项目档案存在 `locale`，不能借用为本人偏好。既有客户端身份表单继续归原 client owner。

来源索引 `docs/governance/SOURCE_PROVENANCE.md` 的 AF-007、AF-025-A 记录了已迁入的 `MemberUser / ClientAuthSession / ClientAuthGuard`，其 Foundation 来源固定为 `cd8d006ffd3f2830dd0bdb4e62d0288e059dd9eb`。本候选直接复用本业务基线的安全修复版本与 `requireBrowserOrigin`、`ITradePrivateGuard`、`ITradeEnterpriseClientGuard`、`PluginEnabledGuard`、`ITradeExceptionFilter`、原 SDK 类型/原 host `SideEffectFence`；没有重新复制 Foundation 或读取原仓运行资源。`ITradeEnterpriseClientGuard` 的既有实现只调用原 `ClientAuthGuard`，不要求客户端选择企业。

必要新增仅为业务专属偏好：`project_id + member_id` 唯一关联、两项语言、revision/updated_at；没有账号、会话、Workspace、RBAC、企业资料或第二审计账本。SQL 在 `schema-proposal.sql`，只是 root 审查建议，未执行。FK 指向原 `project_profile` 与 `member_user`，复合主键确保一项目/本人一行，语言 CHECK 与 revision CHECK 均在建议中。

## 冻结接口与 root 装配

稳定 access port 已提前发给 root，路径 `apps/api/src/plugins/ai-itrade/personal-preferences/access.port.ts`：

```ts
const ITRADE_PERSONAL_PREFERENCES_ACCESS = "ITRADE_PERSONAL_PREFERENCES_ACCESS";
interface PersonalPreferencesAccess {
  run<T>(request: ClientRequest, action: "read" | "save",
    operation: (scope: PersonalPreferencesScope) => Promise<T>): Promise<T>;
}
// scope = { tx: Prisma.TransactionClient, projectId, memberId,
//           correlationId: string | null, defaultBusinessLanguage: "zh"|"en"|"id"|"th"|"vi" }
```

root 以唯一 Prisma transaction 组合原 `ClientAuthService.assertSessionInTransaction`、原 `PluginRuntimeAccessService.projectId/assertEnabledInTransaction`。callback 前与返回/commit 前均重检真实会话、账号 active、当前项目和插件；projectId 必须一致，成员只从已验证 claims 派生。C 默认业务语言须在此事务中读可信项目配置，未配为 `zh`。scope 不携带企业/Workspace，个人偏好不授予任何业务范围。callback 里的 repository 与 `tx.auditLog.create` 必须原事务执行，审计、DB 或末尾重检失败均不能提交。

**root 2026-11-30 邮件 `msg_5690fee82621` 修正了初稿 API 前缀**：采用 `GET/PUT /api/client/plugins/ai-itrade/personal-preferences`，Controller 为 `client/plugins/ai-itrade/personal-preferences`，SDK 为 `/client/plugins/ai-itrade/personal-preferences`。这与唯一原 Client Cookie `Path=/api/client` 一致；没有扩大 CookiePath 或复制 Token。root 表示会在 C2 合同记录该修正。

- GET 无参数；PUT body 仅 `{expectedRevision,uiLocale,defaultBusinessLanguage}`；PUT query 同样拒绝任何 scope selector。
- 原始 body keyset 先校验，再用实际 `class-transformer/class-validator` DTO；`memberId/projectId/enterpriseId/workspaceId`、`constructor/__proto__` 等未知字段、`zh-CN`/大写/非法代码、字符串/浮点/负版本都拒绝。
- Controller PUT 复用原 browser Origin 校验；原 guards/filter 保留。成功值交回原全局 envelope interceptor，无第二 envelope owner；Cache-Control 为 private/no-store。
- data 精确为 `{projectId,memberId,revision,uiLocale,defaultBusinessLanguage,source,updatedAt}`。无行时 revision 0、updatedAt null、UI zh、业务语言取可信项目默认，source `project-default`；读取默认不建行、不写成功审计。
- CAS0 `INSERT ... ON CONFLICT DO NOTHING RETURNING`；其他 revision 条件 UPDATE，递增 1；竞态 miss 返回原 409。没有覆盖式 upsert。
- Service 保存后用原 `scope.tx.auditLog.create`，action `personal-preferences.save`，记录本人/项目/CID 与 before/after；无密码、Token 或用户任意文本。原审计页面如需展示新 action，白名单扩展由 root 审查。

root 需登记的候选导出：`PersonalPreferencesController`、`PersonalPreferencesService`、`PersonalPreferencesRepository` 以及上述 access token/provider；不要直接 import 测试 fixture。没有新增模块注册/迁移。

## 前端消费合同

统一入口 `_components/personal-preferences/index.ts` 导出：

- `createPersonalPreferencesApi(clientApi, identity, fence, onDenied?)`：原 clientApi 注入，校验实际 wire DTO；保留原 host fence receipt 到 `api.deliver(value,sink)` 最终 sink。identity 为已核验 `{projectId,memberId,sessionKey}`，sessionKey 仅为不透明 UI 生命周期键。
- `PersonalPreferencesPanel({api,identity,locale,writable?,onApplied?})` 与完全受控 `PersonalPreferencesForm`。Panel 按 project/member/sessionKey remount，旧请求 abort、旧 snapshot/draft 清空；身份未知时提示登录。root 按生命周期 memoize API，权限/实例变化也须更换 sessionKey。`onApplied` 只接收到已校验且最终 fence 仍有效的 committed/default DTO。
- `createPersonalPreferencesController`：有 loading/saving/saved/error/denied/conflict 状态；加载失败不能保存，无缓存兜底。409 保留两项输入及原 CAS，不自动重试；读取 latest 后必须明确“使用最新偏好”或“保留我的输入并采用最新版本号”。只读关闭修改与保存；401/403 清空数据和输入。
- `portalText(locale,key,values?)`、`PortalMessageKey/PortalDictionary`、`portalDictionaries`、`preferenceLanguageOptions`、`localizePortalNavigation(items,locale)`：五语 keyset 完整一致；安全 fallback 到 zh，未知 key 返回 key 文本；未知导航 ID 保留服务端标签。导航映射只换 label，保留 id/href/permission，不生成授权入口。React text node 显示，不使用 HTML 注入。
- 21 个导航 ID 覆盖当前完整基线 `enterprise-service.ts` 登记项、Shell 预览目录、个人文件与 settings；顶栏搜索/当前企业/语言/通知/账号菜单/退出/状态文案均有词条。root 在原 Shell 适配静态文案为 `portalText`，不要修改业务正文或模型结果，不声称全站/专业翻译或准确率。
- `initialBusinessLanguage` / `applyLateBusinessLanguage`：手动修改草稿 > 已保存任务 > 本人已保存默认 > 项目默认 > zh；UI 语言独立使用本人已保存设置。返回 source 为 user/saved-task 的任务语言不受迟到偏好影响。root 在营销新建初值/任务加载处消费这些帮助函数；用户每次手选须标记 source=user。

root 宿主为 `/ai-itrade/settings`，必须允许真实本人在未选企业时使用。原 Shell 只提供 language `{value,options,onChange}`；root 顶栏切换也应使用相同 API/CAS，连同当前 committed defaultBusinessLanguage 一起保存，成功后在 `api.deliver` 的 sink 中更新 UI locale；409 保留所选值并进入显式冲突处理。刷新/重登从 GET 恢复，换账号/项目/会话失效先清空 root 保存的偏好和 UI locale，再发新 GET；不要把 member selector 写进请求。

## 实际验证

2026-11-30 本地独立安装 `pnpm install --frozen-lockfile --ignore-scripts` 通过（805 包，锁文件未改）。`node scripts/prisma-schema.mjs generate` 通过，仅本树生成的 Prisma Client，脚本使用端口 1 的编译占位连接、跳过环境文件；未连接 DB。没有复用其他 worktree node_modules、凭据或上传目录，没有读取 `.env`。

| 命令 | 实际结果 |
| --- | --- |
| `pnpm exec tsc -p apps/api/src/plugins/ai-itrade/personal-preferences/tsconfig.json --noEmit` | PASS，局部 strict 与实际 Prisma 类型 |
| `pnpm exec tsc -p apps/web/app/ai-itrade/_components/personal-preferences/tsconfig.json --noEmit` | PASS，局部 strict，原 SDK/contracts 类型定向源码路径 |
| `TS_NODE_PROJECT=apps/api/src/plugins/ai-itrade/personal-preferences/tsconfig.json node --test -r ts-node/register apps/api/src/plugins/ai-itrade/personal-preferences/personal-preferences.test.ts` | PASS，9 tests |
| `node --test apps/web/app/ai-itrade/_components/personal-preferences/preferences.test.mjs` | PASS，10 tests |
| `node --test apps/web/app/ai-itrade/_components/personal-preferences/preferences.browser.test.mjs` | PASS，1 实际 ReactDOM/Orca browser 合成场景，五语 × 1440/390 共 10 组布局无横向溢出 |
| `pnpm exec eslint apps/api/src/plugins/ai-itrade/personal-preferences apps/web/app/ai-itrade/_components/personal-preferences --max-warnings=0` | PASS |
| `git diff --cached --check` | PASS（提交前精确暂存后核验） |

测试使用实际 Service、repository、DTO serializer → 原 `createSuccessEnvelope` → JSON stringify/parse → 客户端 validator/SDK adapter/controller；不以仅手编前端 DTO 代替 wire 验证。涵盖默认/保存/重读/CAS miss/409/未知字段与语言/匿名 gate 委托/跨用户拒绝及隔离/Origin/原 guards 元数据；审计、存储、pre-return 拒绝的事务回滚在明确标注的 synthetic transaction double 中验证，**不能当真实 PostgreSQL 或原认证 owner 验收**。

浏览器合成页检查真实受控 select、Tab/Enter、保存、409 保留输入与显式版本选择、身份切换/迟到响应、loading/failed/denied/read-only；没有真实账号 HTTP、模型或持久化冒充。首次检查发现后台页 focus-visible 未触发，补充 focus 描边；后确认 Orca 后台页 `document.hasFocus=false`，最终断言真实 Tab 顺序与 CSSOM 已加载 3px solid outline，前台可见焦点仍由 root 人工核验。ID 1440 与 VI 390 截图已实际查看，长语言名、换行和控件边界正常。

组件最终重跑临时证据：`/var/folders/fr/kb9f9wm136b_m4wtc2g52zsh0000gn/T/itrade-b15-d-browser-PZPx7W/results.json`（同目录有 id/vi × 1440/390 截图；先前截图检查为同布局的 Q3c3yh 轮次）。测试关闭了自己的静态服务与浏览器页；没有正在运行的产品访问地址。root 可按上表复现，临时证据不作为长期运行依赖。

## root 待完成与人工路径

1. 接收本卡精确候选提交，审查 SQL 并串行处理 schema/迁移与目标保护，登记 module/access/route、正式 `verify:task` 与适用门禁；没有授权本 Worker 执行这些节点。
2. 用隔离测试库验证真实 CAS0/竞争更新/跨项目 FK 与唯一约束、存储失败/审计失败/末尾会话或插件重检失败均回滚；真实原会话撤销、账号 inactive、插件 disable、项目 inactive 成功/拒绝路径。
3. 真实本人登录→未选企业进入设置→UI/业务两语言保存→门户导航/顶栏/账号菜单一起更新→刷新/重登 GET 恢复；换账号先清空旧偏好。匿名、跨用户/企业输入、不支持语言与409均拒绝且无越权。
4. 新建任务取个人默认、无个人行取 C 默认/zh；已有任务及用户已改草稿保持自己的语言，迟到 GET 不覆写。人工核验五语、390/1440与前台键盘焦点。

权限与业务授权未增加。未改 Foundation、未读/复制真实配置或凭据、未写 DB、未调用真实账号 API/模型、未 push/PR/merge/deploy。Git 读取出现既有 `._pack-*.idx non-monotonic index`（AppleDouble 旁文件）警告，Git 状态/HEAD/差异与提交命令仍以各自退出码核验，本 Worker 未整理共享对象库。

Writer 在精确候选本地提交后 **STOP**，不续接下一卡。root 正式验证与负责人确认前保持待接收状态；候选提交不表示产品 Done。
