IT-B8-B 营销活动草稿与标准模板版本管理

唯一Writer B，Linear865-191，Run run_ea85fb033593，起点8ff93eb480c20c3dd3e8660f93968e923bf4ee8b；B8截止2026-11-29 06:00，目标60–90分钟/最长2有效工程小时。A已STOP/released，接其空位。D已实证缺可信营销审核owner，188 BLOCKED，不能实现/伪造审核批准、发布、撤回或公开留资成功。本卡交真实“活动草稿版本管理”独立模块，不称完整营销获客/P1父卡Done。

允许写apps/api/src/plugins/ai-itrade/campaigns/新目录、apps/web/app/ai-itrade/_components/campaign-workbench/新目录、docs/ai-itrade/execution/b8/B-candidate.md。SQL/Prisma建议放目录README，不执行DB。禁止改schema/migration/module/routes/权限/公共导航/原marketing-workbench/模型owner/registry/锁/环境；总控串行装配。不能读复制.env.local/凭据/私有test配置，不能共享node_modules/真实HTTP/模型/外发/push。

复用B7已保存营销任务/生成结果版本、BusinessAccess、原ScopedRecord及Assignment、ClientAuth/CSRF/Origin、原AuditLog。以已有营销任务recordId作为归属/授权真值，活动是其子记录，不另造权限/企业/身份owner。新活动UUID与源任务recordId、已保存generationId/resultRevision、操作者/时间/synthetic明确关联；源结果必须属于有权任务/当前project/enterprise、真实已保存结果。普通用户本人或明确分派，运营只授权企业，不根据客户端企业/角色自报。

最小闭环：选定任务及已保存文案结果版本→创建活动草稿→列表/详情→编辑一个标准模板字段→保存新版本→历史→刷新/重登恢复→私有标准模板查看。模板仅固定安全React布局/纯文本：heading/body/ctaText（不提供任意HTML、脚本、CSS、外链或可执行内容）；源文案快照可由服务器读原版本，输入允许合理文案人工编辑但保留source引用。建议两个表campaign及不可变campaign_version（精确列10分钟内交root冻结），只支持draft状态，数据库CHECK禁止published/approved。原文案历史不改写。

API目标/api/client/plugins/ai-itrade/campaigns：GET企业列表/POST创建/GET :campaignId/PATCH :campaignId/GET :campaignId/versions。root给宿主/client授权入口，Worker只组件。输入可采用POST{enterpriseId,taskId,generationId,resultRevision,idempotencyKey,template:{heading,body,ctaText}}、PATCH{enterpriseId,expectedRevision,template}；幂等键必须绑定project/enterprise/member/源版本及原payload，重试不重复创建、相同key不同内容409。GET严格query白名单、分页。外部传来的campaignId先在原BusinessAccess内按scope查映射到parent record并重验owner/Assignment，不在鉴权前泄漏正文；列表SQL强制project/enterprise/sourceScopeRecord和权限后再分页。所有写成功+版本+原审计同事务，409保留用户输入，撤权/停用/跨企业/用户拒绝，审计失败回滚。只读export等未接动作保持禁用。

BusinessAccess事件建议marketing-campaign.create/list/read/update/versions，动作operate/view；root审定event白名单/拒绝审计record关联及公共权限装配。若原gate要求kind只能marketing-task就沿用该kind/原parent recordId，不增加第三身份/归属真值；方法selection组合需10分钟内给root明确合同。来源生成id/保存版本要SQL join验证，未保存/失败/错误源不能成为活动内容。源变动不改旧活动，显式选版本后新建草稿，不覆盖审核假状态。

Web为受控CampaignWorkbench({api,identityKey,enterprise,permissions,...})，输入源任务及保存结果选项只接宿主授权API，或者props受控源列表；宿主最终由root接真实API。目标既有任务→已有结果→创建草稿/列表打开/编辑/保存/409重读/历史/私有模板，真实Promise等待、失败保留输入、身份/企业变化清空、旧响应/迟到401不清新身份、同身份权限变化保留草稿。纯React固定模板转义内容，源版本/活动版本/synthetic标明。明确“审核/发布未接入，当前仅草稿”，相关按钮disabled，不给本地预览假成功或静态授权菜单。1440/390和键盘/空/加载/失败/只读目标交互，root原生验收。

前置：B7营销I-183 task_f6d75fb52d92及原任务I-180 task_3ed2496e6d2d、B6业务门禁I-179 task_7000e5a49de4均completed。父143/114/115/138/142依赖保留，不按本卡删除或关闭。

独立Node24/pnpm10.0.0依赖，目标API/Web测试/局部strict/定向lint/git diff check；不重复重型构建或历史认证。候选给SHA/精确diff/SQL与port/目标测试/未测/明确STOP，正式标题本地提交。测试替身不是DB/真实HTTP/浏览器或模块Done；root审查迁移、正式verify:task与真实成功/拒绝/重登/双宽后才接收。

Placement: this machine (local), the user named it.
