# 营销任务 AI 建站

## 交付范围

- 基线为 `origin/dev@0532f844`。入口位于「营销任务 → AI建站」，路由为 `/ai-itrade/website-builder`。使用已有企业选择器、门户外壳和权限导航。
- 左侧通过对话完善企业首页，支持直接编辑企业名称、首页标题、简介、企业介绍、产品、新闻和公开联系方式。右侧可切换桌面、手机预览。AI 文案先预览，确认后进入当前稿件。
- 下载内容是与当前预览一致的响应式单页 HTML。文件内含样式和栏目导航，可离线打开。草稿和对话面板状态保留在当前页面。AI 请求按原有 Run 保留期处理。
- 交付形式为本地静态 HTML，服务端沿用现有数据库和存储结构。浏览器渲染和下载复用现有营销输出的 HTML 文本转义、沙箱预览方式与文件下载路径。独立官网栏目需要专用的静态模板。
- `POST /api/client/plugins/ai-itrade/website-builder/runs` 提交原始 Run，`GET /api/client/plugins/ai-itrade/website-builder/runs/:runId` 只读。两条路由沿用客户会话、企业隔离和业务审计。AI 执行沿用原 Run、队列、额度、密钥、模型配置和日志。联系方式字段仅用于浏览器预览与下载。

## 运行配置

建站使用独立固定 Agent `itrade-website-builder-v1`。Agent 的提示词与输入字段取自 `apps/api/src/plugins/ai-itrade/website-builder/prompt.ts`。在目标项目的 AI 目录中启用该 Agent，选择已批准且能容纳建站上下文的文本模型，输出格式为 `text`，技能和结构化输出字段为空。按原 AI Center 私有 Agent 流程配置 `AI_CENTER_PRIVATE_AGENT_CODES` 和 `AI_CENTER_PRIVATE_SNAPSHOT_HASHES`，以当前 Agent、模型、供应商和空技能数组的快照生成固定摘要。发布后通过目标项目的正常 API 验证。

本机隔离测试环境已通过 `scripts/ai-itrade/website-builder-model.mjs` 准备、安装和复核，使用已有的 `itrade-trade-document-text`。脚本核对测试库、当前目录内容及版本，追加单个 Agent，通过原 Admin API 更新目录，保持已有预算与其他配置。生产环境由其配置负责人按同一流程启用。项目未部署。

## 验证

- 现有门户分组、隐藏设置和建站渲染测试通过。后端目标测试覆盖 Agent 原请求重试、企业绑定、非建站 Run 拒绝和异常输出格式。
- 本机 API 实测匿名、跨企业、插入联系方式字段和无关 Run 均被拒绝。
- 浏览器使用合成企业资料实测两轮 AI 对话，第二轮只改标题并保留其他栏目。核对采用文案、下载字节与沙箱预览一致、手工编辑即时刷新和切换手机预览。输出文件包含企业介绍、产品和新闻。
- 本机验收地址为 `http://127.0.0.1:4775/ai-itrade/website-builder`。由本次会话总控独立开发和集成，交付状态为 OWNER_CHECK_PENDING。
