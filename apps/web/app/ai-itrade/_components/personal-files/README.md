# IT-010-F 个人附件组件候选

正式任务：IT-010-F 客户端个人附件管理与真实文件接口装配（Linear865-176，独立基础宿主）。本目录只交组件；`/client/files` 基础宿主、SDK 适配、认证、正式 `verify:task` 与真实 HTTP/页面验收由 root 串行接收。本候选不代表真实集成通过或负责人接收。

## 指派与范围

- Run `run_ea85fb033593`；Task `task_204c23931e0c`；Dispatch `ctx_1736c65e0c7e`；Writer terminal `term_ede78416-c67e-489b-89c7-e7b80c252de3`。
- 注册工作区 `/Users/lei/orca/workspaces/aij-itrade/ITRADE-B5-PERSONAL-FILES`；instance `a035c481-56a4-4e31-b976-238bcc8af29c`；分支 `weiyang86/ITRADE-B5-PERSONAL-FILES`；起始 SHA `04ffa363da91ed8240ae8be224f2c983f729a7a6`。开工工作区干净，origin 为业务仓，Foundation push 为 disabled。
- 写入仅本目录：公开类型/导出、交互组件、组件内状态控制器、CSS module、局部 strict 配置、目标测试和本 README。没有修改路由、认证、SDK、schema、registry、锁文件、全局样式、环境或数据库。
- 独立 `pnpm install --offline --frozen-lockfile` 成功，798 包离线复制；未共享 node_modules/凭据，未执行依赖 build scripts，未启动应用或数据库。

## 复用核对与最小差异

源码依据均为业务起点 `04ffa363da91ed8240ae8be224f2c983f729a7a6`：

- `apps/api/src/files/client-files.controller.ts`、`client-files.dto.ts`、`client-files.service.ts`：`POST /api/client/files` 的 FormData 字段 `file`；5 × 1024 × 1024 字节；JPEG/PNG/WebP/PDF/纯文本；GET 分页；GET `/:id` 返回字节。列表实际仅含 `{id,originalName,mimeType,size,status,createdAt}`；上传另含 checksum，不引入组件合同。
- `apps/web/app/components/admin-files.tsx`：复用列表/分页/状态标签/大小格式/Blob 下载交互模式；不复制 AdminShell 或新建文件 owner。原 Admin 组件内耦合管理员请求，个人组件仅补注入式端口、身份隔离和窄屏布局。
- `packages/sdk/src/index.ts`、`client-binary-response.ts`：沿用 SDK 的 `error.status` 和经认证的二进制请求模式；组件不 fetch、不读取 URL/Token。底座仍拥有文件、认证、归属和审计真值。
- `enterprise-workspace/enterprise-workspace.module.css` 及冻结 `docs/ai-itrade/baseline/AI-iTrade-Brain.html` C2204–2213：沿用 #173b60 / #54708e、白卡、蓝灰边框和原生控件语汇；CSS 仅作用于本组件。未访问或修改 Foundation 原仓。
- 已读 `apps/web/AGENTS.md` 及安装版本 `node_modules/next/dist/docs/01-app/03-api-reference/01-directives/use-client.md`、`01-app/01-getting-started/11-css.md`、`01-app/02-guides/server-and-client-boundary.md`。hoisted 配置使 Next 文档位于仓库根 node_modules；函数端口需从客户端宿主传入。

## 对外合同

`index.ts` 导出 `PersonalFilesPanel`、`PersonalFilesPanelProps`、`PersonalFilesApi`、`FileRow`、`FilePage`。

```tsx
<PersonalFilesPanel
  contextKey={authenticatedAccountProjectSessionKey}
  currentUserLabel={currentUserLabel}
  api={personalFilesApi}
  onUnauthorized={handleSessionExpired}
/>
```

`api` 为 `{list({page,pageSize}):Promise<FilePage>,upload(file:File):Promise<FileRow>,download(id:string):Promise<Blob>}`。`FileRow.status` 为 `active | missing | corrupt`，`createdAt` 为 HTTP JSON 时间字符串。宿主应 memoize api 对象以避免父级重绘导致重复加载；更换 api 会安全清空旧数据并重新加载。

宿主必须在账号、项目或会话授权范围变化时更换 `contextKey`，且保持稳定到该范围下一次变化；它是隔离键，不是凭据。组件用 keyed subtree 在切换提交时移除旧 UI，layout cleanup 使旧列表、上传、下载成功及迟到 401 全部失效；不把浏览器取消等同于服务端上传回滚。currentUserLabel 改变也会安全重置；空身份不发请求。没有 localStorage 或本地归属账本。

