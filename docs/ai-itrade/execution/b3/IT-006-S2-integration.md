# 865-168 客户账号受控停用片段接收

Run `run_ea85fb033593`；Worker Task `task_a1bd3d959900` / Dispatch `ctx_594dd08ce25c`，注册ITRADE-B3-ACCOUNT-S2，从01b2166开始。候选 `e4624a16065dbb3d707e0727adaaf2687f6e4455` 仅后端account-status与前端client-account-status两个目录，26后端/17UI目标、strict及lint通过，明确STOP并释放。总控在167接收后的dev `affb2c97de775a62d30bd49a4197052010c10847` 串行装配；集成Task `task_66bade010b22`，前置111及166保持。

复用现有MemberUser、客户端会话/tokenVersion、AIJ管理员会话/密码复核/RBAC/CSRF和audit_log。共享部分由总控处理：固定read/manage权限定义与保护的PATCH `/api/admin/clients/status`，DTO严格拒绝自报namespace；事务内重新核对当前管理员及授权、密码与客户命名空间归属，再锁定客户行。停用只做一次tokenVersion递增并撤销本项目会话；重复请求幂等。启用要求既有邮箱已验证，不替代验证、不激活pending、不复活旧会话或权限。无新迁移、身份、会话、审计真值。

本批权限入口 `scripts/ai-itrade/account-status-resources.mjs` 每次先经项目test目标保护核对55440/ai_itrade_test、实际连接身份、Docker容器和卷；只登记两项固定定义，首次2条、重复0条，不恢复停用定义、不授予非超级角色。未对其他库写入。禁止用通用seed覆盖既有企业角色。

实际Admin插件授权结果为具备read的用户提供已有底座 `/auth/clients` 链接，项目13个未接业务模块仍保持未接入。目录选定账号后装配受控表单：再次验证当前管理员密码，提交即清空密码并锁定账号选择/关闭；PATCH成功后按精确memberId从服务端重读，仅匹配同一账号及状态才展示结果。Admin会话身份/CSRF变更会重置子表单；错复核密码401仅在重新GET真实session且仍为同一用户/会话后保留重试，过期/撤销/身份变化仍清空并重新登录，服务端拒绝不被放宽。

正式 `AIJ_VERIFY_WRITER=IT-006-B pnpm verify:task IT-006-B` **PASS**：`.artifacts/verification/IT-006-B/run-9wENxb/`，含目标保护、幂等权限、26后端/17UI、完整API/Web类型及40项真实HTTP/PG。另补87项既有安全投影回归、完整Web类型、全部改动定向lint、diff检查均通过。

| 实际检查 | 结果 |
| --- | --- |
| 匿名、普通角色、临时只读角色写入 | 401 / 403 / 403；临时自有grant测试后删除 |
| 错当前管理员密码、未知/外项目客户、自报namespace | 401 / 404 / 400；无状态改变 |
| 真实浏览器Cookie缺CSRF、异源写 | 403，未模拟浏览器权限 |
| 并发停用同一客户 | changed true/false，tokenVersion恰+1，旧Cookie401、新登录401 |
| 启用已验证客户 | 200；旧Cookie仍401，新密码登录200并回到本人/分派两记录 |
| pending/未验证客户启用 | 409，未伪造验证或认证成功 |
| 实际PG事务在状态/审计写入后执行除零 | 真实SQLSTATE22012/P2010；状态、版本、会话及审计全部回滚 |
| 登录与停用锁竞争 | 登录可先200或401，但停用完成后任何刚签会话均401；合成账号最后恢复active |
| 服务端读回、审计关联与安全投影 | 精确客户与状态一致；PATCH/固定路径/安全字段正确，无密码或Token披露 |

真实页面 `/auth/clients` 已使用合成根管理员操作普通客户：错密码留在原页、密码清空且可重试；停用后客户端focus重校验显示“请先登录”，旧身份/企业/记录全部清空；启用后页面服务端重读为正常、会话0，不恢复旧客户端。正常请求另完整执行停用→启用及读回。390窄屏实际打开，文档宽390、抽屉宽390、密码输入位于39–336，无横向溢出；桌面亦实际检查，截图在提交后按实际SHA留存。

测试中曾将一次真实成功响应人为挂起超过8秒，用于检查pending锁定（所有客户选择disabled、密码已清空）。真实服务器已停用，客户端旧会话401；延迟超过现有请求超时后，页面正确提示“账号状态未能确认”，未乐观宣称成功。刷新后真实读到disabled，再用正常请求启用/停用/启用通过。代理已恢复，没有伪造响应。此前UI将错复核密码401一概跳登录的缺陷已按真实同会话复查修复并复验。

首次正式门禁 `run-oh0R1N` 因测试误从login响应读取CSRF失败，尚未执行客户停用；真实合同为GET `/auth/session` 提供CSRF。已修正测试并保留失败JSON/trace，不将失败改写成通过。首次类型检查的request参数/readonly白名单写法及lint闲置变量问题均修正后重跑通过。无rate-limit reset、reset库或复制真实库兜底。

本片段CODE_VERIFIED / OWNER_CHECK_PENDING；父112仍In Progress。真实邮件/SMS渠道、手机号可信绑定、验证码、完整注册仍未完成；121/129及113依赖保持，168完成不表示它们解锁。原生企业select popup键盘人工项沿用企业阶段待负责人复验。仅本地提交，无push/部署。
