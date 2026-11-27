# ClientAccountStatusControls

从本目录 `index.ts` 导入 `ClientAccountStatusControls` 与类型。该组件接收：

- `member: { id, nickname, status, emailVerified }`：来自服务端已授权目录的当前客户；启用只能用于已验证的 disabled 客户。
- `canManage: boolean`：由宿主传入已经核验的管理权限，不从角色名称推导。
- `onSubmit({ memberId, target, currentPassword }): Promise<{ memberId, status, changed, revokedSessions }>`：真实异步宿主回调；未授权、再认证失败、非成功 HTTP、传输失败均须 reject。
- `onCompleted?(result): void | Promise<void>`：结果字段核对通过后调用，适合重新读取目录/当前客户。回调抛错或 reject 显示固定“未能确认”提示，不冒称操作成功。

组件不 fetch、不导航、不读取 Cookie/storage、不创建或恢复权限/会话。只用 CSS Module 和原生表单，沿用底座壳的蓝灰、边框、紧凑敏感操作面板；没有新页面或 route。无管理权限无任何密码或敏感入口；pending、未知状态及未验证 disabled 无操作表单。active 仅停用，已验证 disabled 仅启用；输入明确是当前管理员自己的密码。

密码原样提交，长度 1–72 且 UTF-8 ≤72 字节，不 trim、不写日志；提交（含本地校验失败）即清空。组件 hydration 前禁用密码框与提交按钮，不提供 native credential GET 的 name/action。提交同步锁定，期间输入、重复提交、目标切换都不可用；本组件没有客户选择器，宿主应在 `onSubmit` 的 pending 期间禁用外部客户选择/关闭入口。若宿主仍强制切换 member/status/验证/权限，keyed 子组件会重建、layout cleanup 会销毁旧模型，旧请求即使成功/失败也不会调用新的成功回调或污染新客户。宿主异步刷新同样须以请求开始时的 memberId 核对当前选择，不能在自己的回调中无条件覆盖当前客户。

响应必须匹配当前 memberId/目标 status，changed 必须 boolean，revokedSessions 必须非负安全整数；启用或无变更必须为 0。只传递四个安全字段给 onCompleted，丢弃额外字段。成功后锁住当前表单，等待宿主刷新状态；组件不自行改变传入的账号状态。停用说明当前项目会话撤销及其他项目旧令牌因会员版本变化失效；启用明确旧会话和权限不恢复。

测试使用实际 React 19.2.6 SSR 渲染完整组件/视图，并调用该 React 视图的实际 input/form 事件处理器，检查真实模型更新后的渲染。账号变化/卸载的请求失效由模型生命周期与 wrapper key 测试覆盖；这不是浏览器挂载、DOM 自动化、布局或真实 HTTP 验收。总控仍需装配后在真实页面核验点击、密码清空、外部账号切换锁定、401/403、再认证、旧 token 拒绝及布局。

`model.ts` 与导出的 `ClientAccountStatusView` 是内部实现/目标测试接点；产品宿主应只使用 `index.ts` 的受控入口。目标命令及交接证据见 API 目录的 `EXECUTION.md`。