错误兼容 SDK 的数值 `error.status`，不展示服务器原始信息：401 清空所有数据和选择、锁定操作并调用当前 `onUnauthorized`；403 同样清空且锁定，不臆造仍可读权限。当前接口没有独立只读授权字段，故不新增权限 prop；`missing/corrupt` 展示只读元数据并禁用下载。未知/503 显示可重试失败；400/413 提示文件校验/大小；404 下载提示刷新。当前合同不包含删除、重命名、企业文档解析或发布知识库。

上传先验证非空/大小/MIME，服务端继续验证真实字节内容；成功只在实际 upload 返回有效行后提示，并回到第一页重新读取。列表刷新期间隐藏旧行，失败不伪装空列表成功。分页可选 10/20/50/100，末页缩减后自动回到有效页。下载仅针对当前列表 active 行调用 `api.download(id)`，验证非空 Blob 和大小后创建临时 object URL，触发浏览器下载并释放；不接受远端 URL 或静态文件链接。浏览器交接提示不声称已保存到磁盘。

## 已执行局部验证

Node `24.21.0` / pnpm `10.0.0`；命令在仓库根运行，先将 `/opt/homebrew/opt/node@24/bin` 加入 PATH。

```sh
node --test apps/web/app/ai-itrade/_components/personal-files/personal-files.test.mjs
node --test apps/web/app/ai-itrade/_components/personal-files/personal-files.browser.test.mjs
pnpm exec tsc -p apps/web/app/ai-itrade/_components/personal-files/tsconfig.json --noEmit
pnpm exec eslint apps/web/app/ai-itrade/_components/personal-files --max-warnings=0
git diff --check
```

- Node 目标测试：32/32 通过，覆盖输入验证、空态、上传等待/重复提交/400/413/503、列表恢复、各操作 401/403、并发失效、所有异步操作在身份停止后的迟到成功/401、StrictMode 清理重启、Blob 下载与拒绝 URL、分页、无效响应和 retained rows 隐藏。
- 合成 ReactDOM 浏览器组件测试：14/14 通过（10 个状态/真实 DOM 事件场景、390/1440 两个宽度无横向溢出、原生 Enter 激活刷新；含 StrictMode、账号切换立即清空、选择与取消、上传等待、迟到上传/下载/401、拒绝状态和分页）。仅通过本工作区的 Orca `file://` 测试页运行，无真实服务请求；测试页已关闭，产物保存在本目录忽略的 `.test-artifacts/dist/`。
- 局部 strict、定向 lint、diff 格式检查：通过。初次合成测试断言误把空态说明中的“上传成功”当成成功通知，已改为检查真实通知节点；测试脚本移除了当前 CLI 不支持的 screenshot `--path`。初次 lint 扫到本地生成的 React bundle；产物现放入既有 lint 忽略的 dist 目录，源码 lint 不降低规则。
- Git 继承 AppleDouble `._pack-*.idx` 的 non-monotonic index 提示；不修改共享 Git 元数据，候选提交和 SHA 以实际回读为准。

未执行全库 build、正式 verify:task、数据库、真实 HTTP/服务端权限或真实宿主页面验收；没有本卡启动/部署的访问地址。合成端口 fixture 仅在测试文件，未接入生产组件或产品路由。

## root 接收与人工验收

root 依赖本候选导出连接 `/client/files` 基础宿主及既有 SDK，执行正式门禁和真实验收：本人文件空态 → 合法文件选择/取消/上传/刷新 → 分页及状态 → 真实 Blob 下载；分别验证空文件、超 5 MB、伪造格式、断网/服务失败、401/403。用 A/B 两个真实隔离账号验证列表无串读、旧下载/上传迟到结果不显示，并检查会话失效清空；在 1440/390 检查长文件名、焦点和 Enter/Tab 操作。真实归属、上传原点约束、审计与其他账号拒绝证据由后端及 root 验收提供。

数据库/API/权限/审计日志没有新增实现或写入；新增页面行为仅为此组件装配后的本人附件视图。root 仍须记录正式验证、执行记录和队列状态；本 Writer 不改正式队列、不 push、不将候选标成已集成。

**Writer STOP：候选提交与 SHA/范围回读后停止本任务全部写入，worker_done 交接；状态 OWNER_CHECK_PENDING。**
