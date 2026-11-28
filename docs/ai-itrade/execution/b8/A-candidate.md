# IT-B8-A 贸易文本识别与人工更正版本闭环

候选状态：TARGET_VERIFIED / OWNER_CHECK_PENDING；仅本卡候选，不是总控集成、正式 Done 或真实模型成功。起始业务 dev `8ff93eb480c20c3dd3e8660f93968e923bf4ee8b`，无继承差异；Run `run_ea85fb033593`，Task `task_b2a0c1ee4764`，Dispatch `ctx_6a3cd80e8198`，独立卡 Linear865-187，父145/147/130依赖不变。唯一 Writer A，注册 worktree `440b3301-71fb-42cf-a741-5b151f50a11b::/Users/lei/orca/workspaces/aij-itrade/ITRADE-B8-TRADE-RECOGNITION`，identity `wt2:local:85e02301-d9e6-4e2d-85c7-2d0283d514c9`，分支 `weiyang86/ITRADE-B8-TRADE-RECOGNITION`。B8开工2026-11-28 20:16:28北京时间，硬截止2026-11-29 06:00；10分钟内通过邮件 `msg_0779c1ba1a46` 交出最小 API/SQL/原文档事务内 writer port，root于 `msg_4f9336d60126` 确认，按其报告来源补充稳定Trace引用，邮件 `msg_339aef203932` 明确 `trace_id` 列。

## 实际差异与复用

新增 API 目录 `apps/api/src/plugins/ai-itrade/trade-recognition/`：`model.port.ts`、`documents.port.ts`、`recognition-output.ts`、`recognition.dto.ts`、`trade-recognition.service.ts`、`trade-recognition.controller.ts`、`trade-recognition.test.ts`、局部 `tsconfig.json`、`schema-proposal.sql` 与 `README.md`。固定模型token `ITRADE_TRADE_MODEL`、Prompt `itrade-trade-recognition/v1`；所有模型工作仍交原 AiCenter/Run/Trace owner。业务表建议只存原Run/Trace/源版本关联、不可变结构化建议/解析拒绝与人工复核来源，不复制运行状态、队列、执行或消耗账本。

新增 Web `trade-workbench/recognition-{types,api,state}.ts`、`recognition-panel.tsx` 和 `recognition.test.mjs`。现有 `documents-types.ts` 仅新增可选宿主 `recognition` port；`trade-documents-panel.tsx` 仅挂独立识别Panel及安全的保存后原文档重读回调，原人工报告Panel保留。继续复用现有受控组件样式、SDK/SideEffectFence、宿主permissions/sessionKey，不新增身份/菜单/外壳/HTML注入/本地持久化。另新增本记录。

三类 `contract/invoice/packing-list`，单据UI映射packing-list。严格JSON拒绝未知/重复键、代码块、解释文字、非JSON、不支持类型、无精确证据、歧义重复quote和超限；summary<=2000、fields 1–16、label<=80、value/quote<=4000，服务器按精确保存原文计算UTF-16 `[start,end)`，重复quote必须明确一基occurrence。人工摘要/字段/分类另存review，可增删改人工字段；原模型建议/证据保留，人工文档字段通过原owner标manual。

POST从服务端保存版本读取text，不接受客户端原文；幂等key含project/enterprise/workspace/record/requester边界，源版本变更复用原key为409。先短BusinessAccess准入并提交，再调用原model，之后独立短BusinessAccess重验及结果关联；无模型等待长事务/行锁。GET列表/单条从原ai_agent_run投影实时status（含unknown/未绑定null），不重新发起模型；POST refresh复用原Run/read或原key，只有原requester能刷新其成员绑定Run。未知/失败不自动换键，新付费请求须明确点击；模型解析失败保留真实原运行状态与消耗，不能人工采用为成功建议。每次读取/保存都经原BusinessAccess和原记录可见性SQL；结果提交后原owner再授权/审计，不审计成功不返回业务结果。

Review依赖 `ITRADE_TRADE_DOCUMENT_WRITER.appendReviewedVersion(scope,id,{expectedRevision,draft,step})`，必须直接使用同一个scope.tx的原TradeDocuments owner。旧源/新版本/已复核再次写入均409；迟到模型只关联历史源，不写当前文档；人工review、原document新version和原AuditLog原子提交。原文与step来自服务端历史源，不接受客户端替换；当前Workspace/企业/ScopedRecord本人或Assignment范围继续由原owner控制。Web身份/企业/记录变化清空并丢弃旧响应，同身份权限或API变化保留输入；401清私有状态、403保留同身份草稿交宿主重验，取消不伪造401。脏文档禁止识别写回，脏review不会被刷新/历史替换；保存后仅在原文档session仍无草稿/请求时自动重读。

## 验证与真实边界

