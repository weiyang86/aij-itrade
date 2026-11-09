# AF-236 候选交付：提供章节生成结果比较与应用确认面板

状态：CANDIDATE / OWNER_CHECK_PENDING；不是 CODE_VERIFIED，也不是负责人接收。Writer 自查不冒充独立复核。仅向总控交回本卡候选差异，不修改正式队列、registry、manager 或挂载点。

## 身份与不可变来源

- Task：`task_724f0a39c8dd`；Dispatch：`ctx_891f1bc2efad`。
- Writer terminal：`term_16e82805-bef8-4e8c-82e9-445a7c2020a5`；coordinator terminal：`term_26cef18e-31e9-4c43-8f62-bd8db5c92ea5`。
- Worktree：`ab33c63f-00b7-40ab-a5de-fa58b189046d::/Users/lei/orca/workspaces/aij-foundation/AIJ-W26-AF236`；instance：`444b3671-2921-48ef-b916-c500761f696c`。
- Branch：`weiyang86/AIJ-W26-AF236`；初始 HEAD / origin/dev：`8ba3d30271db8862798665fd81480cc6f573e696`；初始 `git status --short --branch` 干净；origin：`git@github.com:weiyang86/aij-foundation.git`。
- 只读取根 AGENTS、W26 CONTRACT、SOURCE_BOOTSTRAP 和注入派工说明作为协调输入；产品源码仅从 Git 对象 `6f5067fe76f650361bb977ebb9a6a3f9efd23c89` 取得，没有读取根工作区的实时产品文件、env、凭据、上传或 local-data。
- 清单 SHA256：`c4001dc973c5ed959eee687c3638012fe942cc96d12691fc0be82d9fca498269`；精确 1210 个唯一文件。逐项 `git show <blob OID>`，与 source commit tree 的路径、mode、OID 比对，再核对落盘 bytes/SHA256/mode 和暂存 index；1210/1210 通过。
- 独立 source-only bootstrap commit：`0fec089f4654000729ecd6f11098550602446325`；commit 后工作区干净。其相对初始提交为 30 文件恢复差异，不属于本卡候选差异。
- 候选提交标题逐字为「提供章节生成结果比较与应用确认面板」；实际候选 SHA 在提交后的 worker_done 交接消息中提供，避免自引用提交哈希。

## 允许范围内的实现

仅新增以下三条路径；总控应精确集成候选提交，不把 bootstrap 恢复提交作为本卡产品改动：

1. `apps/web/app/components/client-document-generation-application-panel.tsx`
2. `scripts/verification/client-document-generation-application-panel.test.mjs`
3. `docs/execution/AF-236-candidate.md`

`ClientDocumentGenerationApplicationPanel({contextKey,view})` 本地声明冻结 `SectionDraft` / `ApplicationState` 和最小结构视图，只依赖 React、AntD、原 adminTheme 与公开 SDK 的 `DocumentGenerationRef` 类型；不导入未来 AF235 文件。`useSyncExternalStore` 订阅原视图，不复制正文到本地状态，不创建控制器、HTTP、存储、保存或轮询入口。

上下文为空/不匹配时在 render 隐藏所有私有 JSX，包括 issue/notice/Modal。事件读取实际最新视图快照和允许动作；同 scope 在调用时查找视图方法，已替换比较的旧确认/OK/取消回调通过不可变 application 对象身份围栏拒绝；绑定变更由 layout effect 更新，卸载 cleanup 调用原 view.suspend 并围栏旧回调。

三个动作分别遵从 compare-result / confirm-application / apply-result，比较可用于只读角色；确认/应用另检查 comparison.changed、原始期限及当前确认。changed=false 不显示 Modal；过期 render 隐藏比较正文/Modal，事件在到期边界再次拒绝。取消没有独立 allowed 动作，忙碌或权限撤回时仍可调用原 view.cancelApplyConfirmation，供原控制器撤销在途操作并保留比较；不会自行清理持久 journal。

逐字段展示 runId、原始创建/到期、完整 origin、原文档修订/范围/全部 hash、outputSha256、比较文档/预期修订/sourceSha256 和原样合成全文。未序列化整个来源对象，额外 AuthPin/session/validationKey 字段不会进入来源展示；正文按 React 文本转义，保留原空白、换行和 emoji。独立显著提示「仅应用到全文草稿，仍需在原编辑器明确保存；不会重新生成或自动保存。」；按钮与 Modal 使用合同原文。

保持原 admin-overview-section/adminTheme；正文可聚焦且内部滚动，长标识换行，按钮可多行，Modal 采用视口限宽、60dvh 内部滚动和可换行独立 footer。保留 AntD 默认焦点管理；实际 390px、Tab/焦点恢复、原生表现必须由 root 真实验收。

## 验证命令与真实结果

