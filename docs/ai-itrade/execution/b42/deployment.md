# B42 部署接续

本批只在原独立验收环境运行，本机 Web `4775` / API `4776` / PostgreSQL `55440`。Git 推送不等于服务器已经更新；本批不从测试库复制生产数据、口令、账本或文件。当前实际提交和部署状态由最终交付回执及 CURRENT_STATE 记载。

贸易文档修复没有 schema 或迁移：更新同一业务仓版本并按原部署流程构建 API/Web，即可继续读取原文档、成功分析、人工保存版本及报告；相同内容对象键序差异不再阻止保存。保存报告不会自动重做分析。保留原文件、分析、失败历史与不可变报告，不通过清库或重置恢复。

知识对话仍使用原 AIJ 模型执行、队列、成本、权限、凭据及审计 owner。部署时需在原模型中心装配独立固定 Agent `itrade-system-knowledge-chat`，使用仓库 `system-knowledge/chat-prompt.ts` 的精确 instructions/inputFields；不是把通用 Agent 上限全面放开。输入为 question/contextJson/historyJson，最大 500/48000/12000 个 UTF-16 单位，并由原 FixedAgent 策略检查 UTF-8 字节。

资料正文、来源与历史的完整上下文不能使用 8192 的短上下文配置。验收环境绑定现有已批准的 `itrade-trade-document-text`（原上下文 262144 / 输出4096），未修改该模型或原营销模型参数。其他环境应使用其已批准且容量足够的文档文本模型，并保留各自审批的预算、次数、Provider/SecretRef 和数据授权；不要照搬验收额度或真实环境文件。

固定 Agent 保持 text 输出、无 skills、无额外 outputFields，发布后通过原 `privateAiSnapshotDigest` 工具固定该 Agent/Model/Provider/skills 的快照摘要，并在对应服务环境追加独立 code/hash。不能用测试凭据、关闭快照校验或修改既有 Run 的 snapshot 兜底。固定规格变更必须版本化；旧 prompt/Run 的读取兼容需保留。

独立“文字 PDF 资料与页码来源”仅从默认客户导航隐藏。原文件、知识正文、导入 API、页码引用与已授权历史链接保留；普通客户从贸易文档和资料目录完成操作。

部署后使用该环境的原账号验证：原成功文档的报告保存、Word 下载；授权正文问答和一次追问、来源展开；匿名/跨企业/撤回拒绝。就绪检查与首页成功不能替代这些业务验收，不以本地证据冒充服务器已更新。
