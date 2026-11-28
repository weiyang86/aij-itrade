# B8 E 本人收件箱受控组件

复用业务基线 `8ff93eb480c20c3dd3e8660f93968e923bf4ee8b` 原 Client API 的 cookie/envelope/错误合同；没有新身份、全局样式、导航或页面 route。字体和色值沿用邻接 ClientAccountStatus 面板，列表的未读文字和详情是本局部唯一强调。无图片、字体下载、动画、第三方依赖。

root 从 **Client Component** 宿主使用：

```tsx
import { ClientInbox } from "../components/client-inbox";
import { clientApi } from "../components/client-api.mjs";
// identityKey 来自可信当前会话上下文及宿主登录代次；禁止包含原 Token。
<ClientInbox api={clientApi} identityKey={identityKey} readOnly={false}
  onSessionExpired={stableSessionExpiryCallback} />
```

路径相对宿主示意，root 固定装配 `/client/notifications` 或批准的原宿主，不按消息内容开放动态路由。原 SDK `clientApi` base 已包含 `/api`，本组件调用 `/client/notifications/in-app`；不自行 fetch/解析 envelope/复制认证。`api` 和 callback 应保持引用稳定；`identityKey` 必须在 Member、namespace、project、session/重新登录代次任一变化时改变，可组合安全标识和宿主登录 epoch，不得只用 MemberId。key 变动同步重建组件，layout cleanup dispose 旧模型，abort + request identity fence 丢弃即使忽略取消的旧响应；只在当前未取消请求真实401时触发 callback。8秒超时和取消均不能转成401清理宿主草稿。

list/get/read 是真实 API 请求，没有预置成功数据、fixture 或直接写数据库。列表 GET 精确发送 page/pageSize/filter，点击打开 GET UUID详情；查看不自动 mark read。显式“标为已读”发 PATCH JSON `{}`，成功后展示服务器 readAt 并刷新列表，重复提交同步锁定；失败保留未读，不乐观假成功。刷新/切页/切筛选清空详情，取消旧请求；筛选重置第一页。readOnly 隐藏 mark 操作且模型也拒绝写入，可读消息与刷新。它是 UI 模式，API 必须继续执行原身份、会话、项目、插件及本人范围验证。

所有标题/正文使用 React 文本节点，CSS `white-space: pre-wrap`，没有 HTML 注入、Markdown 渲染、自动链接、可执行外链、source URL 或任意路由跳转。收到异常额外字段、错页/错ID/坏时间等响应即失败。无消息时真实空态，不展示合成任务；网络错误有重试，401提示重登，403/404清除消息正文与列表。通知不承载企业原文、模型正文或凭据，Provider 固定泛化文本合同见 API 目录。

键盘使用原生 button/select，选择器有 label、分页有 nav、加载有 status、错误有 alert、焦点可见；390宽度局部重排不依赖 global CSS。详情是页内 article，无 modal/焦点陷阱，不改宿主导航。

目标测试真实加载 React19.2.6 SSR、实际 View事件与同一状态模型，API 请求用替身；覆盖列表/筛选/分页/详情/read/刷新/只读/空/失败/重复锁/身份key/旧结果与401丢弃/纯文本转义。它们**不是**真实浏览器挂载、1440/390截图、键盘或HTTP成功证据。root 需装配原鉴权页面后实际验收；不宣称通用审核工作流或父115通过。

本目录局部命令：

```sh
node --test apps/web/app/components/client-inbox/client-inbox.test.mjs
pnpm exec tsc -p apps/web/app/components/client-inbox/tsconfig.json --noEmit
pnpm exec eslint apps/web/app/components/client-inbox --max-warnings=0
```
