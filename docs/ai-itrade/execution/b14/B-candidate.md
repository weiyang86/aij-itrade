# IT-B14-B 文字PDF资料导入与页码来源闭环

候选 Writer：B 唯一 Writer；Linear865-236；Run `run_ea85fb033593`；Task `task_ad086c75fa1f`；Dispatch `ctx_14be2b9af62e`。Worktree `440b3301-71fb-42cf-a741-5b151f50a11b::/Users/lei/orca/workspaces/aij-itrade/ITRADE-B14-PDF-KNOWLEDGE`，分支 `weiyang86/ITRADE-B14-PDF-KNOWLEDGE`。启动时 Orca `baseRef`、实际 HEAD 均为 `cb0284ad30bf7e88bf667b28ed16f581e7f60d02`，未退回 origin/dev；代码前置 B13 `task_0a043fc1c4bf`。候选提交使用本文原名；具体 SHA 由 worker_done 回执给出。

状态：**STOP / CANDIDATE_READY / OWNER_CHECK_PENDING**。仅本卡 API/UI 允许目录与本文新增；未改公共 owner、宿主、registry、schema/migrations、manifest/lock、env。未 push、部署、执行 DB、HTTP 或模型；未创建子 Agent；原 Foundation 无写入。候选不等于正式 CODE_VERIFIED 或负责人接收。

## 实际差异与复用

- `apps/api/src/plugins/ai-itrade/pdf-knowledge/`：严格 DTO、四个 Controller 路由、组合 Service、强类型 `ITRADE_PDF_KNOWLEDGE_OWNER` port、隔离真实 PDF.js parser、错误类型、Controller 合同样本、目标测试及 SQL 建议。复用原 ClientRequest/claims、浏览器 Origin、原三 Guard、插件开关、入口审计和异常 filter；不创建第二个 Gate、身份、文件、知识或运行 owner。
- `apps/web/app/ai-itrade/_components/pdf-knowledge/`：受控 Panel、原 ClientApi/SideEffectFence adapter、校验及内存状态机、局部样式/目标测试。复用 `@aij/ui` PageHeading、既有 business-overview 样式与 Ant Design，不改外壳、导航或宿主。props 为 `api? / enterprise / sessionKey / memberId / permissions{view,operate,manage} / upload? / existingFiles?`；upload 接原 `uploadBusinessFile`，existingFiles 仅接原本人 FileAsset 清单。无 API 明确显示未接线；不预填解析正文。
- `schema-proposal.sql` 只有建议；新增 metadata UUID、原 FileAsset TEXT 列中的 UUID 值、原知识 documentId CUID 与 sourceRevision、checksum、parserVersion、页范围、scope/member/操作者/幂等/时间。引用原表/FK，不保存正文或文件 bytes，不改变原版本。root 独占审查/实际迁移。

## 冻结合同与真实解析

base `/client/plugins/ai-itrade/pdf-knowledge`：GET `imports?enterpriseId&page&pageSize`（默认 20、最大 100）、POST `imports`（仅 enterpriseId/fileAssetId/documentCode/title/idempotencyKey）、GET `imports/:id?enterpriseId`、GET `imports/:id/source?enterpriseId`。导入 id 是 UUID，与知识 CUID 分别校验。固定审计事件 `enterprise-knowledge.pdf-list/pdf-import/pdf-read/pdf-source`，kind 复用 enterprise-knowledge。

`owner.port.ts` 已在启动后 20 分钟内交 root：context 只带真实 request/冻结 claims/enterpriseId；prepare 原 Gate 核验并结束事务后返回可信 bytes/file/checksum/scope，或完整核验后的 replay；Service 校验 bytes/checksum、MIME、PDF header 与输入绑定，再在业务事务外解析；commit 原 Gate 重检同会话/成员/企业、原文件实际 checksum/资格和知识 manage，并在同一事务由原 owner.create 与 metadata 一起提交。幂等锁/指纹/冲突、list/detail/source/replay 的当前原文件及原准确不可变版本核验均属于唯一 root owner。source 只从原不可变知识版本读取正文；原查询继续检索同一原知识 owner。

parser 固定 `pdfjs-dist@6.5.438`（继承启动基线，未选新平台/改依赖），输入 stdin 原字节、无 shell、子进程 `env:{}`、96MiB V8 heap、512KiB 输出上限、10 秒硬终止、同实例最多 2 个解析。内联 ESM 不依赖 dist 复制 `.mjs` 资产；仅使用包内标准字体，global fetch 拒绝外部资源；getDocument 关闭 eval、worker fetch、字体渲染、系统字体、XFA 和流/自动抓取，始终 loadingTask.destroy 清理。未读取 URL、运行 PDF 脚本或调用模型/OCR/摘要。

有效限制取原 owner 更低值，硬封顶 5×1024×1024 bytes / 20 页 / 50000 UTF-16 / 64×1024 UTF-8 bytes。加密（含无需口令即可读的 owner-only encryption）、损坏、无字、页/字符/字节超限、超时、资源耗尽分别拒绝；不截断。每页提取后规范化，最终正文使用与原 create 同一 JS trim，再按该最终字符串计算页范围；首尾/内部空页范围可相等，Unicode surrogate pair 的 offsets 按 UTF-16。

