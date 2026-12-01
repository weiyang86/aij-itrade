# 当前企业业务记录搜索 — B18-C 候选交接

- 正式标题：当前企业业务记录搜索；Issue `865-263`；状态 `CANDIDATE / OWNER_CHECK_PENDING`。
- Run `run_ea85fb033593`；Task `task_dc717c4403b9`；Dispatch `ctx_91dc3e70a422`；终端 `term_a79470e7-bae7-4440-a994-50f21851baae`。
- 注册 Worktree `/Users/lei/orca/workspaces/aij-itrade/ITRADE-B18-SEARCH`；分支 `weiyang86/ITRADE-B18-SEARCH`；起点/HEAD `af3a0bb72eb050cc6fd2636d03a192673ebac298`。
- 来源：同 SHA 原 `marketing-tasks/marketing-tasks.service.ts`、`trade-documents/trade-documents.service.ts`、`business-access/**`、原 guards/filter/interceptor、SDK、SideEffectFence。业务差异仅标题搜索与受控 UI；无 Foundation 写入。
- candidateSHA：**noSHA**。正式 registry/verify:task、队列与数据库验收由 root 独占，未冒称注册门禁或已验证提交；交付已暂存的精确候选 patch，按下方命令提取。Git 读取会报告既有 `._pack-*.idx non-monotonic index` 噪声，未改 `.git` 或删除原文件。

## 实际差异与合同

所有产品差异只在两个允许的新目录：`apps/api/src/plugins/ai-itrade/business-search/**` 与 `apps/web/app/ai-itrade/_components/business-search/**`；另仅本交接文档。未编辑共享 owner、模块、路由、Schema、migration、manifest、锁文件、registry、环境、RUN/队列。独立安装本 worktree 依赖，未借用其他工作区 node_modules、凭据或运行资源。

API `GET /api/client/ai-itrade/business-search`：严格允许 `enterpriseId,kind,q,page,pageSize`；kind 仅 `marketing-task|trade-document`；q NFKC + trim 后 1–80 Unicode code points；page 1–10000 默认 1；pageSize 1–50 默认 20。HTTP 分页值要求十进制标量字符串，数组/数值对象/小数/指数/额外字段拒绝；空白 q 拒绝，不产生宽查询。

原 BusinessAccess `run(view,{enterpriseId,kind,event:kind+'.list'})` 负责授权、同事务、前后复检与原审计。选定 owner 的原 r 别名谓词为必需注入；搜索显式附加 project/enterprise/kind/active/synthetic 条件，只 JOIN 匹配原 detail 表。q 经 `%`、`_`、反斜杠转义后参数化 `ILIKE ... ESCAPE`，仅匹配 `r.title`；按 detail `updatedAt DESC,r.id DESC` 排序。total 和 items 共用一个 CTE/语句/快照，含空页/越界页；不混合两类 total。

输出通过显式生产 serializer，仅 `{items,total,page,pageSize}`；item 仅 `{id,enterpriseId,kind,title,revision,updatedAt,synthetic}`，日期 ISO 字符串。禁止 draft/body/source_ref/file/contact 内容进入查询或投影；无历史表、搜索索引、模型调用、存储或新账本。

UI 为受控宿主合同：`identityKey,enterpriseId,api,initialQuery?,onQueryChange?,onOpen`。保留原 SDK transport 和同一个 SideEffectFence，响应验证保留原 page 对象身份，导航消费原一次性 page receipt。Enter、明确类型、上/下页、loading/empty/error/retry 以及失败保留输入已实现；输入/类型变更清空旧结果，企业/身份/API 变更清空全部，abort/generation 丢弃晚成功和晚错误，旧结果不能导航。只将授权标题作为结果文本，React 转义；无任意错误正文展示。

已确认来源路由：`/ai-itrade/marketing?enterpriseId=...&recordId=...&revision=...`、`/ai-itrade/trade-documents?...`。`searchUrl` 导出并验证 `/ai-itrade/search` selectors；`searchText` 支持 root 顶栏空输入提示。详情原 API 必须重新授权与读取当前 revision，URL revision 仅搜索时元数据，不是授权或锁定版本。

