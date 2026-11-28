# IT-B8-K 活动草稿真实来源选择与客户端装配组件

状态：候选已完成局部验证，等待总控接线与真实验收；Writer 明确 STOP。此记录不表示 B 卡或 P1 审核、发布闭环完成。

## 登记与冻结输入

- Linear：865-196；Run：`run_ea85fb033593`。
- Task：`task_71be38248bf9`；Dispatch：`ctx_f2a699e289d8`。
- Worktree：`/Users/lei/orca/workspaces/aij-itrade/ITRADE-B8-CAMPAIGN-CLIENT`。
- 分支：`weiyang86/ITRADE-B8-CAMPAIGN-CLIENT`；起点：`862c19733d930b910b5e6d6543bfad021476a7b2`；origin 为业务仓，未切换分支、未 push。
- B 来源：`8cc909cf2a7edb5a6cc85d9a954415cb19853cee` 的 `apps/web/app/ai-itrade/_components/campaign-workbench/` 全部 6 文件。
- input-checkpoint：`c53dfa022b63d87a5b88698cb45101d2bb67116b`，仅包含上述目录原样导入，不作为 K 卡交付。
- 原营销任务、generation API/状态/组件读取当前起点实现；不读取原 Foundation 或私有配置。
- 复用原 `CampaignWorkbench`、`CampaignApi`、`MarketingTasksApi`、`MarketingGenerationApi` 和 generation 状态标签；不新增共享合同、认证、会话、fence 或持久化 owner。

## 精确自有差异

总控只接收 `input-checkpoint → 候选 HEAD`；这个范围仅新增：

1. `apps/web/app/ai-itrade/_host/b8-client-modules/campaign-workspace-contents.tsx`：固定 props 的 `CampaignWorkspaceContents`、来源视图和原 Workbench 装配。
2. 同目录 `campaign-sources-state.ts`：只读来源选择控制器、合同响应校验、重试、取消及迟到响应隔离。
3. 同目录 `campaign-workspace.module.css`：遵循原草稿组件的局部样式、响应式三列选择区与键盘焦点。
4. 同目录 `campaign-workspace.test.mjs`：15 项新目标测试。
5. 同目录 `tsconfig.json`：继承 Web strict 的局部检查入口，关闭增量输出。
6. 本执行记录 `docs/ai-itrade/execution/b8/K-candidate.md`。

冻结 B 目录未改写，公共宿主、路由、schema、配置、registry、manifest 和锁文件均无差异。依赖通过本 worktree 独立 `pnpm install --frozen-lockfile --ignore-scripts` 安装，未共享 node_modules 或运行目录。

## 行为与边界

- 从当前企业的会话有权任务列表分页选择任务，调用该任务真实 detail，再读取 generation 分页与 detail。两层列表都显示当前页和总数，提供上一页、下一页及刷新；未宣称第一页是全部。
- 显式选择服务器保存的结果 revision，再点击加入来源；来源保留精确 taskId、generationId、resultRevision、保存文本、输入版本标签和 synthetic 标记。只允许成功且完整绑定的保存版本，历史输入结果仍归原 sourceRevision；空、失败、未保存、越界或异企业响应不产生来源。
- 已加入来源在同一身份内去重保留，浏览其他任务或版本不会改变当前草稿绑定。原 Workbench 决定来源切换、dirty 文案保留、保存、冲突及“保留文案另建草稿”，既有活动保持原结果版本归属。
- 来源读取只调用传入 port 的 `list/detail`，不 submit、refresh 模型运行、save、export、新建源或读写 localStorage。活动写入仍由原 CampaignApi owner 执行。
- identityKey（须包含根宿主会话边界）、企业 ID 或 synthetic 边界改变会更换组件 owner；清理中 abort 并递增 epoch，丢弃旧成功与旧拒绝。view 权限丢失或 port 替换清空来源并取消旧读取；operate 变化保持活动编辑器。
- 失败保留当前选择、已加入来源和原活动输入，显示固定安全错误及可重试入口；401/403 由根宿主原 port 触发重新核验，组件不另建该流程；AbortError/过期响应显示取消，不能伪装权限拒绝。
- 只读用户可以检查任务、结果和版本，但原 Workbench 禁止创建/保存。模板仍为 React 纯文本标准模板；审核、发布、撤回、公开留资未接入且无可用动作。
- 数据库、接口实现、权限声明、迁移、运行配置、审计/日志 owner 均无新增写入或合同改变；预期新增网络流量仅为上述传入 port 的有权读取。未启动访问地址。

## 验证

环境：Node `v24.21.0`，pnpm `10.0.0`；全部在本 worktree 执行。

```sh
node --test apps/web/app/ai-itrade/_host/b8-client-modules/campaign-workspace.test.mjs apps/web/app/ai-itrade/_components/campaign-workbench/campaign-workbench.test.mjs
pnpm exec tsc -p apps/web/app/ai-itrade/_host/b8-client-modules/tsconfig.json
pnpm exec eslint apps/web/app/ai-itrade/_host/b8-client-modules --max-warnings=0
git diff --exit-code 8cc909cf2a7edb5a6cc85d9a954415cb19853cee -- apps/web/app/ai-itrade/_components/campaign-workbench
git diff --check
```

- 目标测试 **28/28 PASS**：15 项新目标 + 13 项冻结 B 回归。覆盖真实 API 合同替身与精确查询、两层分页及页外 ID 拒绝、显式历史版本、原 Campaign owner 创建与另建、失败原子性/重试、空/失败/未保存、只读/无权、跨企业和 malformed 响应、四阶段 abort/迟到成功与拒绝、StrictMode 重启、原 fence 的旧 403 隔离、React 原生按钮/select/label/summary/nav 结构和转义。
- 局部 strict：PASS；定向 lint：PASS；冻结目录比较：PASS；diff 空白检查：PASS。
- 首轮 3 个测试设置错误已修正（激活原 fence、同次渲染节点比较），最终无失败、无 skip。
- Git 会输出既有 `._pack-6b1c3a85a3c6a96560cad36e729699b54b70f8c3.idx` 的 `non-monotonic index` 诊断；相关 Git 命令 exit 0，未触碰共享 Git pack 元数据。

## 未测、接收依赖与人工验收

- 按派工未执行 DB、HTTP、浏览器或模型请求，测试替身和静态 React 渲染不冒充真实页面验收；未运行全库构建或无关范围验证。
- 起点 registry 仅登记 B8-F，没有 K 的正式 verify:task 登记；Worker 禁止修改 registry，因此未运行或宣称正式 verify:task 通过。总控接收后统一登记、接线和验收。
- 总控须先接收 B 候选组件/API，并给此组件传真实 enterprise、含会话边界的 identityKey、permissions 及既有 SideEffectFence 的三个 port；不要直接从 Server Component 序列化 port 函数。
- 建议真实验收：有权任务超过一页、生成超过一页；选择旧输入的历史保存结果创建草稿并核对源 tuple；编辑 dirty 文案后切换来源/另建；来源读取失败重试；只读、无任务、失败结果、401/403、企业与会话切换；确认审核/发布/撤回/公开留资始终不可执行。
- Writer 交付候选本地提交后明确 **STOP**，无 push、无父卡/队列/registry 更新；总控仅提取 checkpoint 到候选的 6 文件新增差异。最终候选 SHA 由交接消息给出。
