# IT-B8-J 活动草稿真实HTTP验收工具

候选工具，仅总控在已装配的原 dev、独占隔离测试数据库上运行。源合同固定 B 候选 `8cc909cf2a7edb5a6cc85d9a954415cb19853cee` 的 campaigns README / DTO / Controller / Service；底座 helper 来自业务基线 `8ff93eb480c20c3dd3e8660f93968e923bf4ee8b`。继续遵循仓库 SOURCE_PROVENANCE 和原许可证，不新增认证、权限、模型、审计 owner。

## 安全检查（不读私有配置、不联网）

```sh
node scripts/verification/itrade/b8-campaigns/main.mjs --plan
node --test scripts/verification/itrade/b8-campaigns/contract.test.mjs
node --check scripts/verification/itrade/b8-campaigns/runtime.mjs
node --check scripts/verification/itrade/b8-campaigns/scenarios.mjs
pnpm exec eslint scripts/verification/itrade/b8-campaigns --max-warnings=0
```

无参数等于 plan。plan 只返回必需用例的 `NOT_RUN`，不写验收 artifact；纯测试也不替代真实 HTTP/PG。`main` 在严格解析参数后才动态加载 runtime；runtime 导入本身没有私有文件、HTTP、数据库操作。禁止额外 URL、环境文件或 SQL 参数。

## 总控执行前置

- 接入原 module、原 gate 的 campaignId → source_record_id 同事务解析、严格 DTO、原 AuditLog 和审定的两表迁移；检查每次请求均能真实成功或拒绝。
- 原 `test-config` / `withTestDatabase` 必须在当前仓认领本地容器 `ai-itrade-test-postgres`、卷 `ai-itrade-test-postgres-data`、`55440/ai_itrade_test/ai_itrade_test`；API / Web 固定 `http://127.0.0.1:4776/api` / `http://127.0.0.1:4775`。任何身份、端口、容器、卷不符就停止。
- 已有原纯合成账号、两企业、三角色及 A 管理员的显式 B membership；必须全部处于原有 active 状态，工具不修复账号、不补权限、不 seed。MemberUser / workspaceId 取原 fixture，membership ID 仅定位其自身数据库行。
- A 管理员本人、A 普通用户本人、B 管理员本人各有一条原 B7 真正成功且有已保存版本的营销任务。优先读取已有 `B7-marketing-generation-http.json` 的安全 task/generation ID，再通过有权原任务及 generation API、原表关联验证；无 hint 时分页只读寻找。优先显式选最早已保存结果版本，不写原任务/结果，不提交或刷新模型。
- 另需一条真实已存在、没有保存结果版本的非 succeeded generation 来运行 `unsaved-source`；缺少时保留 `NOT_RUN`，不创建假成功、审核、发布状态，也不调用模型制造前置。
- 总控独占数据库与运行窗口；工具持专用 advisory lock 防止自身重复运行，但其他工具未必使用此锁。全局 AiRun / Reservation 数量必须前后相同。

## 运行及通过规则

```sh
# 默认执行：真实创建/更新草稿及审计；故障 DDL 和临时 fixture 均关闭。
node scripts/verification/itrade/b8-campaigns/main.mjs --execute

# 先审阅 scenarios.mjs 中的精确作用域及 finally，再显式运行完整场景。
node scripts/verification/itrade/b8-campaigns/main.mjs --execute --enable-fixture-mutations --enable-audit-fault
```

每次 HTTP（包括 GET）和每条 SQL 均重新进入原 `withTestDatabase` 目标/身份/容器/卷保护；rollback-only 事务中的每条语句也单独复检。HTTP allowlist 只准活动草稿 API、原来源只读 API 和原登录/me/退出；生成、refresh、保存来源、发布、公开留资、通用管理写入均被第二层 fence 拒绝。

用例包含创建、同 key 重试及并发重试、换输入/换源 409、列表/详情、PATCH v2 与旧 revision 409、v1/v2 及源快照保留、重读和真实退出重登恢复；也覆盖已真实存在的跨企业/跨用户活动、本人及明确分派记录、原 grant 允许或拒绝、错误真实 Task/Generation 组合、未保存 revision、嵌套 HTML/CSS/script/url 及伪造 scope/owner/status/未知键、分页 DTO 和 Origin、匿名 401。每次创建使用新 key，工具不删除应保留的合成活动/版本。

`--enable-fixture-mutations` 只在已核验合成 parent 上暂加一条原 assignment，且要求最初不存在；finally 按完整 tuple 和本次 created_at 删除。临时撤销仅作用于已 active 的原合成角色 view/operate grant，使用本次精确时间标记恢复 NULL，不复活最初已撤销的 grant。membership 仅切换 active→disabled 并带本次 updated_at 标记，finally CAS 恢复原 status/updated_at；不恢复 session_version、停用/移除/删除时间、账号或会话。再次外层 finally 重试尚未清理的项目，清理失败必为 FAIL；不清限流。

`--enable-audit-fault` 临时创建唯一 trigger/function，仅匹配本次两个精确 CID、原 project/enterprise、合成 parent、campaign-create POST / campaign-update PATCH 和 success AuditLog。503 必须无业务数据，原两表计数和 head 必须不变，没有成功审计；失败审计继续按原 action/method/parent 校验。finally 核对 function 内容、trigger 归属后逐个删除，不使用 CASCADE，不影响其他请求。默认关闭，因此默认执行的 `audit-fault` / assignment / revoked-grants / inactive-membership 均为 NOT_RUN。

原成功及可信事务内拒绝的 `resource_id` 必须是原营销任务；列表为 collection。早期 401、DTO、Origin 或尚不能可信映射的拒绝只允许 null / 安全 campaignId，不能把活动 UUID 冒充 parent，也不能伪称 parent 已核验。每个活动 HTTP CID 必须恰有一条原 AuditLog，action 为 `marketing-task.campaign-*`，method 精确匹配，成功 actor 为真实 MemberUser，before/after 为空，summary 仅允许安全关联字段；源文本、模板、凭据不得出现在审计。

登录最多 6 次（五个合成身份 + writer 真重登一次），优先复用并通过原 `/client/auth/me` 核验的 cookie。只在原 ignored 私有目录存 `b8-campaign-sessions.json`，校验 instanceId、非 symlink、600 权限并显式 chmod 600；失效/退出会话立即移除，429 直接保留 FAIL，不重试或修改阈值。Cookie/Token/密码/完整 headers/正文/SQL 原错均不入控制台或 artifact。

结果写 `.artifacts/itrade-test/B8-campaigns-http.json`，仅 `status`、安全检查名、CID、合成 record/campaign ID、版本号和计数。只有 `status=PASS` 且所有必需项均 PASS 才能正式通过；任一失败为 FAIL，任何必需 NOT_RUN 均保持 NOT_RUN 并以非零退出。默认跳过不能充当完整通过。浏览器布局、营销审核/发布链、公开留资及 143 父卡完成均不在本工具承诺内。
