# 插件 manifest 与静态 allowlist

AF-067 / G11-01 在 `apps/api/src/plugin-runtime/plugin-manifest.ts` 建立 API 侧的 manifest v2 校验 owner；`plugin-runtime.module.ts` 是唯一宿主装配点。实现定向适配只读来源 `packages/plugin-sdk/src/index.ts`，保留的原许可证声明见 `PLUGIN_SDK_LICENSE.txt` 与 [来源记录第 15 节](../governance/SOURCE_PROVENANCE.md)。来源标注 `All rights reserved`，本地适配不代表获得公开分发或发行权；没有创建插件 SDK 包，也没有发布任何包。

## 校验契约

- manifest 只接受已声明的 v2 字段；代码、名称、SemVer、核心 API 版本范围、依赖范围和必需的 `featureFlags` 声明都做结构校验。feature flag 必须默认关闭。版本范围当前支持精确版本、`^`、`~` 与空格分隔的比较器组合，不承诺完整 npm semver 范围语法。
- 权限码必须符合插件 `plugin.<plugin-code>.<module>.<action>` 命名空间，并与声明的模块/动作一致。manifest 只是插件权限目录元数据，不向任何角色授予权限，也不覆盖 RBAC Guard。
- 菜单与前端路由必须位于 `/plugins/<plugin-code>/` 下；API 路径仅可位于明确的插件 API 或安全公开 API 命名空间。外链、编码路径、路径穿越、重复入口和未声明权限均被拒绝。
- 敏感配置必须使用 `secretRef`，secretRef 不可有默认值；普通配置的默认值必须符合字段类型。密钥值不属于 manifest。
- 生命周期钩子只能写插件命名空间标识符；迁移只声明唯一 ID 与 SHA-256 校验和。此版本只验证声明，不执行钩子、Shell、任意路径或迁移。
- `validatePluginCatalog` 检查重复插件代码和与当前 `AIJ_PLUGIN_API_VERSION` 的兼容性。必需/可选依赖的图遍历、缺依赖拒绝和环检测属于 G11-05，不由本卡宣称完成。

## 运行时 allowlist

Nest `PluginRuntimeModule` 只接受编译期静态注册的 `PluginRegistration`（经验证的 manifest 加 Nest module class）。manifest 不包含可供 `import()` 的模块路径。当前注册表有意为空：默认没有系统插件启动；空启用列表返回空导入，配置了未注册或重复 code 则装配失败。实际安装状态、生命周期事务、失败恢复和管理 API 由后续 G11 卡完成，本卡不读取或写入 `PluginInstallation` / `PluginOperation`。

验证入口：`pnpm run verify:task -- AF-067`，任务测试真实加载此 TypeScript owner，见 [AF-067 执行记录](../execution/AF-067.md)。本卡不新增 Schema、迁移、数据库记录、HTTP 路由、页面或角色授权。
