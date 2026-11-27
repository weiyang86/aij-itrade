# 865-167 真实邮箱登录片段接收

Run run_ea85fb033593；Worker Task `task_9ef0fbf26e5d` / Dispatch `ctx_0a399cf4cfef`，注册ITRADE-B3-EMAIL-S2，01b2166起点。候选 `bca10bcd1baeb3490bcf36178a0968f11386c0bd` 仅login-form两个文件与email-login目录，47项目标检查通过、明确STOP并释放。总控在166完成、dev4868dcf干净后串行接收；集成Task `task_aabd78124145`。

复用125真实表单与冻结Brain结构，可选serverPolicy只在新邮箱组件启用：邮箱上限254/整体小写、登录密码1–72字符且UTF8≤72字节；原样密码不trim或新密码强度拦截。原默认行为与原18项保持。EmailLogin只开放email，手机号/注册/忘密/语言入口保持明确未开放；组件真实DOM事件生命周期由目标测试覆盖，不把静态回调fixture当真实身份认证。

总控新增public `/ai-itrade/login` 与私有email-login-host，真实调用原AIJ Cookie接口。只有login成功后 `/client/auth/me` 返回同一member.id才通知成功并导航真实企业工作台；既有旧Cookie、拒绝或坏响应不能作为本次认证成功。两请求各带独立关联ID，无浏览器身份/角色存储或新JWT owner。原客户端未登录链接指向新门户，AIJ通用用户名/邮箱入口仍保留。页面仅传递配置与test环境布尔值，不暴露密钥。

正式 `pnpm verify:task IT-045-B` PASS，`.artifacts/verification/IT-045-B/run-nXn2nu/`：47项原18+策略9+真实ReactDOM事件19及harness，6项SDK Cookie/范围/会话确认边界，组件strict、完整Web类型。定向lint、diff及4份冻结hash通过。模型/静态浏览器fixture无网络会话，只证明组件行为；以下为另跑的真实门户证据。

| 真实页面路径 | 结果 |
| --- | --- |
| 错密码 | 实际login401，留/ai-itrade/login，可重试，密码清空；未请求me或通知成功 |
| A管理员，邮箱大写 | 真实login200→Cookie me200且同一身份→/ai-itrade；A home、A/B两授权选项、三记录 |
| A运营 | 同一真实门户进入A，仅A一个选项、三记录 |
| B普通用户 | 同一真实门户进入B，仅B一个选项、两条本人/明确分派，无运营私有记录 |
| 已有身份但无业务授权的原outsider | 密码认证与me真实成功后工作台403；“暂无访问权限”、0记录、0选择器，无旧管理员身份 |
| 1440/820/390/320 | 实际打开，scrollWidth1425/805/375/305；无横向溢出，手机号及未接动作disabled |

真实浏览器page847855d7-1474-4fd3-a052-79d022128f41；仅观察请求路径/status/correlationId，没有打印或保存密码、Cookie、Token、登录正文。脱敏成功/拒绝传输 `.artifacts/itrade-test/B3-email-browser-valid-trace.json`。错文案等待“没有访问权限”超时后核对源码及DOM，实际为“暂无访问权限”且0数据；是等待文本错误，未将超时当成功或隐藏接口拒绝。截图在本地提交后以实际SHA保存，并打开检查。

本卡邮箱片段CODE_VERIFIED，**不表示121/129父卡或112整体解锁/完成**。手机号可信绑定、真实邮件/SMS投递、验证码及完整注册仍缺；已测注册202仍pending且零Token/会话/home，不能假定认证成功。账号停用168候选另按真实前置串行接收，113仍等待112完整验收。原生select popup键盘人工项沿用企业阶段；无迁移/权限/认证真值变化，无push/部署，OWNER_CHECK_PENDING。
