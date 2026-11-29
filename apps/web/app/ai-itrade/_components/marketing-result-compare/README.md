# IT-B10-D 营销文案版本对比与恢复

Linear 865-205；Run `run_ea85fb033593`；Task `task_5ad2c217292d`；Dispatch `ctx_2d135178d9ab`。唯一 Writer，注册工作区 `/Users/lei/orca/workspaces/aij-itrade/ITRADE-B10-MARKETING-COMPARE`，分支 `weiyang86/ITRADE-B10-MARKETING-COMPARE`，起点 `411580aa71b415669c0847914bacf717be3730ed`。前置 B9 总控 `task_06c18e92171f`；本目录只交独立模块候选，不关闭营销父卡、不更新队列/registry、不 push。

## 授权与定向复用

- 遵循根 `AGENTS.md` 的先复用核对、One Issue / One Writer、独立依赖和原 Foundation 只读约束，以及本次 D1 冻结合同。B9 授权边界引用 `docs/ai-itrade/execution/b9/CONTRACT.md` 和 `docs/ai-itrade/execution/BATCH-20261129-B9.md`，不扩大它们的历史状态承诺。
- 使用业务仓起点中的原 `marketing-workbench/marketing-generation-api.ts` 类型/API 与下载 sink（该文件来源提交 `093d746d5ddd4ae59fe31aa14542af7427d27be0`，原任务 `IT-B7-B AI营销文案生成与结果版本完整闭环`）；复用原 `model.ts` 选项与保存输入快照校验，不新增 API、身份、存储或 diff 库。
- 定向核对原 `marketing-generation.service.ts:105` 的 `saveResult`：必须原 requester、原 workspace、当前 source revision、成功状态、最新 expectedResultRevision 且低于 1000 个版本；原 DTO trim 文案并限制 1–20000 字。Service 没有要求恢复内容必须来自最新版本，因此独立草稿可以基于旧版本，保存仍基于服务器最新结果 revision 追加。前端门禁同时禁止源任务有未保存输入或忙碌时保存；服务端是最终授权真值。
- 局部 CSS 沿用原营销模块 shell 字体、蓝白色值与原生控件方式，只在新目录内添加比较布局。没有访问原 Foundation 源仓，没有新增许可或公开发布授权。
- 来源许可继续引用 `docs/governance/SOURCE_PROVENANCE.md` 与原 SOURCE_NOTICE；其中 B7 的 Foundation 固定来源 `224a2d3735ca20579b1fe2603bfb228b07a51c16` 属于已装原显式 Admin Workspace 范围，本模块只消费已在业务仓的 API/授权链，不声称本次再次迁入这些能力或获得发布授权。
- 原宿主 `SideEffectFence` 仍由原 API 适配器处理，组件仅取消自己的在途状态。导出校验后原样传递响应对象，保留一次性 receipt；`UI_RESPONSE_STALE` 显示取消，真实 401/403 清空本模块输入，并继续由原 API/宿主链失效与重验。

## 宿主装配合同

从本目录 `index.ts` 导入 `MarketingResultCompare` / `MarketingResultCompareProps`。Client host 在已有面板旁并列装配，不要求扩展原 controller：

```tsx
<MarketingResultCompare
  api={originalMarketingGenerationApi}
  sessionKey={originalSessionKey}
  enterprise={{ id: enterprise.id, name: enterprise.name,
    canEdit: enterprise.canOperate, canExport: enterprise.canExport }}
  taskId={selectedSavedTask?.id ?? null}
  generationId={selectedSavedGenerationId}
  currentSourceRevision={selectedSavedTask?.revision ?? 0}
  sourceDirty={sourceDirty}
  sourceBusy={sourceBusy}
  onExport={originalMarketingResultExportSink}
/>
```

`api` 在同一次会话挂载期间保持稳定，使用原 `createMarketingGenerationApi(clientApi,fence,onDenied)`；`onExport` 使用原 `deliverMarketingResultExport(fence,value)`。`sessionKey` 必须来自原宿主的已核验身份/会话代次，不含 Token、Cookie 或密钥；重登/换账号必须变化。`enterprise` 必须来自原授权结果，`canEdit` 对应原业务 `operate`，不能从前端自报 ID 获得授权。缺少 sessionKey/有效 ID/当前保存 source revision 时组件不读取、不提供操作。

