# B7-E 企业人工复核报告真实验收脚本准备

候选状态：脚本准备完成，OWNER_CHECK_PENDING；**未执行真实验收，不表示184、147、AT-05或任何HTTP/PG用例通过**。

Writer：Task `task_072fe7ae12a3` / Dispatch `ctx_d917b51da2c7` / Run `run_ea85fb033593`。注册 worktree `440b3301-71fb-42cf-a741-5b151f50a11b::/Users/lei/orca/workspaces/aij-itrade/ITRADE-B7-REPORT-HTTP`；branch `weiyang86/ITRADE-B7-REPORT-HTTP`，起点 `e019fda911850b493007611dce27e122fbf95e6b`。本卡仅写本文和 `scripts/verification/itrade/b7-trade-reports-http.mjs`，不接续其他卡、不修改正式队列/registry/schema/迁移/依赖文件。

## 来源与复用核对

只读总控主工作区已接收C候选 `28c988e1a7a09ee2f16b4b720f507a6a92b2fb78` 的 `trade-reports/{controller,service,dto,types}` 与 `b7/C-candidate.md`。已用 `git show <固定SHA>:<路径>` 的原始内容比对主工作区，四文件均完全一致；Service SHA256 `50dd07b8660bb0f1f2da02833180dddab000adfd0d3bf9fc3449917b621897bc`。

复用B6 `trade-documents-http.mjs` / `business-http.mjs` 的真实HTTP约定及 `withTestDatabase`、`loadTestState`、`readSyntheticCredentials`、`enterpriseAccountsPath`、`buildFixture`。未导入会立即执行的旧验收脚本，没有重新实现身份、授权、文件、审计或业务服务。

实际接口：报告位于 `/client/plugins/ai-itrade/trade-documents/:recordId/reports`；POST仅 `{enterpriseId,sourceRevision}`，默认201（幂等也201）；GET列表、`/:reportId`详情、`/:reportId/export`真实二进制JSON。跨记录reportId在可访问记录下为404，伪造/跨企业/未分派记录由原门禁403，不能把这些拒绝统一放宽成任意4xx。

## 脚本行为与写入边界

静态导入只有Node内置模块；项目模块、私有配置/凭据读取与数据库函数都在显式 `--execute` 分支内。默认导入不执行任何操作；直接调用无参数/其他参数只输出固定REJECTED并exit2，不写artifact，不请求HTTP、不连接PG、不读取忽略配置。以上是源码检查结论，本Worker依派工未运行默认调用或导入测试。

执行前固定校验测试端口55440、库/用户 `ai_itrade_test`；每个HTTP请求（含GET）和每次SQL变更均重新调用原 `withTestDatabase`，检查本地Docker上下文、容器/卷标签、镜像/绑定/挂载及PG身份。不可变UPDATE在回滚事务内，每条BEGIN/UPDATE/ROLLBACK前也重新执行完整围栏。不启停服务、安装、迁移、seed、建账号、上传文件、reset、TRUNCATE、删除历史记录或修改FileAsset。

私有凭据只在总控执行时读取，先校验文件已存在、被Git忽略、非链接、权限0600；特别防止 `readSyntheticCredentials` 的缺文件创建分支。两企业均核对真实合成标志、项目/工作区与活跃身份/原成员关系；缺前置直接FAIL，不补授权、不重新激活预先停用/撤销行。

登录最多6次：五个原账号登录，加运营一次退出后重登。企业A管理员按fixture本来就有的企业B管理员成员关系覆盖B管理员场景，另有两企业各自运营/普通用户；不新建或扩张成员关系。总控需避开同期认证压测，429不会被放宽为通过。

业务数据全部经HTTP产生，仅本run合成文本与人工字段：六个角色场景各建一个文档/报告，另建一个审计故障文档。保留本run文档/报告供总控追踪，不绕过不可变触发器清理。SQL只读实际版本/报告/AuditLog；临时写入仅本run文档的明确分派、原fixture活跃成员status、原运营权限grant的deleted_at，以及本run审计故障函数/触发器。临时修改均finally精确恢复保存原值，CAS校验rowCount；预先inactive/deleted/revoked直接拒绝，不覆盖。

## 覆盖与严格结果