UI 上传后才提交 FileAsset ID，不传客户端正文。普通失败保留编号/标题/待选文件和原幂等 key；重试同一 key。跨 session/member/企业/rights 的组件 key 清空；pagehide/隐藏页清空并中止，旧列表/来源/上传响应不能回填；401/403 清空并保持拒绝。原文打开依次 read/source 核验，核对准确 revision/checksum/页范围，按页切出原版本文本，空页明确说明。

## 验证结果

依赖准备：本 Worktree `pnpm install --frozen-lockfile --ignore-scripts`，独立目录，无共享 node_modules；`pnpm exec prisma generate --schema apps/api/prisma/schema.prisma` 只生成本地 client，无 DB 连接或 schema 变更。Node v24.21.0 / pnpm 10.0.0。

- `TS_NODE_PROJECT=apps/api/tsconfig.json node --test -r ts-node/register apps/api/src/plugins/ai-itrade/pdf-knowledge/*.test.ts`：**12/12 PASS**，0 skip。真实 PDFKit 合同/提单/发票两页字节；首尾/内部空页；真实 CMap 中文/astral UTF-16 回切；实际 50000 字符与 64KiB UTF-8 拒绝；5MB/21 页/原 owner 更低限制；损坏/两类加密/无字；两个真实子进程在虚拟时钟触发配置 10 秒截止后 SIGKILL、释放并发名额；实际 CommonJS 编译产物解析成功且无需 `.mjs` 复制。Controller/DTO 样本及 Service owner 委托/缺 provider/Origin/越权拒绝另覆盖。
- `node --test apps/web/app/ai-itrade/_components/pdf-knowledge/pdf-knowledge.test.mjs`：**5/5 PASS**，0 skip。直接消费实际 Controller/DTO `contract-sample.ts` 输出的非空/空/分页/详情/source/error；准确路由与 POST 白名单；旧拒绝 fence；失败保留与同 key 重试；迟到上传/列表/source 隔离；缺接线/权限/分页/原页码呈现。
- `pnpm exec tsc -p apps/api/src/plugins/ai-itrade/pdf-knowledge/tsconfig.json --noEmit`：PASS。
- `pnpm exec tsc -p apps/web/app/ai-itrade/_components/pdf-knowledge/tsconfig.json --noEmit`：PASS。
- `pnpm exec eslint apps/api/src/plugins/ai-itrade/pdf-knowledge apps/web/app/ai-itrade/_components/pdf-knowledge --max-warnings=0`：PASS。
- `git diff --cached --check`：提交前通过。实际 staged 路径只在授权范围。

所有 owner double/React 静态渲染测试明确仅为端口/状态/序列化验证，不是 DB、HTTP、真实浏览器或原 Gate 接收证据。API/UI 接入地址没有在本 Worktree 启动。

保留失败：首次局部 tsc 因 fresh Worktree 未生成 Prisma client 失败，生成本地 client 后通过；首次真实 Unicode 超限 fixture 因文字在页面可视区域外被 PDF.js 忽略而未触发预期，改为页内小字号字节并重测通过；一次动态 require 测试写法触发 lint，改用 createRequire 后通过。`pnpm verify:task IT-B14-B` 返回 usage/exit 2，原 registry 仅接受 AF/IT 数字编号；root 已明确本卡正式编号 **IT-008-J**，由 root 登记并在集成后执行，明确授权先按局部 strict/lint/目标交候选，不伪称已跑正式 verify。Git 自带 AppleDouble `._pack-*.idx` non-monotonic index 警告仍在，未改共享 Git 存储；status/HEAD/候选提交可回读。

## root 接收与人工验收

root 接唯一 provider、原 Gate 固定事件/manage 与审计、原 owner 事务/幂等/历史资格、实际 metadata 迁移、Controller/Service/parser 注册、公共宿主及原上传/知识检索入口。公共 filter 需受控透传 `PDF_REJECTION_CODES`、PDF_BUSY、PDF_OWNER_UNAVAILABLE；另已发现原 SDK createClientApi 对非 2xx 取消响应体、只保留 status，会丢失 PDF 原因，已交 root 修复原 SDK 的安全错误码合同。本模块没有复制认证 fetch。

root 独占正式 `IT-008-J verify:task`、已核验隔离 DB、真实 HTTP 与 1440/390 页面成功/拒绝路径：本人真实文字 PDF 导入→metadata 与原文档/准确原版本同 tx→列表/页码回切→原企业知识检索；同 key 重放不新建文档、不同指纹冲突；成员/会话/权限/企业切换，跨本人 FileAsset、删除/失效/内容 checksum 改变、原知识版本不可读、并发请求及解析超时均拒绝且无额外正文。解析器无模型调用，本卡无模型验收前置。

Writer 已完成改动自查，不冒充独立 Review；交接后停止写入，等待总控精确接收，OWNER_CHECK_PENDING 保持。
