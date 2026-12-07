# B48 迁移部署交接

代码、工具和纯合成三行业样例已进入业务仓 `dev`；最终提交 SHA 以本次交接的远端回读为准。实际数据包、独立密钥、登录配置和 journal 均在 Git 忽略目录，不能随代码公开传输。工具使用说明：[迁移 README](../../../../scripts/ai-itrade/migration/README.md)。

## 本机交付文件

均位于主业务仓 `.local-data/ai-itrade/migrations/B48/`，文件权限 0600：

| 文件 | 范围与实际验证 |
| --- | --- |
| `delivery-final/AI-iTrade-business-migration-toolkit.tar.gz` | 18 个文件，仅工具、说明、占位配置及纯合成三行业样例；无实际业务数据/密钥/账号；仓库外 Node24、无 node_modules，68/68 通过 |
| `local-business-current/2164a619e99544dc.aitrade` | 所选当前资料：2 营销、2 贸易、48 知识、9 行业、11 归档、3 附件；实际原接口 137 项导入及同 journal 重跑 COMPLETE，零重复 |
| `local-business-current/2164a619e99544dc.key` | 上述当前资料包的独立解密密钥，分开传输 |
| `local-business-history/c1a9464fac985d74.aitrade` | 同一所选资料，另含可读历史：86 归档、4 附件，覆盖方案/成果/活动/线索、贸易分析/报告、知识版本及决策；完整导出复核/加密检查与 217 项计划通过，未执行此历史包的整包导入 |
| `local-business-history/c1a9464fac985d74.key` | 含历史包的独立密钥，不能与上一个包混用 |

两个数据包是**替代选择**：服务器首次迁移可选择含历史包；不要把两包先后导入同一目标。营销/贸易原创建接口没有服务端幂等键，不同包/不同 journal 会新建任务；仅同一包、同一目标和同一 journal 的重跑有重复创建防护。当前资料包是已经完成整包真实导入验证的选择；含历史包的验收范围如表所述。

以上来源为本机原受保护测试企业，保留服务端 `synthetic=true` 分类，只能导入云端独立合成测试企业。不能直接导入正式 `ai_itrade_production` 中的真实企业，也不能把本机测试账号/口令带到服务器。后续真实业务企业可用同一工具，以实际有权导出的非合成源和服务器自己的账号迁移；真实生产目标另加显式生产确认。

所选范围是冻结的 2 个营销 ID、2 个贸易 ID、48 个知识 ID 及最近 9 个覆盖三行业的批次，附原可读决策；不是整库备份。旧行业批次存在原 `sources/:id` 404，按合同未列入选择；线索原 owner 没有不可变 revision1 快照，只保留原可读更新 2..当前版本并注明，不重建来源不存在的数据。完整范围与限制见各包 completeness 和执行记录。

SHA256：工具包 `38d32f4bf2550d2e7d36012deab8cb0cc830ae3f5c8d024fafadb7211d52b252`；当前包 `df2974d8afaacca8b46d1df04dc5bff9eb35073a652ea8ca5dcc016a768b1c0a`；含历史包 `b1297ff536d9cdf4772b7b83b6d64e0169e0d61f73329d3648f135a22bbda5dc`。

## 服务器执行顺序

1. 获取最终 `origin/dev`，按原 Docker 构建和部署流程更新 API/Web。已有部署说明位于 [B45 部署接续](../b45/deployment.md)。本批无 schema、依赖和业务运行开关变更，保留服务器原数据库、上传存储、认证与模型配置。预览域名 `https://aibrain-dev.bestshizhongyu.com/`；本次没有登录或写入云端。
2. 用服务器自己的账号配置原营销、贸易、企业知识、行业能力及测试企业权限。复制迁移目录 `examples/target-preview.example.json` 与 `credentials.example.json` 到仓库外私有目录，填写目标 ID/真实账号，设置 0600。服务端必须确认目标为独立 synthetic 企业；仅选择 preview 标签无效。
3. 安全传输选定 `.aitrade`；独立渠道传输匹配 `.key`。不要传本机 profile、credentials、journal 或整个 `.local-data` 目录。
4. 在业务仓根目录运行下列命令。路径 `/private-migration/` 为服务器自行指定的私有目录；以下以含历史包为例：

```sh
node scripts/ai-itrade/migration/cli.mjs inspect --package /private-migration/c1a9464fac985d74.aitrade --key /private-migration/c1a9464fac985d74.key
node scripts/ai-itrade/migration/cli.mjs plan --package /private-migration/c1a9464fac985d74.aitrade --key /private-migration/c1a9464fac985d74.key --profile /private-migration/target.json --out /private-migration/plan.json
node scripts/ai-itrade/migration/cli.mjs apply --package /private-migration/c1a9464fac985d74.aitrade --key /private-migration/c1a9464fac985d74.key --profile /private-migration/target.json --plan /private-migration/plan.json --journal /private-migration/journal.json --execute
```

5. 返回 COMPLETE 后保存 journal/映射并用同一命令核对重跑，再在客户端查看第1步新任务、贸易原文件、当前知识/历史归档及三行业正文。Word 原文件用 extract 取出。此后人工修改目标任务会使旧 journal 的内容核对停止，不能覆盖人工工作。
6. PARTIAL/UNKNOWN 退出码2，拒绝退出码1。不要删除 journal 后重来；若已创建但响应不确定，先用原页面/API核对确切目标ID，再按 README 的 reconcile 命令认领。没有自动回滚、发布、AI调用或写重试。

如仅测试工具而不传本地资料，使用 Git 自带 `--example scripts/ai-itrade/migration/examples/three-industries.json`，对应40项操作，同样要求服务端合成测试企业。