组件自行调用真实 `api.detail(enterpriseId,taskId,generationId)` 获取完整 generation/versions；验证三重 ID、Run、Prompt、版本连续/唯一、元数据、文本长度及旧版本字节不可变。初次默认前一版/最新版，只有一版时明确说明两栏相同。用户可独立选择左右版本；按相同行号标记差异，不冒充最小编辑路径或语义差异。比较上限为每份 12000 字、240 行、单行 1200 字，复杂控制字符也降级双栏原文；全部为 React 纯文本，不解析 HTML/URL。

“载入基准版本”只建立本组件的易失草稿，持续标明未保存，已有草稿被替换前需明确确认；用户编辑后再次确认才调用 `api.save(taskId,generationId,{enterpriseId,expectedResultRevision:最新服务器revision,text})`。服务器成功且新版本/原字节验证通过后才提示成功。409、400、503 保留草稿；409 禁止继续写，重读只更新服务器版本并保留草稿，用户必须重新核对、确认。无自动覆盖、自动重试、localStorage 或草稿伪下载。

会话、企业、任务、生成或权限变化用 key 卸载旧 owner；layout cleanup 立即清空并 abort/拒绝旧响应与下载。当前 source revision、sourceDirty、sourceBusy 变化保留当前草稿并同步关闭保存门禁。历史源只可查看、比较和授权导出。导出分别针对左右选定的保存 revision，独立校验权限与原始服务器快照，草稿永远不参与导出。

## 验证与实际影响

运行环境 Node `24.22.3` / pnpm `10.0.0`。在本工作区执行 `pnpm install --offline --frozen-lockfile --ignore-scripts`，802 个依赖均复用包缓存，无网络下载，生成本工作区独立 node_modules（当前 pnpm 为 hoisted 布局），不共享其他工作区 node_modules，不改锁文件。已读本工作区 Next `16.4.5` 的 `use-client.md`；函数端口在既有 Client host 内装配。

```sh
node --test apps/web/app/ai-itrade/_components/marketing-result-compare/marketing-result-compare.test.mjs
pnpm exec tsc --project apps/web/app/ai-itrade/_components/marketing-result-compare/tsconfig.json
pnpm exec eslint apps/web/app/ai-itrade/_components/marketing-result-compare --max-warnings=0
git diff --check
```

目标测试 23/23，strict 与定向 lint exit 0。测试调用真实 JSX 原生事件处理器、异步 controller 与原 API/fence，使用合成 API 端口验证状态；包括保存确认/等待/旧字节不变、409 重读保留/再次确认、400/503/取消输入保留、重复提交抑制、读取失败/重试保留输入、所有恢复拒绝条件、1000 上限、错误/空/单版本、外企业/任务/生成/Run/Prompt/重复与缺失版本拒绝、导出绑定及 receipt identity、导出/API/sink 失败、迟到 detail/save/export、401/403 与 stale 区分、StrictMode 重挂载、会话 key、比较边界和 HTML 转义。原生 Escape handler 和原生按钮/选择事件在目标测试中执行；不把它们冒充真实浏览器的 Tab/Enter、焦点或尺寸验收。

首次 lint 发现控制字符正则和未使用测试变量，均修复后通过；没有降低 lint 规则。Git 读取仍有共享对象目录 `._pack-6b1c3a85a3c6a96560cad36e729699b54b70f8c3.idx` 的历史 `non-monotonic index` 警告，命令 exit 0；本 Writer 未触碰共享 Git 对象。

实际 diff 仅本目录的组件、状态、纯比较/响应校验、类型/导出、CSS、测试、局部 strict 配置和交接文档。未改原 marketing-workbench、Host、路由、API 产品代码、权限、数据库、schema、迁移、registry、锁文件、env、globalCSS 或审计/日志实现。保存和导出在装配后调用原 owner，仍按原门禁和审计执行。

未运行数据库、真实 HTTP/模型、Web/API 进程、全库构建或注册 `verify:task`；没有本 Worker 已运行的访问地址。总控独占后续装配和正式门禁：真实恢复另存新版本→刷新/重登恢复→旧历史字节不变→左右版本授权导出；真实 requester/operate/source revision/sourceDirty/sourceBusy/status/版本上限/409/跨企业/撤权拒绝矩阵；1440/390px 与浏览器 Tab/Enter/Escape、确认焦点。只修改 sourceDirty/sourceBusy 的前端 props 不能代替真实 Service 拒绝矩阵。

## Writer 交接

候选提交标题逐字为 `IT-B10-D 营销文案版本对比与恢复`。本目录局部门禁通过，只代表模块候选，不代表 root 的真实集成验证或负责人验收。交接后 **STOP**，没有 push、没有续接下一卡；下一依赖为总控消费本候选 SHA 并在原面板提供真实已保存 task/generation 与原 API/sink。
