# IT-B11-D 企业资料管理与来源问答装配

状态：独立候选已完成，交回 root 集成；不是 211 Done、CODE_VERIFIED 或负责人接收。Writer D 在候选提交和一次 worker_done 后 **STOP**，不继续写原 owner、公共宿主或父依赖。

## 身份与来源

- Linear865-211；Run `run_ea85fb033593`；Task `task_0b64fabc4a5f`；Dispatch `ctx_27dfaad75848`；前置 `task_448734872ff0`。
- 已完整读取主仓 B11 `CONTRACT.md` C1；起始 SHA `29f5c7576ac38a953eef5c35276038c0809deeac`。
- 已登记 worktree `440b3301-71fb-42cf-a741-5b151f50a11b::/Users/lei/orca/workspaces/aij-itrade/ITRADE-B11-ENTERPRISE-KNOWLEDGE`；分支 `weiyang86/ITRADE-B11-ENTERPRISE-KNOWLEDGE`，起始干净。候选提交 SHA 由 worker_done 交回，不在文件内自引用。
- 定向源码核验：原 `aij-ai/ai-knowledge.service.ts`、controller/dto、`ai-knowledge-retrieval.ts`、`knowledge-citation.ts`、`knowledge-csv-parser.ts`；原客户端 `client-knowledge-api/manager/questions/questions-page/citation`；原 BusinessAccess/SideEffectFence/业务页面组件。未读写 Foundation、凭据或数据库。

## 实际差异与边界

仅新增 `apps/api/src/plugins/ai-itrade/enterprise-knowledge/**`、`apps/web/app/ai-itrade/_components/enterprise-knowledge/**` 和本记录。

- API：独立严格 DTO、Controller、Service 和结构化原 owner port。固定 `enterprise-knowledge` 事件复用 `ITRADE_BUSINESS_ACCESS`，企业到 Workspace 及身份只接受 Gate 服务端结果；owner 接收同一 tx/live claims，固定本人可见。没有另存知识正文、文件、问题、Job、Run、成本或审计。
- 受控 UI：授权企业 props，文本/Markdown/CSV 导入、新建/列表/原文/编辑/停用、`expectedUpdatedAt` CAS、词项检索、位置/版本/当前来源、本人问题历史和原异步问答接口。原 QuestionDisplay、CitationDetails、类型、SDK/fence、PageHeading、Ant Design 和现有样式复用。没有新认证外壳或通用知识组件。
- 当前引用含原文 UTF-16 位置、原 `updatedAt`、当前文本 checksum；打开来源时验证精确切片和 SHA-256。CSV 位置对应原 parser 的 `Row N` 文本，不伪称上传文件字节位置；`updatedAt` 不是不可变历史快照。
- 空/加载/失败/只读、409 保留草稿、明确读取和人工合并后采用新 CAS、401/403 全清、404/409/410 清来源/答案、身份/企业/权限 key 更换清空、迟到响应丢弃、blur/hidden/pagehide 清空均已覆盖。原生文件选择器可在返回后发起全新授权的导入，不恢复旧资料。
- `questionsEnabled` 默认关闭，无默认模型请求、自动轮询、自动重试收费或 Mock 成功。本人历史/手动刷新保留原七天合同。原文历史版本入口尚未装配。

数据库/schema/migration/registry/锁/env/共享路由/host/BusinessAccess/SDK/原 owner 均无修改。候选新增接口尚未注册，产品访问地址未启动。审计与权限只能由 root 原 Gate/owner 同事务兑现，D 未把 port 协作者测试当成真实授权/提交证据。

## 已交 root 的不可省略缺口

精确冻结合同见 API 目录 `owner.port.ts` / `types.ts` / `OWNER-PATCH.md`；首轮已通过 Orca `msg_be3da5681052` 交回，root 在 `msg_5c24006ae229` 确认接续。

原文档列表/检索按 Workspace 共享；原 getQuestion 及幂等查找漏 member 限定；原写入另开 tx，不能 public-method forward。root 必须补本人过滤、原 manage/query/aij-ai 生命周期、live session、企业映射与共享旧接口旁路隔离，并在同一 Gate tx 调原 owner。原资料 GET/位置/当前版本、本人历史列表缺口也由原 owner 补齐。

原直接 AiModelExecution 的 knowledge Job 不等于本批受预算约束的 AiCenter Run/Trace/Budget 路径；模型网络必须在事务外，提交时同事务重验会话/成员/企业和精确来源版本。撤权、停用、删除或版本变化不得读回旧答案/来源。root 明确允许前，保留问答关闭；若需要三阶段问答/不可变版本扩展，由 root 提供新合同后独立接续。

## 验证与失败修复

环境 Node `v24.21.0` / pnpm `10.0.0`。独立执行 `pnpm install --frozen-lockfile --ignore-scripts`；本地生成 Prisma Client 并仅构建既有 `@aij/contracts/@aij/sdk/@aij/ui` 供目标测试，未访问 DB，没有共享 node_modules。

