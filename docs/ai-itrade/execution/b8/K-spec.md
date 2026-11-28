IT-B8-K 活动草稿真实来源选择与客户端装配组件

B8第9实现片段，目标30–45分钟，最长90分钟。Run run_ea85fb033593，起点已验证dev862c197，总控唯一dev Writer，原Foundation只读。仅允许新增 apps/web/app/ai-itrade/_host/b8-client-modules/ 及 docs/ai-itrade/execution/b8/K-candidate.md；公共BusinessWorkspaceHost、路由、schema、配置、registry、锁文件禁止改，禁止DB/HTTP/浏览器/模型及读取私有配置。

只读输入：B候选8cc909cf2a7edb5a6cc85d9a954415cb19853cee的campaign-workbench全部Web文件，原B7营销任务/生成组件及API。因dev尚未包含B候选组件，允许从上述精确SHA将campaign-workbench新目录原样读入本worktree作为冻结输入，单独作input-checkpoint本地提交并报告SHA；此提交不作本卡交付，总控只接收 input-checkpoint→最终候选 的精确diff，禁止把输入改写。独立安装依赖，不共享node_modules/任何运行目录。

实现 CampaignWorkspaceContents：props固定为 enterprise{id,name,synthetic}, permissions{view,operate}, identityKey, api:CampaignApi, tasksApi:MarketingTasksApi, generationApi:MarketingGenerationApi。具体类型引用上述已有实现，若命名不符先按真实源码统一；不得增加共享接口或另建身份/会话。根宿主提供既有带SideEffectFence的原API port和真实企业/会话。组件只负责真实来源选择和CampaignWorkbench装配。

来源流：从当前企业有权任务分页选一任务→读取真实generation列表/详情/已保存结果版本，允许显式选择保存版本，再把可信来源[{taskId,generationId,resultRevision,label,text,synthetic}]传给原CampaignWorkbench。提供分页/下一页等操作，不能把第一页冒充全部来源；不存在结果、未保存、失败或无权时不造source。选择新来源保留原CampaignWorkbench未保存内容保护和显式另建行为，身份/企业/会话变化清空并取消/丢弃旧请求，失败保留当前输入并显示可重试状态。纯文本标准活动模板保持原版本归属，审核/发布/撤回/公开留资始终禁用。

使用原营销列表、generation API合同，不发新模型请求、不新建源、不localStorage、不假回调成功。源加载只调用传入port，根宿主原身份fence继续生效；401/403让root重新验证的port处理，不把AbortError伪装401。目标测试覆盖真实接口合同替身、分页/历史版本/失败/空/只读/旧响应隔离和组件React键盘结构；局部strict、定向lint。测试替身不冒充真实HTTP或页面验收。

交候选SHA、input-checkpoint SHA、精确自有diff、目标测试/strict/lint、未测/阻塞及明确STOP，禁止push/更新父卡。总控接收后串行接线与真实验收，B卡Done不代表P1完整审核发布闭环。超过预算立即缩小交回。

Placement: this machine (local), the user named it.
