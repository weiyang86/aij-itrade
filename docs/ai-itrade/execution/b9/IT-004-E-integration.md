# IT-B9-M 模型报告与企业工作台串行集成验收

总控865-202/task_06c18e92171f唯一Writer，Run run_ea85fb033593。来源6fcc009，原Foundation只读224a2d3。A/B/C/D/E均明确STOP并Orca released后精确接收；自查不代表负责人验收。正式IT-004-E/run-ShCBOr PASS：原模型/原授权/分析/报告23目标/六指标、Web组件与原fence、完整API与Web类型、B8之后所有代码差异定向lint、实际证据复用。后续只补最终干净HEAD启动与索引，未修改身份、模型、文件、通知或审计owner。

## 已交付的两个独立模块

1. `/ai-itrade/trade-documents`：选择服务器保存版本，原AIJ Run执行三类约定合成文本分析，精确原文quote/UTF16位置；人工摘要与条目更正、追加版本、历史重读，原Report owner的JSON v3快照与授权下载。当前文档可继续人工保存；历史分析绑定原源，不改写v1/v2或旧人工版本。没有OCR、当前法规或确定合规结论。
2. `/ai-itrade/business-overview`：六项真实业务处理指标（营销任务、已保存文案版本、贸易文档、有效识别文档、已保存报告、活动草稿），7/30/90天、固定UTC asOf及北京时间展示、同范围明细与分页、原营销/文档/活动记录深链。普通用户本人/明确分派；管理员也须实际企业授权。缺表null/未接入，真实空才0，不是完整ANA-01经营指标。

菜单仍由原企业上下文后端返回，导航不产生任何写入授权。URL的recordId/campaignId/enterpriseId仅是导航提示，服务端逐请求重新验证。原SideEffectFence及身份/企业重置边界复用；分析失败输入保留，迟到结果不覆盖当前界面或触发旧下载。新共享装配仅原RuntimeModule、BusinessAccess固定事件、原Report v3/DTO/schema/迁移、企业导航、BusinessWorkspaceHost和深链，不改非业务Admin。

## 实测

- `node scripts/verification/itrade/b9-modules/main.mjs --execute --enable-fixture-mutations --enable-audit-fault`：**PASS，26组/739真实请求**。200×693、201×9、400×14、401×4、403×12、409×6、预期审计故障503×1；6个临时对象/状态精确恢复。三类分析同键/同Run零新增、历史源、人工1/2/CAS、原Report幂等/历史不变、普通用户导出403/有权同报告200、原Run/Trace/CID审计；两企业六账号的独立SQL/内存复算、聚合与明细全分页一致；伪造/跨企业/跨用户、失效成员、撤权、停用旧会话全部通过。证据 `.local-data/ai-itrade/test/B9-modules-http.json`，最终脱敏副本在 `.artifacts/itrade-test/`。
- `node scripts/ai-itrade/b9-overview-locks.mjs --execute`：**PASS，5项真实PG/HTTP竞争**。父记录锁等待期间先撤分派→整个概览403；成功审计前已持分派SHARE锁→DELETE实际等待提交；下一请求403。唯一临时分派及CID限定trigger/function均删除，未保留额外授权。
- `node scripts/ai-itrade/verify-b9-pages.mjs --execute`：**PASS，13组/4张1440与390截图/零新模型**。实际历史源/Run→原生人工版本3→原Report v3→JSON下载→刷新→真实退出/重登恢复；键盘Enter打开真实明细、三个窗口切换、活动指标打开确切保存记录。中间运行工作区尚未提交，截图不得标最终SHA；最终必须重启后执行下述capture。
- `node scripts/ai-itrade/b9-legacy-reports.mjs --execute`：**PASS**，v1冻结8ff formatter与真实下载SHA256 `15cea96e4fd1ddb2d62d300ddd28b7584acbf86d703d174cf1c9bd95304a1468`；v2变更前下载基线与实际SHA256 `b9202c472793cbb6ec47b044710f1d909b2cb37004912007b692acc99ec53da8`。原JSON字节、存储快照保持。
- `node scripts/ai-itrade/b9-model-accounting.mjs --execute`：3次真实供应商成功，原Run/Trace、1845输入/1255输出tokens，内部保守计提**0.01373元**，本批未结预留0。原累计16/32槽、累计0.06118元，历史unknown及其预留保留，硬上限1元未提高；余16槽。供应商金额未报告，不称账单费用。其余故障是目标模拟或明确审计注入，不冒充真实供应商超时/限流实测。
- 原隔离库55440/ai_itrade_test、identity/container/volume经原保护入口逐写核验；49迁移审查后部署、重复零变化，Prisma validate/generate通过。仅新增分析父/人工追加版本及原Report v3关联；不reset、不复制真实库。

## 失败保留与修复

首次引用admissionRequested标记不匹配为INCOMPLETE且0请求；root兼容精确true并补目标。首轮155请求在API源码热重载窗口出现503，保留失败且稳定后重新完整验收，不放宽预期。原idempotent fixture保留了既有membership生成ID；工具误要求确定性新ID，改为实际可信membership及成员/角色/Workspace合同，不改库身份。旧B8兼容工具对新增create DTO的整体hash前置拒绝，B9仍执行原8ff formatter，仅核对v1实际使用且未变的draft parser；新实际字节完全一致。原生工具最后解析裸URL失败，11项实际页面检查已过但整体仍记FAIL，修正工具后13项完整PASS。D活动双ID安全白名单错配由只读R定位并加正负目标；均无放宽鉴权、清限流或改预期凑通过。

## 最终运行与交接

本记录所在本地集成提交为最终代码提交；提交后必须从干净HEAD启动自有test-host，API `/api/ready` READY及真实页面200后执行 `node scripts/ai-itrade/final-b9-capture.mjs --execute`。最终SHA、PID、实际时间、6张截图/两宽及Linear状态以 `.artifacts/itrade-test/B9-final.json` 和 `B9-linear-status.json` 实际读回为准；索引不存在或非PASS时不算最终服务交付。该方式避免在Git文档中自引用提交SHA或把旧进程标成新提交。

865-198至203仅按对应独立范围回写；原112/113/146/147/153/155等父卡完整范围、blockedBy与负责人接收状态不变。B8审核owner缺口/收件箱两跨项目NOT_RUN/SMS继续引用原记录；本批无新发布审核、留资、OCR、RAG、完整经营分析或三平台通信。六实现片段已用完（最后片用于必要验收拆分），不启动营销版本对比，不自动续批。出口OWNER_CHECK_PENDING，保留可访问服务，不push、不部署。
