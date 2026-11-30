# IT-B15-C Admin插件配置保存与客户端生效 — 候选交接

- 状态：`CANDIDATE_TARGET_VERIFIED / STOP`，不是正式 CODE_VERIFIED、完整 Done 或负责人接收。B14 的 `OWNER_CHECK_PENDING` 保持。
- Linear：865-245；父 118/127 的实际独立配置范围完整保留。
- Run：`run_ea85fb033593`；Task：`task_65eda8c94ad3`；Dispatch：`ctx_c1c45f89f894`；唯一 C Writer。
- Worktree：`/Users/lei/orca/workspaces/aij-itrade/ITRADE-B15-PLUGIN-SETTINGS`；分支：`weiyang86/ITRADE-B15-PLUGIN-SETTINGS`。
- 起点：`d85b6171f76ca3fe2c6b8536acea3ac362a34a3a`；代码前置 `task_e54a24dea695 CODE_VERIFIED`。执行日期 2026-11-30 CST，在派工截止前交回。
- 仅新增 API `plugin-settings/`、Web `_components/plugin-settings/` 和本记录；未修改共享 owner、schema、注册、路由宿主、权限、菜单、壳、环境或锁文件。

## 复用核对与差异理由

本仓指定起点的 ConfigurationService 已有 project/pluginCode 配置、CAS、ScopedConfig、ConfigurationChange 与原审计；原类型只有 string/boolean/number/secretRef。缺的是本业务三字段的严格 JSON 合同及受控编辑组件，不是新的通用配置、身份或管理后台。候选没有存储实现或事务，持久化仍由 root 绑定唯一原 owner。

复用本仓同一 SHA 的 `apps/web/app/components/admin-shell.tsx`、`admin-api.ts`、`admin-configuration.tsx` 的会话/CSRF、请求、表单约定，直接导入 `packages/ui/src/index.ts` 的 PageHeading 和既有 Ant Form/Input/Select/Checkbox/Descriptions/Button/Tag/Alert；不新增管理壳。Controller 以 `admin` 开头，沿原全局 AdminAuthorizationGuard、AuthExceptionFilter 和 success envelope，复用 PluginRoute/PluginEnabledGuard。定向核对了 ConfigurationService、configuration-policy、dto 和 PluginLifecycleService。

负责人指定的 Foundation 来源基线：`224a2d3735ca20579b1fe2603bfb228b07a51c16`；本片接续本仓已迁入实现，没有读写 Foundation、复制整块共享能力或变更原许可。上述本仓来源 blob 分别为：AdminShell `48bae222262602ae08e6b03426df9cae6ed0c0e9`；AdminConfiguration `872531ff5d52344ae07967ef3618c41d0aeacc36`；PageHeading `da2cac447e63af69689a3663938fc28c214108a5`；ConfigurationService `5cb862998f45e149a54a7ce461f1b1d311c00da2`；PluginLifecycleService `cd3aa41b3b23c8356c7c8818607166da446c10d0`。复用证据是本仓源码接续，不声称这些文件与 Foundation 整文件逐字节一致。

## 稳定合同与 root 最小接线

`apps/api/src/plugins/ai-itrade/plugin-settings/owner.port.ts` 已提前通过 Orca 告知 root（`msg_6870ddb13bf6`）。

```ts
// DI token: ITRADE_PLUGIN_SETTINGS_OWNER
interface PluginSettingsOwner {
  read(request: AdminRequest): Promise<PluginSettingsOwnerSnapshot>;
  save(request: AdminRequest, snapshot: {
    configValue: string; expectedVersion: number;
  }): Promise<PluginSettingsOwnerSnapshot>;
}
```

Snapshot 必须给真实项目默认 `projectDisplayName`、`configValue:string|null`、`version`、`updatedAt:Date|string|null`、`auditLogId:string|null`、`canEdit:boolean` 及 `lifecycle:{status:uninstalled|installed|enabled|failed,version:string|null,updatedAt:Date|string|null}`。没有配置时 `configValue=null/version=0/updatedAt=null/auditLogId=null`；已保存时 version>0、更新时间与原 ConfigurationChange 的审计 ID 必须非 null。配置或 owner 合同损坏时返回 503，不拿默认值冒充保存值。

