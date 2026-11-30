# IT-B14-M1 原owner门禁文件与模型公共装配

总控唯一Writer，Task task_96c6c9aea71e，Linear865-238；原dev起点2ed4d8a，B13负责人待接收保持。本文截至15:50记录公共代码门禁，不表示B14三个业务闭环或最终环境已通过。

已在C/A明确STOP后精确接收ae385c3→d232a76、6c8c8a3→f02f924。C/A均无共享文件改动；各正式IT-007-C(run-0FzCNT)、IT-008-I(run-CsTco0) PASS。候选Task完成不代替真实模块验收，Linear仍In Progress。

原AiKnowledgeApplicationOwner只扩展可信publishedSource引用/当前授权回调，问题/答案/引用、幂等、原Run和七天保留期保持唯一owner。准确原不可变版本的savedAt作为证据时间，私有新草稿不会误伤已发布版本；无可信回调的通用入口拒绝共享答案。桥接使用实际成员/权限、原批准和当前发布指针，不借作者身份或visibility=all。原文档共享锁后持有发布行共享锁，阻止撤回/替换穿越本次结果提交，读者互不排他；网络执行继续在原Runtime业务事务外。

共享问答桥接只组合原共享目录、原问题/Runtime和原元数据，不镜像答案或新队列/计费真值；source正文仅显式原文接口返回，列表/历史为白名单metadata。A无需新迁移，绑定存原application_context。

原Gate登记共享view/operate/export与贸易collaboration四事件，AI操作保持execute AND read AND operate AND query；贸易维护须本企业明确assign、operate与父范围，普通用户不转授。成员候选SQL从2ed4d8a营销服务原样抽为共用candidates.ts，营销/贸易两端委托，原hash/CAS/事务/锁/审计不复制。

发现原业务文件download按文档owner读取个人FileAsset，无法满足本批独立文件资格要求。抽出原ClientFilesService个人scope供业务桥接复用，真实当前会话成员必须仍是原个人文件owner；分派不借上传者，不产生文件访问。新增readOwnForImport只调用原FileContentService读取/校验，未复制存储。目标覆盖获分派者拒绝、原owner成功、跨项目拒绝；真实HTTP仍待执行。

PDF.js精确依赖6.5.438，Node >=22.13或24，Apache-2.0，新增lock差异仅解析器及其可选canvas依赖，无栈升级。核对[Mozilla官方示例](https://mozilla.github.io/pdf.js/examples/)及本机npm元数据；真实PDFKit合成两页文本/页码探针通过，loadingTask.destroy清理后才报告PASS。不代表资料导入、OCR或模型验收。初次探针错误pdf.destroy已保留原失败输出并修正。

原模型受控工具定向复用B13，只改本批起点/产物前缀，不复制账本。plan实读36槽、0.108956元含预留、0.028384元未结；本批0新增调用。允许cap最多44/8新增，累计1元/新增0.15元计提预留，历史unknown保留。prepare尚未执行，不变更其他私有配置。

正式`AIJ_VERIFY_WRITER=IT-008-H pnpm verify:task -- IT-008-H` PASS，证据`.artifacts/verification/IT-008-H/run-XmPmYA`：Node/锁定pnpm/隔离依赖、实际55440身份/容器/卷、原owner/Runtime/Gate/营销贸易协作及文件边界目标、完整API及测试类型、真实PDF探针、原预算只读plan和定向lint。之前注册缺target guard ID、缺唯一Writer声明及SharingScope类型不匹配均保留FAIL记录，已按真实要求修复，未降低断言。适用Web完整类型另通过，最终宿主属于M接收。

DB未reset、未改授权或迁移；未真实模型调用；Foundation无写入。待B解析port/实际SQL建议后再审查并目标保护执行。下一步M真实HTTP、原生1440/390、拒绝矩阵、最终干净HEAD重启与Linear回写。公共代码提交不代签负责人接收，出口OWNER_CHECK_PENDING。

## 17:01 PDF公共接线补充（保留上文历史阶段）

审查B SQL后新增20261130164000迁移：仅原FileAsset/原知识不可变版本的外键关联、scope/key唯一、解析版本和页码，禁止UPDATE/DELETE；无正文或文件复制。每次通过原目标保护核验ai_itrade_test/ai_itrade_test身份、55440容器及卷，59份迁移deploy及重复deploy均MIGRATIONS_VERIFIED，既有数据兼容，无reset。真实并发同key只产生一个知识文档；审计失败时知识与关联均回滚。历史失效、跨用户/企业、伪造正文/归属、已停用来源/成员及撤权均真实拒绝。

新增pdf-knowledge-owner.bridge只组合原Gate、文件读取、FileAccessAuditService和AiKnowledgeApplicationOwner。原知识owner新增内部可信importExtractedFile入口，保留原来源文件名/checksum及导入审计；不新增HTTP解析、存储或身份。首次HTTP发现原文件审计在Gate事务内另取连接导致P2024（测试池1连接/2秒），改为原审计实现接受当前TransactionClient；未扩大连接池或改变私有隔离，临时诊断全部移除。原Gate仍在事务结束后保留失败审计。

原filter和SDK增加安全机器码合同，SDK构建及8项目标PASS；只读错误header、不读取/暴露供应商或错误正文。完整API及测试类型PASS，定向lint PASS。正式IT-008-H再次PASS `.artifacts/verification/IT-008-H/run-yD6Nwk`，B模块正式IT-008-J/run-sQ9bvO PASS。HTTP记录B14-pdf-http.json（50请求）和B14-pdf-security-http.json（17请求）；这些不替代最终页面/同SHA收口。

安全工具首轮把原text状态列误当enum，补偿SQL失败已记录；精确恢复本次临时停用的唯一合成来源，再修正SQL并完整重跑17请求PASS。没有恢复历史停用/撤权记录。模型本批累计3次真实运行，新增内部计提0.003252元，累计39/44槽、含预留0.112208元；历史未结0.028384元保留，供应商实际金额未报告。PDF仅1次原知识问答，首次运行异步running不是失败/成功结论，恢复只GET原问题，未重复付费请求。

17:08 D只读复核P2分页竞态已修：count/items用同一MATERIALIZED SQL快照，目录资格对齐原FileAsset的ownerType/ownerId/workspace/plugin。新增单快照目标PASS，实际前端validator消费真实分页/空高页及原文件DELETE并发12请求PASS，未放松验证。IT-008-H/run-PZYMg8再次PASS，含该目标、SDK8项及完整API/test类型；实际桥接lint另PASS。D原发现保留，不反填当时通过。