| 命令 | 最终结果 |
| --- | --- |
| `TS_NODE_PROJECT=apps/api/src/plugins/ai-itrade/enterprise-knowledge/tsconfig.json node --test -r ts-node/register apps/api/src/plugins/ai-itrade/enterprise-knowledge/enterprise-knowledge.test.ts` | 5/5；严格输入/可信 tx/owner 冲突拒绝/origin/audit metadata/原 CSV 与三主题词项检索 |
| `node --test apps/web/app/ai-itrade/_components/enterprise-knowledge/enterprise-knowledge.test.mjs` | 10/10；SDK fence/readonly/409/CAS/切片 checksum/删除停用撤权协作者拒绝/迟到响应/七天拒绝/原请求键 |
| `pnpm exec tsc -p apps/api/src/plugins/ai-itrade/enterprise-knowledge/tsconfig.json --noEmit` | PASS，局部 strict |
| `pnpm exec tsc -p apps/web/app/ai-itrade/_components/enterprise-knowledge/tsconfig.json --noEmit` | PASS，局部 strict |
| `pnpm exec eslint apps/api/src/plugins/ai-itrade/enterprise-knowledge apps/web/app/ai-itrade/_components/enterprise-knowledge --max-warnings=0` | PASS |
| `node --test apps/web/app/ai-itrade/_components/enterprise-knowledge/enterprise-knowledge.browser.test.mjs` | 14/14，真实 ReactDOM + 合成 API 协作者；1440/390、原生 Tab/Enter、原文来源弹窗、409 输入保留、身份/权限清空、空/失败/只读/旧响应 |
| `git diff --check` / 提交前 staged diff 检查 | PASS |

浏览器产物：`.artifacts/enterprise-knowledge/dist/run-knVyrq/results.json`、`1440.png`、`390.png`；两图已实看，长企业/资料名无横向溢出。静态检查器测得 1440 viewport/1425 scrollWidth、390 viewport/375 scrollWidth、overflow 均空。该测试只启动并关闭自身临时 loopback 静态服务与 Orca tab，没有启动产品 API/Web。

失败已修复：首个 API 断言将 DTO 实例与 plain object 作严格比较，改为字段投影；初次 UI 测试缺独立构建的现有 workspace 包，按原 build scripts 补齐；浏览器最初 bundle 的整对象 DefinePlugin 替换让原 clientApi 箭头表达式生成非法 JS，改为逐环境键定义，并加入 bundle 语法检查。最后完整浏览器检查通过。Git 一直输出共享 object store 的既有 `._pack-*.idx non-monotonic index` 警告，但 status/diff/HEAD/提交命令正常；未改动该共享 Git 文件。

未运行：正式 `verify:task`（root 注册/集成后执行）、真实数据库/HTTP/宿主页、原 owner 成功/拒绝、原 Job/Run/Trace/预算/并发提交 fence、历史版本、旧 Workspace 共享接口隔离验收。无真实付费模型调用；无全量重型构建。自查不是独立复核。

## root 接收后的人工验收

1. 先按 OWNER-PATCH 补原 owner/Gate/provider/route/host，保留原知识权限，确认企业映射与本人范围，两个企业/两个成员交叉拒绝。
2. 导入 `fixtures/three-topics.csv` 与 `synthetic-support.txt`；新建、分页、原文、编辑/停用实际成功，非法格式、超限、跨成员/企业真实拒绝。
3. 双标签编辑制造 409，确认草稿保留、读取新原文后才可明确采用新版本并人工合并。
4. 三主题分别检索“售后响应时限 / 样品交付周期 / 付款结算条款”，打开来源核对切片/更新时间/SHA；无关问题须缺少依据。
5. 停用、删除、撤权、改版后，旧检索/问答/引用重读真实拒绝；原共享 Workspace 路径不得绕回企业私有资料。
6. 本人历史按七天可见，其他成员/超期拒绝；在真实身份/企业切换与迟到响应下不泄露旧数据。1440/390 和原生键盘在正式宿主复验。
7. 只有原 Job/Run/Trace/Budget 和提交前同事务来源授权真实门禁通过后，才明确打开 questionsEnabled；模型等待不得占 Gate 长事务。

下一依赖为 root 的原 owner 桥接、版本/私有隔离与宿主集成，以及正式 verify:task/真实成功拒绝证据。D 不修改父卡依赖、正式队列、registry、不 push。候选可精确 cherry-pick；Writer 交回后停止。


## root正式接收补记（2026-11-29）

原Writer已明确STOP且Orca回读exited/released，总控精确接收并作必要合同修复。正式 IT-024-D/run-GWSgki PASS；真实证据、边界、来源与未测见[M3-integration.md](M3-integration.md)。本地集成SHA及Task以总控回读为准，候选历史未测记录保留、不冒充当时已通过，父卡和负责人接收保持。
