# IT-B17-E 文件项目映射与导入约束修复

- 865-260 / Task `task_6accecc0488d` / Dispatch `ctx_22cfcb50c1e1`，Writer明确STOP，root按worker-release回执确认closed_agent_terminal；候选是两个文件精确patch，没有候选提交SHA。
- root审查原FileAsset项目配置键与ProjectProfile UUID映射，追加第64项 `20261201072500_ai_itrade_trade_pdf_project_scope`；第63项已执行迁移保持不变。仅替换原不可变校验函数，按原runtime的code与environment构造核验active/nondeleted项目和组织；未改文件项目、原授权或数据。
- 原目标保护入口先核验127.0.0.1:55440 / ai_itrade_test、连接与会话身份、Docker容器和卷标签，再deploy及重复deploy；两次64项迁移均PASS。证据：`B17-E-db-before*.json`、`B17-E-migration-*.json`。
- 三类真实PDF经原文件owner上传、原解析器提取、原贸易writer保存、准确页码/源版本重读、同key幂等、改输入409、匿名401、跨企业403、跨用户403/404、损坏/空白/加密/超页/超6000限制400、原审计失败503并全事务回滚，50条真实HTTP通过。第一次工具错误地用同时有两家企业的管理员测试越权，200是正确授权结果；已按原成员合同换为仅企业A运营测试企业B，保留失败记录，不改授权或降低预期。
- `b17-project-scope-check.mjs`在同一受保护连接、rollback-only savepoint验证24项原SQL拒绝：配置项目键、项目环境/状态/删除、组织状态/删除、个人文件归属/上传者/范围/状态/MIME/大小、企业/成员/来源版本/分类/checksum及UPDATE/DELETE/TRUNCATE不可变；持久修改0。此为SQL拒绝，真实接口证据单列。
- 正式门禁 `pnpm verify:task IT-022-I`；源与数据库兼容性无reset、无历史恢复。此缺陷修复通过不代表整个贸易PDF模块的页面与负责人接收；完整模块由B17-M原生页面/回归验收。

出口：CODE_VERIFIED（以正式门禁结果为准），负责人OWNER_CHECK_PENDING；不push、不部署。
