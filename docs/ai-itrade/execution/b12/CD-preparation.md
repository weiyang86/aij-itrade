# B12 C/D 后继最小合同（准备态）

2026-11-30 06:52 CST：A/B优先稳定集成；本文件只准备后继输入，C/D尚未Task/Dispatch，不冒充已启动。后继必须从接收后的最新已验证本地dev创建Orca注册worktree。总≤8片/12有效小时、至少4小时root；截止10:30不顺延。

## C 五语言原营销链验收

复用现有MarketingTask/Generation/Version/Export，不增加新业务owner、演示生成器或语言系统。原持久合同使用中文语言标识：中文、英语、印尼语、泰语、越南语；验收工具可标注对应zh-CN/en/id/th/vi，但不得伪称数据库已存ISO代码或静默更改原API。生成语言必须存在于服务器已保存task.draft.languages，关联准确sourceRevision、requester、Run/Trace、promptVersion。

Worker只准备五个纯合成输入、原路径适配建议和不收费目标检查，真实模型及私有配置由root执行。每种语言目标：创建保存→原链真实生成→审阅编辑新版本→刷新/重登→选定版本授权导出。文字实际核对须说明语言判断限制，Unicode或标签不是翻译质量证明。已有中文Run仅在来源/权限/版本仍满足同合同且实际核对后复用。

模型原owner开工基线28占用槽、累计计提含预留0.097054元，历史unknown0.028384元保留。root定向配置入口只将原AI_CENTER_MAX_REQUESTS从32改为36（基线28+8，≤40）；目录、Provider/SecretRef/Agent/价格及累计1元硬限不变。新增最多8次/0.15元，1500输出token、并发≤2；不重复付费套件。先plan再prepare/幂等复验，必要时仅重启自有项目服务。

## D 原邮箱门户入口

原AI-iTrade EmailLogin→ITradeLoginPreview的alternate当前为两个disabled按钮。原/client/register、verify-email、forgot-password、reset-password已经直接复用同一Foundation ClientAuth表单和Token链。Worker仅新account-entry受控组件及目标测试，固定href /client/register与/client/forgot-password；不接收任意returnTo、不复制表单、不碰共享认证。root给EmailLogin/LoginForm增加最小可选操作插槽并装配既有页面，原手机号仍未配置。

注册不自动加入Workspace或获得企业权限。返回原/client/login的既有行为如实保留；账号门户、产品工作区是独立入口，不通过任意外部跳转或凭空授权兜底。root真实验收仅本项目SMTP4777与新合成邮箱：注册→磁盘真实收件→一次性验证→密码真实会话；找回→磁盘真实收件→一次性重置→新密码会话→旧密码/旧会话拒绝。原生命周期、过期、重放、非法Token和限流证据按变更复用/补测，不能把202当收件成功。

## 状态口径

C是原营销链五语验收切片，D是原账号页面装配切片；均不关闭112/141等父卡，也不作为新增完整业务系统。Worker须唯一Writer/允许路径/候选SHA/精确diff/目标检查/明确STOP，root正式门禁、真实HTTP与1440/390后才可Done。
