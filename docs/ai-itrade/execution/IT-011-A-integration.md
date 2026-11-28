# IT-B7-A 复用AIJ模型执行链的营销业务桥接

865-182；Run run_ea85fb033593；候选task_fa63b8422bc3/ctx_2a4961b6a71e，859c35f9155d2e51f579c24daf78911c02d80a38明确STOP并已释放；总控I-182 task_f7b753b01abb串行接收。起点e019fda911850b493007611dce27e122fbf95e6b，无push/部署。只接收A独立目录及必要原owner/组合/审计加固；营销/贸易模块另卡验收，不由模型桥接通过代替。

## 复用与实际行为

唯一执行链仍为原AiCenterRunService/Provider/Job/Budget/SecretRef/Trace。固定Agent/Prompt、当前项目/Workspace/member、原Run归属前后重验和原Trace投影；没有新网关、会话、权限、运行或成本账本。配置仅从本项目忽略.env.local定向映射到私有test，原文件未改，未覆盖数据库/JWT/Cookie/SMTP/存储。Provider重复键冲突在私有test映射按实际DeepSeek端点修正；官方旧别名映射规范deepseek-flash。

原Admin生命周期API真实安装/启用aij-ai、原SecretRef登记、固定catalog保存重读v1通过；重复执行六项HTTP保持版本1，新增grant0，不恢复停用或撤销。只给六个已核验纯合成角色增加原AI读/执行grant，真实业务范围仍每请求走原企业/记录门禁。只读模型与账户探测200/200，CNY账户可用；不公开密钥或余额。

原预算owner项目锁内可选cap20，按原持久化reservation保守计数，失败和不确定也占请求槽；旧幂等run不再预留。原Job每run maxAttempts1，当前唯一test宿主原worker并发1。8192输入上下文/1500输出；原catalog项目和Workspace各1元更低硬预算，CNY峰值输入2元/输出8元每百万token的依据为[DeepSeek官方中文价格](https://api-docs.deepseek.com/zh-cn/quick_start/pricing/)。这是内部保守计价，不能冒充供应商发票。

原AI owner增加私有Agent在通用agents/submit/read/recovery/image路由的拒绝，内部桥接继续使用原submit/read；冻结snapshot摘要在原admission和执行重验内检查，防止预检与排队间改变prompt/模型/价格。JSON对象递归按键排序，数组保序，兼容PostgreSQL JSONB字段重排。原共享企业门禁及唯一AuditLog owner保留，补固定子事件与前置Guard/DTO拒绝审计；没有给SysUser推断任何企业授权。

## 验证与失败

- 正式`AIJ_VERIFY_WRITER=IT-011-A pnpm verify:task IT-011-A`最终run-Uf4DHI PASS：16桥接+7原owner保护目标、原业务门禁100、完整API及测试类型、定向lint；新增共享拒绝审计另经完整API类型/lint及真实报告682检查验证。目标替身不是供应商故障实测。
- 真实营销HTTP矩阵53检查PASS、两企业/三角色业务成功与拒绝，原AIJ三次实际生成成功；run IDs为34ab2c19-6fa8-40a3-8447-8ec907af582f、fc19c5b6-0281-4354-84e3-95afeb6d93ff、d929ba71-f3f4-4db2-892f-451669b3b541。原Trace实测Token/耗时，成功结果持久化、版本及重登恢复、跨企业/用户/撤权/旧会话拒绝、私有legacy404均通过，见.artifacts/itrade-test/B7-marketing-generation-http.json。
- 供应商金额未报告，Trace costSource=unreported，内部用量计价分开记录；未声称实付金额为0。额度和超时/限流/结果不确定行为按目标测试验证，不伪称做了20次收费压测或真实供应商超时故障。
- 首次正式run-VvQxiX失败：新增原admission配置检查暴露旧Object.create模拟fixture缺ConfigService；补实际依赖stub后通过，没有绕过生产检查。
- 首次业务生成在原执行重验阶段AI_EXECUTION_DENIED，attempted_at=null、无Trace/供应商调用，原因是初版摘要依赖JSON字段顺序。改为稳定排序、增加重排测试，目录摘要重登记后仅自有host重启，再真实三次成功。原失败Run保留、已释放金额仍按原owner，未清次数槽、改库伪造成功或隐藏失败。
- 热重载期间两次metadata请求fetch failed，先回读未确认状态并等ready200再重跑；入口现含实际ready等待。41/42等业务新增迁移属于183/184，由对应集成记录承担，不写成A新模型数据库。

## 验收边界与交接

桥接独立卡CODE_VERIFIED，182可以按本范围Done；130/115/112及原blockedBy、AT-02完整范围均保持未完成。营销完整页面/审阅/结果版本与贸易报告分别183/184验收；本卡不宣称整块AI营销或贸易完成。模型配置与凭据只在忽略test目录；服务4775/4776、SMTP4777、数据库55440保留。复现采用Node24、锁定pnpm及原test-host/test-database入口；共享装配与本地提交仅总控，后续仅本批已授权范围继续。