| 命令/检查 | exit | 结果 |
| --- | --- | --- |
| bootstrap：清单 hash/count、Git source tree/OID、`git show`、1210 项 mode/bytes/SHA256/index | 0 | PASS，1210/1210 |
| `pnpm install --frozen-lockfile` | 0 | PASS，独立安装 800 包；无锁文件修改；未共享/复制其他工作区依赖 |
| `pnpm --filter @aij/contracts build` | 0 | PASS，仅允许的小包构建 |
| `pnpm --filter @aij/sdk build` | 0 | PASS，仅允许的小包构建 |
| `pnpm exec tsc --noEmit --strict --skipLibCheck --target ES2022 --module esnext --moduleResolution bundler --jsx react-jsx --esModuleInterop --lib dom,dom.iterable,esnext apps/web/app/components/client-document-generation-application-panel.tsx` | 0 | PASS，独立叶面板 TS |
| `pnpm exec eslint apps/web/app/components/client-document-generation-application-panel.tsx scripts/verification/client-document-generation-application-panel.test.mjs --max-warnings=0` | 0 | PASS，0 warnings |
| `node --test scripts/verification/client-document-generation-application-panel.test.mjs` | 0 | PASS，12 tests / 0 failed / 0 skipped |
| `node --test scripts/verification/client-document-generation-panel.test.mjs` | 0 | PASS，冻结原生成面板回归 10 tests / 0 failed / 0 skipped |
| `git diff --check`（包含暂存差异的最终复核） | 0 | PASS |

12 个新增测试以真实 React hooks、JSX 和 AntD 组件渲染，捕获实际控件 props 后调用其回调，显式执行已注册 cleanup；覆盖私有来源/正文转义及额外 auth 字段排除、props 遮罩、当前方法、allowed、忙碌、held callbacks、替换比较、同文、过期/无效日期/精确到期边界、忙碌取消、固定标签、滚动/footer/focus 属性和 cleanup 围栏。没有用 grep 代替行为断言，也没有调用真实 HTTP/storage/数据库或模型。

限制：SSR 不会挂载 portal，因此 AntD 输出预期的 client-side Portal warning；它不是浏览器证明。测试里的 effect/cleanup 是显式调用已注册函数，不证明 React 实际 subscription commit、props rebind 时序、真实卸载/StrictMode 或浏览器焦点行为；root 必须在生产挂载后覆盖这些路径。新旧共 22 个单元测试通过，无失败/跳过测试。

安装输出 Node url.parse deprecation 和依赖 build scripts ignored 提示，未执行这些脚本、未 generate schema。Git 部分只读命令打印共享对象库 AppleDouble `._pack-*.idx` 的 non-monotonic index 警告，但命令 exit 0、目标 OID 与 SHA 核验通过；未修改对象库。早期相对路径 CONTRACT 和不存在的 admin-theme.ts 探测 exit 1，随即改用允许的根合同绝对路径和冻结源现有 admin-api.ts；它们是路径发现失败，不计为通过的质量检查。

## 影响、未运行项与 root 接收建议

数据库/Schema/migration/seed：无改动、NOT_RUN。接口/网络/权限定义/日志 owner：无改动；面板仅消费原 allowed，不替代服务端鉴权。页面：只有未挂载叶子组件；原生成面板、原编辑器和保存入口无修改。没有启动服务器或访问地址，不声称界面已运行。

正式 `verify:task`、全 API/Next build、真实 API/Auth/PG/SDK/Run/Job/Trace/预算计数 loopback、生产 desktop/390px/native、六组真实 W26 场景、原 W25 真实回归、3955 刷新与 15 表/凭据/3 文档保护均 NOT_RUN，由 root 独占；没有独立复核，候选单元成功不记作这些检查的 PASS。

root 应先接收 AF235 Writer STOP 交接，完成 I235 真实集成/验证后，用其真实集成 Task ID 建立后续依赖；本卡不虚构该 ID。随后精确集成本卡三文件，在原挂载点注入原 view，核对类型兼容、application 不可变身份、same-scope view 更换与旧回调、context prop 单独变化立即遮罩；真实验证 busy 期间取消 fence、卸载/blur/hidden 清私有内容及旧响应不复活。

人工步骤：当前已读 succeeded/settled 结果点击比较，核对完整来源/全文；点击核对、取消仍保留比较且 0 PATCH；再次核对并应用只进入原草稿，原编辑器明确保存后才允许唯一 PATCH；只读/同文/过期/撤权/未知锁应拒绝应用。390px 下检查长 hash/正文/按钮与 footer 无水平溢出、滚动到底仍可取消/确认，Tab 限于 Modal、取消后焦点返回触发按钮；生产页/native 卸载再打开不复活私有内容。

本 Worker 实际有效工程估计 0.30h（含引导、独立安装、实现、单元校验及自查记录），小于 1.0h 上限；整卡含 root 预算 3.25h 保持。候选提交后 STOP ALL WRITING，交回总控；不推送、合并、改 main、创建 PR/tag、部署、发布或续卡。