- 两企业管理员/运营/普通用户：文档版本1人工字段→保存报告→列表/详情；管理员/运营真实下载，普通用户本人可读且export403。
- 同源版本重复保存（含另一个有权管理员）保持id/creator/time/snapshot；文档改到版本2后两次并发POST均201且相同报告id；PG精确查询只有两个源版本报告，并对照持久化snapshot hash。明确请求旧版本1，旧报告详情/JSON字节不变；退出旧会话401、重登恢复。
- JSON下载按完整实际DTO构造预期UTF-8漂亮JSON与末尾换行，逐字节、解析结果、SHA256、MIME、固定文件名、Content-Length、nosniff及private/no-store共同核对。证据不保存JSON正文。
- 匿名401、跨企业/用户及伪造record/enterprise id403、跨记录reportId读/下载404、缺失源版本404；DTO snapshot/project/actor/createdBy/非法sourceRevision400；跨Origin403。普通用户明确分派后读200、仍无export403，撤分派后读403。
- 临时失效原合成成员403；分别撤view/operate/export检查对应报告入口403，撤operate/export后仍可view；所有改动finally精确恢复。历史账号停用/邮箱/全会话矩阵不重跑，必须与原有效B6真实证据组合，不能据本文补记通过。
- 精确本run报告id在BEGIN内尝试UPDATE，要求SQLSTATE23514，finally ROLLBACK，再读原报告与PG快照。并发保存只用真实POST，不直接写报告表制造成功。
- 审计故障函数/trigger使用本run随机名称，创建前确认同名函数/trigger均不存在；仅匹配本run两个精确CID、原business模块success、合成recordId/项目/企业。保存失败要求503且PG无报告；导出失败要求503、安全错误envelope、无下载头/报告正文/原文。finally只删除本脚本确认创建的对象，artifact保留对象状态以定位失败清理；其他503均导致FAIL。
- 每个成功/拒绝请求CID查原AuditLog，要求唯一行、固定action/module/status/method；成功核对原actor/resource/workspace/project/enterprise，并限制安全摘要键。缺审计或多行均FAIL，不使用Mock或直接写表制造通过。

**已识别的接收检查点：** 本worktree基线 `ClientAuthGuard` 的匿名/旧会话401发生在业务Service之前，未见该Guard写AuditLog；脚本坚持逐CID唯一审计，因此总控当前装配若仍如此，会如实FAIL。报告create原gate的method也必须是POST（C交接已要求总控适配）；本脚本不豁免为GET。以上是只读源码风险，不是已运行失败结果，也不在本卡越界修复。

## 证据、安全输出与总控运行

仅总控在主工作区完成C装配、迁移/原门禁四事件/真实HTTP服务及隔离测试资源核验后，独占执行：

```sh
node scripts/verification/itrade/b7-trade-reports-http.mjs --execute
```

成功/失败均写 `.artifacts/itrade-test/B7-trade-reports-http.json`，包括PASS/FAIL、逐项实际状态/安全布尔/hash、源HEAD/C合同SHA、dirty标志（dirty标为candidate-workspace）、run/CID、合成记录/报告ID、唯一审计ID/状态/method、临时对象清理状态。异常只记录已编写安全stage，不保存原异常/SQL参数/响应正文/邮箱/密码/Cookie/Token。stdout只输出安全状态、SHA/run、计数和artifact相对路径；没有返回正文或凭据。截图留空并明确 `root-browser-acceptance-pending`，截图/浏览器步骤由总控后续完成；本卡没有已运行URL或截图。

## 本次实际验证

| 命令 | 结果 |
| --- | --- |
| `pnpm install --offline --frozen-lockfile --ignore-scripts` | PASS，6.6s，downloaded0；本worktree独立node_modules，未共享依赖、未改锁文件、未生成Prisma、未读取env/连库 |
| `node --check scripts/verification/itrade/b7-trade-reports-http.mjs` | PASS |
| `pnpm exec eslint scripts/verification/itrade/b7-trade-reports-http.mjs --max-warnings=0` | PASS |
| `git diff --check` / `git diff --cached --check` / 精确范围状态检查 | PASS，暂存仅本卡两个允许路径，2文件新增426行 |

未运行 `--execute`、HTTP、PG、浏览器、模型、`verify:task`、全库build或产品验收。仅脚本准备验证；正式 `verify:task` 与184/147验收由总控接收后独占执行。

## Writer交接

本卡候选提交标题逐字 `B7-E 企业人工复核报告真实验收脚本准备`，只包含上述两路径；最终SHA在worker_done中精确回传，不自引用。无push/dev集成/正式队列变更。Git存在继承的AppleDouble `._pack-*.idx non-monotonic index`诊断，未改共享.git。

**STOP**：本卡写入已停止，root可审查并精确接收，随后独占运行真实验收；脚本编写Done不是业务验收通过。
