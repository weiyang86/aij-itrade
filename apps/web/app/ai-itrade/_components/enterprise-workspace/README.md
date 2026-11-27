# [IT-005/S3] 当前企业与授权范围工作台组件

865-164 / Worker C 候选交付，待总控集成和负责人验收。仅实现企业范围读路径；经营指标、业务模块、业务操作及导出未实现。

## 派工与范围

- Run `run_ea85fb033593`；Task `task_dd10f37cf281`；Dispatch `ctx_6995c4e2468b`；Terminal `term_ae035632-a72b-4aa5-8ade-c11bcd94c686`。
- 注册 Worktree `440b3301-71fb-42cf-a741-5b151f50a11b::/Users/lei/orca/workspaces/aij-itrade/ITRADE-B3-WORKSPACE`；分支 `weiyang86/ITRADE-B3-WORKSPACE`；起点为指定已验证 dev `924a78d16852847f8299ebbeaa18f2b7398326ad`。开始时工作区干净，未切分支、fetch、push 或修改 dev。
- 唯一写入范围为本目录。局部 C1 类型只引用既有 `ITradeHostContext`、`ITradeLoadState`，未依赖其他 Worker 尚未提交的新合同。
- 已读 Web AGENTS、四份冻结基线的附件/相关原型区域、manifest、B2 报告及已验收 shell / IT-005/S1 规则。原型中的演示授权脚本、自动选择第一家和浏览器存储没有迁入。
- `frontend-design` 技能用于同一 Writer 的样式自查，冻结方向优先。已读本次实际独立安装的 Next 16.4.5 bundled `node_modules/next/dist/docs/01-app/01-getting-started/{11-css,02-project-structure}.md`；使用 CSS Modules 和私有 `_components`，无新路由。

## 装配 API

从本目录 `index.ts` 导入 `EnterpriseSelector`、`EnterpriseWorkspace` 和 C1 局部类型。两组件使用完全相同的 props：

```tsx
type EnterpriseWorkspaceProps = {
  directory: ITradeLoadState<EnterpriseDirectory>;
  context: ITradeLoadState<EnterpriseContext>;
  selectedEnterpriseId: string | null;
  onSelect?: (id: string) => void;
  onRetry?: () => void;
};

// public route / _host 由总控装配；本卡不修改这些文件。
<ITradeShell
  {...verifiedHostState}
  activeHref="/ai-itrade"
  enterpriseScope={verifiedEnterpriseScope}
  scopeControl={<EnterpriseSelector {...enterpriseProps} />}
>
  <EnterpriseWorkspace {...enterpriseProps} />
</ITradeShell>
```

`EnterpriseSelector` 为有可访问 label 的原生 select，键盘行为交给浏览器。只显示 directory 中 `rights.view === true` 的企业，合成企业逐项标注；未知 ID、空值和当前值不回调。一次有效 change 只调用一次 `onSelect(id)`，随后等待宿主的新 props；没有内部选择状态或乐观企业内容。没有 `onSelect` 时实际 select 禁用且解释原因。没有 home、空目录或无选择时不会回调/选择第一家。

`EnterpriseWorkspace` 展示明确映射的当前企业、项目、真实身份显示名、企业内角色和只读权限，以及宿主已过滤的本人/明确分派/企业授权记录。逐条保留 kind、sourceRef、access 和 synthetic 标记；来源仅显示文本，不转成可执行链接。空记录有独立提示，不制造样例或经营指标。operate/export 的 true 仅显示授权状态，两个未实现动作始终 disabled 并说明原因；admin/operator 不推导出动作权限。

两组件没有 fetch、Cookie/Token、storage、认证流程、全局监听、持久化、额外菜单或业务授权实现。真正的会话、成员/角色/权限、企业目录、记录归属与分派仍由受保护宿主及 `evaluateEnterpriseScope` 负责，UI 不是安全边界。

## 加载、拒绝与快照一致性

1. directory loading/error/null 时丢弃目录与上下文展示；context loading/error/null 时丢弃全部旧企业卡和记录。403、503、401、404 有固定提示及重试；未知 code 使用 503 通用提示，不直接展示任意后端 message。错误 correlationId 作为转义文本保留。
2. directory 与 context.host 的 identity ID/显示名、project ID/名称不一致时，两组件都不渲染企业数据或选项，包括另一状态仍保留旧 data 的情况。请求关联编号可以各不相同，不拿它们当作身份版本或要求相等。
3. selected 必须精确存在于获准查看目录；context.enterprise 的 ID、Workspace、code/name、role、rights、synthetic 必须与该项一致。host 必须为 client + 映射的 Workspace，read 权限快照和启用状态需一致。true 的 operate/export 需与两处 host 权限快照一致，只使用 C1 冻结名称，不注册权限。
4. 目录重复企业/Workspace、未知角色、无效 home 或记录跨企业/重复 ID/未知 access 会拒绝展示，不合并或 first 兜底。记录 owner/assignee 不由 UI 重算，也不从 role 扩大返回记录。
5. **宿主必须在账号/项目变化、退出和重新验证时同步标 loading 或清空两个 data，并取消/忽略迟到响应。** 本组件没有外部会话信号，不能识别宿主同时传入的两份仍然自洽的过期快照；不能将保持旧 props 当作完成了清空。选择变化时立即更新 selected 或标 context loading，再等待对应企业的新 context；只把新目录的默认选择作为显式宿主策略，不传旧账户选择。

重新加载按钮只调用 `onRetry`；没有回调则禁用并解释。403 后目录仍有效且身份/项目一致时可选择其他获权企业；403 本身不保留任何旧记录或制造授权。

