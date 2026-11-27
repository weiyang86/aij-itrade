# 来源与使用范围

本目录定向参考 AIJ Foundation 已提交版本 `224a2d3735ca20579b1fe2603bfb228b07a51c16`：

- `apps/web/app/components/admin-navigation.tsx`：树结构、分组按钮、当前页祖先链与展开状态。
- `apps/web/app/components/admin-shell.tsx`：侧栏结构、窄屏焦点循环 / Escape / 滚动恢复。未迁入认证、请求、存储、菜单 resolve/catalog 或权限逻辑。
- `apps/web/app/globals.css`：深蓝 / 蓝色、224px 侧栏、图标、分组与树线；改写为本目录 CSS module，类名统一 `it` 前缀。

只读来源：`/Volumes/Lexar/日常工作/2026/aij底座/aij-foundation`。视觉对照为本业务仓冻结 `docs/ai-itrade/baseline/AIJ-Foundation-AI-iTrade-Admin.html`（SHA-256 `00b50d998a8ec0bb96fa0d007c8385bfe02bf86ab37854bd6ddb7c62010c5974`），仅参考布局与外观，未导入原型账户、菜单目录或演示数据。

以下保留来源根 `SOURCE_NOTICE.md` 的使用范围声明；三个定向来源文件没有额外文件头许可证：

> 当前仅授权负责人控制下的本机私有开发与验证。许可证决策仍为 `PENDING_OWNER_DECISION`，公开发布及向第三方再分发为 `NOT_AUTHORIZED`。此说明不授予新的公开发行权，也不将来源缺少开放授权解释为 MIT。
>
> 定向迁入的来源与阶段记录由原 `docs/governance/SOURCE_PROVENANCE.md` 维护。源码内既有许可证和来源注释继续有效，包括插件 SDK 的 `PLUGIN_SDK_LICENSE.txt`；不得删除或替换这些声明。本地制品不携带原产品环境、凭据、客户数据或上传目录。
