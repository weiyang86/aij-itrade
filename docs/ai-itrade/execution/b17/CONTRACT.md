# B17 最小装配合同

开工2026-12-01 06:28:15 CST，截止12:28:15；base ff0360e6624081508352d0d44870e4f47defe025，B16 task_40bebe06c411 CODE_VERIFIED，负责人待接收保持。两目标：贸易真实文字PDF→原源版本/页码→原识别/更正/报告；Admin原活动/线索只读台账。四候选独立目录，root公共桥接/DB/dev独占。≤8片18有效h(root≥6h)，新增模型≤3请求/0.10元且原44槽/1元硬限更低剩余优先。

A/B root冻结API：/api/client/ai-itrade/trade-pdf-imports；POST preview {enterpriseId,fileAssetId,documentType}返回真实file/checksum/parserVersion/pageCount/pages/content；POST imports {enterpriseId,fileAssetId,documentType,expectedChecksum,idempotencyKey}服务端重新原字节/解析，原贸易writer同事务提交，返回原recordId/sourceRevision与metadata。GET分页和准确source，原JSON envelope。页码UTF16来自实际解析；不强制创建知识正文；FileAsset、贸易正文/版本仍唯一owner。有效上限取5MB/20页/50k与原更低值，无截断/扫描OCR。A先交真实producer样本，B消费；source每次重检业务和独立文件资格。

C/D root冻结API：/api/admin/plugins/ai-itrade/campaign-leads；enterprises(kind=campaign|lead)、campaigns分页/详情、leads分页/详情、原审计安全metadata。两个独立权限plugin.ai-itrade.campaign-ledger.view与plugin.ai-itrade.lead-ledger.view，原SysUser+显式enterprise grant，每请求重检。原业务表只读，无影子记录、无ClientMember借身。联系人一律脱敏，跟进free text/原IP/token/私有模型输入不返回；导出未有可信合同关闭。parent原文另验campaign权限，不能以lead权取campaign正文。准确源task/content/review/publication版本、历史状态与原owner currentValidity分开；无可信有效性判断不得称当前有效。root供应原发布owner适配，C不复制判定真值。

列表均items/total/page/pageSize，ISO dates、稳定ID、nullable字段与明确状态枚举；根原interceptor envelope；失败原401/403/404/409/503，前端不得把取消伪装401。A/C交原DTO/serializer非空/空/详情/错误样本，B/D实际消费并契约检查。初始合同如有源码冲突先向root送精确差异，不自行静默改两边。

允许A API trade-pdf-import/**，B Web _components/trade-pdf-import/**，C API admin-campaign-leads/**，D Admin _components/admin-campaign-leads/**；各自候选文档。所有公共owner、routes/Shell、schema迁移/权限/菜单/registry/依赖/锁/env/DB均root。独立候选不可声称真实集成通过。正式父卡145/147/143/156/120范围和blockedBy保留。

Root源码细化：原Recognition实际6000字符且6000UTF8字节双限；导入上限取此更低值，原5MB/20页保持。prepare(create)采用原view Gate内再校验原enterprise.operate权限及本人FileAsset，避免伪造create返回；真正commit采用原operate/create Gate，回调内部id=原recordId供原create后验检查，外层只投射PDF DTO。preview解析后再次原prepare重检才返回内容。新只读pdf-preview/list/read/source受控collection事件只返回本人且当前FileAsset有权的原版本。
当前Dispatch为A ctx_52b383893c72（STOP/released，候选5b2f52e、root89b150a）、C ctx_9e3e79c9a814（STOP/released，patch已接收、root d4089b9）；B ctx_a8b6cb971175、D ctx_f20881dad1ea已ready。C原真实serializer/data contracts已冻结，联系人一律脱敏；目录按独立kind调用原Guard，非静态权限并集。

B17真实集成修订：原全局Admin守卫先于局部kind适配执行，目录改为GET /campaign-enterprises与/lead-enterprises，各自静态声明原功能权限；旧动态enterprises URL关闭，不豁免global守卫。root SDK/测试同步且真实独立撤权PASS。原主体DTO保持。PDF来源页增加只读已有识别字段/实际PDF页码联动，原来源前后重验，无新推理；原源版本/文件/页码权威不变。