## 视觉与隔离

Brain 原型 C2204–2213 为当前企业/授权企业区域依据：`#173b60` 文字、`#54708e` 次文字、`#dce8f4` 细线、`#f8fbff` 浅背景，白卡和紧凑间距；沿用已验收 shell 的蓝灰视觉与系统字体，不另做顶栏/侧栏。Admin 原型只用于确认共同 token 语境，未复制其项目统计。

全部 CSS 选择器以本模块 class 开始。`.workspace .card` 显式覆盖现有全局 section 的 margin/padding/border，`.workspace .facts` 和 dt/dd 覆盖全局 dl 网格/间距/颜色。两列事实区域在 <=540px 堆叠；select 移动端 16px，100% 限宽；网格 minmax(0,1fr)、flex 换行、min-width:0 与 overflow-wrap:anywhere 覆盖企业长名、身份、标题、来源。没有修改 global CSS 或用 overflow:hidden 掩盖记录内容。

四份原件按 manifest 的字节数与 SHA-256 实际复验均 PASS，冻结版本仍为 `AIIT-IT003-20261127-v1`；没有原件差异。

## 实际验证

Node `/opt/homebrew/opt/node@24/bin/node` = **24.22.3**；pnpm **10.0.0**。本 Worktree 从零执行 `pnpm install --frozen-lockfile --ignore-scripts`，798 包成功；使用仓库 hoisted/copy 设置的独立 node_modules，未共享其他工作区 node_modules 或复制凭据，没有 manifest/锁文件变更。

仓库根实际执行：

```sh
export PATH=/opt/homebrew/opt/node@24/bin:$PATH
node --test apps/web/app/ai-itrade/_components/enterprise-workspace/enterprise-workspace.test.mjs
pnpm exec tsc -p apps/web/app/ai-itrade/_components/enterprise-workspace/tsconfig.json --noEmit
pnpm exec eslint apps/web/app/ai-itrade/_components/enterprise-workspace --max-warnings=0
git diff --cached --check -- apps/web/app/ai-itrade/_components/enterprise-workspace
```

结果：**36/36 node:test PASS，严格局部类型检查 exit 0，定向 ESLint exit 0**。测试通过真实 React 19.2.6 server renderer 渲染组件的正常/空/加载/401/403/404/503、未知错误、身份/项目错配、selected 与旧 context 竞争、受控 A→B→拒绝→新账户、重复/跨企数据、权限/角色提示、无回调禁用、有效 callback 一次、重试、长名转义、来源和逐条合成标记。真实 PostCSS 解析本模块 CSS，并检查局部选择器、section/dl 覆盖、select 限宽和窄屏堆叠。

测试只给 CSS import 提供确定类名映射，使用既有 ts-node 执行实际 TSX；事件测试直接调用实际组件输出的 onChange/onClick，再重新渲染新 props，未替换 React hooks。**没有运行浏览器或真实 DOM 事件**，因此原生 select 键盘交互、屏幕阅读器、实际布局/横向无溢出和生产 CSS 加载顺序仍待总控浏览器验收；静态 CSS 断言不冒充像素证据。

没有连接数据库、启动 Web/API 或其他服务，没有重型 build、全 Web typecheck 或正式 `verify:task`。局部 tsconfig 继承现有 Web strict 设置，将既有 contracts 映射到同仓真实源文件以避免要求越界生成 dist；没有 mock 合同或放宽类型检查。正式 registry、质量门禁、DB/真实接口和浏览器装配由总控独占执行。本卡无新增运行地址，不把 B2 历史可访问地址说成本卡已运行。

共享 Git 对象库仍出现既有 `._pack-*.idx non-monotonic index` 警告，读取正常；未清理共享元数据。最终候选提交后的 SHA 以交接邮件回读为准，避免在提交内自引用。

## 总控接收与人工验收

1. 明确接收本 Writer 的 STOP 后精确集成本目录，统一共享合同并在 protected `_host` 装配两组件；真实最小 read nav 继续只有 overview。将真实目录/企业接口结果传入，不合并测试 fixture。
2. 用真实 admin/operator/user 分别检查企业列表、home、只读权利、本人记录与明确分派；未授权企业和原 outsider 的拒绝不能显示其他记录。数据库和接口路径以总控验收为准。
3. A 切 B 时模拟旧响应、加载、403 和 503；再切换账户/项目和退出，确认旧记录立即消失；恢复后只显示新目录与所选企业匹配的上下文。缺 home/空列表/无选择不应自动进入第一家。
4. 在 1440/820/390/320 宽度及长中英文名称下检查 shell.scopeControl 和 children 的实际无溢出；Tab 到原生 select、方向键/Enter 选择仅触发一次，缺回调禁用，重试实际重新取数。检查合成企业与每条合成记录标记，确认业务操作/导出均禁用。

仅本目录的实际差异：`types.ts` C1 局部输入、`model.ts` 展示一致性、`enterprise-workspace.tsx` 两组件、`enterprise-workspace.module.css` 局部隔离、`index.ts` 导出、`tsconfig.json` 定向类型、`enterprise-workspace.test.mjs` 目标测试和本 README。无 DB/schema/迁移、接口、真实权限、日志、全局依赖或注册表影响；没有 Linear、正式队列、公开路由、_host 或共享合同变更。

本候选按任务原名本地提交后 Writer **STOP**，不自动续写、push 或修改 dev。后续依赖总控真实集成 Task 和集成 SHA，不能以此 Worker succeeded 或本地测试代替 CODE_VERIFIED/OWNER 接收；本自查不是独立 Review。
