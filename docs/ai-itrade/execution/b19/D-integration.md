# IT-B19-D 导入异常修正与受控重试

865-267，候选Task `task_fc3bc6d78081` / Dispatch `ctx_058149a25921`，起点a05226e，注册ITRADE-B19-CATALOG-CORRECTIONS。Worker交21文件精确patch，SHA256 `e5cfd8cc073a5343f55592490e634ccd6030fd1fb58392aa8853a78f2d8a7d95`，明确STOP后root接收；未冒称有候选提交或独立人员验收。原Foundation、凭据、DB和模型均未交Worker。

## 实际行为

原行业主题资料页的本人invalid行→重新填写documentCode/title/content→人工确认→新增不可变修正尝试→原知识owner创建或内容去重→准确版本/来源→刷新和真实退出重登重读。每行最多3次，字段校验失败也计一次；运输错误不计尝试。原失败行没有原输入正文，明确重新填写；原批次、原行及原计数不改，修正成功也不改写原失败历史。

复用原BusinessAccess/read-import事件、会话、成员、企业映射、knowledge.manage、本人原行范围、原catalog actor锁、原知识创建/去重/版本及原审计。POST再要求原operate；分配目录/企业标签不产生知识权限。请求、原owner写入、尝试和审计在原Gate单tx。新表仅有原row和原文档准确版本引用、摘要、状态等元数据，无正文或影子权限。

root串行将原字段纯规则提取到industry-catalog/fields.ts，原导入及修正共用；本卡提交包含该必要提取及原service定向替换，规则不变。Runtime、宿主、开关、迁移、正式注册和真实验收归root M。候选不单独冒充已运行页面。

## 验证与边界

正式`pnpm verify:task IT-012-B` / `run-25v6BE` PASS：10 API/7前端目标，实际生产序列化样本消费、本人范围/原owner、精确来源/重放/CAS/三次上限、失败和旧响应保护。Worker局部strict/lint通过；root M `IT-004-V/run-x1CldH` 补原导入/原页面回归、完整API源码/测试及Web类型、精确lint、真实HTTP和原生证据。

真实60HTTP、7组检查通过，含原batch和全row所有列SQL canonical JSON逐字不变、原资料准确历史版本、并发一胜一409/同键一条、原owner去重、匿名401、跨企业403/跨用户404、无manage/撤manage/无operate403、来源停用后history/replay/source404、原CID及审计故障503整体回滚。故障是本地合成CID触发器，不是供应商故障；临时权限精确恢复、故障移除，测试中新建合成资料经原owner恢复active并产生真实新版本，不伪称其版本没变化。

原生页面PASS：原批次按钮选行、键盘确认、失败输入保留、再次明确确认成功、准确来源、刷新、真实退出重登。原会话/账号停用、失效成员及历史B18其他模块的未变Gate证据复用，未重跑全部历史认证；删除来源/进行中撤权竞态由原owner及本卡目标测试覆盖，未冒称本批新增真实删除/竞态实测。无模型请求。最终干净HEAD的运行/双宽PNG另由B19-final.json封口。

入口 `/ai-itrade/industry-catalog`，取修正结果URL的enterpriseId/correctionRowId仅是服务器重授权的选择器。未接通的新知识索引/向量/营销洞察不在本卡完成范围；131/139及其他父卡依赖保持。负责人出口OWNER_CHECK_PENDING。

最终PNG目视发现加载态p包住Spin的div，React报告两个同源HTML嵌套错误。root M在已交接范围内将容器改为div，追加正式IT-004-W/run-3GnPD4 PASS（原前端目标、完整Web类型、精确lint）；后端/HTTP/保存逻辑未改，既有证据复用。原3f500c6截图保留为修复前证据，最终必须用修复后的干净HEAD重启/新页面读零错误并重拍，不拿旧PNG通过。