Node `v24.21.0`、pnpm `10.0.0`。独立目录 `pnpm install --offline --frozen-lockfile --ignore-scripts` 通过，未共享node_modules或上传目录；现有 `node scripts/prisma-schema.mjs generate` 通过，仅本地当前schema编译，runner禁止读取环境文件并使用端口1占位地址，不连接数据库。仅本地生成contracts/sdk忽略产物供类型解析；未重型构建/全量历史认证。已读已安装Next use-client指南并维持原受控客户端边界。

- `pnpm --filter @aij/api exec node --test -r ts-node/register src/plugins/ai-itrade/trade-recognition/trade-recognition.test.ts`：15/15通过。覆盖三类保存源、精确/重复/UTF-16引用、严格拒绝、幂等/409、范围选择传递、准入/结果两次门禁、模型IO不在事务、审计失败不输出、原writer同事务版本关联、迟到结果、wrong Prompt/Run/Scope。
- `node --test apps/web/app/ai-itrade/_components/trade-workbench/recognition.test.mjs apps/web/app/ai-itrade/_components/trade-workbench/trade-documents.test.mjs`：32/32通过（新增识别16项，原文档16项）。覆盖脏输入、权限变化、旧身份响应/拒绝、错误企业/记录/证据、401/403/取消、同key不确定重试/明确新付费请求、版本冲突、真实确认回调、原建议与增删人工字段独立、原文档/文件历史与报告Panel保留。
- `pnpm --filter @aij/api exec tsc -p src/plugins/ai-itrade/trade-recognition/tsconfig.json --noEmit`：strict通过。
- `pnpm --filter @aij/web exec tsc -p app/ai-itrade/_components/trade-workbench/tsconfig.json --noEmit`：局部strict通过。
- `pnpm exec eslint apps/api/src/plugins/ai-itrade/trade-recognition apps/web/app/ai-itrade/_components/trade-workbench/recognition-* apps/web/app/ai-itrade/_components/trade-workbench/documents-types.ts apps/web/app/ai-itrade/_components/trade-workbench/trade-documents-panel.tsx --max-warnings=0`：通过。
- `git diff --check`：通过；最终暂存diff再次检查。既存AppleDouble `._pack-*.idx` non-monotonic警告仍在，未删对象/改共享.git。

首次本地strict缺SDK类型产物，生成独立忽略产物后解决；首次API测试有测试getter被assert narrowing为never的TS2339，已修正；首次定向lint指出正则一个多余转义，已修正。最终无失败/跳过用例，未隐藏早期失败。

测试替身边界：API采用内存SQL/访问/事务回滚/模型替身，验证调用合同和拒绝传播，**没有证明原认证、成员停用/撤权、ScopedRecord/Assignment的真实DB授权**；Web为控制器与React静态渲染，**没有浏览器页面/布局证据**。原文档16项沿用其现有测试替身。没有实际PostgreSQL事务/FK/trigger/锁验证、数据库写入、HTTP/Origin/CSRF集成、真实Provider/队列/用量或收费请求、报告来源重读与下载链验收；没有启动服务或可访问地址。没有读取/复制.env.local、私有test配置、真实凭据/客户资料；没有改schema/迁移/registry/锁文件/module/公共路由/Guard/模型owner/环境/正式队列/原Foundation。

## 总控接线、验收和交接

具体接口、SQL建议与原owner方法抽取方式见 [API README](../../../../apps/api/src/plugins/ai-itrade/trade-recognition/README.md)。root负责新表Prisma/schema/迁移（含trace_id）、固定Trade Agent/Prompt桥接、module/provider/controller注册、6个BusinessAccess event allowlist及审计POST方法、Entry拒绝记录的params.id关联、原TradeDocuments事务内writer，以及现有Web宿主SDK/模型permissions装配。root还负责原TradeReports版本化来源投影：AI识别复核后的新报告不能继续标“未进行AI识别”，旧报告所有字节/快照保持不变；此候选未越界改report owner。无新增日志writer，识别成功/拒绝审计归原AuditLog；HTTP 403/404/409及模型410/429的最终公开形状需原Filter接线后真实核验。

人工验收由root在已核验隔离test依次执行：三类合成原文保存→新识别→原Run/Trace/真实消耗→严格引用定位；同key重试同Run、错expectedRevision409；匿名401、跨企业/他人未分派/失效会话/停用成员/撤权拒绝及审计失败不输出；等待中人工新版本不被迟到建议覆盖；review追加原版本→重开识别/源版本/人工版本→新来源报告重读/下载→原文件授权取回/旧报告字节保持。最后执行正式verify:task与适用门禁、1440/390真实页面；没有可用模型权限或文件无提取文本时明确拒绝，不能使用Mock/OCR空结果冒充真实成功。

候选本地提交标题逐字 `IT-B8-A 贸易文本识别与人工更正版本闭环`，SHA由最终worker_done回报，文内不自引用。无push、无dev/远端/正式队列修改，正式verify:task和root集成仍待完成。Writer候选交回后明确 **STOP**，不续跑、不自己Done；总控可精确接收候选diff，出口 OWNER_CHECK_PENDING 由负责人确认。