root 在原 Configuration owner 内保存 `scope=project / pluginCode=ai-itrade / configKey=itrade.portal.settings` 的单个 string 值，private/non-sensitive/active，首次 expectedVersion=0，后续原 CAS；原 ScopedConfig、ConfigurationChange 和审计同事务。read/save 均委托原 AdminRequest，须在原 owner 可信同事务 fence 中检查当前 SysUser session、`admin.config.manage`、真实项目和插件准入，在审计后及返回前再次有效；本服务不打开嵌套事务、不写 SQL、不把 SysUser 当 ClientMember。服务的 request 身份存在性检查不能替代原 owner 的实时授权。

定向新增可信配置键及 owner fence 即可；完整三字段 JSON 可能超过原通用 UpsertScopedConfigDto 的 256 字限制，应在该可信业务合同内承接，不能为此放宽所有通用配置输入。反序列化上限 4096 字；原表/原审计是唯一真值。

root 注册 PluginSettingsService、PluginSettingsController 与 port provider，在既有 AdminShell 中挂 `/admin/plugins/ai-itrade/plugin-settings`。Controller 候选 GET/PUT 为 `/api/admin/plugins/ai-itrade/plugin-settings`（沿宿主 `/api` 前缀）；返回原 data payload，未二次包装 envelope。GET/PUT 无查询参数，拒绝客户端自报项目、版本查询或 scope。

Web 导出 `PluginSettings`、`createPluginSettingsApi`。SDK 接受原 `useAdmin.request`；组件 props 为 `{api?, sessionKey, canManage, revalidate?}`。sessionKey 必须包含 SysUser ID、会话身份/CSRF 代次及完整角色/有效权限代次；身份/权限/接口可用性变化重新挂载组件，旧 store 失效，旧读写响应丢弃。request/API 可替换而保留同身份草稿，建议宿主用稳定 adapter。组件不持有 Token、不写 localStorage、不复制身份。

## 字段、序列化及客户端消费

API 的纯 `contract.ts` 是 DTO → canonical JSON → client validator 的单一实现，Web `contract.ts` 直接重导出，未复制另一套校验。root 的真实后端 clientContext 可用 `deserializePluginSettings`，门户用 `parsePluginSettings` 校验已选出的三个字段；Admin HTTP data 用 `parsePluginSettingsSnapshot`。根必须沿真实后端上下文读取持久化值；候选没有写 ClientShell 或伪造客户端生效。

- `projectDisplayName`：1–64 个 Unicode 字符，拒绝首尾空白、换行/控制符、HTML 和已知密钥形态，仅门户显示覆盖，不改 ProjectProfile code/id/归属。
- `defaultBusinessLanguage`：仅 `zh/en/id/th/vi`，只作为后续业务默认选择，不改已保存任务语言、源版本或独立审核。
- `hiddenClientModules`：仅派工固定的 13 个 ID，允许空数组，按固定顺序去重后保存；未知键/值、账号及个人设置模块拒绝。root 只隐藏现有入口，不加权、不替代直接 API 的原 Guard。

PUT 顶层恰好为三个设置字段加 expectedVersion，拒绝未知键、隐式类型转换、额外 scope/身份/生命周期/权限/费用/SecretRef 等选项。API/客户端都显式检查响应形状；日期统一输出 `YYYY-MM-DDTHH:mm:ss.sssZ` 或 null；`canChangeLifecycle=false`，无启停按钮或生命周期写接口。owner 非白名单数据不会进入 Admin 响应。

同身份下 400/401/403/409/503 均保留输入；401/403 禁止继续写，使用原登录/权限刷新；新身份不继承旧草稿。409 自动重读最新保存版本，展示保存值与保留草稿，明确核对后才能按新版本继续；最新版本读取失败时不能确认/恢复旧值。加载/保存中禁重复写和字段变更；初次读取失败显示失败/空状态，不填充虚假默认值。

## 目标验证与可核验结果

独立本树 `pnpm install --frozen-lockfile --ignore-scripts` 成功。`pnpm --filter @aij/api prisma:generate` 使用现成编译脚本、端口 1 虚拟连接、跳过环境文件，仅生成本树客户端；没有连接数据库。

