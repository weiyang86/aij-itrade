# IT-B14-E 贸易人工版本对比与恢复为新版本

状态：候选组件已完成，STOP / Writer 停止写入；待总控串行接线、正式 verify:task 与真实产品验收。父卡不自动 Done。

## 边界与基线

- Linear：865-240；Task：`task_31565778ba2d`；Dispatch：`ctx_49b87bb4712b`。
- Orca 注册 Worktree：`440b3301-71fb-42cf-a741-5b151f50a11b::/Users/lei/orca/workspaces/aij-itrade/ITRADE-B14-TRADE-COMPARE`，instance `e5e5d797-5ac8-4f6c-b66e-ac85864d8cd7`，本机。
- 分支：`weiyang86/ITRADE-B14-TRADE-COMPARE`；起始 SHA / Orca baseRef：`91da15873ae62caf68cf70a0eb91c24cc39dac01`；开始时干净，未回退 origin/dev。
- 前置证据沿用派工：M1 `task_96c6c9aea71e` 为 CODE_VERIFIED，`IT-004-N/run-mA5pAp` 三模块正式通过；本片未重复上游整体验证。
- 仅新增 `apps/web/app/ai-itrade/_components/trade-version-compare/**` 与本文。未改原 workbench、宿主、API、registry、锁文件、schema、env、DB、任务队列；未 push，未使用 Foundation 运行资源。
- Node `24.21.0`、锁定 pnpm `10.0.0`；`pnpm install --frozen-lockfile --ignore-scripts` 独立安装，仓库配置 `node-linker=hoisted` / `package-import-method=copy`，未借用其他工作区 node_modules。
- 候选提交标题逐字为本文标题；精确候选 SHA 由交接消息中的 `git rev-parse HEAD` 回读给出。

## 实际合同来源（均为上述 SHA 的现有业务仓）

1. `apps/web/app/ai-itrade/_components/trade-workbench/documents-types.ts`：直接依赖既有 `SavedTradeDocument`、`SavedTradeVersion`、`ManualTradeDraft`。
2. `apps/web/app/ai-itrade/_host/trade-documents-api.ts`：既有 `versions(enterpriseId,id)` 调用 `GET /client/plugins/ai-itrade/trade-documents/:id/versions?enterpriseId=...`。
3. `apps/api/src/plugins/ai-itrade/trade-documents/trade-documents.controller.ts`、`trade-documents.service.ts:125`、`types.ts:36`：服务端先执行 BusinessAccess 的 view gate 与 `readLocked(scope,id)`，再按此 record_id 查询历史、revision DESC；返回 `{revision,draft,step,actorMemberId,createdAt}`，时间由 `toISOString()` 序列化。
4. 版本条目自身**没有 enterpriseId / recordId**，因此组件不能独立验证版本归属。宿主必须只传入原有“读取历史版本”得到的同一有权记录版本，不把其他来源正文或 URL 拼入版本。本组件不发请求，不声称建立新的授权边界。
5. `trade-documents/dto.ts`：正文上限 100000、字段最多 50、字段 ID 唯一、仅 manual；直接沿用真实已保存形状，不引入第二套序列化/编辑/保存 DTO。
6. `trade-workbench/documents-model.ts`：原 `restore` 只载入人工草稿并标记 dirty；原 `save` 用 active.revision 作为 expectedRevision。服务端 `appendInTransaction` 对 revision 失败返回 409，成功追加版本；本片均未改动。
7. 定向复用 `marketing-result-compare/compare.ts::compareSavedText`（12000 字符 / 240 行 / 单行 1200 的既有边界与控制字符降级）及 trade-workbench 的 documentTypes、CSS 卡片/按钮/字体/颜色。未重写 diff 算法或增加依赖。

## 交付差异

- 导出 `TradeVersionCompare` / `TradeVersionCompareProps`（目录 index 与组件文件均可导入）。props 保持冻结输入，**仅按总控消息 `msg_3a7df0a16585` 把 onLoadDraft 改为 `(version: SavedTradeVersion) => boolean`**。
- 选择两份已保存版本，准确显示各自成员 ID、原始 ISO 保存时间；正文以相同行号显示新增/删除/更正，文档类型显示更正，人工字段按 ID 排序稳定对应并比较 label / value。全部为 React 纯文本；长文/复杂文本沿用原双栏原文降级，不截断保存字节。
- 空历史、单版本、无当前记录、无查看权限、只读、busy、dirty、conflict、历史比当前读取 revision 更新均有明确说明；载入旧版按需禁用。只读仍可比较，已有未保存输入不会被覆盖。
- 确认快照绑定 sessionKey、enterpriseId、完整 current（含 id/revision）、完整已保存版本集合和权限/状态；源版本另复制。身份/企业/记录/当前版本/历史内容/权限或 busy、dirty、conflict 变化，均撤销旧确认并重置选择；旧 token 即使条件后来恢复也不能确认。
- 只允许低于 current.revision 的基准旧版载入；确认 token 在调用前消费，重复点击/旧事件/回调重入不能再次调用。回调只收到复制的源版本，不会通过对象别名改写保存历史。
- boolean true 才关闭确认并提示“已载入未保存人工草稿”；false 或异常保留确认、显示需重读的拒绝说明，禁用该确认并把焦点移到取消。取消不调用宿主。
- 原生 `dialog.showModal()`，初始焦点取消；Tab / Shift+Tab 首尾循环，Enter 操作当前按钮，Escape 取消；关闭后在 React 提交完成归还载入按钮焦点。StrictMode effect 重放和真实卸载均已处理。
- `preview.mjs` 仅生成 `/tmp` 的自包含 React file 夹具（无 HTTP）；不属于产品页面，不接服务端、不替代真实验收。

