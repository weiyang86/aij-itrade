# IT-B19-M 挂载恢复导入修正集成验收

865-268 / `task_aee755d028ab`，root唯一Writer。开工15:46:07 CST，原硬截止21:46:07保持。B18基线a05226e、task_5db5fbbec3be CODE_VERIFIED/OWNER_CHECK_PENDING不反填接收。Lexar掉载至19:58恢复，Git AppleDouble可逆隔离、原对象连通性、项目孤儿进程归属与恢复详BATCH-20261201-B19.md；原Foundation和其他项目未动。没有push/部署/自动续批。

## 本批实际交付边界

仅一个新增完整业务切片：本人导入失败行修正/受控重试；Q是工具，M是集成，不算三个产品模块。知识分块索引A/B、营销洞察方案C因恢复时已过T+4而未实施，不冒称有后端/页面或真实模型验收。向量/embedding及完整131/132/135/136/139/141/142、112/113前置仍保留。

实际入口：[行业主题资料](http://127.0.0.1:4775/ai-itrade/industry-catalog)。使用本项目真实邮箱身份选授权企业→本人导入批次→查看逐行结果→invalid行“修正失败行”→重填允许字段→确认→历史→准确来源。URL的enterpriseId/correctionRowId经原routeId筛选，每请求仍验证原企业/本人/knowledge.manage，POST再operate。普通成员不能读取别人失败行，原成功行和成功修正不能覆盖；同key同输入重放，改输入/CAS/第四次409。原失败正文没存过，不能伪造自动恢复。修正元数据和原资料/版本/审计单tx，原批次所有字节和计数保持。

API GET/POST `/api/client/plugins/ai-itrade/catalog-corrections/rows/:rowId`，以及GET `/rows/:rowId/attempts/:attemptId/source`已接真实owner。详情是有界最多3次的attempts数组，非伪造分页或全局统计；严格生产DTO/统一envelope、错误码、ISO日期、ID及源SHA256。无新增文件/正文/权限/审计/model真值。

## 数据、开关与门禁

root审查唯一迁移`20261201203000_ai_itrade_catalog_corrections`：原row FK、准确知识版本复合FK、每行序号/key唯一、一个成功尝试部分唯一索引、状态/空值/摘要约束；不改旧表或旧资料。原目标保护每次复核127.0.0.1:55440/ai_itrade_test、身份、容器、卷，65迁移部署及重复部署均PASS，无reset/复制库/覆盖历史授权。Worker未写DB。

D正式IT-012-B/run-25v6BE、Q IT-004-U/run-HHUwaH、M IT-004-V/run-x1CldH PASS；M包括原catalog/API与原UI回归、完整API源码/测试及Web类型、真实HTTP/原生证据和本批精确lint。未重型build、无关全套登录或付费套件。D第一次正式失败为测试发现器显式收进`._*.test.ts`二进制伴随文件，按原tsconfig同一排除规则修复，不降低业务断言。原生工具第一次选择器转义错误未到业务提交，改读真实批次ID并正确等待，后续完整通过；失败记录不冒称产品成功。

最后截图发现D加载态p内嵌Spin生成div，触发两条同源React HTML错误。root将容器改为div，补正式IT-004-W/run-3GnPD4 PASS：7前端目标、完整Web类型和本批精确lint；未重复未变API/模型/HTTP套件。修复折入本root M本地提交，先前3f500c6的两PNG及console保存为修复前证据，最终从新的干净HEAD启动、新页面确认console无错误并重新逐张目视，不以旧截图封口。

60真实HTTP、7组PASS：失败/成功、重放、上限、并发、去重、准确版本/重登、匿名/越权/跨企业/用户/当前撤权、源停用、原SQL全字节比较及CID/审计原子回滚。原生PASS：原按钮选行、键盘确认、失败输入保留、保存、原文、刷新、真实退出重登。完整未变会话/成员/历史业务保护复用已有有效证据；本批未新增真实删除或请求进行中撤权竞态实测，目标测试与原owner证据另列，不隐去未测。

界面仅在真实HTTP PASS后，通过原私有test配置增加`AI_ITRADE_CATALOG_CORRECTIONS_ENABLED=true`并重启本项目宿主；回读其他配置逐项相等，DB/JWT/Cookie/SMTP/存储/模型隔离未覆盖。隐藏入口不是权限，API始终由原Guard/owner决定；没有静态新菜单或新增普通角色权限。

## 收口、服务与证据

D/Q均明确STOP且Orca回读succeeded/exited/released；root精确分三卡提交，最终SHA和干净工作区、实际runtime.sourceSha、API READY、授权页面及逐张1440/390 PNG目视以忽略`B19-final.json`与`B19-screenshots.json` PASS为准。没有最终PASS不得声明最终环境已收口。逐卡SHA见最终索引，避免文档自引用SHA。负责人出口OWNER_CHECK_PENDING，不代表负责人正式接收。

模型原owner实读42/44槽，原硬上限1元；含预留0.119120元、未结预留0.028384元和历史unknown保留。B19新增请求/Run/Token/计提/费用均0，供应商账单仍未报告，不写成供应商账单零费用。Node24.21.0、pnpm10.0.0、Next16.4.5保持。

保留Web4775/API4776、SMTP4777、PG55440；仅本项目忽略配置。状态与复现：

```sh
node scripts/ai-itrade/test-database.mjs check
node scripts/ai-itrade/test-database.mjs status
node scripts/ai-itrade/test-smtp.mjs status
curl -fsS http://127.0.0.1:4776/api/ready
```

Web/API用`node scripts/ai-itrade/test-host.mjs stop`停止（原归属保护，须确认旧manager退出后才`start`）；没有status子命令，状态看忽略runtime.json和实际READY/页面。SMTP用test-smtp.mjs start/status/stop，仅回环不外发。测试库经check确认标签/容器/卷后仅`docker stop ai-itrade-test-postgres`保留卷，恢复用test-database.mjs up；无通用stop子命令，不reset。不要停止其他项目进程。清洁最终HEAD后再启动、读READY并重开授权页面截图，启动请求本身不算就绪。

工程预算实际远低于18小时：仅D/Q两个短Worker、root恢复/装配/验收；按D/Q/M三个卡、root共享及最终验收两个片段共不超过4个片段核算，未扩功能。磁盘不可访问的等待不算有效工程投入，六小时墙钟截止不变。

产品工程完成度仍粗估约70%（68%–72%），沿冻结范围B18估计；本批仅减少导入修正这一项业务缺口，未重新盘点全部父卡。去重叶卡率按最终Linear全量实际parentId回读保存B19-final.json，工具/集成卡关闭率不能当产品完成度。下一批优先原知识分块词项索引与营销洞察的已准备合同，仍需另行授权批次与真实模型剩余额度，不自动启动。
