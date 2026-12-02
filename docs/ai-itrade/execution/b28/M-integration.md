# IT-B28-M 项目后台完整入口集成验收

Run run_ea85fb033593；root terminal term_71652d4e-7835-4244-aaee-a872807d0213；M Task task_8eb6d2d4cfd4。21:26:20 CST开工，root唯一Writer，4片/12有效工程小时以内。256终端已满，不重复启动、不接管遗留unverifiable，也未关闭其他项目资源。

接收：A d3da32e、B daf53a9、C c9df236，正式IT-050-A/B/C均PASS。原Foundation只读，定向来源见SOURCE.json；M接收共享登记、运行/品牌及原owner兼容，不覆盖整仓Schema、依赖、环境或身份。

实际新增9个页面（授权概览、菜单、插件、异步任务，及供应商/模型/Skill/Agent/AI设置五页），原页面按服务端有效权限重新可发现、分组。AI-iTrade工作区11个真实栏目替代早期禁用占位导航，原企业概览分别按功能grant读取数量；无未接统计假0。原SysUser/ClientMember、功能与企业grant、文件资格、预算和审计保持独立。

必要集成修复：AdminShell请求引用在相同会话/CSRF下稳定，避免原15秒权限刷新重建整个企业概览；权限快照仍原频率刷新、接口逐请求检查。原安全审计页接受受校验auditId，授权概览中的最近变更可打开准确原审计详情，关闭/切换后迟到响应不回填。原平台审计范围不变。运行页去除本批验收内部说明，管理页色彩收敛至原型蓝灰。

正式`pnpm verify:task IT-050-M` PASS（.artifacts/verification/IT-050-M/run-BziBwI）；修改后原frame隔离/键盘10项亦PASS。生产API与Web已实际编译；M最后Web修正仅复用hash一致的API产物。build记录具体输入SHA256，服务启动前停止本项目自有宿主，避免SDK/dist热替换；没有停止其他项目。真实HTTP首次34、复核36请求（含原会话探测/登录）通过当前菜单/实际DTO、SysUser统计与SQL复算、插件声明/依赖预检、Job/Outbox安全投影、AI同一配置owner、匿名401/无权403/客户端身份401/非法参数400/未知插件404。原型入口与接口分别检查。

原生页面验收脚本：B28-native。登录品牌、原browser-login、菜单创建与编辑、刷新、真实退出重登、原菜单/审计持久化；只通过原接口移除本次新建合成菜单，保留其审计。授权概览、插件、任务与AI五分区及原审计精确详情；手机Tab/Esc、焦点返回及console。每次临时写入前由原目标保护验证55440测试库、连接身份、容器及卷。

首轮M提交91d982a的16张实际PNG逐张目视后，发现项目重复大标题/范围信息使窄屏主业务数量过度后移。同一M继续必要视觉修复：主环境标题改为紧凑h2、去掉重复范围和真实页面中的组件预览入口、缩小内嵌业务标题；原数据、授权、查询、保存与导航回调不变。Web完整类型/lint/生产编译及IT-050-M/run-8LYFsR再次通过，未变API和原CRUD/重登证据复用。旧图归档为SUPERSEDED，最终须按新干净HEAD重启、重拍及重新目视，不以旧图冒充。

运行证据均在忽略目录，最终以B28-final.json PASS为唯一封口条件。最终M提交后从干净HEAD重启并核对runtime.sourceSha、/api/ready READY、页面与1440/390实际PNG逐张目视；没有这些条件，不声明收口。截图CSS视口与PNG物理宽分别记录。测试脚本的旧pageID关闭、焦点/Enter执行、选择器字符串、AntD可访问名称空格及private,no-store断言问题保留实际失败记录；后续使用新固定pageID、原生click、正确表达式、实际可访问名称及更强的private,no-store合同，不更改HTTP状态或权限预期。

模型/费用：本批新增0；50/68槽，49已结、1预留，计提含预留0.135946元，未结预留0.028384元；1元硬限、unknown及历史不清理。供应商账单UNREPORTED，内部计提不冒充实际账单。无新迁移、seed、角色grant、外部收发或收费通道。

未迁入/未测范围见CAPABILITY-COVERAGE.md；未改变实际插件启停/重试、Provider探测或密钥配置以制造验收。原改写/停用/撤权完整矩阵引用未变owner既有证据，未重新运行全套历史认证或付费套件。新增界面不是新的业务模块计数，不关闭完整父卡。

最终服务：Web4775/API4776/SMTP4777/测试PostgreSQL55440；SMTP旧PID65805出生时间与命令相符，但cwd已失效，原owner归属不通过；start实际EADDRINUSE拒绝，未绕过/停止/替换，邮件链本批未测。状态及复现/停止见批次记录与ops交付README。系统盘空间有限，不本机Docker重建或清理其他项目；只从干净Git生成密封Linux构建输入，远程服务器验收NOT_RUN。OWNER_CHECK_PENDING；最终root STOP，既有B27待验保留，不push、部署或续批。
