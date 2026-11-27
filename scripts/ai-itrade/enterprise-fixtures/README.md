# 企业样例与显式归属准备（IT-005/S2）

这是 B3 冻结合同 C1 的候选种子模块；正式 schema、迁移、权限注册及真实 PostgreSQL/HTTP 验收由总控独占。本目录不启动服务、不迁移数据库、不注册 operate/export，也不修改原四账号文件。Worker 只执行纯计划和有限假 repository 测试；以下数据库命令**尚未由 Worker 执行**。

## 总控实际调用

在已核验的原 AI-iTrade 根工作区执行，使用该工作区自己的依赖和已有私密 test 配置。不要将 `.local-data`、凭据或 `node_modules` 复制到子 Worktree。前置为既有 base seed、生成的 Prisma Client，以及总控审查并部署 C1 四表；旧 37 项迁移不由此模块修改。

```sh
export PATH="/opt/homebrew/opt/node@24/bin:$PATH"
node scripts/ai-itrade/enterprise-fixtures/main.mjs plan
node scripts/ai-itrade/enterprise-fixtures/main.mjs seed
node scripts/ai-itrade/enterprise-fixtures/main.mjs plan
node scripts/ai-itrade/enterprise-fixtures/main.mjs seed
node scripts/ai-itrade/enterprise-fixtures/main.mjs apply
```

首次 `plan` 可以在 B 凭据文件尚不存在时预览完整新增项，只计算公开合成身份，不生成密码或文件。`seed` 重新在锁内读取事实并规划，全计划校验成功后才创建独立 `.local-data/ai-itrade/test/enterprise-accounts.json`（0600、独占创建、必须被 Git 忽略）；现有 `synthetic-accounts.json` 只经 `readSyntheticCredentials()` 读取，缺失时拒绝。文件若已存在则校验 owner、repository、database、project、两个 Workspace、版本、来源及三账号的精确身份，不覆盖它。数据库失败会回滚数据库；已生成的私密凭据文件保留以供同 ID/密码重试，不删除或重置。

重复 `seed` 应返回 `inserted:0, transitioned:0`；已有密码/状态/grants 不更新。首次只允许 base0～2 的已知 active `test-role-0/1/2` 转到专用角色，会员 `session_version` 加一；已有 home 后禁止再次改角色。已停用或删除的身份/会员、丢失的已建立会员/角色/home、未知角色、命名空间冲突或既有改派均拒绝，不自动恢复撤权。已有专用角色缺失的 grant 不补回。

`main(action, request?)` 可直接导入，导入本身没有 DB 连接或凭据读取；真正调用始终经现有 `withTestDatabase`，只接受其核验的 `127.0.0.1:55440/ai_itrade_test` 与既有 Docker owner/实例和数据库身份，不能传连接串或任意 pg client：

```js
import { main } from './scripts/ai-itrade/enterprise-fixtures/main.mjs';
const preview = await main('plan');
// preview.plan 仅供检查；apply 不接受预先生成的执行计划。
const result = await main('seed');
console.log({ status: result.status, inserted: result.inserted });
```

## 显式归属 plan / apply

无 request 的 `plan` 规划完整 seed；无 request 的 `apply` 仅规划/应用固定六条记录归属，要求前置身份、角色、企业与独立 B 凭据已准备。另可向 `main('plan', request)` / `main('apply', request)` 传完整显式 `OwnershipRequest`，或用下列 CLI 读取本地 JSON。JSON 不包含密码或 hash；CLI 先核验 test 目标再读取请求文件，apply 在新事务内重新读库和规划，不盲信先前 plan。

```sh
node scripts/ai-itrade/enterprise-fixtures/main.mjs plan /absolute/path/to/ownership-request.json
node scripts/ai-itrade/enterprise-fixtures/main.mjs apply /absolute/path/to/ownership-request.json
```

请求形状为 `{projectId, mappings:[{id,projectId,enterpriseId,sourceKey,kind,title,sourceRef,ownerMemberId,assigneeMemberIds,synthetic:true,status:'active'}]}`。每条都要明确企业、owner 和 assignee 数组（无分派也要 `[]`），不得用首个企业/首个会员兜底；空 mappings 明确表示无操作。缺映射、未知字段/企业/会员/角色、无有效目标 Workspace 会员、错项目、重复 ID/source_key/分派、现有来源键冲突和任何 owner/企业/分派/内容变更全部拒绝。source_key 必须为 `b3-c1:v1:<实际enterprise.code>:<非空样例键>`，source_ref 必须精确为 `urn:ai-itrade:synthetic:b3-c1:v1:<实际enterprise.code>:<样例键>`，synthetic 必须 true。相同记录的现有分派集合必须与输入完全一致；不能借重复 apply 添加或移除分派。