| 命令 | 结果 |
| --- | --- |
| `pnpm --filter @aij/api exec node --test -r ts-node/register src/plugins/ai-itrade/plugin-settings/plugin-settings.test.ts` | 9/9，通过 |
| `node --test apps/web/app/admin/plugins/ai-itrade/_components/plugin-settings/plugin-settings.test.mjs` | 12/12，通过；UI无障碍修正后重跑仍通过 |
| `pnpm exec tsc -p apps/api/src/plugins/ai-itrade/plugin-settings/tsconfig.json --noEmit` | strict 通过 |
| `pnpm exec tsc -p apps/web/app/admin/plugins/ai-itrade/_components/plugin-settings/tsconfig.json --noEmit` | strict 通过 |
| `pnpm exec eslint apps/api/src/plugins/ai-itrade/plugin-settings apps/web/app/admin/plugins/ai-itrade/_components/plugin-settings --max-warnings=0` | 定向 lint 通过 |
| `git diff --cached --check` | 提交前通过 |

API 目标测试覆盖严格 DTO、Unicode/密钥/HTML、全部语言/固定模块、未知字段/值拒绝、首次/后续 CAS、旧版本 409、原 AdminRequest 原样委托、401/403/400/409/503 原样传播、保存/刷新/新会话重新读取、审计/日期/null、安全投影及 Controller 原权限/插件保护。Web 覆盖 SDK 实际序列化合同、输入保留、409 对比/确认/失败恢复、手工刷新并发更新、只读/接口未接/空/加载/失败、重复提交、身份卸载及 StrictMode 迟到响应。会话/DB/审计真实性未由 unit port double 证明，留 root 验收。

另外用 Orca 浏览器加载实际候选 React/Ant 组件的临时独立测试夹具（显著标识“非宿主运行或真实验收”，只合成内存数据，无账号/模型/数据库）。仅为本组件编译的开发 bundle 耗时约 1.5 秒；不是 Next 全量构建或正式运行证据：

- 1440×1100：scrollWidth=1440，字段两列 539px，模块三列约 356.7px；64 字名保留，截图自查无溢出。
- 390×844：scrollWidth=390，字段及模块单列 308px；长名保持 64 字，截图自查无横向溢出。
- Tab：显示名 → `itrade-default-business-language` → `marketing-tasks`；语言外框 solid、复选框标签 2px solid 焦点；Space 能切换复选框。
- 夹具模拟409后显示最新 v1，64 字输入及已选入口保留；核对后保存得到 v2；console 无错误。
- 临时夹具浏览器页和本 Worker 启动的两个夹具进程均已关闭。临时 bundle/截图不入仓，不提供运行访问地址；Web/API 宿主未启动。

自查修正：最初 lint 拒绝控制字符正则，改为 Unicode 控制字符分类后通过；补上帮助文本 aria-describedby、复选框 group 标签及背景浏览器也可观测的焦点框。没有未解决的目标测试失败。Git 有既存 AppleDouble `._pack-*.idx non-monotonic index` 告警，读取/状态/提交命令仍能运行；未修理共享 Git 对象。

## 未执行与接收步骤

本候选未修改任何数据库、原表 SQL、ConfigSchema、迁移、registry/manifest、菜单/权限、公共路由/module、AdminShell/ClientShell/globals、env/dev；未读任何 `.env`、复制凭据、真实账号 HTTP、调用模型、push、发布或运行全套历史测试/重型构建。正式队列/registry 与 `verify:task` 由 root 串行接线后负责，候选本地提交依据本次派工授权，不代表正式门禁通过。

root 后续必须：

1. 绑定原 configuration owner 同事务 fence、原会话/RBAC/项目/插件、CAS 与审计，挂原 Admin 宿主。
2. 将同一保存字段接入真实后端 clientContext 和现有门户：显示名覆盖、后续默认语言、仅过滤既有模块入口；保留安全入口和原 API Guard。
3. 执行正式 `verify:task` 和适用门禁；真实原账号 GET → PUT → 刷新 → 重登 GET，验证首次0/后续CAS、审计关联、两端生效与旧任务不变。
4. 真实验证 401/403/400/409/503、撤销会话/权限/插件在审计后及返回前变化时不能提交/泄漏；审计失败整体回滚、无跨项目值、409不丢输入。
5. 在真实 AdminShell 与门户上复验 1440/390、键盘焦点、长名、加载/失败/只读和身份变化。夹具只证明候选组件行为，不能替代本步。

Writer 在精确候选提交后 STOP，交 root 接收，不继续下一卡，不改正式队列；负责人按批处理 OWNER_CHECK_PENDING。
