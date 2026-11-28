# IT-B7-C 企业贸易文档人工复核报告与历史导出闭环

Linear865-184；Run run_ea85fb033593；实现task_7b7f006141bb/ctx_ee6062f9bb89，注册worktree ITRADE-B7-TRADE-REPORTS；起点e019fda，候选28c988e1a7a09ee2f16b4b720f507a6a92b2fb78，已明确STOP/released。总控接收task_35f29db8c3a1；B6企业文档真实集成和安全门禁为已通过前置，不依赖本批模型成功。E独立验收脚本task_072fe7ae12a3/ctx_d917b51da2c7，候选03e02ed亦STOP/released，只交真实验证工具，不冒充模块实现。

## 交付范围

入口 http://127.0.0.1:4775/ai-itrade/trade-documents 。选择有权查看的企业文档，从服务端已保存版本（含旧版本）创建“人工复核报告”JSON不可变快照；保存、历史、详情、刷新/重新登录恢复及独立导出权限下载。报告包含当时企业归属、原文/人工转录、人工字段、源版本、操作者与时间。明确标记未进行AI识别或风险分析。未保存输入不进入报告，报告不能冒充OCR、合规或风险结论。

复用原ScopedRecord、B6可信企业与本人/分派范围、原会话/成员/账号状态、原AuditLog；FileAsset仍为唯一文件真值。报告只引用受控原文档，不复制存储、对象键、文件字节或公开URL。原文件取回仍走B6既有独立资格与内容校验，报告存在不额外授予原文件下载权。保存与原审计同事务；导出待审计成功提交才发JSON headers/bytes。

总控审查第42最小增量迁移，唯一键(record, sourceRevision, formatVersion)、原版本与成员FK、JSON类型/格式约束；补齐D发现的TRUNCATE不可变缺口，UPDATE/DELETE/TRUNCATE统一statement触发器拒绝。通过本项目55440/ai_itrade_test身份/容器/卷保护入口deploy并重复执行通过，未reset或复制真实库。schema、公共module、宿主、二进制下载adapter均root独占装配。

## 验证与证据

- `PATH=/opt/homebrew/opt/node@24/bin:$PATH AIJ_VERIFY_WRITER=IT-024-A pnpm verify:task IT-024-A`：**PASS**，`.artifacts/verification/IT-024-A/run-eK2C44/`。13 API目标、报告/原文档/原受控组件及SideEffectFence回归、完整API及Web类型、定向lint。初次登记显示名“完整闭环”与Linear正式名存在措辞差异，已将登记显示名改为本标题；功能/命令/门禁未变，原PASS原件不改写。
- `.artifacts/itrade-test/B7-trade-reports-http.json`：**682真实检查、6次真实登录PASS**。两企业三角色、源版本1→2与旧快照不变、并发幂等、报告列表/详情/JSON字节与hash、真实重登；401/403/404/DTO400、跨企业/跨用户/跨记录、失效成员/撤权、明确分派撤回、原审计故障保存回滚及导出零报告正文；每次请求CID在原AuditLog恰好一条。UPDATE不可变真实PG23514回滚，TRUNCATE保护以迁移与数据库触发器定义核验，不声称执行了reset。
- E脚本初次将稳定fixture逻辑ID误当既有实际membership主键，在16检查/0登录时安全停止；root按原(memberId,workspaceId)唯一键获取真实主键并核验原role/status，不改库ID或放宽预期。后续实际PASS保留失败记录，不把脚本初次失败写成产品已通过。
- 原生`B7-business-pages.json` **10组PASS**：选旧版本1、实际保存/幂等历史及JSON原生下载内容一致；真实200报告响应延迟，切换真实账号后旧Blob下载0，非超时取消；重新登录再导航恢复旧报告。定位器错误曾令页面脚本中止，修正后仅接续报告段，不重复模型调用。
- `B7-layout.json` **14项、8张双模块截图PASS**：1440/390，无页面或未受控控件溢出；窄屏原五步导航使用有界横向滚动，实测能滚到最后标签，Tab/Escape可用。初次度量错误把有界滚动内按钮当页面外溢，保留失败原件并在证实容器overflow:auto/文档宽度正常后修正测量。未改产品样式降低验收。

当前页面证据基于2b26062加B/C候选工作区，最终干净提交运行SHA与截图单独记入B7最终索引。未变的B6原文件PDF上传/下载字节、旧响应保护、邮箱/企业/启停等有效证据复用，批末按必要范围再冒烟，不反复重型构建。

本卡仅企业人工复核报告与历史导出CODE_VERIFIED；145/147/完整TRD-02、模型识别、贸易风险、物流建议、完整115均未据此Done，blockedBy不变。无push/部署。凭据/Token/真实文件未入Git、截图或Linear；批次仍待负责人OWNER_CHECK_PENDING。

## 截图发现后的必要版面修复

集成b2d5073后审阅原生1440截图发现报告`dl.facts`继承全局`grid-template-columns:100px 1fr`，第一份元数据只有100px宽而其余行宽，虽然页面不外溢仍影响阅读。184临时重开；root在原已STOP的C范围加组件内单列声明，不修改globals或Foundation外壳。正式补门禁`AIJ_VERIFY_WRITER=IT-024-B pnpm verify:task IT-024-B` **run-PDucjs PASS**：45 Web目标、完整Web类型、实际1440/390/14项/8截图及每个报告事实行等于其容器全宽、定向lint。未变API/迁移/682HTTP明确复用run-eK2C44，不重复模型或登录套件。实际截图复核确认字段宽度正常；这是原C片段必要修复，不新增实现片段或扩大父卡范围。最终提交及重启后截图在B7收口标记，失败/发现历史保留。
