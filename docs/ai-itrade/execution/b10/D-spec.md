IT-B10-D 营销文案版本对比与恢复

Linear865-205。Run run_ea85fb033593。起点411580aa71b415669c0847914bacf717be3730ed，B9前置task_06c18e92171f。B10实际2026-11-29 15:21:57开工，18:30硬截止。本片45–60分钟（目标45），唯一Writer，仅新增 apps/web/app/ai-itrade/_components/marketing-result-compare/ 及目录内测试/局部配置/交接。禁止原marketing-workbench目录、Host、路由、API产品代码、权限/schema/迁移/registry/锁文件/env/globalCSS，不DB/HTTP/模型、不读凭据、不共享依赖。原面板装配root负责。正式候选提交标题逐字使用首行。

冻结合同D1：导出 MarketingResultCompare({api,sessionKey,enterprise:{id,name,canEdit,canExport},taskId,generationId,currentSourceRevision,sourceDirty?,sourceBusy?,onExport?})；api复用原MarketingGenerationApi，onExport为原MarketingResultExport下载sink。由组件真实detail(enterpriseId,taskId,generationId)读取当前完整generation/versions，校验enterpriseId/recordId/generation.id，所有版本同Run/Prompt/生成归属。root只提供来自原面板所选已保存task与generationId；缺ID/未授权不可操作，不自行新建身份/接口/存储。root可同原面板并列装配，不要求扩展原controller。

选择两个真实已保存版本，安全纯文本显示差异、origin/actor/time/run/sourceRevision；有界行级比较，长文本或复杂输入安全降级双栏，不新增diff库、编辑器或无界LCS。不使用localStorage。可默认选前一版与最新版；不强制URL状态，必要URL建议交root，禁止自改公共路由。

选旧版载入本组件独立草稿，明确显示未保存；用户明确确认后调用原api.save(taskId,generationId,{enterpriseId,expectedResultRevision:服务器最新resultRevision,text})创建新版本；不得直接修改历史。只在原真实合同允许时保存（原requester、sourceIsCurrent、operate、源任务无未保存/忙/当前成功状态），历史源可看/比/授权导出但不能绕过原Service限制。若现成保存合同更严格，以源码为准并在UI明确拒绝，不模拟成功。409保留草稿并可重读，不能静默覆盖；重读不自动丢失未保存输入。api.exportVersion复用原授权与onExport，按选定保存revision取回，不把草稿下载当持久版本。

更换身份/sessionKey/企业/任务/生成需立即清空并抛弃旧响应，旧响应不得保存/导出；沿用原api的SideEffectFence，UI_RESPONSE_STALE是取消不是伪造401。匿名/403由宿主原链处理，独立错误/空/加载/只读状态，Tab/Enter/Escape，1440/390。目标测试真实事件/状态、版本归属、409、失败输入、迟到输出、比较边界/安全降级；适用局部strict/定向lint，Node24/pnpm10.0.0独立依赖。root做真实API保存新版本/刷新重登/旧字节不变/导出/拒绝矩阵，不把目标Mock当实测。

完成交候选SHA、精确diff、目标命令/结果、未测项与明确STOP；不改队列/registry，不push。只代表本独立模块，不关闭营销父卡。引用AGENTS/B9原授权与原Source来源，定向读取即可。预算60min到点缩小交回，合同问题用Orca ask；无须常规选择逐项等root确认。

Placement: this machine (local), the user named it.
