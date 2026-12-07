# AI-iTrade 业务迁移工具

用于把原系统中账号有权导出的业务资料迁到指定企业，并提供迁移测试。Node 24 原生模块，无 npm 安装步骤。仓库运行入口为 `node scripts/ai-itrade/migration/cli.mjs`；解压便携工具包后，在工具目录用 `node cli.mjs`。`node cli.mjs help` 查看全部命令。

## 能迁什么

| 资料 | 目标系统中的结果 |
| --- | --- |
| 营销任务当前资料 | 原创建接口生成新任务，归目标企业及执行账号，从第 1 步开始 |
| 贸易文档当前正文、手工字段、原文件 | 原文件接口重新上传，以新文件 ID 建立新文档，从第 1 步开始 |
| 企业知识资料 | 新建有稳定迁移编码的知识条目，保留 active/inactive 状态 |
| 三个行业数据库资料 | 原行业入库接口导入，保留行业、主题、标题及准确已保存正文，遵守原去重规则 |
| 已保存方案、成果、活动、线索、识别/经营分析/风险报告、分析决策及历史版本 | 来源明确的历史归档，完整源快照保存在加密包，并分段存到原企业知识中供查询；不伪装成新执行 |
| 原 Word 报告等归档附件 | 加密包内保存原始字节，使用 extract 提取下载；不送入只支持 PDF/图片/文本的上传接口 |

目标账号、租户成员、角色权限、密钥、插件配置、模型额度/账本、会话和公开页面发布状态由目标系统管理。源 ID、时间和版本作为归档来源保留，不写入目标权限或执行账本。旧落地页不会自动上线，旧线索是来源归档，不是重新绑定的活动线索列表。可编辑任务在目标系统按正常流程继续生成、发布。

这是业务 API 迁移，不是数据库镜像或 SQL dump。原 API 不能提供全局事务：每一步成功会保留，部分完成有记录。需要整库灾备时使用独立运维备份流程。工具不会连接数据库、变更 schema、授予权限或产生模型费用。

## 1. 准备目标与私有配置

先获取已推送的 `origin/dev`，按原部署流程构建 API/Web，保留服务器自己的环境、数据库、上传存储和密钥引用。现有部署接续见仓库 `docs/ai-itrade/execution/b45/deployment.md`；本批没有新增数据库 migration 或业务运行开关。云端预览地址为 **https://aibrain-dev.bestshizhongyu.com/**，本工具不会代为部署服务器。

目标需启用原营销、贸易、企业知识及行业资料能力；登录账号须具有目标企业 view/operate 权限及原知识管理权限，文件/导出权限仍由原接口核对。仅能切换到企业不代表已获得该企业知识库权限。先在独立测试企业验证，再迁生产业务。

把 `examples/target-preview.example.json` 与 `examples/credentials.example.json` 复制到仓库外私有目录，分别命名 `target.json`、`credentials.json`，填写服务器自己的账号及企业 ID，设置目录 0700、文件 0600：

```sh
chmod 700 /srv/ai-itrade-migration
chmod 600 /srv/ai-itrade-migration/target.json /srv/ai-itrade-migration/credentials.json
```

`credentialsFile` 相对 profile 所在目录解析。`expectedActorId` 可省略，保留时必须匹配实际登录账号。`environment` 为 test/preview/production，用于计划绑定和显式生产确认；目标企业的 synthetic 分类始终取原服务端 context。API 仅允许 HTTPS 或本机回环 HTTP，严格校验 Origin，不忽略 TLS 错误、不跳转、不把凭据打印到日志。

**纯合成测试数据只允许导入服务端确认为 synthetic 的企业。** 填写 preview 或加 `--allow-production` 都无法绕过。服务器暂未建立合成测试企业时应先由管理员沿原流程建测试范围；不能把正式企业伪标为测试。当前本机受保护测试库的包也受这条限制，不直接倒入生产库。

## 2. 导出本机资料

源 profile 使用本机实际 API、Web Origin、源企业和有导出权限的账号。先停止编辑被导出资料；工具会完整分页并在末尾回读复核，发现源数据/权限改变即拒绝。选择文件可用 `examples/selection-all.json`，或将每类的 all 改为明确 ID 数组；空数组表示不选。catalog 数组填批次 ID。

```sh
node cli.mjs export --profile /private/source.json --selection examples/selection-all.json --source-sha SOURCE_COMMIT_SHA --out-dir /private/local-export-001
```

`SOURCE_COMMIT_SHA` 为源代码完整 40 位提交。输出目录必须全新；仓库内真实输出必须位于 Git 已忽略目录。完成后得到 `.aitrade`、独立 `.key` 和只含数量/校验和的 `manifest.json`。加密使用 AES-256-GCM，文件名/字节 SHA256、引用和完整清单均校验。**包和密钥分开保管/传输，丢失密钥不能恢复；不要提交实际包、密钥、配置、journal、客户资料到 Git。**

