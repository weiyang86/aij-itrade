# AI-iTrade Admin 外壳

865-169 / `[IT-B4/A] 复用 Admin 外壳与分组导航` 的候选组件。入口为 `index.ts`，尚未接入公共 `AdminShell`；正式门禁 `IT-002-A` 与真实 4775 页面验收由总控完成。

## 冻结接口与宿主接线

```ts
type ShellMenuNode = {
  id: string;
  title: string;
  path: string | null;
  children: ShellMenuNode[];
};

type ITradeAdminFrameProps = {
  menus: ShellMenuNode[];
  pathname: string;
  identityLabel?: string;
  children: ReactNode;
  onLogout: () => void | Promise<void>;
  logoutDisabled?: boolean;
  logoutPending?: boolean;
  footerNote?: string;
  sectionTitle?: string;
};
```

宿主在现有 Client Component 中导入 `ITradeAdminFrame`，传入现有服务端 `menus` 树、当前路径、真实身份标签、现有登出函数及已经过认证/权限判断的 children。不需要增加菜单适配 API；`ShellMenuNode` 与旧业务菜单节点的基本形状相同。函数 props 由现有客户端宿主提供，不跨 Server Component 序列化边界传递普通函数。

认证、CSRF、错误处理、B3 错密码 401 例外、真实会话/权限和页面授权仍归原宿主。Frame 只展示 props，不获取会话或菜单，不持久化身份，不增加任何目录、权限或请求。`onLogout` 的成功、异常处理及 pending 状态由宿主负责；Frame 在 `logoutDisabled` 或 `logoutPending` 时阻止激活，不另设登出请求或身份状态。

加载、退出或拒绝状态应由宿主同时传入 `menus=[]`、`identityLabel=undefined`、`logoutDisabled=true` 和安全状态内容 children；Frame 不推断空菜单是否意味着无权，也不会自行放行或裁剪 children。身份标签、菜单内容或 pathname 改变时，临时抽屉/展开状态重新建立，旧抽屉不会在恢复旧 props 时自动复开；这也会重新挂载 children，宿主需要保留的表单状态应放在 Frame 外。

## 导航与样式

- 菜单顺序、标题、ID 和链接来自宿主；仅保留有效站内根路径。剔除重复/空 ID、不安全 URL、循环/超过 32 层的节点，以及没有有效子项的空目录；不修改输入树，不把剔除结果解释为授权结果。
- `path=null` 且存在子项时显示文件夹分组；原生 button 支持 Enter/Space。具有路径的父节点保留链接与独立折叠按钮。根分组默认展开，当前页祖先链默认展开，使用稳定节点 ID 作 React key。
- 当前页按 pathname 精确匹配（忽略查询、片段及尾斜杠）；重复目标只标一个 `aria-current=page`。面包屑来自同一菜单链，未知页面只保留 sectionTitle，不制造返回链接。默认 sectionTitle 为“管理工作台”。
- 224px 深蓝侧栏、蓝色当前项、图标/树线来自定向 Foundation 适配；770px 以下为抽屉，480px 以下面包屑优先显示当前项，完整路径保留在 title。
- 抽屉打开后设置背景 inert、锁滚动、聚焦可见当前项；Tab/Shift+Tab 循环，Escape/关闭按钮/遮罩关闭后归还开关焦点，实际导航或 pathname 更新后关闭。所有链接设置 `prefetch=false`。
- CSS module 的所有类名都有 `it` 前缀；主容器覆盖旧全局 main 的宽度/留白，不重设 children 的表格、标题、section 或表单样式。原型品牌为静态 AIJ / AI-iTrade 标签；不制造账户或权限状态。footerNote 仅在宿主传入时显示。

## 定向验证

在仓库根、独立已安装依赖下运行：

```sh
node --test apps/web/app/components/itrade-admin-shell/frame.test.mjs
pnpm exec tsc --noEmit -p apps/web/app/components/itrade-admin-shell/typecheck.json
pnpm exec eslint apps/web/app/components/itrade-admin-shell --max-warnings=0
```

测试使用真实 React 19.2.6 与 Next 16.4.5 Link 的服务器渲染；CSS 导入映射类名，真实样式另用 PostCSS 解析。drawer controller 使用原生 EventTarget 和最小焦点模型，不将该模型冒称浏览器 DOM。实际浏览器核验步骤与结果见 `EXECUTION.md`。

独立合成预览可用：

```sh
node apps/web/app/components/itrade-admin-shell/browser-preview.mjs
```

脚本仅在动态空闲 loopback 端口启动，输出访问地址；退出时向该脚本发送 SIGINT/SIGTERM。它用现有 webpack/memfs 在内存打包真实组件，叠加本仓旧 globals 测试污染边界，不生成 Next 应用构建产物，不连接 API/数据库。`browser-fixture.jsx`、`browser-loader.mjs`、`browser-preview.mjs` 都是目标测试工具，没有被应用路由导入；合成菜单/身份仅属于 fixture，不进入生产组件。

浏览器验证：桌面检查侧栏、分组、当前项与面包屑；390/320px 检查抽屉、Tab/Shift+Tab、Escape、Enter/Space、导航关闭。测试页提供 `window.itradeShellTest.update({...})` 可更新 props，`logoutCalls()` 可查看合成回调次数；检查 pending/disabled 和身份/菜单清空，无需登录或凭据。

来源 SHA、冻结原型校验和与许可证范围见 `SOURCE_NOTICE.md`；当前仅授权负责人控制下本机私有开发验证。
