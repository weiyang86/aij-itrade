# B27 M · 跨境沟通前后台集成与真实验收

正式任务`IT-B27-M 跨境沟通前后台集成与真实验收`，Orca `task_89c1363e2b1b`，root唯一Writer。A a7b3b7c/IT-016-C、B 9ad8763/IT-016-D均已明确STOP；不接管其他未知Writer。原型和权限合同见CONTRACT，逐卡代码记录见A-config/B-center。

正式`pnpm verify:task IT-049-F` PASS，证据`.artifacts/verification/IT-049-F/run-MY1Y2l`；API和Web生产编译PASS，原Node24/锁定pnpm/Next保持。业务源码已冻结；最终提交后只做干净同SHA重启、只读复核、截图目视和密封构建输入，root不扩功能。`b27-final.mjs --final`在八张PNG全部人工目视标记通过后才允许写PASS，生成本机600权限的合成测试账号文件，凭据不进Git/日志/截图/Linear。

共享接收：原ConfigurationService保护固定配置键并复用原事务/CAS/change/audit；BusinessAccess只新增固定只读集合事件；Runtime装配原Admin/Client Guard和owner接口；原ITradeShell/PortalWorkspaceContent接入新三栏。Admin实际权限始终admin.config.manage，Client始终当前有效企业/成员/原功能范围，无新grant或身份映射。

首次运行发现manifest只声明新页面但未登记原静态安全路径，API因`PluginManifestError: frontend route is outside its plugin namespace`拒绝启动。已补原safePluginRoute的唯一准确路径，并增加实际manifest导入/子路径/跨插件/查询/路径穿越拒绝测试；没有宽泛放行或关闭Guard。早期ready请求失败未进入业务操作；正式HTTP在API真实READY后执行。宿主脚本不支持status，状态查询应读runtime.json及/api/ready，不反复使用无效命令。

集成补正Admin Strict Mode的effect清理后恢复同一store生命周期，并以dispose前迟到响应仍被丢弃的定向测试确认。Web重新编译；API源码在真实HTTP期间冻结。原20个配置/投影/事务测试、144个原BusinessAccess测试、实际manifest6项、原controller/SSR及新增React/生命周期测试均真实运行。完整API+测试类型、完整Web类型、定向lint及正式M门禁按实际结果保留，不以测试数量代替模块。

`.artifacts/itrade-test/B27-http.json`：原SysUser/ClientMember独立，匿名401、跨身份401、外企业403、配置保存/读回/审计与客户端安全投影一致、CAS409、非法路径/伪造workspace/未知capability400、通用配置读写403、原Lead保存/历史/冲突和实际重登。所有HTTP通过原目标/容器/卷保护，每次实际写使用原应用owner。

`.artifacts/itrade-test/B27-native.json`：原生SysUser登录及配置实际409，保留输入→重读→明确确认→保存；WhatsApp显示关闭/开启实际影响Client入口；后台模板采用到草稿、人工编辑保存、原历史/刷新、真实退出和邮箱重登恢复。两端console最终空。测试工具初期错误包含AntD info/success被当错误、CLI空stdin拒绝、重复采用相同模板导致无新dirty/save、退出中点击链接的时序；均按实际页面/控件/新人工输入修正，没有改API预期、降低拒绝或增权。历史失败保留在执行记录，不冒充业务成功。

最终截图必须由干净已提交HEAD重新启动后重拍，1440/390分别记录CSS视口及PNG宽，逐张打开PNG目视；仍需检查原型三栏、辅助/草稿、长ID、联系人、后台配置、焦点/键盘和console，不能以无横向溢出代替。M只在这些最终条件写入B27-final.json PASS后收口OWNER_CHECK_PENDING。

第一次同790505b截图的两张Admin模板图在目视时被拒绝：Foundation内部滚动容器没有响应window.scrollTo，图像重复首页。已修正专用截图工具为实际目标scrollIntoView并断言区域在视口内、复位准确祖先滚动容器；不修改产品数据或隐藏错误。拒绝记录保存B27-screens-790505b-rejected.json。该M内必要验收工具修复以同正式任务名补提交，应用代码/编译输入不变；从新cleanHEAD重启并重新拍八张，旧图不补记通过。

无新增模型或外部消息，原50/68、1元硬限、含预留0.135946元/未结0.028384元未变化；供应商账单未报告。Foundation只读，无新增schema/迁移/依赖/seed/grant，无其他项目进程操作。三平台真实收发、回调签名/回执、自动翻译/AI建议、未读/关注和附件发送未接，完整通信父卡保留。

状态：`node scripts/ai-itrade/test-database.mjs check`、`curl --fail http://127.0.0.1:4776/api/ready`、原`.artifacts/itrade-test/runtime.json`。停止仅自有宿主`node scripts/ai-itrade/test-host.mjs stop`；需要重建时先确认本项目4775/4776释放，再`node scripts/ai-itrade/b27-build.mjs --execute`；启动`AIJ_NEXT_DIST_DIR=.next-b27-customer node scripts/ai-itrade/test-host.mjs start --production`，等待真实READY。SMTP4777和55440沿原owner保持，可用`orca ports --json`及test-database check查询；不停止其他项目服务。数据库/SMTP生命周期沿原测试环境入口，交付不复制私有配置。

服务器构建输入由原prepare-context从最终cleanHEAD密封Git regular-file字节。服务器按原生架构构建，本机不重建大镜像、不解包外置盘后docker build点目录。B27API+Web均更新、无新迁移，B24两表升级仍按release README；本次未执行远程部署、HTTPS或真实平台验收。负责人正式接收与完整父卡blockedBy保持，不push、不部署、不续批。
