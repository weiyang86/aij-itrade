# B28 · AI-iTrade 原型后台与原管理能力装配

实际开工2026-12-02 21:26:20 CST，来源业务dev `111015f2306315d7031d664d9b80c1a7916ec36c`；负责人要求按Admin HTML完善插件后台、暴露原管理能力、登录和可见品牌不出现AIJ底座字样。沿原Run，不push/部署/续批。最多A/B/C/M四片/12有效工程小时，总控唯一Writer（全机256终端已满，原Run最新任务均settled；retained/unverifiable不接管、不反复启动）。目标3小时内形成实际可用后台，最多6小时；必要缺陷在原片内收口，不扩为其他产品迁移。

只读原型 `docs/ai-itrade/baseline/AIJ-Foundation-AI-iTrade-Admin.html`，原Foundation已提交来源固定 `224a2d3735ca20579b1fe2603bfb228b07a51c16`。只定向git show复制所需组件/owner，不改原Foundation文件/运行/数据库/依赖，不整仓同步。原BusinessAccess/AdminBusinessAccess、会话、RBAC、文件、模型预算/成本/运行及审计真值保持。

A：原管理能力入口。优先直接复用源菜单管理、管理员/角色/权限、授权概览、插件生命周期与异步运行页面及兼容原owner。已迁入API确实存在的能力装配为真实页面；新来源UI超出现有API的部分按原owner做最小适配，不用假的catalog、页面或成功按钮兜底。菜单实际可用目录须由服务端按当前权限、运行capability和已启用插件输出；不以客户端硬编码整份菜单代替权限。菜单与API分别校验，隐藏不产生或撤销权限，不恢复历史隐藏/禁用节点，不给普通角色增权。

B：原AI管理门户定向复用。把原同一配置/版本/审计owner的Provider、模型、路由、Agent/Skill，以及既有调用/用量/Trace分成原型布局下的实际入口；不创建第二份配置/运行/成本。原Provider探测/发现不在本批收费授权内，未迁入的操作关闭并明确原因，不伪造成功。对缺可信后端/Schema/业务授权的对话正文、消息、媒体、MCP等准确标出缺口；不借runtime.read读取本企业私有业务正文或绕原Admin显式企业grant。

C：插件原型工作区与品牌。复用现有ITradeAdminFrame、AdminShell、AntD、PageHeading和原项目概览/企业业务台账。按原型分组展示概览、插件配置、企业账号、业务台账、独立复核、渠道模板、模型/知识/资源和审计，真实入口和当前能力状态明确区分。未获授权入口不展示，未接统计不填假0。登录复用原browser-login/session/CSRF和表单，仅项目品牌、图片和排版适配；所有本项目可见文案/页面metadata不出现“AIJ Foundation/AIJ底座/开发底座”，源码来源和技术命名保留，不批量改API或Token身份。

M独占公共路由、菜单页登记、AdminShell及认证共享文件、原owner桥接、registry/锁文件、环境、DB与最终验收。A/B/C各独立目录或精确派工路径，root串行实现，不发重复Issue。列表items/total/page/pageSize和实际生产DTO契约冻结，字段/状态/日期/ID/错误/download按原owner，不前端自造结构。原SysUser/ClientMember空间独立；企业原功能权限+显式grant保持。所有新入口权限码采用原owner，不凭角色名或超级管理员身份推断企业范围。

数据库只用127.0.0.1:55440/ai_itrade_test，通过原TEST_DATABASE_URL/目标身份、容器与卷保护。只允许本批必要的菜单元数据通过原管理owner写入，不reset/seed/grant/恢复停用记录，不做未审查schema同步。若完整新基础能力确需迁移，在原owner边界列出具体前置与最小SQL审查，不借整库复制兜底。私有配置不整份source，不进Worker/Git/截图/Linear。

本批新增模型和外部收费请求0，原50/68与1元硬限、unknown/预留保持。Node24/pnpm10/已核验Next及4775/4776/4777与55440隔离保持。A/B/C目标检查、类型/lint和正式verify:task后精确本地提交；M真实HTTP/原生页面、成功/拒绝、保存/刷新/真实重登、当前权限、原CID/审计、身份迟到与窄屏键盘检查。最终干净HEAD/runtime.sourceSha/API READY及1440/390逐张PNG后OWNER_CHECK_PENDING，准备密封构建输入；不宣称全部原型模拟能力已变真实功能，不关闭完整父卡。
