# B11 企业资料与来源问答验收工具

仅供 root 在正式集成后独占执行。R 只交付工具及工具检查，未执行有效 `--execute`、真实 HTTP、数据库、模型或浏览器。

```sh
# 纯计划：不载入环境、凭据、原 HTTP/DB helper，不写证据。
node scripts/ai-itrade/b11-knowledge-acceptance/main.mjs
# root：资料 CRUD、TXT/MD/CSV 导入、历史、词项检索与权限，零问答提交。
node scripts/ai-itrade/b11-knowledge-acceptance/main.mjs --execute
# root：上述前置全部通过，且原 Agent/预算已配置，才额外提交三主题各一问。
node scripts/ai-itrade/b11-knowledge-acceptance/main.mjs --execute --questions
```

`--questions` 单独使用、未知/重复参数均在加载 runtime 前拒绝。默认没有 `questions` POST；空命中只执行 `query`，不增加第四问。问答每主题仅一次 POST，稳定键绑定本次合成命名空间和主题，网络错误也不重发。等待至多八次显式 refresh，每次前等待五秒，只推进原来绑定的同一 Run/Job，GET 和 refresh 不得新增 Run/预算 reservation。成功 Run 复用于历史、全部引用与位置重读；不反复收费来验引用。

只动态复用原 `createB9TestHttp`、`withTestDatabase`、CSV parser。原工具负责合成账号、有效会话缓存、Cookie、CID、Origin、容器/卷/连接目标核验。工具增加固定 HTTP 次数上限，不自建登录、权限、成本 ledger 或模型客户端。账号固定为 0 Aadmin、1 Aoperator、2 Auser、4 Boperator；只由 1 创建本次新资料，验证 0 没有天然私有访问权，2 能检索但不能管理，4 不能跨企业读。通用知识路由核对自原 `AiKnowledgeController`，仅调用真实存在的 documents list/update、query、questions read，未猜造通用 source/read 路由。

工具的 SQL 全为原 owner 的参数化 SELECT，且全部位于原 `withTestDatabase` 同一 checked callback/connection 的只读事务中；没有 SQL DML、seed、迁移或补偿 SQL。产品写入只走已授权原 HTTP owner。会话、角色、成员关系和既有资料均不修改。默认路径只停用本次额外新建的合成资料；问答路径在三问全部成功后，仅更新并停用本次主合成文档，逐一验证旧问题及**全部**引用拒绝，包含点击未变来源时也应拒绝。该合成文档保留 inactive，旧问题保留且安全不可重读；没有删除、恢复既有停用、撤销/补授旧权限、清限流或清 unknown。

资料 PATCH 沿用冻结的 `expectedUpdatedAt`，版本号通过原 owner 的 revision/不可变版本表核验，不发明 `expectedRevision` wire。root 冻结历史接口为：

- `GET documents/:id/versions?enterpriseId&page&pageSize` → 原 `KnowledgePage<KnowledgeDocumentVersion>`。
- `GET documents/:id/versions/:revision?enterpriseId` → 原 `KnowledgeDocumentVersion`。

上述路由、导入或问答/refresh 尚未接通时列 `NOT_CONNECTED`/`INCOMPLETE`，已有本人文档上的 404 不作为通过。FormData/Blob 不可用则导入未测；原公共 HTTP helper 必须由 root 支持 FormData body、不 JSON.stringify、不手动 Content-Type。R 不修改公共 helper；原 JSON-only helper 产生的 400 是验收失败，不能伪装导入通过。

三主题为纯合成的贸易合规清单、海外市场访谈计划、贸易经营交付/回款流程。TXT/MD 直接按原文本规则；CSV 调用原 parser，位置针对解析后的 `Row N` 文本，逐项核对 UTF-16 slice，不能将拼接 excerpt 当连续原文。粘贴文本不代表 PDF。三问的 provider 输入有界，资料较短；不声称最新法规、真实行情、向量、OCR、行业数据库或 10GB 导入已通过。

原计数在 CRUD 前、问答前和每次提交/历史/refresh 周围读取。保持原累计 32 槽、B11 新增 8 槽及 1 CNY 上限，每次工具最多三次 provider attempt；不修改原配置。未报告供应商账单时保留原 Trace `unreported`/null，不计成零。Run/Job/Trace、原 Question、私有应用上下文、全部来源的版本/位置、原问题幂等 hash 与原审计 CID 必须一致。失败、unknown、pending 超时和任何 429 立即停止后续 HTTP，保留原计费/预留，不自动重试或回滚模型历史。

唯一证据文件为 Git 忽略的 `.artifacts/itrade-test/B11-knowledge-acceptance.json`，600 权限；先验证忽略和非符号链接目录。只写状态、脱敏请求元数据、问题/来源/Run/Trace ID、版本位置的安全绑定和原计数，不写正文、答案、Token、Cookie、邮件、请求头、claim 或完整私有配置。stdout 只有状态、该相对路径及问题/来源 ID。`CRUD_VERIFIED_QUESTIONS_NOT_RUN` 与 `CHECKS_VERIFIED_OWNER_CHECK_PENDING` 均不是模块 Done；任一失败或未接项不会 overall PASS。

7天过期清理未提供仅限本次问题的原授权测试入口，列 `NOT_RUN`；不改旧问题时间，不调用清理全用户范围的入口。真实退出重登由 root 排次数；供应商 timeout/unknown/格式故障仅有明确模拟的工具检查。真实 HTTP、页面、供应商、完整保留期及正式 `verify:task` 均由 root 再验。

工具检查：

```sh
node --test scripts/ai-itrade/b11-knowledge-acceptance/acceptance.test.mjs
pnpm exec eslint scripts/ai-itrade/b11-knowledge-acceptance --max-warnings=0
```