## 精确共享建议（仅 root 应用）

1. root 已回报抽取 `marketingTaskVisibility` 与 `tradeDocumentVisibility` 为原 owner 唯一 pure helper，原 list/read/update 继续共用。搜索保留额外 `r.synthetic=scope.synthetic` 防御，不要求扩大原列表修改。原谓词必须保留 user 不能 enterprise-wide、owner 或 scoped assignment（同 project/enterprise/record/member）限制。

2. 原模块注册 Controller/Service 与必需 token；示意如下，scope/返回值使用原类型，**无本地 fallback**：

```ts
import { BusinessSearchController, BusinessSearchService, ITRADE_BUSINESS_SEARCH_OWNERS } from './business-search';
import { marketingTaskVisibility } from './marketing-tasks/marketing-tasks.service';
import { tradeDocumentVisibility } from './trade-documents/trade-documents.service';

// controllers += BusinessSearchController; providers += BusinessSearchService
{ provide: ITRADE_BUSINESS_SEARCH_OWNERS, useValue: {
  visibility: (scope: BusinessScope, kind: BusinessSearchKind) => kind === 'marketing-task'
    ? marketingTaskVisibility(scope) : tradeDocumentVisibility(scope),
} }
```

3. 原 `ITradePrivateGuard` 在原 ClientAuthGuard 前解析入口审计描述。**从 `./business-search/entry-audit` 直接导入** `BUSINESS_SEARCH_ENTRY,businessSearchEntryAudit`，不可从 controller/index 导入导致 guard↔controller 循环。对带 marker 的 handler，用 `businessSearchEntryAudit(request.query)` 替代静态 descriptor；其他 handler 完全保持。该函数只选原 kind.list 元数据，不授予权限；invalid kind/enterprise 仍由原 run 拒绝并审计。root 应验 trade 401/403 仍为 trade-document.list，日志不记录 q。

4. root 在原 Shell/主页/BusinessWorkspaceHost 注册 `/ai-itrade/search` 并提供已认证 ClientApi、原 fence、可信当前 enterprise/identity；memoize API adapter，普通父组件 render 不更换 api 引用。顶栏用 `searchText` 后 `searchUrl` 导航，空输入省略 q 显示提示、不请求 API。`initialQuery` 仅首次绑定；身份/企业切换必须同步更新宿主 key，不继承上一企业 URL 查询。`onQueryChange` 可通过 searchUrl 更新导航提示；`onOpen` 在宿主当前上下文检查后 push 已验证 href，原详情重新授权。

## 验证与真实边界

环境 Node `v24.21.0`、锁定 pnpm `10.0.0`；`pnpm install --frozen-lockfile --ignore-scripts` PASS。为独立测试仅运行原 `node scripts/prisma-schema.mjs generate`（端口1、清洁编译环境、不读取 .env、不连接 DB）与 `pnpm --filter @aij/contracts build`、`pnpm --filter @aij/sdk build`，均 PASS；不是重型应用 build。

| 命令 | 结果 |
| --- | --- |
| `TS_NODE_PROJECT=apps/api/tsconfig.json node -r ts-node/register apps/api/src/plugins/ai-itrade/business-search/generate-contract-samples.ts` | PASS；生产 serializer/interceptor/filter 输出真实 JSON 样本 |
| `TS_NODE_PROJECT=apps/api/tsconfig.json node --test -r ts-node/register apps/api/src/plugins/ai-itrade/business-search/business-search.test.ts` | PASS 6/6 |
| `node --test apps/web/app/ai-itrade/_components/business-search/business-search.test.mjs` | PASS 12/12 |
| `pnpm exec tsc -p apps/api/src/plugins/ai-itrade/business-search/tsconfig.json --noEmit` | PASS strict |
| `pnpm exec tsc -p apps/web/app/ai-itrade/_components/business-search/tsconfig.json --noEmit` | PASS strict |
| `pnpm exec eslint apps/api/src/plugins/ai-itrade/business-search apps/web/app/ai-itrade/_components/business-search --max-warnings=0` | PASS |
| `git diff --cached --check` | PASS；仅已有 `._pack` 噪声，无空白/差异错误 |

