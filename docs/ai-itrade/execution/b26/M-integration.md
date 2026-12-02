# IT-B26-M 原型经营工作台装配与真实验收

Task `task_fd467649127d`，来源 `4a419571ceccd7a3b01e3d56d5a38d074102b97f`；A/B启动被256终端上限拒绝，未启动Writer，root串行接收全部本轮新范围，失败不反填完成。详见CONTRACT与忽略B26-A/B-start.json。没有改原未知存活Worker或其他项目终端。

新`operating-cockpit/`和`operating-recent/`通过原portal-workspace-content装配，原经营入口`/ai-itrade`。原shell新增dashboard样式，复用原企业picker到顶栏，390显示紧凑入口；去掉重复预览说明。原OperatingWorkspace组件/控制器不删，原owner唯一。新三最近卡实际读取原V2明细并用原controller验证/打开。没有新搜索、消息、风险或待办真值。

真实生产响应B26-producer-samples：八指标、30天营销30、贸易37、线索3；各卡原pageSize20/total/asOf一致，仅展示前三条。不是最近更新时间、唯一客户或已发送消息。建议为数量规则，风险/待办汇总未接入；这些缺口不以静态UI冒充完成。

验证：实际React/生产响应与原controller11项PASS；完整Web types、定向ESLint、原shell/fence和正式`verify:task IT-049-E`，最终run位置见B26-M-verify.log。首次lint因新增CJS测试不符合原ESM规则失败，已改为现有createRequire/ESM方式并重新验证，没有排除断言或关闭规则。只构建Web生产产物`.next-b26-customer`，原API源码输入及dist/main.js字节保持B25已验证值。

真实HTTP：匿名401、无权403及三类明细同asOf/total复算PASS。原生页面：7/90/30与三最近卡、明细20+10分页、Escape焦点、三原记录/父链跳转、刷新、合法企业切换清空旧内容及console检查PASS。只读/缺模块快捷文案与身份remount通过实际React检查；原邮箱登录/会话及撤权迟到保护复用B25及原controller未变证据，不将其说成本轮再跑全套认证。原型页面已实际开页目视。

最终`b26-screens.mjs --final`强制cleanHEAD、runtime.sourceSha、Web输入摘要一致，1440/390共六张PNG逐张打开目视并确认主按钮实际颜色、长ID、分页、三卡和企业选择。最终SHA、运行/PNG、构建输入摘要与API READY均写忽略B26-final.json，条件未满足不宣称可访问。

无schema/迁移/依赖/API/grant/Prompt改动，无新模型请求/费用，原50/68及1元硬限、含预留0.135946元/未结0.028384元保持，供应商账单未报告。原访问审计沿owner保留；没有业务数据写入、seed或账号增权。Foundation只读，原4775/4776/4777及55440测试库隔离保持。

状态：`node scripts/ai-itrade/test-database.mjs check`、`/api/ready`、`.artifacts/itrade-test/runtime.json`。自有宿主停止`node scripts/ai-itrade/test-host.mjs stop`，启动`AIJ_NEXT_DIST_DIR=.next-b26-customer node scripts/ai-itrade/test-host.mjs start --production`。必要时先b26-build --execute，不在运行中替换dist。原配置不整份source或打包。

服务器构建输入通过原prepare-context从最终cleanHEAD密封Git regular-file字节，不在Lexar文件系统解包后Docker build点目录；不含私有配置/测试库/密码。服务器按其原生CPU架构构建，B26无新迁移；B24两表要求保持README。未执行远程构建、部署或HTTPS验收。OWNER_CHECK_PENDING，原父卡及负责人接收保持，无push或自动续批。
