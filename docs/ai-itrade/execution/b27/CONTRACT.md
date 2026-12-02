# B27 跨境沟通原型与后台配置

2026-12-02 19:40:10 CST新开工，来源干净dev d4d530596ebd35d05ce4862d31193ee4d140e8f7，B26 task_fd467649127d CODE_VERIFIED/负责人待验保留。用户要求跨境沟通按Brain原型功能UI/板块优化并包含对应后台；负责人确认暂时没有平台账号，可以先开发。此前18:00时点已过，本轮不是擅自顺延旧批次或假报服务器已交付。

本轮仅A配置/API/Admin、B客户端原型与模板、M共享集成验收三片，默认4卡/12有效工程小时内；目标2小时内完成可操作切片，最多本轮3小时，不自动续批。实际全机256终端满、Run无reclaimable/未settled任务；不重复已知失败启动，不回收unverifiable或其他项目终端，总控为唯一Writer串行推进。每片正式门禁后按正式任务名本地提交，不push、不部署。

原型只读Brain communicationView4800–5020、CSS1115–1450；Admin原型channelSettings8190、language配置7080。客户端三栏+三统计卡、联系人/来源、询盘与跟进、辅助回复、草稿保存；Admin复用Foundation已迁入AdminShell/AntD，不重建后台。现有Lead/LeadChange/CommunicationController为唯一询盘/跟进及CAS真值。

无平台账号时不编造联系人/消息/未读/关注或已发送/已读状态。活动询盘为当前唯一可用来源。统计只显示原server total和本页/筛选数量；不冒称全量会话指标。三平台Telegram/WhatsApp/企业微信可配置门户展示、账号标识、预期站内回调路径；`displayEnabled`仅显示设置，server capabilities仍明确adapter未接入/发送关闭，保存不生成Webhook或连接成功。客户端切换未接平台只显示真实未连接说明，不查假会话。当前不接SMTP通知充当双向沟通，不混用SysUser与ClientMember。

辅助回复本轮使用后台五语模板（显著标注非模型生成），可选择语言、采用到原草稿、通过原Lead CAS保存/重读。原项目默认业务语言与个人偏好仍为唯一默认值owner；新配置只选择跟随项目/优先个人策略，不复制语言身份真值。自动翻译、真实AI建议执行、未读/关注元数据、附件发送和三平台收发/回执单列未接入，不用模拟测试冒充真平台通过。本轮新增模型/外部请求费用0。

新增纯合同communication-settings，Admin同原admin.config.manage+SysUser/session/project/plugin；Client经原BusinessAccess view/有效企业成员读取安全投影。配置复用原ConfigurationService/ScopedConfig/ConfigurationChange/AuditLog，单独固定键`itrade.communication.settings`；共享原CAS/audit写入与原portalAdmin逐请求/事务末重检，不复制配置或权限系统，不新增表/迁移。通用upsert/resolve不能旁路专用校验。严格白名单/长度/非法路径、版本409、失败保留输入、审计失败原子回滚。

Client配置请求携enterpriseId不可信选择器；原项目/Workspace可信映射、原会话/状态/成员/权限由原BusinessAccess校验。新固定只读事件marketing-task.communication-settings，不给Client任何Admin能力。返回公开安全配置及不可变未接通capability，不返回密钥、SecretRef值、原配置行、审计自由文本或企业客户正文。

数据库只使用原127.0.0.1:55440/ai_itrade_test，原TEST_DATABASE_URL，每次实际测试写入前验证DB/用户/原容器/卷；只通过原应用owner写配置/合成线索跟进，不reset/seed/迁移或改授权。不整份source .env，不复制凭据，Foundation只读。Node24/pnpm/Next及4775/4776/4777隔离保持。

验收：实际DTO->客户端合同、目标API与UI tests/类型/lint、正式verify、真实SysUser保存/刷新重登、Client配置重读/模板采用/原跟进保存、匿名401/越权403/跨企业/失效状态/409保留输入、原审计与source/旧响应保护。1440/390实际PNG逐张目视，最终干净HEAD/runtime.sourceSha一致/API READY后封口OWNER_CHECK_PENDING；更新密封服务器构建输入，远程部署/正式平台联调仍未执行，完整父卡/blockedBy不关闭。
