# IT-B11-M 营销与资料库共享装配及串行集成验收

总控task_36bc2af87095 / Linear865-212。实际开工2026-11-29 20:01:26，截止2026-11-30 06:00不顺延。原dev29f5c757起点，功能集成P0 3f3cdab、P1 832073a；最终收口提交、clean HEAD、运行PID与同SHA截图以忽略产物`.artifacts/itrade-test/B11-final.json`实际PASS为准。8位B11开发Writer均明确STOP且Orca实读exited/released；两实际空席滚动并行，未关闭其他项目终端，B3历史unverifiable保持不接管。12/12实现片段已满，提前完成后收口，不扩展P2、不push/部署/自动续批。负责人出口OWNER_CHECK_PENDING，自动门禁和独立卡Done不是正式接收。

## 两个完整模块

1. **营销审核、活动发布与线索**：`http://127.0.0.1:4775/ai-itrade/campaigns`。选已保存文案→标准活动版本→提交→不同ClientMember且具当前企业显式review grant批准/退回→准确批准版本发布/撤回→公开模板→访客留资→去重→授权企业/本人分派线索→跟进v2→CSV。有效纯合成公开样例：`http://127.0.0.1:4775/ai-itrade/public/campaigns/Y6_rdv3-qJmoU6DbAG-XTADXDlAXULJK`。本地发布，不公网部署。原generic RBAC、会话、成员、campaign、原审计/限流owner复用，不建立通用审批引擎。创建者和提交者不能批准自己，不能用SysUser/ClientMember不同ID假装独立。详见M2-integration。
2. **本人企业资料与来源问答**：`http://127.0.0.1:4775/ai-itrade/enterprise-knowledge`。选择授权企业→本人粘贴/TXT/MD/CSV→原文与不可变版本→真实词项检索→原模型问答→精确来源位置→七天历史→刷新/真退出重登重读。当前本人私有；不代表企业共享、向量、扫描PDF/OCR或行业数据库。三主题纯合成资料，不作为法规或行情。详见M3-integration。

Admin沿用Foundation壳与原显式企业grant台账：`http://127.0.0.1:4775/admin/plugins/ai-itrade`。本批未重写非业务Admin，客户端同身份审核不等于Admin三类审核完整范围。

## 验证与拒绝

正式IT-004-K/run-5tZrmp PASS，复用前述正式M1/M2/M3与逐卡有效证据，不重复付费。最终19项双端冒烟IT-004/run-bLwZA1 PASS，真实Web/Admin入口、API health/ready、授权菜单、合成账号会话、匿名401、无权/跨Workspace403、CID和原审计。完整API/Web类型、Schema与精确lint在M3已PASS；后续仅根验收脚本和记录变更，不重复重型构建。

P0：审核49真实HTTP/42组；发布留资127真实HTTP/24组，包含真实并发去重/409、自审/无权/跨企业跨用户拒绝、publisher及reviewer当前grant/成员/账号重验、撤回/源版本失效404、持久限流21st429、同CID真实审计故障回滚、原生Enter/Tab/表单/CSV、真退出重登。P1：171真实HTTP/28组，三格式原parser/CAS/历史、三主题真实问答、全部来源重检、失效来源409/404、当前query/manage撤权403、成员暂停403、generic私有旁路/evaluation404、七天410及原清理。最终另20真实HTTP/4组通过原通用TXT/MD/CSV导入/检索/非法PDF拒绝、旧营销/贸易/概览/活动/个人文件读取、原账号停用401、启用后旧会话仍401、新登录恢复。全部模型调用只4次，验收读取不再收费。

保留失败：工具时区/共词/错误封装与pending证据适配均有失败产物及修复证据，Spin div嵌p告警已修复。旧AF118/119历史套件被自身未配置的TEST_DATABASE_URL在连接/建库前拒绝，未给其他目标；旧离线lifecycle loader已有引用依赖白名单缺口未到业务断言，不写成全套PASS。原通用引用18离线目标及本项目55440真实原导入回归单独通过。原小时调度器计时未等待，已用原清理实现处理唯一新建过期样例，不冒充实际等待七天。供应商超时/unknown/格式故障仅目标模拟，本批4个真实供应商结果均成功。

## 本地逐卡提交

