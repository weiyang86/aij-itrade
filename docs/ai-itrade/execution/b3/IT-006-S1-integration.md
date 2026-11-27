# 865-166 账号与企业审计安全投影接收

Run `run_ea85fb033593`，Worker Task `task_1a26fd644ba4` / Dispatch `ctx_1e0d9f3f8cec`，注册ITRADE-B3-AUDIT-S1从01b2166起点，仅三个允许文件。候选 `593b568555755ce46cdf36724eb5d96560717c69`，87项目标、strict、lint通过，明确STOP并由总控释放后精确接收。总控集成Task `task_1d8713c64185` 依赖已接收111。Worker遇IT-006-A未登记exit2，如实保留；总控回信msg_0a5669896263确认候选边界，正式registry仅总控登记，不让Worker越界修改。

投影补当前ClientAuth真实注册/邮箱验证/改密/同意事件及企业directory/context固定GET路径。企业query resourceId即使是UUID也隐藏；未知owner/action/path、嵌套PII、密码、Cookie、Token、用户名称/IP/UA、自由快照和客户端关联ID仍默认隐藏，status白名单保持success/failed/error。总控修正现有写owner：改密相关动作写PATCH，企业拒绝写既有failed，**不回填历史denied行**。

真实页面联调发现基础Admin日志页另有旧显示白名单，后端返回的新事件仍会被页面遮成REDACTED。总控仅在既有 `admin-audit-logs.tsx` 补固定的客户端/企业安全元数据，不开放URL前缀、原始正文、企业query ID或新的审计存储。页面仍受现有admin.log.read与服务端投影控制，不表示115公共业务查询整体通过。

正式命令 `AIJ_VERIFY_WRITER=IT-006-A pnpm verify:task IT-006-A` **PASS**，`.artifacts/verification/IT-006-A/run-R1ujZF/`：87项实际projectAudit/redactText、完整API类型、25项真实HTTP/PG。额外完整Web类型、定向lint与diff通过。没有执行会操作Foundation55433等其他库的旧AF数据库脚本；本批真实查询/拒绝全部只用已核验55440/ai_itrade_test。

25项实测：真实Admin根账号授权list/detail、匿名401及普通角色403；实际企业读成功/伪造企业拒绝后，日志动作/GET/failed与请求关联精确匹配，企业ID和任意query值不泄漏；真实改密错密码401，事件password_change_failed/PATCH/failed；真实注册202后账号仍pending_verification，验证请求202但零Token/零会话/零企业home，登录401；手机号字段被现有严格DTO拒绝400。所有实际HTTP写前重新核验test数据库/容器/卷/连接身份。纯合成待验证账号的密码仅本机忽略0600文件，未输出或提交；没有模拟投递/验证/认证成功。

已有Admin浏览器真实入口 `http://127.0.0.1:4775/auth/audit-logs`，合成根管理员登录后按真实关联ID筛出恰一条企业拒绝记录；实际显示 `ai-itrade-enterprise / context.read / failed / GET` 与固定接口路径，resourceId为REDACTED，未显示enterpriseId query。页面没有新增路由或权限旁路。一次误开 `/admin/logs` 得404后核对仓内页面目录，使用实际已有 `/auth/audit-logs`，没有伪造新地址通过。

本片段CODE_VERIFIED，112仍In Progress：真实手机号可信绑定、邮件/SMS投递与完整验证码/注册闭环未接通，113/115/126/127/129仍按真实前置，不以本片段Done解除。原生popup键盘人工项沿用企业阶段记录。OWNER_CHECK_PENDING；仅本地候选与dev串行提交，无push/部署。真实证据 `.artifacts/itrade-test/B3-auth-audit-http.json` 与脱敏trace；截图在本卡提交后按实际SHA保存，避免自引用。
