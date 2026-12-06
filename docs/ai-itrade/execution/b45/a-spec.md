Task IT-067-A，原名 IT-B45 三行业新版样例资料。你是唯一Writer，2有效工程小时上限。先全文读取根 `/Volumes/Lexar/日常工作/2026/AI-iTrade/aij-itrade/docs/ai-itrade/execution/b45/contract.md`。沿用已注册、前Writer已明确STOP的 `/Users/lei/orca/workspaces/aij-itrade/b44-decision-api` 独立冻结依赖，不重装/共享依赖。核对status/HEAD/remote/lock/实目录；clean后以精确基线 aec7fd73b5a7b83ea0876fd3d3e5cd2a4dd85f69 新建分支 weiyang86/b45-industry-samples，保留所有旧分支/提交，不reset/clean；如dirty或Writer冲突停写报告。

写入仅允许：apps/api/src/plugins/ai-itrade/industry-catalog/{types.ts,industry-catalog.test.ts}；apps/web/app/ai-itrade/_components/industry-catalog/**（包括新版静态samples.ts与独占messages.ts、必要测试）；安全、版本化测试数据包 `fixtures/ai-itrade/industry-samples-v2026-12/**`；本卡交接docs/ai-itrade/execution/b45/a-result.md。不得改schema/migrations/host/Shell/权限/registry/全局依赖/原导入owner逻辑。若跨API/Web共享静态sample JSON需用本卡fixtures单一真值，提供根消费方式。

保持固定三个ID和三主题，但名称改为新能源与便携储能、3C 消费电子、汽车零配件。重新写三个行业×贸易合规/海外市场/贸易经营至少九篇有用合成测试资料，内容围绕各自产品、目标客户、营销卖点、询价交易条款、交付物流、需核验风险；数值内在一致，明示合成演练/人工核对，不写伪法规/真实客户或密钥。每篇独立稳定documentCode、标题、正文、行业/主题及datasetVersion，满足原CSV/UTF8限制和原知识去重。不得改写/删除原已保存资料/批次。根后续通过原HTTP实际导入，本Worker不接触DB/真实env/模型。

行业UI提供当前行业+主题“载入本行业样例”至原草稿，显式动作、只填草稿不submit、不覆盖已绑定请求；原自由CSV/text导入仍可用，不误改幂等/来源/摘要真值。可提供该样例的安全CSV下载。目录标题/标签/说明/按钮/主题/行业展示补zh/en/id/th/vi，原资料正文/标题/批次原输入不随界面翻译。用冻结useBusinessText；只为编译从根copy business-locale/{context.tsx,text.ts}，核对SHA分别3fed35c6b269a5f7168f55733d56f58a816f4e67de6388456975dbeef3ed01e5、d14acec5e432b2567cd8795687657cc6e45a517ecaf9418cc42bf4d8f3dcd326，不修改/暂存这两个端口文件。默认zh保持旧测试。

只运行有意义的行业原目标、新样例与五语/载入不提交/原输入保留测试、局部types/lint/diff。无全仓构建/HTTP写/模型/服务进程。局部门禁通过后按原名本地候选提交（仅本卡路径），交接记录Task/Dispatch/新分支/起始及候选SHA/复用/验证/失败/剩余，明确STOP/clean。不push、不伪称正式verify或部署。源码中已存在框架实现优先复用，必要UI仅最小适配。
Placement: this machine (local), the user named the current project and local acceptance.