## 实际验证

以下均通过；没有执行重型全构建，也没有启动业务服务或连接数据库。

```sh
node --test apps/web/app/ai-itrade/_components/trade-version-compare/trade-version-compare.test.mjs
pnpm exec tsc -p apps/web/app/ai-itrade/_components/trade-version-compare/tsconfig.json --noEmit
pnpm exec eslint apps/web/app/ai-itrade/_components/trade-version-compare --max-warnings=0
git diff --check
node apps/web/app/ai-itrade/_components/trade-version-compare/preview.mjs
```

- 目标测试 14/14：真实组件 SSR 与元数据、空/单/无记录/无身份/异企业、正文/字段与顺序/改名、空正文、共享长文/复杂字符降级、HTML 转义、无权/只读/dirty/conflict/busy、选择同版/最新版禁用、取消、确认一次、历史字节不变、身份/企业/记录/版本与权限变化取消、旧 token/卸载、最新宿主回调、false/异常拒绝。
- 其中原 TradeDocumentsSession 的 restore → 原 save(expectedRevision=2) → rev3 为**内存端口组合测试**，证明未新建保存流；没有冒称真实 HTTP / DB 成功。
- Orca 浏览器实际载入 `file:///tmp/itrade-b14-e-preview.html`，React StrictMode 下交互；1440 的比较区为双栏（各约 576px），390 单栏（340px）；document.scrollWidth 分别为 1425 / 390，不超过视口。
- 实际键盘：取消初始焦点；Tab / Shift+Tab 留在弹窗；Escape 回载入按钮且宿主调用 0；Enter 确认后宿主调用 1、关闭弹窗；false 保留弹窗、确认禁用、拒绝提示，dirty 到达立即撤销弹窗且不额外调用。
- 临时截图（不入仓，浏览器截图缓存约 24h）：1440 `d99cf82a-013b-4ad5-8154-23aa593814c2-screenshot.png`；390 页面 `315e099d-54d4-486a-9fa8-a283a44274da-screenshot.png`；390 modal `d05fea49-2b1d-4b4b-b3ee-c8360421fab2-screenshot.png`。可用 preview 命令重建，不作为永久证据文件。
- Git 命令已有 AppleDouble `._pack-*.idx` 的 `non-monotonic index` 诊断；目标 status/diff 检查正常返回，未触碰原 Git 对象目录修复它。

## 总控接线与后续验收

1. 在原 TradeDocumentsPanel 已有 state 后挂载；传 enterprise.id / sessionKey / state.active / state.versions / permissions.view,operate / `!!state.busy` / state.dirty / state.conflict。
2. 总控独占宿主 guarded onLoadDraft：依据**最新** session.snapshot、当前记录与 revision、精确源版本快照、dirty/busy/conflict、operate 与 invalidate 状态原子检查；只在接受后委托原 session.restore 并返回 true，拒绝返回 false。原 restore 当前自身没有这些完整保护，组件不能替代宿主 guard。
3. 移除/接管原历史列表的直接 restore 入口，避免绕开确认；原“读取历史版本”、原编辑区、原“保存人工复核”、expectedRevision/409 及文件/报告权限继续由原 owner 管理。
4. 总控随后注册正式 verify:task，做实际授权成功/拒绝路径，以及比较 → 确认载入旧版 → 原编辑区审阅 → 原保存新增 revision → 刷新/重登 → 报告；核对旧版本字节、原 FileAsset、AI 识别与报告不被载入操作改写。
5. 本片无 DB/API/审计日志行为改动；宿主人工保存仍产生原有版本与审计。业务访问地址未由 Worker 启动、没有真实 HTTP/模型结果；root 完成实际集成后再给产品验收结论。

Writer 交接：只交回独立候选；无 push、无正式任务队列/registry 更新、无父卡 Done。STOP，等待总控接收或新的明确修正指派。