导出只读取原接口可见资料。未授权、文件不可取、版本不全、集合变化、超限均停止，不以部分资料声称完整。原接口未开放的发布状态或超过窗口的线索历史不能补造；提示对应限制时缩小明确选择或使用原 owner 的独立归档流程。`includeFiles=false` 会把文件型贸易草稿仅归档，不能恢复缺失原文件的可编辑文档。

## 3. 检查、预览、执行

将包和独立密钥安全传到迁移机，文件设为 0600。inspect 无需登录、不写业务：

```sh
node cli.mjs inspect --package /private/data.aitrade --key /private/data.key
node cli.mjs plan --package /private/data.aitrade --key /private/data.key --profile /private/target.json --out /private/plan.json
node cli.mjs apply --package /private/data.aitrade --key /private/data.key --profile /private/target.json --plan /private/plan.json --journal /private/journal.json --execute
```

plan 登录原系统、确认实际企业/账号后生成数量、操作清单与 planHash，不写业务；登录/读取会产生原有会话及审计。apply 重新验证 context，要求计划完整一致，逐项写入并回读校验。真实业务源进入真实生产目标须 profile.environment=production 并显式增加 `--allow-production`；生产范围由操作者配置，不能把这个标签当服务器真实性证明。

完成返回 `COMPLETE` 和源操作→目标 ID 映射，journal 保存持久化凭证。`PARTIAL`/`UNKNOWN` 退出码为 2；输入/权限等拒绝退出码为 1。保留同一包、profile、plan、journal 可显式重跑，已确认项重新核验后跳过，不重复创建。首次迁移完成后先完成重跑核对再人工修改目标任务；后续目标内容已变时旧 journal 会停止，不能覆盖人工更正。

文件上传、营销/贸易创建的原接口没有幂等键。网络断开或进程中止时，journal 会保留 INFLIGHT/UNKNOWN；重跑不会盲目重发。核对服务器原记录后，把明确存在的目标 ID 写到私有映射 JSON（例如 `{"trade:SOURCE_ID":"TARGET_ID"}`），然后：

```sh
node cli.mjs reconcile --package /private/data.aitrade --key /private/data.key --profile /private/target.json --plan /private/plan.json --journal /private/journal.json --mappings /private/mappings.json
```

reconcile 只读核对范围、账号、完整正文或文件字节后认领未知项，再执行 apply 续跑。不能替换已确认映射。无法确定目标 ID 或确认未创建时先保留包和 journal 进行运维核查，不删除 journal 后重跑；也不承诺自动回滚。知识/行业用稳定编码及原幂等规则恢复，冲突停止、不覆盖。遇到 429 按原限流窗口等待后人工重跑，可调 profile.requestIntervalMs；没有隐式写重试。

## 4. 三行业上线测试

Git 中的 `examples/three-industries.json` 是人工可检查的纯合成样例，覆盖新能源与便携储能、3C 消费电子、汽车零配件：3 营销任务、3 贸易文档、3 知识资料、9 行业资料、3 历史样例及 1 个文本原文件。9 篇行业正文来自仓库已核验 `fixtures/ai-itrade/industry-samples-v2026-12/samples.json`，不是实际客户或验收规模证明。

```sh
node cli.mjs plan --example examples/three-industries.json --profile /private/test-target.json --out /private/example-plan.json
node cli.mjs apply --example examples/three-industries.json --profile /private/test-target.json --plan /private/example-plan.json --journal /private/example-journal.json --execute
```

样例计划 40 项：1 上传、3 营销、3 贸易、3 知识、9 行业、21 来源归档。查看原营销/贸易列表，确认新任务在第 1 步且归属正确；打开贸易原文件核对字节；原知识页核对标题、active/inactive 和历史归档；行业页核对三行业/主题正文。重复同一命令应 COMPLETE 且不增加业务记录。不会生成 AI 结果或自动公开发布。

## 5. 取出报告和附件

```sh
node cli.mjs extract --package /private/data.aitrade --key /private/data.key --out-dir /private/extracted-001
```

按资产 key 安全命名保存附件，`index.json` 对应原文件名、MIME 和 hash，`business-snapshot.json` 保留完整来源资料。目标归档知识是可查询的历史资料；包内 Word 可直接取出阅读，不需要再次调用模型。

## 实证与限制

本批实际本机 HTTP、原始文件校验、同 journal 重跑、权限拒绝和原数据/预算保留结果见仓库 `docs/ai-itrade/execution/b48/m-result.md`。该证据只证明记录的隔离测试，不能替代服务器部署、真实生产账号验收或第三方检测。便携工具包仅含工具、说明和合成样例；实际本地包与密钥通过私有路径另交付。
