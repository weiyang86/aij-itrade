# IT-004 双端启动与真实会话冒烟

2026-11-27，Run `run_ea85fb033593`，总控唯一 Writer，原 dev 工作区。Task `task_a28f4e97d71e` 的真实前置为 I-109 `task_65f3e6d3ecb8`、I-107 `task_ea1058b0cfa3`、I-108 `task_2d9db36ab0d5`。起始与浏览器实测源码 SHA `dea100ccb458b7e9c7d467dc6d9af76e032a048e`，无继承修改。

交付可重复门禁 `scripts/verification/itrade/dual-smoke.mjs`，注册 `IT-004`。只连接目标保护通过的本项目 test 库，使用已有合成账号真实登录，不重置数据库/角色或凭据。响应轨迹只记录 URL、状态、时间、请求/响应关联 ID，不记录密码、Cookie、Token 或认证响应正文。服务端审计按本次请求的精确关联 ID 回读。

`env PATH=/opt/homebrew/opt/node@24/bin:$PATH AIJ_VERIFY_WRITER=IT-004 pnpm verify:task IT-004`：PASS，证据 `.artifacts/verification/IT-004/run-bWBrBG/report.json`；实际 HTTP/进程/数据库/审计结果在 `.artifacts/itrade-test/IT-004-report.json` 和 `IT-004-request-trace.jsonl`。Node24.22.3、pnpm10.0.0、Next16.4.5。定向 ESLint 与 diff 检查通过。

| 场景 | 实际结果 |
| --- | --- |
| 自有 manager/API/Web 进程与独立数据库连接身份 | 存活；ai_itrade_test / 127.0.0.1:55440 |
| health、ready、plugin health | 均200；ready reason READY，plugin health 的 lifecycle=not-checked 不代替受保护 context 验证 |
| 两端页面 | Admin `/admin/plugins/ai-itrade` 与客户端 `/ai-itrade` 均200 |
| Admin 合成运营账号登录、菜单、插件 context | 均200；真实菜单包含插件路径，context project 为本项目且 enabled=true |
| 客户端合成运营账号登录、Cookie me、合法空间 context | 均200；identity 和 currentScope 与独立种子一致 |
| Admin/客户端 context 匿名 | 均401 SESSION_REQUIRED，private,no-store，header/body 请求关联 ID 一致 |
| 未获授权管理员、伪造外部空间 | 均403，错误响应关联 ID 一致 |
| 服务端审计 | 本轮管理员登录、客户端登录、权限拒绝的精确关联 ID 均持久化并回读成功 |

Orca 浏览器另行真实填写 AIJ Admin `/login` 和客户端 `/client/login` 表单，密码经 stdin 从本机忽略凭据读取。两者登录后分别进入插件与客户端入口，快照确认当前身份为合成测试运营人员；AdminShell 管理导航含 AI-iTrade，客户端仅显示后端获准的工作区概览及当前授权空间。截图已经视觉检查并保存 `.artifacts/itrade-test/screenshots/IT-004-admin-dea100c.png`、`IT-004-client-dea100c.png`。这些是宿主骨架证据，尚非原型还原完成。浏览器已保持登录，可直接打开：

- Admin：http://127.0.0.1:4775/admin/plugins/ai-itrade
- 客户端：http://127.0.0.1:4775/ai-itrade
- API：http://127.0.0.1:4776/api；ready `/ready`

完整 IT-002 的跨产品 Token、启停菜单隐藏、事务回滚及双连接并发证据复用其本批记录，不将本次冒烟包装为全部业务验收。无接口/权限码/迁移/锁文件变更。原 Foundation 和其他服务均未修改。进程管理和重启命令见 IT-002 补充；不得停止其他项目端口。

本卡状态 CODE_VERIFIED，批次 OWNER_CHECK_PENDING。122/123 已分别在独立 worktree 开发，可在明确 STOP 后串行接收；124/125 待可用席位按授权继续。126～129 的真实业务数据/企业映射/权限及完整验收保留前置，不以合成预览替代。
