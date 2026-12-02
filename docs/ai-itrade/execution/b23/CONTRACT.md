# B23 客户门户五板块合同

2026-12-02 10:43:14 CST开工，14:30本地硬收口，保留客户18:00服务器截止。干净起点844e37664f6b07e97098935a62abb9c4f9120227；B22 task_0d3e06a84b97 CODE_VERIFIED/OWNER_CHECK_PENDING保持。默认4卡/12有效工程小时，A/B/C三个Worker+M总控，单片60–90min/最多120min，C最多90min。实际254/256占用，A/B先并行，STOP/exited/released后滚动C，不关闭其他项目终端。复用B22已验证Worker配置，原全局模型配置只读。

A只写operating-workspace和analysis-decision新组件目录；B只写knowledge-portal新目录；C只写cross-border-communication新目录；对应spec给出精确props。全部以现有真实owner、数据库记录和生产DTO组成，界面按baseline中dashboardView/ragView/lakeView/analysisView/communicationView定向还原。实际overview/details/catalog/context成功合同已实读于忽略B23-producer-samples.json，并供Worker只读/tmp/B23-producer-samples.json；无凭据。模型、DB、共有host/nav/路由/registry/类型与最终环境均由M独占。

经营工作台：替换早期“只读/功能未接入”首页，读取V2八项业务处理量和同asOf明细，最近营销/贸易/报告/线索准确跳转；7/30/90天，未接null、已接空0，不能填收入/增长/ROI或虚构风险待办。AI分析决策将原V2概览与五预设问数组成同一工作台，旧V1问数快照含义不变，原模型与持久答案继续唯一owner。

RAG知识检索：原资料/持久分块/准确来源问答组成清晰入口，仍为分块词项检索，不宣称向量。query/manage/operate/model/export分别校验；索引、答案、引文和七天清理仍归原owner。数据湖仓：真实导入批次、逐行失败、原保存资料版本、持久索引与原修正重试组成有界数据治理工作台；不是新增物理数仓/自由SQL/虚构dwd/ads表。原真实总数与本页行统计分清，血缘来自实际记录引用，不显示假全库质量率。

跨境沟通：当前就绪切片为真实线索收件箱、原访客询盘、必要客户信息、沟通草稿及原跟进变更历史；原LeadApi.list/detail/update及2000字符/expectedRevision/CAS/审计保持。原note保存是草稿/跟进，不称已外发/已投递/已读，不自动把保存草稿改为已联系。不新增联系人/消息真值；真实外部渠道需账号及其原owner合同，已向用户异步确认范围，等待时继续独立就绪工作。无原翻译owner时不能用手工文案或已保存营销文案冒充机器翻译。

后端在原验证会话/有效成员/明确企业view之后，由AI_ITRADE_PORTAL_WORKSPACES_ENABLED受控开关增加原授权菜单投影：dashboard/analysis/communication/rag/lakehouse。权限由原owner逐请求重检，query-only不附赠manage，菜单不授予操作/审核/导出/模型权。旧开关默认行为保留。前端分组仅整理实际后端目录，原显隐设置仍为展示不是撤权。所有相对路由保持当前企业的受校验URL选择器，不用localStorage；切换企业重建生命周期、旧请求/fence失效，刷新/重登和跨页面重新授权。

列表原合同统一消费items/total/page/pageSize，ID/日期/状态/null/错误/CID原样，别用自造对象证明接口通过。A/B新槽按首次访问挂载并保留，避免隐藏owner重复读取挤占原4连接池。M将新门户装配提取到独立content组件，原host保留认证、fence、API实例和归属，现有营销/贸易/审核发布不重写。

唯一数据库127.0.0.1:55440/ai_itrade_test，原TEST_DATABASE_URL与每次目标/容器/卷保护不变；本轮预期无schema，必要合成跟进仅走原API。不增权、不恢复停用、未知Writer不接管。Foundation只读，不共享node_modules/存储/凭据。新模型验收最多2次、内部计提含预留最多0.05元，原cap68/累计1元不提高；先实读原owner49槽参考，保留原历史/unknown/预留，不另建账本。Worker零请求，M统一原页面调用，其他验收复用Run。

最终按实际范围验收、正式verify:task、完整类型/lint、必要原HTTP与页面，干净提交HEAD重启READY与同SHA1440/390逐张目视、console；提供用户明确请求的现有合成客户测试账号和密码，仅在最终私聊，不写Git/Linear/日志/截图。更新部署输入材料且服务器仍由用户执行。完整父卡与负责人状态不反填，不push/部署/续批。