| 独立卡 | 本地提交 | 正式门禁 |
| --- | --- | --- |
| 213 M1 | b4e6c0b | IT-008-A/run-pLopNr |
| 210 A | 8c81cf6 | IT-020-E/run-SFfVJc |
| 214 B | 2ae3fec | IT-020-F/run-7QuYKW |
| 215 C | 8c0c73e | IT-020-G/run-zrCnNz |
| 217 V | 4b9bf64 | IT-004-I/run-ahoMWS |
| 219 M2 | 3f3cdab | IT-008-B/run-ftPzGE |
| 211 D | 96da9bc | IT-024-D/run-GWSgki |
| 216 D2 | cae3b07 | IT-024-E/run-f5veu2 |
| 218 E | 2a1697f | IT-011-D/run-n9qYnz |
| 220 R | 287c443 | IT-004-J/run-7s9ULi |
| 221 M3 | 832073a | IT-008-C/run-TgB8f6 |
| 212 M最终 | 以最终HEAD索引为准 | IT-004-K/run-5tZrmp |

M2 task_181887810355、M3 task_edd8e6183a36已CODE_VERIFIED，父卡原blockedBy保持。只对这12独立范围实际通过后Done；112、113、114、115、118、127、138、141、142、143、131、132、135、145等完整父卡不因此提前关闭。P0解除的是当前客户端营销业务审核缺口，不将旧B8缺口记录反填为当时通过。

## 模型、进度和下一前置

本批4个实际Run/Trace成功，prompt1308/completion562 tokens，新内部保守计提0.007112 CNY；原累计28/32、含历史unknown预留0.097054 CNY、其中未结0.028384、剩4槽。原1元硬上限不提高、不清历史。供应商金额UNREPORTED，不把内部计提写成实际账单。精确Run/Trace见B11-model-accounting.json及B11-final.json。

基于冻结附件一19项功能，产品工程约55%（50%–60%），非UAT/合同验收率；B10约45%后主要增加MKT-03完整本地审核发布留资与KB-01中资料/词项/来源问答切片。估算不按工单/测试/提交数加分。仍缺向量/部分解析与共享、完整图像和五语言样例、资讯、三平台、完整Admin配置、主环境交付及UAT。当前业务处理指标不是完整收入/转化经营统计。逐项粗估分值PLT01/02/03/04=85/80/60/70，AI01=85，KB01=50，MKT01/02/03=95/55/90，TRD01/02/03=10/80/65，ANA01/02=55/85，COM三项=0，DEP01=10，DOC01=65，等权仅作工程量参考约54.7%，不承诺精确测量。

工单关闭率另以Linear最终完整分页实读：沿B8已识别8个结构父卡118/113/112/141/145/121/111/117去重，不把父子重复计数；包含工具与组件叶卡，不能等同产品完成度。收口前快照115卡/65Done、107叶卡/64Done，最终212真实Done及最新总数以B11-linear-status.json为准。

下一批需明确授权和预算：优先原知识owner向量/解析条件与企业共享合同、五语言样例；原累计仅余4模型槽，不能自行抬限。SMS、公网投递、三平台外部账号仍有条件缺口；不新增收费渠道或伪造联调。Admin完整配置保存、权限变更独立复核及未完成父卡保留真实依赖。无本批P2指标扩展。

## 复现、查询与停止（仓库根，Node24/锁pnpm）

- DB身份/容器/卷：`node scripts/ai-itrade/test-database.mjs check`；迁移状态`... status`，仅经审查才`... migrate`。原55迁移已重复通过，无reset。
- 专用库启动：`node scripts/ai-itrade/test-database.mjs up`。已核验容器`ai-itrade-test-postgres`、卷`ai-itrade-test-postgres-data`，仅127.0.0.1:55440/ai_itrade_test。需要停止时先执行check并核对同名容器/卷归属，再`docker stop ai-itrade-test-postgres`；不删卷、不操作其他库。
- SMTP：`node scripts/ai-itrade/test-smtp.mjs status|start|stop`，本项目127.0.0.1:4777，只合成收件、无公网中继。私有收件正文不入Git/截图/Linear。
- Web/API：`node scripts/ai-itrade/test-host.mjs start`；`curl -fsS http://127.0.0.1:4776/api/ready`，浏览器4775真实入口；停止`node scripts/ai-itrade/test-host.mjs stop`，验证自身进程身份，不停止其他项目。没有status子命令；状态见忽略runtime.json、API ready与端口。
- 自测`AIJ_VERIFY_WRITER=IT-004-K pnpm verify:task IT-004-K`仅重读证据/离线引用，不重复模型。付费问答工具不能无人重跑；预算回读`node scripts/ai-itrade/b11-model-accounting.mjs --execute`不收费。
- 真实凭据只在本机忽略配置中；不整份source .env.local。Foundation文件、凭据、数据库、上传目录和进程均只读/隔离。

最终由root从干净已提交HEAD启动，确认ready和页面、目视1440/390截图并写B11-final.json后才交回最终地址；服务保留。若该索引不为PASS，不能将本记录作为最终运行已完成的证据。