样本来源是合成 storage rows + 真实生产 parser/serializer/全局 envelope/filter；SQL 与 gate 为明确 test double。前端直接消费此 producer 样本，还经过原 SDK envelope/error transport。范围测试证明原 predicate 被强制注入、scope/assignment 参数与匹配 detail JOIN 存在、外国 enterprise/错误 kind/synthetic 返回被 serializer 拒绝；**未冒称真实 DB 权限过滤已验**。

覆盖 `%`、`_`、反斜杠、引号、中文/emoji/NFKC、80/81字符、分页边界、total/items alignment、默认/末页/空页/越界页、安全字段与文本、原 run/审计失败不返回、受控类型、输入保留、缺身份企业不查询、切换身份/企业清空、abort/晚成功/晚403、同步 host callback 切换、stale navigation、401/403/400/503 与重试。SSR 检查 form/label/submit/focus/mobile CSS 意图；没有声称 1440/390 真实页面或键盘已验。

**NOT_RUN / root 必做**：正式 verify:task/质量门禁、原 owner helper 集成验证、真实 DB/HTTP、全局响应/入口失败审计、1440/390 浏览器与键盘、应用启动与最终访问地址；本 Worker 未启动任何可访问业务服务。不得把候选测试视为正式已接收。

root 真实验收建议：同企业 owner/assigned 成功；外企业/项目/未分配/错 kind/非 active/错 synthetic/无匹配 detail 不进入 items 或 total；特殊标题含 `%_\\'` 只按字面命中；所有非法输入拒绝且选中 kind.list 的审计闭环；分页 count 与结果对齐；撤销 assignment 后原详情拒绝，旧 revision URL 重新授权；审计写失败不返回成功；身份切换后的晚成功/晚403不展示不跳转；1440/390 无横向溢出并支持键盘 Enter/类型/分页/打开来源。

数据库/接口/页面/权限/日志影响：无 schema/migration/DB 写入；新增只读标题搜索 API 与待 root 挂载的组件；权限沿原 view 与 kind.list，不声明新权限；成功/失败沿原 AuditLog，不存 q。无模型、费用、文件、配置或 Admin 外壳变更。

## 精确 patch 与 Writer STOP

候选 patch 从本工作区**暂存区**定向获取，包含且仅包含两个新目录与本文件：

```sh
git -C /Users/lei/orca/workspaces/aij-itrade/ITRADE-B18-SEARCH diff --cached --binary -- apps/api/src/plugins/ai-itrade/business-search apps/web/app/ai-itrade/_components/business-search docs/ai-itrade/execution/b18/C-candidate.md
```

产品源码 patch（仅两个产品新目录、不含本文件）为 82,839 bytes，SHA256 `c02877785fb0116b81f0f49eabf1b6c59ce4a7c6a58b58c1d71314eccf20a587`；暂存差异检查 PASS，未暂存差异为空，24 个新增文件均在允许范围。后续依赖为 root 的原 owner predicate/token、原入口审计、Shell/route 装配与正式集成 Task；不得以下游直接引用本候选为 CODE_VERIFIED。

完成 worker_done 后 **STOP：停止所有写入；root 精确接收后拥有共享装配与正式验证。**

## 总控代码接收

ctx_91dc3e70a422明确STOP后，worker-release证明exited/released；完整patch SHA256 `1cdde2e9c571c150fdfe3da5b2eb7dad26f29591f2ae24959f5340a496c570ef`核对后精确接收。正式登记标题为`IT-B18-C 当前企业业务记录搜索`，`verify:task IT-037-B` / `run-UfiIlh` PASS（API6、Web12、两侧scoped strict、定向lint）。只提交本片两个目录、此记录和本片门禁登记；root共享owner/公共宿主差异不混入。真实DB/HTTP和1440/390产品验收由本批M继续，尚未标完整模块Done。
