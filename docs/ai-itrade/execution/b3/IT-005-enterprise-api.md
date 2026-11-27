# IT-005 企业真实 HTTP 阶段验收（UI_PENDING）

Run `run_ea85fb033593`。865-128 Worker Task `task_2dd9885e4e52` / Dispatch `ctx_943ab63e6ce6`，起点924a78d，候选 `c2211089d3b7bcffa6835b13191d7d0716750ae9` 的唯一目录 enterprise-context 已STOP后精确接收。总控从dev `601e4c3d825aee3c5903fa7fbf2c9e4a0e525857` 串行装配guard/controller/service；复用已验收165存储/repository及163归属样例。阶段Task `task_c439b3af3519`，完整128集成Task `task_116d36b95c77` 仍待页面证据，不以阶段通过关闭128或111。

新增GET `/api/client/plugins/ai-itrade/enterprises` 及 `/api/client/plugins/ai-itrade/enterprise-context?enterpriseId=<选择>`。复用真实AIJ ClientAuthGuard、MemberUser、ClientAuthSession及WorkspaceContextService，每次重读成员、角色、权限和业务home；不会信任客户端Workspace/role/project字段。旧context保留兼容。Controller负责选择，Service组合repository与124/domain，并写现有AuditLog；没有第二套身份/会话/权限/审计存储。目录不要求自报Workspace，企业与真实Workspace ID/名称分别返回。

正式命令 `AIJ_VERIFY_WRITER=IT-005-C pnpm verify:task IT-005-C` PASS，证据 `.artifacts/verification/IT-005-C/run-HgRVoz/`。173项domain测试、API源码/测试类型检查及47项真实HTTP/数据库检查全部通过。定向lint、diff和四份冻结材料校验通过。真实服务为Web4775/API4776，隔离test数据库55440/ai_itrade_test；每次数据库写入均重新核验连接身份、容器及卷归属。

真实检查覆盖A/B两企三角色Cookie登录；管理员只跨显式授权企业、运营/普通仅home；普通用户只见本人和明确分派记录；企业到真实Workspace映射；不返回owner/assignee内部字段；匿名/坏Cookie401、缺选择400、伪造/跨企/把Workspace当企业403。重复enterpriseId经宿主String转换为复合值后403，实测拒绝，不冒称400。撤销目标会员或read grant后目录即时收缩、context403；撤销分派后普通只见本人；企业停用403、账号停用旧会话401、注销后旧会话401。探针会员、grant、分派、企业及账号均finally恢复；注销的测试会话保持撤销。

所有到达业务service的成功/400/403请求逐一核对现有AuditLog恰一条关联ID；401在真实AIJ Guard拒绝，响应携带关联ID并记入脱敏HTTP请求轨迹，不冒称它已写入本业务service审计。证据 `.artifacts/itrade-test/B3-enterprise-http.json` 与 `B3-enterprise-request-trace.jsonl` 不保存密码、Cookie、Token、登录正文或完整受保护响应。

第一次真实测试对重复选择预期400，实得403，因此失败保留；核对宿主转换后修正为实际拒绝状态再跑完整矩阵。verify首次误传--task及未显式Writer确认均在准备前失败，之后用正式语法和唯一Writer确认通过，没有绕过门禁。UI与浏览器真实切换仍NOT_RUN，865-128/111保持In Progress。本地阶段提交仅为可复验候选，OWNER_CHECK_PENDING；无push/部署。