`planOwnership(request,snapshot)`、`planSeed(fixture,snapshot)` 是无 I/O 的计划函数，`buildFixture(base,extra)` 计算稳定 UUID/来源键。`applyPlan(repository,build)` 只接 builder，在 repository 的事务里重新读取 snapshot 后构建计划；`createRepository` 是内部 SQL adapter，仅由受保护 main 装配，测试可用假 client 检查 SQL，不能当作另一个数据库入口。SQL 表/列名来自代码内固定白名单，所有数据值参数化。数据库事务首先取得与 base seed 相同的 advisory xact lock，再对基础事实表与 C1 四表取得 SHARE ROW EXCLUSIVE 锁，随后读事实、应用整批变更并提交；READ COMMITTED 保证等待锁后再读到前一 seed 已提交事实。失败整批回滚；不吞掉冲突继续执行。enterprise/scoped_record 及既有核心表的 `updated_at` 均显式写入 CURRENT_TIMESTAMP。

## 合成身份及来源

复用 base project 和两个真实 Workspace，显式创建企业 A/B；不将 Workspace 直接等同企业。base0/1/2 的 home 为 A，新增 adminB/operatorB/userB 的 home 为 B，adminA 另有 B 的真实 admin 会员。base3 outsider 原会员/角色/grants 原样保留，不增加产品 home。每企建立 `ai-itrade-admin/operator/user` 三个专用核心 WorkspaceRole；只在新角色创建时授予已登记且 active 的 `workspace.context.read`，不创建权限定义，不创建/授予 operate/export，不改其他角色或 grant。

每企固定三条记录：user 自有；operator 持有且明确分派给 user；operator 私有。kind 分别为 trade-compliance / overseas-market / trade-operations。六条的 source_key/source_ref 可从 `fixtures.mjs`、首次 plan 输出和数据库逐项核对，来源为 `pure-synthetic-authored-20261127 / B3-C1 / version 1`。没有导入原型客户资料、Foundation 审计或模型成本账本；这些记录只证明隔离/本人/分派读取所需事实，不表示行业数据库或业务流程已验收。

CLI 只输出无秘密的计划/计数和固定拒绝信息，不输出密码/hash、连接串或底层 SQL 错误；可调用 API 会抛异常，总控应在私密环境检查，勿原样上传错误对象。

## 验证及总控待测

```sh
node --test scripts/ai-itrade/enterprise-fixtures/fixtures.test.mjs
pnpm exec tsc -p scripts/ai-itrade/enterprise-fixtures/tsconfig.json
pnpm exec eslint scripts/ai-itrade/enterprise-fixtures --max-warnings=0
```

局部类型检查覆盖纯计划/fixture 模块；其余 JS 经目标测试、lint 与 `node --check` 验证。Worker 的实际结果见 [EXECUTION.md](EXECUTION.md)。现有 registry 的 IT-005 指向 S1 规则测试，不能冒充本 S2 正式门禁；总控负责注册、正式 `verify:task`、队列与执行记录集成。

总控在唯一受检库串行验证：先 plan 后 seed；第二次 seed 0 新增且四个 base 账号 ID/密码 hash/状态和原 grants 不变；三 B 账号能经真实 Cookie 登录；adminA 目录 A/B，B 三角色仅真实获权范围，outsider 无 home 拒绝；user 仅本人和明确分派记录；撤销 grant 后再次 seed 不恢复；在事务内模拟缺映射/未知身份/错项目/来源冲突/改派应拒绝且数据库无残留；并发 seed 无重复、失败回滚。篡改目标端口/库名/owner 应在任何 DB 写入或新秘密文件写入前拒绝；核验新文件被忽略且 mode 0600，base clients 长度仍 4。真实 PG/FK/锁等待/并发、HTTP/权限撤销和浏览器路径均待总控实测，本 Worker 未启动任何地址。
